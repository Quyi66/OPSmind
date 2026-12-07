import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { setLocale } from '@/core/i18n'
import { getJobDetail } from '@/modules/automation/api/jao'
import { businessApi } from '@/modules/asset/api'
import CreateJobDialog from '@/modules/automation/components/job/JobListView/CreateJobDialog.vue'
import FileSelectorDialog from '@/modules/automation/components/job/JobListView/FileSelectorDialog.vue'
import AcmDeviceSelector from '@/modules/automation/components/job/schedule/components/AcmDeviceSelector.vue'
import AcmDeviceSelectorDialog from '@/modules/automation/components/job/schedule/components/AcmDeviceSelectorDialog.vue'
import PipelineCanvas from './PipelineCanvas.vue'
import PipelineConfigDrawer from './PipelineConfigDrawer.vue'
import { normalizeConfig } from './pipelineModel.js'
import { formatJobHostsSummary } from './usePipelineHostLabels.js'

vi.mock('@/modules/automation/api/jao', () => ({ getJobDetail: vi.fn() }))
vi.mock('@/modules/automation/api/pipeline', () => ({ unwrapPipelineData: response => response.data }))
vi.mock('@/modules/asset/api', () => ({
  businessApi: {
    listBusinesses: vi.fn().mockResolvedValue([]),
    getBusinessTemplate: vi.fn()
  }
}))
vi.mock('@/modules/automation/components/job/schedule/components/AcmDeviceSelector.vue', () => ({
  default: { props: ['modelValue', 'options'], emits: ['update:modelValue'], template: '<div />' }
}))
vi.mock('@/modules/automation/components/job/schedule/components/AcmDeviceSelectorDialog.vue', () => ({
  default: { emits: ['confirm', 'update:modelValue'], template: '<div />' }
}))
vi.mock('@/modules/automation/components/job/JobListView/FileSelectorDialog.vue', () => ({
  default: { emits: ['confirm', 'update:modelValue'], template: '<div />' }
}))
vi.mock('@/modules/automation/components/job/JobListView/CreateJobDialog.vue', () => ({
  default: { emits: ['success', 'update:modelValue'], template: '<div />' }
}))

const existingTool = { id: 'existing', name: '巡检' }
const Input = {
  props: ['modelValue'],
  emits: ['update:modelValue', 'input', 'clear'],
  methods: {
    handleInput(event) {
      this.$emit('update:modelValue', event.target.value)
      this.$emit('input', event.target.value)
    }
  },
  template: '<input :value="modelValue" @input="handleInput" />'
}

function makeJaoTask(id, toolId = '', jobParams = {}) {
  return reactive({ id, atomCode: 'jao-job', params: { toolId, jobParams }, flowControl: {} })
}

function mountDrawer(task, reloadTools = vi.fn().mockResolvedValue([existingTool])) {
  const Slot = { template: '<div><slot /></div>' }
  return mount(PipelineConfigDrawer, {
    props: {
      visible: true,
      inline: true,
      config: {},
      selectionType: 'task',
      task,
      systemTools: [existingTool],
      reloadTools
    },
    global: {
      stubs: {
        teleport: true,
        'el-alert': { props: ['title'], template: '<div role="alert">{{ title }}</div>' },
        'el-button': { template: '<button><slot /></button>' },
        'el-form': Slot,
        'el-form-item': Slot,
        'el-select': Slot,
        'el-option': true,
        'el-input': Input,
        'el-input-number': true,
        'el-checkbox': true,
        'el-radio': true,
        'el-radio-group': Slot,
        'el-tag': true
      }
    }
  })
}

async function openCreateDialog(wrapper) {
  await wrapper.get('.bk-tool-create-btn').trigger('click')
  await flushPromises()
  return wrapper.getComponent(CreateJobDialog)
}

function clearScriptPath(input) {
  input.vm.$emit('update:modelValue', '')
  input.vm.$emit('clear')
  input.vm.$emit('input', '')
}

beforeEach(() => {
  getJobDetail.mockReset().mockResolvedValue({ data: { params: [] } })
})

it('binds the returned ID and applies late defaults only to the originating task', async () => {
  let resolveCreatedDetail
  const createdDetail = new Promise(resolve => { resolveCreatedDetail = resolve })
  getJobDetail.mockReturnValueOnce(createdDetail)
  let resolveTools
  const reloadTools = vi.fn(() => new Promise(resolve => { resolveTools = resolve }))
  const origin = makeJaoTask('origin')
  const other = makeJaoTask('other', existingTool.id, { kept: 'untouched' })
  other.params.hostsParam = 'otherHosts'
  const wrapper = mountDrawer(origin, reloadTools)

  try {
    const dialog = await openCreateDialog(wrapper)
    dialog.vm.$emit('success', { id: 'created', title: existingTool.name })
    dialog.vm.$emit('update:modelValue', false)
    expect(origin.params.toolId).toBe('created')
    await flushPromises()
    await wrapper.setProps({ task: other })
    await flushPromises()

    resolveTools([existingTool])
    resolveCreatedDetail({ data: {
      params: [{ name: 'newHosts', type: 'host' }, { name: 'label', defaultValue: 'new' }]
    } })
    await flushPromises()

    expect(getJobDetail.mock.calls).toEqual([['created'], [existingTool.id]])
    expect(origin.params).toMatchObject({ toolId: 'created', hostsParam: 'newHosts', jobParams: { label: 'new' } })
    expect(other.params).toMatchObject({ toolId: existingTool.id, hostsParam: 'otherHosts', jobParams: { kept: 'untouched' } })
    expect(other.params.jobParams).toEqual({ kept: 'untouched' })
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  } finally {
    wrapper.unmount()
  }
})

it('leaves the tool unchanged when the create response has no ID', async () => {
  const task = makeJaoTask('origin')
  const wrapper = mountDrawer(task)

  try {
    const dialog = await openCreateDialog(wrapper)
    dialog.vm.$emit('success', { title: existingTool.name })
    await flushPromises()

    expect(task.params.toolId).toBe('')
    expect(getJobDetail).not.toHaveBeenCalled()
    expect(wrapper.get('[role="alert"]').text()).toContain('未获取作业 ID')
  } finally {
    wrapper.unmount()
  }
})

it('shows the Executor requirement only for repository adhoc scripts', async () => {
  const task = {
    id: 'script',
    atomCode: 'gfs-script',
    params: { scriptType: 'adhoc' },
    flowControl: {}
  }
  const wrapper = mountDrawer(task)

  try {
    const hint = wrapper.get('.bk-script-variable-hint')
    expect(hint.get('code').text()).toBe('${key}')
    expect(hint.text()).toContain('旧版 Executor 会直接执行原始脚本正文')

    await setLocale('en-US', { persist: false })
    await flushPromises()
    expect(hint.text()).toContain('Older executors run the original script.')
    expect(hint.get('code').text()).toBe('${key}')

    await wrapper.setProps({ task: { ...task, params: { scriptType: 'playbook' } } })
    expect(wrapper.find('.bk-script-variable-hint').exists()).toBe(false)

    await wrapper.setProps({ task: { ...task, atomCode: 'cmd-exec', params: { command: 'echo OK' } } })
    expect(wrapper.find('.bk-script-variable-hint').exists()).toBe(false)
  } finally {
    wrapper.unmount()
    await setLocale('zh-CN', { persist: false })
  }
})

it('updates the auto-generated title after clearing and selecting extensionless GFS scripts', () => {
  const task = reactive({
    id: 'script',
    atomCode: 'gfs-script',
    name: 'GFS 脚本库执行',
    target: '',
    params: {},
    flowControl: {}
  })
  const wrapper = mountDrawer(task)

  try {
    const selector = wrapper.getComponent(FileSelectorDialog)
    selector.vm.$emit('confirm', [{ name: 'update-package', path: 'ops/update-package' }])
    expect(task.name).toBe('update-package')

    clearScriptPath(wrapper.getComponent('input[placeholder*="选择脚本"]'))
    expect(task).toMatchObject({
      name: 'GFS 脚本库执行',
      target: '',
      params: { scriptPath: '', location: '' }
    })

    selector.vm.$emit('confirm', [{ name: 'bc', path: 'bc' }])
    expect(task).toMatchObject({
      name: 'bc',
      target: 'bc',
      params: { scriptPath: 'bc', location: 'bc' }
    })
  } finally {
    wrapper.unmount()
  }
})

it('preserves a custom GFS step title when entering or clearing a script path', async () => {
  const task = reactive({
    id: 'script',
    atomCode: 'gfs-script',
    name: '升级 v1.2',
    target: 'ops/old-script',
    params: { scriptPath: 'ops/old-script', location: 'ops/old-script' },
    flowControl: {}
  })
  const wrapper = mountDrawer(task)

  try {
    const input = wrapper.getComponent('input[placeholder*="选择脚本"]')
    await input.get('input').setValue('  ops/check hosts.yml  ')
    expect(task).toMatchObject({
      name: '升级 v1.2',
      target: 'ops/check hosts.yml',
      params: {
        scriptPath: 'ops/check hosts.yml',
        location: 'ops/check hosts.yml',
        scriptType: 'playbook'
      }
    })

    clearScriptPath(input)
    expect(task).toMatchObject({
      name: '升级 v1.2',
      target: '',
      params: { scriptPath: '', location: '' }
    })
  } finally {
    wrapper.unmount()
  }
})

it('shows the selected GFS script on the edit canvas when a saved step has a different title', () => {
  const task = {
    atomCode: 'gfs-script',
    name: 'update-package',
    target: 'bc',
    params: { scriptPath: 'bc' }
  }
  const config = normalizeConfig({
    stages: [{ name: '部署', jobs: [{ name: '发布', tasks: [task] }] }]
  })
  const wrapper = mount(PipelineCanvas, { props: { config, showTriggerStage: false } })

  try {
    const card = wrapper.get('.bk-task-card')
    expect(card.get('strong').text()).toBe('update-package')
    expect(card.get('.bk-task-script-path').text()).toBe('脚本：bc')
  } finally {
    wrapper.unmount()
  }
})

it('renders service-probe and patch-upgrade-bundle forms aligned with backend inputs', async () => {
  const probeTask = reactive({
    id: 'probe',
    atomCode: 'service-probe',
    name: '业务健康探活',
    target: '',
    params: { probeType: 'http', target: '', port: 443, expectStatus: '', timeout: 10, retries: 2 },
    flowControl: {}
  })
  const job = reactive({ id: 'job-1', name: '应用组', hosts: [], tasks: [probeTask] })
  const Slot = { template: '<div><slot /></div>' }
  const InputWithAppend = {
    inheritAttrs: false,
    props: ['modelValue'],
    emits: ['update:modelValue', 'input', 'clear'],
    template: '<div><input v-bind="$attrs" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" /><slot name="append" /></div>'
  }
  const InputNumber = {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<input type="number" :value="modelValue" @input="$emit(\'update:modelValue\', Number($event.target.value))" />'
  }
  const wrapper = mount(PipelineConfigDrawer, {
    props: {
      visible: true,
      inline: true,
      config: {},
      selectionType: 'task',
      job,
      task: probeTask,
      systemTools: []
    },
    global: {
      stubs: {
        'el-alert': { props: ['title'], template: '<div role="alert">{{ title }}</div>' },
        'el-button': { template: '<button><slot /></button>' },
        'el-form': Slot,
        'el-form-item': { props: ['label'], template: '<div><label><slot name="label">{{ label }}</slot></label><slot /></div>' },
        'el-select': Slot,
        'el-option': true,
        'el-input': InputWithAppend,
        'el-input-number': InputNumber,
        'el-checkbox': true,
        'el-radio': { props: ['value'], template: '<label><slot /></label>' },
        'el-radio-group': Slot,
        'el-tag': true
      }
    }
  })

  try {
    expect(wrapper.text()).toContain('期望状态码')
    const expectStatusTipBtn = wrapper.get('.bk-label-tip-btn')
    const visibleTip = () => {
      const tooltip = document.body.querySelector('[role="tooltip"]')
      return tooltip?.style.display === 'none' ? null : tooltip
    }
    expect(visibleTip()).toBeNull()
    await expectStatusTipBtn.trigger('mouseenter')
    expect(visibleTip()?.textContent).toContain('200,204')
    await expectStatusTipBtn.trigger('mouseleave')
    await vi.waitFor(() => expect(visibleTip()).toBeNull())
    await expectStatusTipBtn.trigger('click')
    await expectStatusTipBtn.trigger('mouseleave')
    expect(visibleTip()?.textContent).toContain('200,204')
    await expectStatusTipBtn.trigger('click')
    await vi.waitFor(() => expect(visibleTip()).toBeNull())
    expect(wrapper.text()).toContain('重试次数')
    expect(wrapper.text()).toContain('重试间隔（秒）')
    expect(wrapper.text()).toContain('总等待约 重试次数 × 间隔，接在重启后面时要覆盖业务启动时间')
    expect(wrapper.text()).toContain('仅作下发锚点')

    await wrapper.get('input[data-field="probe-timeout"]').setValue('30')
    expect(probeTask.params.timeout).toBe(30)
    await wrapper.get('input[data-field="probe-timeout"]').setValue('${timeout}')
    expect(probeTask.params.timeout).toBe('${timeout}')
    await wrapper.get('input[data-field="probe-interval"]').setValue('30')
    expect(probeTask.params.interval).toBe(30)

    await expectStatusTipBtn.trigger('click')
    probeTask.params.probeType = 'tcp'
    await flushPromises()
    expect(wrapper.text()).toContain('TCP 端口')
    expect(wrapper.text()).not.toContain('期望状态码')
    expect(visibleTip()).toBeNull()

    await wrapper.get('input[data-field="probe-port"]').setValue('8080')
    expect(probeTask.params.port).toBe(8080)
    await wrapper.get('input[data-field="probe-port"]').setValue('${tcp_port}')
    expect(probeTask.params.port).toBe('${tcp_port}')

    probeTask.params.probeType = 'host'
    await flushPromises()
    expect(wrapper.text()).toContain('22 端口')

    await wrapper.get('.bk-probe-device-btn').trigger('click')
    await flushPromises()
    const deviceDialog = wrapper.getComponent(AcmDeviceSelectorDialog)
    deviceDialog.vm.$emit('confirm', [{ key: 'host-id-1', value: '10.1.40.88', assetType: 'linux' }])
    await flushPromises()
    expect(probeTask.params.target).toBe('10.1.40.88')
    expect(probeTask.target).toBe('10.1.40.88')

    const upgradeTask = reactive({
      id: 'upgrade',
      atomCode: 'patch-upgrade-bundle',
      name: '升级软件包',
      target: 'yum -y update + reboot',
      params: { waitTimeoutSec: 300 },
      flowControl: {}
    })
    await wrapper.setProps({ task: upgradeTask })
    await flushPromises()
    expect(wrapper.text()).toContain('yum -y update')
    expect(wrapper.text()).toContain('不做 yum clean all')
    expect(wrapper.text()).toContain('等待节点重连超时 (秒)')
    expect(wrapper.text()).toContain('timeoutMinutes')
    expect(wrapper.text()).not.toContain('包管理器策略')
    expect(wrapper.text()).not.toContain('仅更新安全补丁')

    await wrapper.get('input[data-field="patch-wait-timeout"]').setValue('600')
    expect(upgradeTask.params.waitTimeoutSec).toBe(600)
    await wrapper.get('input[data-field="patch-wait-timeout"]').setValue('${wait_sec}')
    expect(upgradeTask.params.waitTimeoutSec).toBe('${wait_sec}')
  } finally {
    wrapper.unmount()
  }
})

it('inserts visible pipeline variables and upstream step outputs via the variable picker', async () => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  const firstTask = reactive({
    id: 'task-1',
    apiKey: 'check',
    atomCode: 'cmd-exec',
    name: '预检查',
    params: { command: 'echo ok' },
    flowControl: {}
  })
  const secondTask = reactive({
    id: 'task-2',
    apiKey: 'deploy',
    atomCode: 'cmd-exec',
    name: '部署',
    params: { command: '' },
    flowControl: {}
  })
  const job = reactive({ id: 'job-1', apiKey: 'web', name: '应用组', hosts: ['host-1'], tasks: [firstTask, secondTask] })
  const stage = reactive({ id: 'stage-1', name: '发布阶段', jobs: [job] })
  const config = reactive({
    variables: [
      { key: 'env', label: '环境', type: 'string' },
      { key: 'pkg', label: '安装包', type: 'file' },
      { key: 'targets', label: '目标主机', type: 'hosts' },
      { key: 'region', label: '区域', type: 'string' },
      { key: 'cluster', label: '集群', type: 'string' },
      { key: 'version', label: '版本', type: 'string' },
      { key: 'batch', label: '批次', type: 'string' },
      { key: 'approved', label: '已批准', type: 'boolean' }
    ],
    stages: [stage]
  })
  const Slot = { template: '<div><slot /></div>' }
  const wrapper = mount(PipelineConfigDrawer, {
    attachTo: document.body,
    props: {
      visible: true,
      inline: true,
      config,
      selectionType: 'task',
      stage,
      job,
      task: secondTask,
      systemTools: []
    },
    global: {
      stubs: {
        'el-alert': true,
        'el-button': { template: '<button><slot /></button>' },
        'el-form': Slot,
        'el-form-item': { props: ['label'], template: '<div><label><slot name="label">{{ label }}</slot></label><slot /></div>' },
        'el-select': Slot,
        'el-option': true,
        'el-input': Input,
        'el-input-number': true,
        'el-checkbox': true,
        'el-radio': true,
        'el-radio-group': Slot,
        'el-tag': true
      }
    }
  })

  try {
    const trigger = wrapper.get('.bk-var-picker__btn')
    const body = new DOMWrapper(document.body)
    await trigger.trigger('click')
    await flushPromises()
    const menu = body.get('.bk-var-picker__menu')
    expect(wrapper.find('.bk-var-picker__menu').exists()).toBe(false)
    const menuText = menu.text()
    expect(menuText).toContain('${env}')
    expect(menuText).toContain('${approved}')
    expect(menuText).not.toContain('${pkg}')
    expect(menuText).not.toContain('${pkg.name}')
    expect(menuText).not.toContain('${targets}')
    expect(menuText).not.toContain('${PIPELINE_ID}')
    expect(menuText).toContain('${web.check.KEY}')

    await menu.get('input').setValue('web.check')
    const [outputItem] = menu.findAll('.bk-var-picker__item')
    expect(outputItem.text()).toContain('${web.check.KEY}')
    await outputItem.trigger('click')
    expect(secondTask.params.command).toContain('${web.check.KEY}')
    expect(trigger.attributes('aria-expanded')).toBe('false')

    await trigger.trigger('click')
    await flushPromises()
    const search = body.get('.bk-var-picker__menu input')
    expect(search.element.value).toBe('')
    await search.trigger('keydown', { key: 'Escape' })
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger.element)

    await trigger.trigger('click')
    await body.trigger('click')
    expect(trigger.attributes('aria-expanded')).toBe('false')
  } finally {
    wrapper.unmount()
    vi.unstubAllGlobals()
  }
})

it('switches service-probe to business mode, clears single-target params, and renders read-only preview', async () => {
  businessApi.listBusinesses.mockResolvedValueOnce([
    {
      business: '示例业务',
      tagName: '集群_示例业务',
      assetCount: 2,
      configured: true,
      probe: { type: 'http', port: 8080, path: '/health', expectStatus: '200', timeout: null, retries: 6, interval: null },
      restart: { type: 'service', service: 'tomcat', command: null, rebootTimeout: null, batchSize: 1 }
    }
  ])
  businessApi.getBusinessTemplate.mockResolvedValueOnce({
    business: '示例业务',
    withRestart: true,
    probe: { type: 'http', port: 8080, path: '/health', expectStatus: '200', timeout: 10, retries: 6, interval: 10 },
    restart: { type: 'service', service: 'tomcat', command: null, rebootTimeout: null, batchSize: 1 },
    count: 1,
    hosts: ['IMmtvf'],
    items: [
      { ciId: 'IMmtvf', ip: '192.168.1.144', name: 'web-01', ciType: 'linux', target: 'http://192.168.1.144:8080/health', port: 8080 }
    ],
    skipped: [
      { ciId: 'SKIP01', ip: '192.168.1.145', name: 'web-02', reason: '资产已下线' }
    ]
  })

  const probeTask = reactive({
    id: 'probe-biz',
    atomCode: 'service-probe',
    name: '业务健康探活',
    target: 'https://old.example/health',
    params: { probeType: 'http', target: 'https://old.example/health', port: 443, expectStatus: '200', timeout: 10, retries: 2, interval: 10 },
    flowControl: { timeoutMinutes: 30 }
  })
  const job = reactive({ id: 'job-biz', name: '业务组', hosts: [], tasks: [probeTask] })
  const Slot = { template: '<div><slot /></div>' }
  const SelectStub = {
    props: ['modelValue'],
    emits: ['update:modelValue', 'change'],
    template: '<div><select :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value); $emit(\'change\', $event.target.value)"><slot /></select></div>'
  }
  const OptionStub = {
    props: ['label', 'value'],
    template: '<option :value="value">{{ label }}</option>'
  }
  const SwitchStub = {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<input type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)" />'
  }

  const wrapper = mount(PipelineConfigDrawer, {
    props: {
      visible: true,
      inline: true,
      config: {},
      selectionType: 'task',
      job,
      task: probeTask,
      systemTools: []
    },
    global: {
      stubs: {
        'el-alert': { props: ['title'], template: '<div role="alert">{{ title }}</div>' },
        'el-button': { template: '<button @click="$emit(\'click\')"><slot /></button>' },
        'el-form': Slot,
        'el-form-item': { props: ['label'], template: '<div><label><slot name="label">{{ label }}</slot></label><slot /></div>' },
        'el-select': SelectStub,
        'el-option': OptionStub,
        'el-switch': SwitchStub,
        'el-input': Input,
        'el-radio': { props: ['value'], template: '<label><slot /></label>' },
        'el-radio-group': {
          props: ['modelValue'],
          emits: ['update:modelValue'],
          template: '<div><slot /></div>'
        },
        'el-tag': { template: '<span><slot /></span>' }
      }
    }
  })

  try {
    // 切换到按业务模式，清掉单目标参数
    wrapper.vm.$.setupState.probeScopeValue = 'business'
    await flushPromises()
    expect(probeTask.params.probeType).toBeUndefined()
    expect(probeTask.params.target).toBeUndefined()
    expect(probeTask.params.port).toBeUndefined()
    expect(businessApi.listBusinesses).toHaveBeenCalled()

    // 选中业务并开启重启
    wrapper.vm.$.setupState.probeBusinessValue = '示例业务'
    wrapper.vm.$.setupState.probeBusinessRestartValue = true
    await flushPromises()

    expect(businessApi.getBusinessTemplate).toHaveBeenLastCalledWith({
      business: '示例业务',
      restart: true
    })
    expect(wrapper.text()).toContain('192.168.1.144')
    expect(wrapper.text()).toContain('http://192.168.1.144:8080/health')
    expect(wrapper.text()).toContain('资产已下线')
    expect(wrapper.text()).toContain('探活部分预计最多约 3 分钟')
    expect(wrapper.text()).toContain('预览无法确定重启耗时')
    expect(wrapper.text()).toContain('仅作下发锚点')
    // 预览结果不会写入 task.params
    expect(probeTask.params.items).toBeUndefined()
    expect(probeTask.params.hosts).toBeUndefined()
    expect(probeTask.params).toEqual({
      probeScope: 'business',
      business: '示例业务',
      restart: true
    })
  } finally {
    wrapper.unmount()
  }
})

it('handles business selection, clearing, and sequential probe timeouts', async () => {
  businessApi.listBusinesses.mockResolvedValueOnce([
    {
      business: '仅重启业务',
      tagName: '集群_仅重启业务',
      assetCount: 1,
      configured: true,
      probe: null,
      restart: { type: 'service', service: 'tomcat', command: null, rebootTimeout: null, batchSize: 1 }
    },
    {
      business: '仅探活十台业务',
      tagName: '集群_仅探活十台业务',
      assetCount: 10,
      configured: true,
      probe: { type: 'http', port: 8080, path: '/health', expectStatus: '200', timeout: 60, retries: 0, interval: 10 },
      restart: { type: 'none', service: null, command: null, rebootTimeout: null, batchSize: null }
    }
  ])
  businessApi.getBusinessTemplate
    .mockRejectedValueOnce({
      response: { data: { message: '业务「仅重启业务」没有配置探活参数' } }
    })
    .mockResolvedValueOnce({
      business: '仅探活十台业务',
      withRestart: false,
      probe: { type: 'http', port: 8080, path: '/health', expectStatus: '200', timeout: 60, retries: 0, interval: 10 },
      restart: { type: 'none', service: null, command: null, rebootTimeout: null, batchSize: null },
      count: 10,
      hosts: Array.from({ length: 10 }, (_, i) => `ci-${i}`),
      items: Array.from({ length: 10 }, (_, i) => ({
        ciId: `ci-${i}`,
        ip: `10.0.0.${i + 1}`,
        name: `node-${i + 1}`,
        ciType: 'linux',
        target: `http://10.0.0.${i + 1}:8080/health`,
        port: 8080
      })),
      skipped: []
    })

  const probeTask = reactive({
    id: 'probe-biz-2',
    atomCode: 'service-probe',
    name: '按业务探活',
    target: '',
    params: { probeScope: 'business', business: '', restart: false },
    flowControl: { timeoutMinutes: 5 }
  })
  const job = reactive({ id: 'job-biz-2', name: '业务组', hosts: [], tasks: [probeTask] })
  const Slot = { template: '<div><slot /></div>' }

  const wrapper = mount(PipelineConfigDrawer, {
    props: {
      visible: true,
      inline: true,
      config: {},
      selectionType: 'task',
      job,
      task: probeTask,
      systemTools: []
    },
    global: {
      stubs: {
        'el-alert': { props: ['title'], template: '<div role="alert">{{ title }}</div>' },
        'el-button': { template: '<button><slot /></button>' },
        'el-form': Slot,
        'el-form-item': { props: ['label'], template: '<div><label><slot name="label">{{ label }}</slot></label><slot /></div>' },
        'el-select': Slot,
        'el-option': true,
        'el-input': Input,
        'el-radio': { props: ['value'], template: '<label><slot /></label>' },
        'el-radio-group': Slot,
        'el-switch': {
          props: ['disabled', 'modelValue'],
          emits: ['update:modelValue'],
          template: '<button :disabled="disabled" @click="$emit(\'update:modelValue\', !modelValue)" />'
        },
        'el-tag': { template: '<span><slot /></span>' }
      }
    }
  })

  try {
    await flushPromises()
    const businessSelect = wrapper.getComponent('[data-field="probe-business"]')
    function selectBusiness(value) {
      businessSelect.vm.$emit('update:modelValue', value)
      businessSelect.vm.$emit('change', value)
      return flushPromises()
    }

    // 选中仅配置重启的业务时，不自动把 restart 改成 true，而是通过后端预览 400 提示引导用户主动开启
    await selectBusiness('仅重启业务')
    expect(probeTask.params.restart).toBe(false)
    expect(wrapper.text()).toContain('没有配置探活参数')

    // 切到 10 台资产、单次超时 60s 不重试的仅探活业务，应按逐台 10 分钟估算并提示超出 5 分钟步骤超时
    probeTask.params.restart = true
    await selectBusiness('仅探活十台业务')
    expect(probeTask.params.restart).toBe(false)
    expect(businessApi.getBusinessTemplate).toHaveBeenLastCalledWith({
      business: '仅探活十台业务',
      restart: false
    })
    expect(wrapper.text()).toContain('10 分钟')
    expect(wrapper.text()).toContain('5 分钟')
    const restartSwitch = wrapper.get('[data-field="probe-restart-switch"]')
    expect(restartSwitch.attributes('disabled')).toBeDefined()
    const restartPickerBtn = wrapper.get('[data-field="probe-restart-var-picker"] .bk-var-picker__btn')
    expect(restartPickerBtn.attributes('disabled')).toBeDefined()
    await restartPickerBtn.trigger('click')
    expect(probeTask.params.restart).toBe(false)

    probeTask.params.restart = true
    await flushPromises()
    expect(restartSwitch.attributes('disabled')).toBeUndefined()
    await restartSwitch.trigger('click')
    expect(probeTask.params.restart).toBe(false)

    const previewCalls = businessApi.getBusinessTemplate.mock.calls.length
    await selectBusiness(undefined)
    expect(probeTask.params.business).toBe('')
    expect(businessApi.getBusinessTemplate).toHaveBeenCalledTimes(previewCalls)
  } finally {
    wrapper.unmount()
  }
})

it('resets job environment summary when all selected hosts are removed', async () => {
  const Slot = { template: '<div><slot /></div>' }
  const job = reactive({
    id: 'job-clear-hosts',
    jobId: 'job_w3k',
    name: '执行作业',
    environment: '未指定主机',
    hosts: [],
    tasks: []
  })
  const stage = reactive({ id: 'stage-1', name: '阶段 1', jobs: [job] })
  const wrapper = mount(PipelineConfigDrawer, {
    props: {
      visible: true,
      inline: true,
      config: { stages: [stage], variables: [] },
      selectionType: 'job',
      stage,
      job
    },
    global: {
      stubs: {
        teleport: true,
        'el-button': { template: '<button><slot /></button>' },
        'el-form': Slot,
        'el-form-item': Slot,
        'el-input': Input
      }
    }
  })

  try {
    const selector = wrapper.getComponent(AcmDeviceSelector)
    expect(selector.props('options')).toEqual({
      selectMode: 'host,tag',
      defaultCiType: 'linux'
    })
    selector.vm.$emit('update:modelValue', [{ key: 'host-97', value: '192.168.1.97' }])
    await flushPromises()
    expect(job.hosts).toEqual([{ key: 'host-97', value: '192.168.1.97' }])
    expect(job.environment).toBe('192.168.1.97')
    expect(formatJobHostsSummary(job)).toBe('192.168.1.97')

    selector.vm.$emit('update:modelValue', [])
    await flushPromises()
    expect(job.hosts).toEqual([])
    expect(job.environment).toBe('未指定主机')
    expect(formatJobHostsSummary(job)).toBe('未指定主机')

    for (const name of ['默认主机组', '生产主机组']) {
      selector.vm.$emit('update:modelValue', [{ key: `#${name}`, value: name, runType: 'tag' }])
      await flushPromises()
      expect(job.environment).toBe(name)

      selector.vm.$emit('update:modelValue', [])
      await flushPromises()
      expect(job.hosts).toEqual([])
      expect(job.environment).toBe('未指定主机')
      expect(formatJobHostsSummary(job)).toBe('未指定主机')
    }

    job.hosts = ['#集群_HTTP业务', '#Ops ']
    await flushPromises()
    expect(selector.props('modelValue')).toEqual([
      { key: '#集群_HTTP业务', value: '集群_HTTP业务', runType: 'tag' },
      { key: '#Ops ', value: 'Ops ', runType: 'tag' }
    ])

    expect(formatJobHostsSummary({ environment: '由补丁向导指定目标主机' })).toBe('由补丁向导指定目标主机')
    expect(formatJobHostsSummary({ hosts: [], environment: '无编译环境' }, { localized: false })).toBe('无编译环境')
  } finally {
    wrapper.unmount()
  }
})
