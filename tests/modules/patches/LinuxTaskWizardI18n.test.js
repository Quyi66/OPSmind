import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, shallowMount } from '@vue/test-utils'
import { defineComponent, nextTick, ref, toRaw } from 'vue'
import { setLocale, t, currentLocale, i18n } from '@/core/i18n'
import Wizard from '@/modules/patches/components/patch-task/wizard/PatchInstallWizard.vue'
import Summary from '@/modules/patches/components/patch-task/PatchTaskSummaryRow.vue'
import Precheck from '@/modules/patches/components/patch-task/PatchTaskPreCheckResult.vue'
import { useLazyDisplayList } from '@/modules/patches/composables/useLazyDisplayList'
import { usePatchTaskDisplay } from '@/modules/patches/components/patch-task/wizard/usePatchTaskDisplay'
import { getPatchTaskDisplayConfig } from '@/modules/patches/constants/task-display'

const api = vi.hoisted(() => ({
  login: 'requester',
  getPatchRebootOnHost: vi.fn(),
  createTask: vi.fn(),
  createRollbackTask: vi.fn(),
  createPkgUpdateTask: vi.fn(),
  getTask: vi.fn(),
  getRollbackInfo: vi.fn(),
  executePreCheck: vi.fn(),
  executeInstallTask: vi.fn(),
  executeRollbackTask: vi.fn(),
  skipPreCheck: vi.fn(),
  skipValidate: vi.fn(),
  updateScript: vi.fn(),
  getRestartOptions: vi.fn(),
  uploadScript: vi.fn(),
  confirmRestart: vi.fn(),
  getAllGroups: vi.fn(),
  getAllTags: vi.fn(),
  error: vi.fn()
}))
vi.mock('@/modules/patches/api', () => ({ patchInstallApi: api }))
vi.mock('@/core/auth', async original => ({
  ...await original(),
  useAuth: () => ({ user: ref({ login: api.login }) })
}))
vi.mock('@/modules/asset/api', () => ({ dataManageApi: api, agentApi: {} }))
vi.mock('element-plus', () => ({
  ElMessage: Object.assign(options => api.error(options), {
    success: vi.fn(),
    error: api.error,
    warning: vi.fn()
  }),
  ElMessageBox: { confirm: vi.fn() }
}))
vi.mock('@/modules/automation/components/job/JobListView/ExecuteResultDialog.vue', () => ({
  default: { template: '<div />' }
}))
const wrappers = []
const Slot = { template: '<div><slot /><slot name="footer" /></div>' }
async function open(component = Wizard, props = {}, stubs = {}) {
  const wrapper = shallowMount(component, {
    props: component === Wizard ? { visible: true, ...props } : props,
    global: {
      stubs: {
        ElDialog: Slot,
        ElAlert: true,
        ElInput: true,
        ElSelect: true,
        ElOption: true,
        ElTable: true,
        ElTableColumn: true,
        ElPagination: true,
        ElIcon: true,
        ElButton: Slot,
        ElCollapse: Slot,
        ElCollapseItem: Slot,
        ElTag: Slot,
        ...stubs
      },
      directives: { loading() {} }
    }
  })
  wrappers.push(wrapper)
  await flushPromises()
  return { wrapper, vm: wrapper.vm.$.setupState }
}
beforeEach(async () => {
  vi.clearAllMocks()
  api.login = 'requester'
  api.getPatchRebootOnHost.mockResolvedValue({ data: { rebootStatus: 'system' } })
  api.getAllGroups.mockResolvedValue({ records: [] })
  api.getAllTags.mockResolvedValue({ records: [] })
  await setLocale('zh-CN', { persist: false })
})
afterEach(async () => {
  wrappers.splice(0).forEach(wrapper => wrapper.unmount())
  vi.useRealTimers()
  await setLocale('zh-CN', { persist: false })
})

describe('Linux task wizard language changes', () => {
  it('sends unchanged script text and the original uploaded File after switching languages', async () => {
    const { vm } = await open()
    const content = '#!/bin/bash\n# 用户脚本 {{原始参数}} ${HOME}\necho 中文'
    const file = new File(['echo 原始校验'], '用户校验.sh', { type: 'text/plain' })
    Object.defineProperty(file, 'text', { value: async () => 'echo 原始校验' })
    vm.installConfig.preScript = content
    vm.scriptModes.post = 'upload'
    await vm.handleScriptUpload('post', { target: { files: [file], value: 'raw-input' } })
    await flushPromises()
    vm.createdTaskId = 'raw-task'
    await setLocale('en-US', { persist: false })
    await flushPromises()
    expect(vm.createdTaskId).toBe('raw-task')
    await vm.syncScriptConfig('pre')
    await vm.syncScriptConfig('post')
    expect(api.updateScript).toHaveBeenCalledExactlyOnceWith('raw-task', 'pre-check', content)
    expect(api.uploadScript).toHaveBeenCalledExactlyOnceWith('raw-task', 'validate', file)
    expect(api.uploadScript.mock.calls[0][2]).toBe(file)
    expect(vm.scriptFiles.post).toBe('用户校验.sh')
    expect(api.createTask).not.toHaveBeenCalled()
  })

  it('preserves scripts, the active step and valid typed restart confirmation without changing the backend token', async () => {
    const { vm } = await open(Wizard, {
      patchesToInstall: [{ patch_id: 'raw-patch', rebootStatus: 'system' }]
    })
    vm.installStep = 3
    vm.installConfig.preScript = '#!/bin/bash\n# 用户脚本 {{保留}} ${HOME}\necho 中文'
    vm.installConfig.postScript = 'echo 校验原文'
    vm.installConfig.restartPolicy = 'system'
    vm.restartConfirmText = vm.restartConfirmKeyword
    await nextTick()
    expect(vm.restartConfirmationValid).toBe(true)
    const draft = { ...vm.installConfig }
    await setLocale('en-US', { persist: false })
    await flushPromises()
    expect(vm.wizardDialogTitle).toBe('Patch installation wizard')
    expect(vm.wizardSteps[3].title).toBe('Configure restart policy')
    expect(vm.installConfig).toEqual(draft)
    expect(vm.installStep).toBe(3)
    expect(vm.restartConfirmKeyword).toBe('Confirm system restart')
    expect(vm.restartConfirmText).toBe('确认系统重启')
    expect(vm.restartConfirmationValid).toBe(true)
    expect(vm.restartConfirmSubmitText).toBe('确认重启')
    vm.installConfig.restartPolicy = 'service'
    await nextTick()
    expect(vm.restartConfirmationValid).toBe(false)
    vm.restartConfirmText = vm.restartConfirmKeyword
    await nextTick()
    expect(vm.restartConfirmationValid).toBe(true)
    expect(api.createTask).not.toHaveBeenCalled()
    expect(api.confirmRestart).not.toHaveBeenCalled()
    expect(api.getPatchRebootOnHost).not.toHaveBeenCalled()
  })

  it.each([
    ['system', true, false, 'system'],
    ['service', true, false, 'service'],
    ['system', true, true, 'none'],
    ['service', false, false, 'none'],
    ['none', false, false, 'none']
  ])('submits restart policy %s with confirmed=%s and skipped=%s', async (policy, confirmed, skipped, restartAction) => {
    vi.setSystemTime(new Date('2026-11-21T21:55:00+08:00'))
    api.createTask.mockResolvedValueOnce({ data: { id: 'pending-task', status: 'PENDING_APPROVAL' } })
    api.updateScript.mockResolvedValue({})
    const { vm } = await open()
    vm.confirmedHosts = [{ hostId: 'raw-host' }]
    vm.installConfig.restartPolicy = policy
    vm.restartConfirmText = confirmed ? vm.restartConfirmKeyword : ''
    vm.isSkipped.restart = skipped
    vm.planDraft.planStartTime = '2026-11-21 22:00:00'

    await vm.executeStep()

    expect(api.createTask).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      hostIds: ['raw-host'],
      planStartTime: Date.parse('2026-11-21T22:00:00+08:00'),
      restartRequired: restartAction !== 'none',
      restartAction
    }), expect.any(Object))
    expect(api.createTask.mock.lastCall[0]).not.toHaveProperty('restartConfirmed')
    expect(api.confirmRestart).not.toHaveBeenCalled()
  })

  it('submits an admin installation for automatic execution and retries configuration on the same task', async () => {
    vi.setSystemTime(new Date('2026-11-21T21:50:00+08:00'))
    api.login = 'admin'
    api.createTask.mockResolvedValueOnce({ data: { id: 'admin-task', status: 'CREATED' } })
    api.updateScript.mockRejectedValueOnce(new Error('temporary failure')).mockResolvedValue({})
    const { wrapper, vm } = await open(Wizard, {}, {
      'el-dialog': Slot,
      'el-button': { props: ['to'], template: '<button :data-route="to?.name"><slot /></button>' }
    })
    vm.installStep = vm.finalStepIndex
    vm.confirmedHosts = [{ hostId: 'raw-host' }]
    vm.planDraft.planStartTime = '2026-11-21 22:00:00'
    await nextTick()
    expect(wrapper.text()).toContain(t('patches.changeControl.submitInstallTask'))

    await vm.executeStep()
    expect(vm.createdTaskId).toBe('admin-task')
    expect(vm.pipelineStatus).toBe('idle')
    await vm.executeStep()
    await vm.executeStep()

    expect(api.createTask).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      planStartTime: Date.parse('2026-11-21T22:00:00+08:00')
    }), expect.any(Object))
    expect(vm.pipelineStatus).toBe('submitted')
    expect(wrapper.text()).not.toContain(t('patches.changeControl.openApplication'))
    const openLog = wrapper.findAll('button').find(button => button.text() === t('patches.changeControl.openProcessLog'))
    expect(openLog.attributes('data-route')).toBe('patches-processLogs')
    await openLog.trigger('click')
    expect(wrapper.emitted('update:visible').at(-1)).toEqual([false])
    expect(api.updateScript).toHaveBeenCalledTimes(3)
    expect(api.getRestartOptions).not.toHaveBeenCalled()
    expect(api.getTask).not.toHaveBeenCalled()
    expect(api.skipPreCheck).not.toHaveBeenCalled()
  })

  it('blocks a planned start that is less than five minutes away at submission', async () => {
    vi.setSystemTime(new Date('2026-11-22T23:58:00.001+08:00'))
    const { vm } = await open()
    vm.confirmedHosts = [{ hostId: 'raw-host' }]
    vm.planDraft.planStartTime = '2026-11-23 00:03:00'

    await vm.executeStep()

    expect(api.createTask).not.toHaveBeenCalled()
    expect(api.error).toHaveBeenCalledExactlyOnceWith(t('patches.changeControl.planStartMinimum'))
  })

  it('does not treat a rejected start input as a blank plan for immediate installation', async () => {
    vi.setSystemTime(new Date('2026-11-22T09:00:00+08:00'))
    api.login = 'admin'
    const { wrapper, vm } = await open(Wizard, {}, {
      'el-dialog': Slot,
      PatchImplementationPlan: false,
      'el-date-picker': { name: 'ElDatePicker', template: '<div />', emits: ['update:modelValue'] }
    })
    vm.confirmedHosts = [{ hostId: 'raw-host' }]
    vm.installStep = vm.finalStepIndex
    await nextTick()
    const [start] = wrapper.findAllComponents({ name: 'ElDatePicker' })
    start.vm.$emit('update:modelValue', '2026-11-22 09:04:59')
    await nextTick()

    expect(vm.planDraft.planStartTime).toBeUndefined()
    await vm.executeStep()

    expect(api.createTask).not.toHaveBeenCalled()
    expect(api.error).toHaveBeenCalledExactlyOnceWith(t('patches.changeControl.planStartMinimum'))

    start.vm.$emit('update:modelValue', null)
    await nextTick()
    api.createTask.mockResolvedValueOnce({ data: { id: 'submitted-task', status: 'PENDING_APPROVAL' } })
    api.updateScript.mockResolvedValue({})

    await vm.executeStep()

    expect(api.createTask).toHaveBeenCalledOnce()
    expect(api.createTask.mock.lastCall[0]).not.toHaveProperty('planStartTime')
  })

  it('disables execution when moving the start leaves less than five minutes until the end', async () => {
    vi.setSystemTime(new Date('2026-11-22T09:00:00+08:00'))
    const { wrapper, vm } = await open(Wizard, {}, {
      'el-dialog': Slot,
      'el-button': { template: '<button><slot /></button>' },
      PatchImplementationPlan: false,
      'el-date-picker': { name: 'ElDatePicker', template: '<div />', emits: ['update:modelValue'] }
    })
    vm.installStep = vm.finalStepIndex
    vm.planDraft = { planStartTime: '2026-11-22 10:00:00', planEndTime: '2026-11-22 10:05:00' }
    await nextTick()
    const [start, end] = wrapper.findAllComponents({ name: 'ElDatePicker' })
    const execute = wrapper.findAll('button').find(button => button.text() === vm.primaryButtonText)
    expect(execute.element.disabled).toBe(false)

    start.vm.$emit('update:modelValue', '2026-11-22 10:03:00')
    await nextTick()
    expect(execute.element.disabled).toBe(true)

    end.vm.$emit('update:modelValue', '2026-11-22 10:08:00')
    await nextTick()
    expect(execute.element.disabled).toBe(false)
  })

  it.each(['2026-11-22 23:57:59', '2026-11-23 00:02:59'])(
    'blocks a planned end of %s when it is less than five minutes after the start',
    async planEndTime => {
      vi.setSystemTime(new Date('2026-11-22T23:50:00+08:00'))
      const { vm } = await open()
      vm.confirmedHosts = [{ hostId: 'raw-host' }]
      vm.planDraft = { planStartTime: '2026-11-22 23:58:00', planEndTime }

      await vm.executeStep()

      expect(api.createTask).not.toHaveBeenCalled()
      expect(api.error).toHaveBeenCalledExactlyOnceWith(t('patches.changeControl.planEndMinimum'))
    }
  )

  it('accepts a planned end exactly five minutes after the start across midnight', async () => {
    vi.setSystemTime(new Date('2026-11-22T23:50:00+08:00'))
    api.createTask.mockResolvedValueOnce({ data: { id: 'pending-task', status: 'PENDING_APPROVAL' } })
    api.updateScript.mockResolvedValue({})
    const { vm } = await open()
    vm.confirmedHosts = [{ hostId: 'raw-host' }]
    vm.planDraft = { planStartTime: '2026-11-22 23:58:00', planEndTime: '2026-11-23 00:03:00' }

    await vm.executeStep()

    expect(api.createTask).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        planStartTime: Date.parse('2026-11-22T23:58:00+08:00'),
        planEndTime: Date.parse('2026-11-23T00:03:00+08:00')
      }),
      expect.any(Object)
    )
  })

  it('runs the existing installation pipeline in the wizard for an admin with a blank plan', async () => {
    api.login = 'admin'
    api.createTask.mockResolvedValueOnce({ data: { id: 'immediate-task', status: 'CREATED' } })
    api.updateScript.mockResolvedValue({})
    for (const status of ['PRE_CHECK_DONE', 'INSTALL_DONE', 'RESTART_DONE', 'COMPLETED']) {
      api.getTask.mockResolvedValueOnce({ data: { id: 'immediate-task', status } })
    }
    const { vm } = await open()
    vm.installStep = vm.finalStepIndex
    vm.confirmedHosts = [{ hostId: 'raw-host' }]
    await nextTick()

    expect(vm.primaryButtonText).toBe(t('patches.changeControl.startInstallNow'))
    await vm.executeStep()

    expect(api.createTask).toHaveBeenCalledTimes(1)
    expect(api.createTask.mock.lastCall[0]).not.toHaveProperty('planStartTime')
    expect(api.createTask.mock.lastCall[0]).not.toHaveProperty('planEndTime')
    expect(api.executePreCheck).toHaveBeenCalledExactlyOnceWith('immediate-task')
    expect(api.executeInstallTask).toHaveBeenCalledExactlyOnceWith('immediate-task', expect.any(Object))
    expect(vm.pipelineStatus).toBe('success')
  })

  it.each(['planStartTime', 'planEndTime'])(
    'submits an admin rollback with %s without starting its pipeline',
    async timeField => {
      vi.setSystemTime(new Date('2026-11-21T21:50:00+08:00'))
      api.login = 'admin'
      api.createRollbackTask.mockResolvedValueOnce({
        data: { id: 'planned-rollback', status: 'CREATED' }
      })
      api.updateScript.mockResolvedValue({})
      const { wrapper, vm } = await open(
        Wizard,
        {
          taskMode: 'rollback',
          operationType: 'rollback',
          histUpdateIds: ['history-id'],
          patchesToInstall: [{ patch_id: 'patch-id' }]
        },
        {
          'el-dialog': Slot,
          ElAlert: { props: ['title'], template: '<div>{{ title }}</div>' },
          'el-button': {
            props: ['to'],
            template: '<button :data-route="to?.name"><slot /></button>'
          }
        }
      )
      vm.installStep = vm.finalStepIndex
      vm.confirmedHosts = [{ hostId: 'host-id' }]
      vm.planDraft[timeField] = '2026-11-21 22:00:00'
      await nextTick()
      await api.executePreCheck.withImplementation(
        () => Promise.reject(new Error('未到计划执行时间')),
        () => vm.executeStep()
      )

      expect(api.createRollbackTask).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          hostIds: ['host-id'],
          patchIds: ['patch-id'],
          histUpdateIds: ['history-id'],
          [timeField]: Date.parse('2026-11-21T22:00:00+08:00')
        }),
        expect.any(Object)
      )
      expect(api.updateScript).toHaveBeenNthCalledWith(1, 'planned-rollback', 'pre-check', '')
      expect(api.updateScript).toHaveBeenNthCalledWith(2, 'planned-rollback', 'validate', '')
      expect(api.executePreCheck).not.toHaveBeenCalled()
      expect(api.skipPreCheck).not.toHaveBeenCalled()
      expect(api.executeRollbackTask).not.toHaveBeenCalled()
      expect(api.getTask).not.toHaveBeenCalled()
      expect(vm.pipelineStatus).toBe('submitted')
      expect(vm.primaryButtonText).toBe(t('patches.changeControl.submitRollbackTask'))
      expect(wrapper.text()).toContain(t('patches.changeControl.automaticRollbackSubmitted'))
      expect(wrapper.get('[data-route="patches-processLogs"]').text()).toBe(
        t('patches.changeControl.openProcessLog')
      )
    }
  )

  it.each([
    ['2026-11-22 23:54:59', undefined, 'planStartMinimum'],
    ['2026-11-22 23:58:00', '2026-11-23 00:02:59', 'planEndMinimum']
  ])(
    'rejects rollback plan times %s to %s that violate the five-minute rules',
    async (planStartTime, planEndTime, errorKey) => {
      vi.setSystemTime(new Date('2026-11-22T23:50:00+08:00'))
      const { vm } = await open(Wizard, { taskMode: 'rollback', operationType: 'rollback' })
      vm.confirmedHosts = [{ hostId: 'host-id' }]
      vm.planDraft = { planStartTime, planEndTime }

      await vm.executeStep()

      expect(api.createRollbackTask).not.toHaveBeenCalled()
      expect(api.error).toHaveBeenCalledExactlyOnceWith(t(`patches.changeControl.${errorKey}`))
    }
  )

  it.each(['admin', 'requester'])('shows the immediate rollback explanation only for admin (%s)', async login => {
    api.login = login
    const { wrapper, vm } = await open(
      Wizard,
      { taskMode: 'rollback', operationType: 'rollback' },
      { 'el-dialog': Slot }
    )
    vm.installStep = vm.finalStepIndex
    await nextTick()
    expect(wrapper.getComponent({ name: 'PatchImplementationPlan' }).props()).toMatchObject({
      restrictPlanTimes: true,
      showImmediateRollbackHint: login === 'admin',
      showImmediateInstallHint: false,
      showImmediateApprovalHint: false
    })
  })

  it('runs the existing rollback pipeline for an admin with a blank plan', async () => {
    api.login = 'admin'
    api.createRollbackTask.mockResolvedValueOnce({
      data: { id: 'immediate-rollback', status: 'CREATED' }
    })
    api.updateScript.mockResolvedValue({})
    for (const status of ['PRE_CHECK_DONE', 'ROLLBACK_DONE', 'RESTART_DONE', 'COMPLETED']) {
      api.getTask.mockResolvedValueOnce({ data: { id: 'immediate-rollback', status } })
    }
    const { vm } = await open(Wizard, { taskMode: 'rollback', operationType: 'rollback' })
    vm.installStep = vm.finalStepIndex
    vm.confirmedHosts = [{ hostId: 'host-id' }]

    await vm.executeStep()

    expect(api.createRollbackTask).toHaveBeenCalledTimes(1)
    expect(api.createRollbackTask.mock.lastCall[0]).not.toHaveProperty('planStartTime')
    expect(api.createRollbackTask.mock.lastCall[0]).not.toHaveProperty('planEndTime')
    expect(api.executePreCheck).toHaveBeenCalledExactlyOnceWith('immediate-rollback')
    expect(api.executeRollbackTask).toHaveBeenCalledExactlyOnceWith(
      'immediate-rollback',
      expect.any(Object)
    )
    expect(vm.pipelineStatus).toBe('success')
  })

  it('translates cached restart advice without querying again or changing the selected host and patch', async () => {
    const { vm } = await open(Wizard, { patchesToInstall: [{ patch_id: 'raw-patch' }] })
    vm.confirmedHosts = [{ hostId: 'host-id', hostKey: '192.0.2.4', hostname: '后端主机名' }]
    await vm.loadRestartAdviceByHostPatch()
    expect(vm.restartOptions.restartLabel).toBe('系统重启')
    expect(vm.restartOptions.restartDescription).toContain('1 台目标主机')
    const key = vm.restartAdviceCacheKey
    const call = api.getPatchRebootOnHost.mock.calls[0][0]
    await setLocale('en-US', { persist: false })
    await flushPromises()
    expect(vm.restartOptions.restartLabel).toBe('System restart')
    expect(vm.restartOptions.restartDescription).toContain('1 target hosts')
    expect(vm.restartOptions.restartDescription).toContain('192.0.2.4')
    expect(vm.restartAdviceCacheKey).toBe(key)
    expect(vm.installConfig.restartPolicy).toBe('system')
    expect(api.getPatchRebootOnHost).toHaveBeenCalledTimes(1)
    expect(call).toMatchObject({ patchIds: ['raw-patch'], hostIp: '192.0.2.4' })
    expect(vm.confirmedHosts[0].hostId).toBe('host-id')
  })

  it('keeps open execution details on the same run while translating their local title', async () => {
    const { vm } = await open()
    vm.openPipelineResult('raw-run', '预检查', 'pre')
    expect(vm.currentExecuteJobTitle).toBe('预检查')
    await setLocale('en-US', { persist: false })
    await flushPromises()
    expect(vm.currentExecuteJobTitle).toBe('Precheck')
    expect(vm.currentExecuteRunId).toBe('raw-run')
    expect(vm.executeResultVisible).toBe(true)
  })

  it('renders backend restart errors as text and keeps fallback advice translatable without retrying', async () => {
    const rawError = '<img src=x onerror=alert(1)>后端错误'
    api.getPatchRebootOnHost.mockRejectedValueOnce({
      response: { status: 500, data: { message: rawError } }
    })
    const { vm } = await open(Wizard, {
      patchesToInstall: [{ patch_id: 'raw-patch', rebootStatus: 'system' }]
    })
    vm.confirmedHosts = [{ hostId: 'raw-host', hostKey: '192.0.2.4' }]
    await vm.loadRestartAdviceByHostPatch()
    const notice = api.error.mock.calls.at(-1)[0]
    expect(notice.dangerouslyUseHTMLString).toBeUndefined()
    const bubble = mount({ render: () => notice.message })
    wrappers.push(bubble)
    expect(bubble.find('img').exists()).toBe(false)
    expect(bubble.text()).toContain(rawError)
    await setLocale('en-US', { persist: false })
    expect(vm.restartOptions.restartDescription).toContain('No usable restart advice returned')
    expect(api.getPatchRebootOnHost).toHaveBeenCalledTimes(1)
  })

  it('translates a persistent local pipeline error while keeping its paused stage and dispatched action', async () => {
    const { vm } = await open()
    vi.useFakeTimers()
    vm.createdTaskId = 'raw-task'
    vm.isSkipped.pre = true
    api.skipPreCheck.mockResolvedValue({})
    api.getTask.mockResolvedValue({ data: {} })
    const execution = vm.startPipeline()
    await vi.advanceTimersByTimeAsync(6000)
    await execution
    expect(vm.pipelineStatus).toBe('paused')
    expect(vm.taskErrorMessage).toBe('未获取到任务状态')
    const requests = api.getTask.mock.calls.length
    await setLocale('en-US', { persist: false })
    await flushPromises()
    expect(vm.taskErrorMessage).toBe('Task status unavailable')
    expect(vm.pipelineStatus).toBe('paused')
    expect(api.getTask).toHaveBeenCalledTimes(requests)
    expect(api.skipPreCheck).toHaveBeenCalledExactlyOnceWith('raw-task')
    expect(api.createTask).not.toHaveBeenCalled()
  })

  it('renders local check labels in English while retaining expanded hosts and raw backend detail', async () => {
    const result = {
      results: [
        {
          host_id: 'raw-host',
          blockers: 1,
          checks: [{ id: 'disk', status: 'fail', detail: '后端中文磁盘原因' }]
        }
      ]
    }
    const { wrapper, vm } = await open(Precheck, { result })
    vm.activeCollapseNames = ['raw-host']
    await setLocale('en-US', { persist: false })
    await flushPromises()
    expect(wrapper.text()).toContain('Disk space')
    expect(wrapper.text()).toContain('后端中文磁盘原因')
    expect(vm.activeCollapseNames).toEqual(['raw-host'])
    expect(toRaw(wrapper.props('result'))).toBe(result)
  })

  it('updates omitted summary defaults after mounting and preserves the search value', async () => {
    const { wrapper } = await open(Summary, {
      label: '原始标题',
      items: [],
      total: 3,
      searchThreshold: 0,
      searchText: '用户查询'
    })
    await setLocale('en-US', { persist: false })
    await flushPromises()
    expect(wrapper.text()).toContain('No matching items')
    expect(wrapper.findComponent({ name: 'ElInput' }).attributes('placeholder')).toBe(
      'Search content...'
    )
    expect(wrapper.props('searchText')).toBe('用户查询')
    expect(wrapper.props('label')).toBe('原始标题')
  })

  it('preserves loaded summary pages and translated-name search matches until the user searches again', async () => {
    let display, list
    const summaries = Array.from({ length: 35 }, (_, index) => ({
      key: index,
      primary: `record-${index}`,
      get secondary() {
        return t('patches.linux.hostCount', { count: 1 })
      },
      getSearchText: locale => i18n.global.t('patches.linux.hostCount', { count: 1 }, { locale })
    }))
    wrappers.push(
      mount(
        defineComponent({
          setup() {
            display = usePatchTaskDisplay({
              taskMode: '',
              operationType: 'rollback',
              selectionSummaryItems: summaries,
              patchesToInstall: []
            })
            list = useLazyDisplayList(display.selectionDisplayItems, {
              initialCount: 20,
              stepCount: 20,
              getSearchContext: () => currentLocale.value,
              searchFn: (item, query, locale) => item.getSearchText(locale).includes(query)
            })
            return () => null
          }
        })
      )
    )
    list.searchText.value = '台主机'
    await nextTick()
    list.loadMore()
    expect(list.displayedList.value).toHaveLength(35)
    await setLocale('en-US', { persist: false })
    await nextTick()
    expect(display.selectionDisplayItems.value[0].secondary).toBe('1 hosts')
    expect(list.displayedList.value).toHaveLength(35)
    expect(list.searchText.value).toBe('台主机')
    list.searchText.value = 'missing'
    await nextTick()
    expect(list.displayedList.value).toHaveLength(0)
  })

  it('keeps task display configuration reactive for a previously obtained object', async () => {
    const config = getPatchTaskDisplayConfig('pkg_update')
    expect(config.dialogTitle).toBe('软件包更新向导')
    await setLocale('en-US', { persist: false })
    expect(config.dialogTitle).toBe('Package update wizard')
    expect(config.preScriptPlaceholder).toContain('#!/bin/bash')
  })

  it('refreshes an active search when the underlying collection is changed in place', async () => {
    let list
    const source = ref(['raw-first'])
    wrappers.push(
      mount(
        defineComponent({
          setup() {
            list = useLazyDisplayList(source)
            return () => null
          }
        })
      )
    )
    list.searchText.value = 'raw'
    await nextTick()
    expect(list.filteredList.value).toEqual(['raw-first'])
    source.value.push('raw-second')
    await nextTick()
    expect(list.filteredList.value).toEqual(['raw-first', 'raw-second'])
    source.value.splice(0, 1)
    await nextTick()
    expect(list.filteredList.value).toEqual(['raw-second'])
  })
})
