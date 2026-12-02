import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { getJobDetail } from '@/modules/automation/api/jao'
import CreateJobDialog from '@/modules/automation/components/job/JobListView/CreateJobDialog.vue'
import PipelineConfigDrawer from './PipelineConfigDrawer.vue'

vi.mock('@/modules/automation/api/jao', () => ({ getJobDetail: vi.fn() }))
vi.mock('@/modules/automation/api/pipeline', () => ({ unwrapPipelineData: response => response.data }))
vi.mock('@/modules/automation/components/job/schedule/components/AcmDeviceSelector.vue', () => ({
  default: { template: '<div />' }
}))
vi.mock('@/modules/automation/components/job/JobListView/FileSelectorDialog.vue', () => ({
  default: { template: '<div />' }
}))
vi.mock('@/modules/automation/components/job/JobListView/CreateJobDialog.vue', () => ({
  default: { emits: ['success', 'update:modelValue'], template: '<div />' }
}))

const existingTool = { id: 'existing', name: '巡检' }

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
        'el-input': true,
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

    await wrapper.setProps({ task: { ...task, params: { scriptType: 'playbook' } } })
    expect(wrapper.find('.bk-script-variable-hint').exists()).toBe(false)

    await wrapper.setProps({ task: { ...task, atomCode: 'cmd-exec', params: { command: 'echo OK' } } })
    expect(wrapper.find('.bk-script-variable-hint').exists()).toBe(false)
  } finally {
    wrapper.unmount()
  }
})
