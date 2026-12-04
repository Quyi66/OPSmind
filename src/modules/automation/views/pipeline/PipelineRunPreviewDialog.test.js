import { flushPromises, mount } from '@vue/test-utils'
import { ElCheckbox, ElMessage } from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLocale, t } from '@/core/i18n'
import { previewPipelineBuild } from '@/modules/automation/api/pipeline'
import PipelineRunPreviewDialog from './PipelineRunPreviewDialog.vue'

vi.mock('@/modules/automation/api/pipeline', () => ({
  extractPipelineErrorMessage: (_, fallback) => fallback,
  previewPipelineBuild: vi.fn(),
  unwrapPipelineData: response => response?.data,
  uploadPipelineFile: vi.fn()
}))
vi.mock('@/modules/automation/components/job/schedule/components/AcmDeviceSelector.vue', () => ({
  default: {
    props: ['modelValue', 'disabled'],
    emits: ['update:modelValue'],
    template: '<div class="mock-acm-device-selector" />'
  }
}))
vi.mock('./usePipelineHostLabels.js', async importOriginal => ({
  ...(await importOriginal()),
  resolveConfigHosts: vi.fn(),
  resolveHostIds: vi.fn()
}))

let wrapper

function openPreview({ isRemote = false, fixedDatabaseTask = false, variables = [] } = {}) {
  const stages = [
    {
      id: 'deploy',
      name: '部署阶段',
      when: '${env} == prod',
      jobs: [
        {
          id: 'web',
          apiKey: 'web',
          tasks: [
            { id: 'check', apiKey: 'check' },
            { id: 'update', apiKey: 'update' }
          ]
        },
        {
          id: 'db',
          apiKey: 'db',
          tasks: [{ id: 'migrate', apiKey: 'migrate', fixed: fixedDatabaseTask }]
        }
      ]
    }
  ]
  wrapper = mount(PipelineRunPreviewDialog, {
    props: {
      visible: true,
      pipeline: { id: 'pipeline', isRemote, versions: [{ number: 1, config: { stages, variables } }] }
    },
    global: {
      components: { ElCheckbox },
      stubs: {
        'el-alert': true,
        'el-drawer': { template: '<div><slot /><slot name="footer" /></div>' },
        'el-button': { template: '<button><slot /></button>' },
        'el-form': { template: '<div><slot /></div>' },
        'el-form-item': { template: '<div><slot /></div>' },
        'el-input': {
          props: ['modelValue'],
          emits: ['update:modelValue'],
          template: `<input :value="modelValue" @input="$emit('update:modelValue', $event.target.value)" />`
        },
        'el-option': true,
        'el-select': true,
        'el-switch': true,
        'el-tag': { template: '<span><slot /></span>' }
      }
    }
  })
}

function button(label) {
  return wrapper.findAll('button').find(candidate => candidate.text() === label)
}

beforeEach(async () => {
  previewPipelineBuild.mockReset()
  await setLocale('zh-CN', { persist: false })
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('pipeline run preview selection', () => {
  it('selects every task by default while retaining the server prediction and sends an empty skip list', async () => {
    vi.useFakeTimers()
    previewPipelineBuild.mockResolvedValue({
      data: { stages: [{ key: 'deploy', action: 'SKIP', reason: 'when 不满足' }] }
    })
    openPreview({ isRemote: true })
    await vi.runOnlyPendingTimersAsync()

    const checkboxes = wrapper.findAll('input[type="checkbox"]')
    expect(checkboxes).toHaveLength(6)
    for (const checkbox of checkboxes) {
      expect(checkbox.element.checked).toBe(true)
      expect(checkbox.element.disabled).toBe(false)
    }
    expect(wrapper.text()).toContain('when 不满足')
    expect(wrapper.text()).toContain('将跳过 3')
    expect(previewPipelineBuild).toHaveBeenCalledWith('pipeline', { params: {}, skip: [] })

    await button('执行构建').trigger('click')
    await flushPromises()

    expect(wrapper.emitted('launch')).toEqual([[expect.objectContaining({ skipPaths: [] })]])
  })

  it('uses the latest selection when launching while an earlier preview is still pending', async () => {
    vi.useFakeTimers()
    const earlier = Promise.withResolvers()
    const latest = Promise.withResolvers()
    previewPipelineBuild.mockReturnValueOnce(earlier.promise).mockReturnValueOnce(latest.promise)
    openPreview({ isRemote: true })
    await vi.runOnlyPendingTimersAsync()

    const skipPaths = ['deploy/web/check']
    await wrapper.get('.bk-task-card input[type="checkbox"]').setValue(false)
    await button('执行构建').trigger('click')
    await vi.runOnlyPendingTimersAsync()

    expect(previewPipelineBuild.mock.calls).toEqual([
      ['pipeline', { params: {}, skip: [] }],
      ['pipeline', { params: {}, skip: skipPaths }]
    ])
    expect(wrapper.emitted('launch')).toBeUndefined()

    latest.resolve({ data: { stages: [{ key: 'deploy', action: 'SKIP', reason: 'when 不满足' }] } })
    await flushPromises()
    expect(wrapper.emitted('launch')).toEqual([[expect.objectContaining({ skipPaths })]])
    expect(wrapper.text()).toContain('将跳过 3')

    earlier.resolve({ data: { stages: [{ key: 'deploy', action: 'CONDITIONAL' }] } })
    await flushPromises()
    expect(wrapper.text()).toContain('将跳过 3')
    expect(wrapper.text()).toContain('when 不满足')
  })

  it('updates stage and job checkboxes as individual tasks are deselected and restored', async () => {
    openPreview()
    const stage = wrapper.get('.bk-stage-head input[type="checkbox"]')
    const [web, database] = wrapper.findAll('.bk-job-head input[type="checkbox"]')
    const [check, update, migrate] = wrapper.findAll('.bk-task-card input[type="checkbox"]')

    await check.setValue(false)
    expect(web.element.indeterminate).toBe(true)
    expect(stage.element.indeterminate).toBe(true)
    expect(database.element.checked).toBe(true)

    await update.setValue(false)
    expect(web.element.checked).toBe(false)
    expect(web.element.indeterminate).toBe(false)
    expect(stage.element.indeterminate).toBe(true)

    await migrate.setValue(false)
    expect(stage.element.checked).toBe(false)
    expect(stage.element.indeterminate).toBe(false)
    expect(database.element.checked).toBe(false)
    expect(database.element.indeterminate).toBe(false)

    await check.setValue(true)
    expect(web.element.indeterminate).toBe(true)
    expect(stage.element.indeterminate).toBe(true)
    expect(database.element.checked).toBe(false)

    await button('全选').trigger('click')
    for (const checkbox of [stage, web, database, check, update, migrate]) {
      expect(checkbox.element.checked).toBe(true)
      expect(checkbox.element.indeterminate).toBe(false)
    }

    await web.setValue(false)
    expect(check.element.checked).toBe(false)
    expect(update.element.checked).toBe(false)
    expect(migrate.element.checked).toBe(true)
    await check.setValue(true)
    await button('执行构建').trigger('click')

    expect(wrapper.emitted('launch')).toEqual([
      [
        expect.objectContaining({
          skipPaths: ['deploy/web/update'],
          skippedStepIds: ['update']
        })
      ]
    ])
  })

  it('keeps fixed tasks selected when their parent stage is deselected', async () => {
    openPreview({ fixedDatabaseTask: true })
    const stage = wrapper.get('.bk-stage-head input[type="checkbox"]')
    const [web, database] = wrapper.findAll('.bk-job-head input[type="checkbox"]')
    const [check, update, migrate] = wrapper.findAll('.bk-task-card input[type="checkbox"]')

    expect(database.element.disabled).toBe(true)
    expect(migrate.element.disabled).toBe(true)
    await stage.setValue(false)

    expect(stage.element.indeterminate).toBe(true)
    for (const checkbox of [web, check, update]) expect(checkbox.element.checked).toBe(false)
    for (const checkbox of [database, migrate]) expect(checkbox.element.checked).toBe(true)

    await button('执行构建').trigger('click')
    expect(wrapper.emitted('launch')).toEqual([
      [expect.objectContaining({ skipPaths: ['deploy/web'] })]
    ])
  })

  it('hides host and file parameters while using their saved defaults for remote runs', async () => {
    vi.useFakeTimers()
    previewPipelineBuild.mockResolvedValue({ data: { stages: [] } })
    const variables = [
      { key: 'targets', label: '目标主机', type: 'hosts', defaultValue: 'host-1', isParam: true, required: true },
      { key: 'pkg', label: '安装包', type: 'file', defaultValue: 'file-999', isParam: true, required: true },
      { key: 'fallback', label: '备用主机', type: 'hosts', defaultValue: 'host-2', isParam: false },
      { key: 'comment', label: '说明', type: 'string', defaultValue: 'initial', isParam: true },
      { key: 'env', label: '固定环境', type: 'string', defaultValue: 'prod', isParam: false },
      { key: 'token', label: '固定密钥', type: 'string', defaultValue: 'secret-val', isParam: false, secret: true }
    ]
    openPreview({ isRemote: true, variables })

    expect(wrapper.find('.mock-acm-device-selector').exists()).toBe(false)
    expect(wrapper.find('input[type="file"]').exists()).toBe(false)
    await wrapper.get('.bk-preview-vars-row input').setValue('deploy')
    const toggleBtn = wrapper.get('.bk-readonly-vars-toggle')
    expect(toggleBtn.text()).toContain('2')
    await toggleBtn.trigger('click')
    expect(wrapper.text()).not.toContain('备用主机')
    expect(wrapper.text()).toContain('固定环境')
    expect(wrapper.text()).toContain('prod')
    expect(wrapper.text()).toContain('******')
    expect(wrapper.text()).not.toContain('secret-val')

    await button('执行构建').trigger('click')
    await flushPromises()
    const params = { targets: 'host-1', pkg: 'file-999', comment: 'deploy' }
    expect(previewPipelineBuild).toHaveBeenCalledWith('pipeline', { params, skip: [] })
    const [payload] = wrapper.emitted('launch')[0]
    expect(payload.customParams).toEqual(params)
  })

  it('explains why a hidden required variable without a saved value prevents launch', async () => {
    const warning = vi.spyOn(ElMessage, 'warning').mockImplementation(() => {})
    openPreview({
      isRemote: true,
      variables: [{ key: 'pkg', label: '安装包', type: 'file', required: true, isParam: true }]
    })

    expect(wrapper.find('.bk-preview-vars-row').exists()).toBe(false)
    await button('执行构建').trigger('click')
    expect(warning).toHaveBeenCalledWith(t('pipeline.validation.hiddenVariableRequired', { name: '安装包' }))
    expect(previewPipelineBuild).not.toHaveBeenCalled()
    expect(wrapper.emitted('launch')).toBeUndefined()
  })
})
