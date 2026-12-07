import { flushPromises, mount } from '@vue/test-utils'
import { ElMessage } from 'element-plus'
import { computed, nextTick } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'
import { t } from '@/core/i18n'
import { businessApi } from '@/modules/asset/api'
import { fetchPipelineComponentDetail } from '@/modules/automation/api/pipeline'
import PipelineCanvas from './PipelineCanvas.vue'
import PipelineConfigDrawer from './PipelineConfigDrawer.vue'
import PipelineEditor from './PipelineEditor.vue'
import { fromApiComponent, fromApiModel, toApiModel } from './pipelineApiAdapter.js'
import { ATOM_MAP } from './pipelineConstants.js'
import { validateConfig } from './pipelineModel.js'

vi.mock('@/modules/automation/api/pipeline', async importOriginal => ({
  ...(await importOriginal()),
  fetchPipelineComponentDetail: vi.fn()
}))

vi.mock('@/modules/automation/components/job/schedule/components/AcmDeviceSelector.vue', () => ({
  default: {
    props: ['modelValue', 'disabled'],
    emits: ['update:modelValue'],
    template: '<div class="mock-acm-device-selector" />'
  }
}))

const Select = {
  props: ['modelValue'],
  emits: ['update:modelValue', 'change'],
  template: `<select :value="modelValue" @change="$emit('update:modelValue', $event.target.value); $emit('change', $event.target.value)">
    <slot />
  </select>`
}

const Table = {
  props: ['data'],
  provide() {
    return { tableRows: computed(() => this.data) }
  },
  template: '<div><slot /></div>'
}

const TableColumn = {
  inject: ['tableRows'],
  template: '<div><slot v-for="(row, index) in tableRows" :row="row" :$index="index" /></div>'
}

let wrapper

afterEach(() => {
  wrapper?.unmount()
  vi.restoreAllMocks()
})

function mountEditor(variable, precedingVariables = []) {
  const config = fromApiModel({
    variables: [...precedingVariables, { key: 'flag', label: 'Flag', type: 'string', ...variable }],
    stages: [
      {
        key: 'stage',
        name: 'Stage',
        jobs: [
          {
            key: 'job',
            name: 'Job',
            tasks: [{ key: 'wait', name: 'Wait', plugin: 'wait', delaySeconds: 60 }]
          }
        ]
      }
    ]
  })
  mountEditorWithConfig(config)
}

function mountEditorWithConfig(config, { customPlugins = [], stubAtomMarket = true } = {}) {
  wrapper = mount(PipelineEditor, {
    props: { pipeline: { id: 'pipeline', versions: [{ number: 1, config }] }, customPlugins },
    global: {
      stubs: {
        Teleport: true,
        PipelineCanvas: true,
        PipelineConfigDrawer: true,
        PipelineAtomMarketDrawer: stubAtomMarket,
        PipelineCronDrawer: true,
        'el-alert': { props: ['title'], template: '<div role="alert">{{ title }}</div>' },
        'el-button': { template: '<button><slot /></button>' },
        'el-checkbox': true,
        'el-dialog': {
          props: ['modelValue'],
          template: '<div v-if="modelValue"><slot /><slot name="footer" /></div>'
        },
        'el-dropdown': true,
        'el-dropdown-item': true,
        'el-dropdown-menu': true,
        'el-empty': true,
        'el-input': {
          props: ['modelValue', 'size'],
          emits: ['update:modelValue'],
          template:
            '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />'
        },
        'el-option': {
          props: ['value', 'label'],
          template: '<option :value="value">{{ label }}</option>'
        },
        'el-select': Select,
        'el-switch': true,
        'el-table': Table,
        'el-table-column': TableColumn,
        'el-tag': true
      }
    }
  })
}

function button(text) {
  return wrapper.findAll('button').find(candidate => candidate.text() === text)
}

it('blocks saving or running unsupported literal business restarts while accepting variable refs', async () => {
  const listBusinesses = vi.spyOn(businessApi, 'listBusinesses').mockResolvedValue([
    { business: 'Payments', restart: { type: 'none' } }
  ])
  const config = fromApiModel({
    variables: [{ key: 'do_restart', type: 'boolean', value: false }],
    stages: [{ name: 'Health', jobs: [{ name: 'Probe', hosts: ['host-1'], tasks: [{
      name: 'Payments check',
      plugin: 'service-probe',
      inputs: { business: 'payments', restart: true }
    }] }] }]
  })
  mountEditorWithConfig(config)

  const task = wrapper.vm.$.setupState.draft.stages[0].jobs[0].tasks[0]
  task.name = 'Updated payments check'
  await nextTick()
  await button(t('pipelineEditor.save')).trigger('click')
  await flushPromises()
  expect(wrapper.emitted('save')).toBeUndefined()
  expect(wrapper.text()).toContain(t('pipelineEditor.probeBusinessRestartUnavailable', { business: 'payments' }))

  await button(t('pipelineEditor.saveAndRun')).trigger('click')
  await flushPromises()
  expect(wrapper.emitted('try-trigger')).toBeUndefined()
  expect(listBusinesses).toHaveBeenCalledTimes(2)

  task.params.restart = '${do_restart}'
  await button(t('pipelineEditor.save')).trigger('click')
  expect(toApiModel(wrapper.emitted('save')[0][0]).stages[0].jobs[0].tasks[0].inputs).toEqual({
    business: 'payments',
    restart: '${do_restart}'
  })
  expect(listBusinesses).toHaveBeenCalledTimes(2)
})

async function saveVariable() {
  await button(t('pipelineEditor.done')).trigger('click')
  await button(t('pipelineEditor.save')).trigger('click')
  return toApiModel(wrapper.emitted('save')[0][0]).variables[0]
}

function mountOrchestrationEditor(customPlugins = []) {
  const config = fromApiModel({
    stages: [
      {
        key: 'source',
        name: 'Source stage',
        jobs: [
          {
            key: 'job-a',
            name: 'Job A',
            tasks: [{ key: 'initial', name: 'Step A', plugin: 'wait' }]
          },
          {
            key: 'job-b',
            name: 'Job B',
            tasks: [{ key: 'initial', name: 'Step B', plugin: 'wait' }]
          }
        ]
      },
      {
        key: 'destination',
        name: 'Destination stage',
        jobs: [
          {
            key: 'job-c',
            name: 'Job C',
            tasks: [{ key: 'initial', name: 'Step C', plugin: 'wait' }]
          }
        ]
      }
    ]
  })
  mountEditorWithConfig(config, { customPlugins, stubAtomMarket: false })
  const [source, destination] = config.stages
  const [jobA, jobB] = source.jobs
  return { source, destination, jobA, jobB }
}

function canvasJob(stageId, jobId) {
  const { stages } = wrapper.getComponent(PipelineCanvas).props('config')
  return stages.find(stage => stage.id === stageId).jobs.find(job => job.id === jobId)
}

async function emitCanvas(event, payload) {
  wrapper.getComponent(PipelineCanvas).vm.$emit(event, payload)
  await flushPromises()
}

async function selectPlugin(name) {
  const card = wrapper
    .get('.bk-atom-inline-panel')
    .findAll('.bk-atom-item')
    .find(item => item.get('strong').text() === name)
  expect(card).toBeDefined()
  await card
    .findAll('button')
    .find(item => item.text() === t('pipelineEditor.usePlugin'))
    .trigger('click')
  await flushPromises()
}

it.each([
  { temporaryType: 'select', value: 'keep this default', secret: false },
  { temporaryType: 'boolean', value: '******', secret: true }
])(
  'preserves an existing default after a round trip through $temporaryType',
  async ({ temporaryType, ...variable }) => {
    mountEditor(variable)
    await button(t('pipelineEditor.variablesWithCount', { count: 1 })).trigger('click')
    await wrapper.get('select').setValue(temporaryType)
    await wrapper.get('select').setValue('string')
    await wrapper
      .get(`input[placeholder="${t('pipelineEditor.displayNamePlaceholder')}"]`)
      .setValue('Renamed')

    expect(await saveVariable()).toMatchObject({
      type: 'string',
      label: 'Renamed',
      value: variable.value
    })
  }
)

it('keeps a compatible default when the final type changes', async () => {
  mountEditor({ value: ' TRUE ' })
  await button(t('pipelineEditor.variablesWithCount', { count: 1 })).trigger('click')
  await wrapper.get('select').setValue('select')
  await wrapper.get('select').setValue('boolean')

  expect(await saveVariable()).toMatchObject({ type: 'boolean', value: true })
})

it('omits built-in variables and blocks saving invalid variables', async () => {
  mountEditor({ key: '1invalid' })
  await button(t('pipelineEditor.variablesWithCount', { count: 1 })).trigger('click')

  expect(wrapper.text()).not.toContain('${PIPELINE_ID}')
  expect(wrapper.text()).not.toContain('${BUILD_NO}')
  expect(wrapper.get('.bk-vars-validation-banner').text()).toContain('1invalid')

  await button(t('pipelineEditor.done')).trigger('click')
  await button(t('pipelineEditor.save')).trigger('click')
  expect(wrapper.emitted('save')).toBeUndefined()

  const duplicateConfig = fromApiModel({
    variables: [
      { key: 'env', label: 'Env', type: 'select', options: [], value: '' },
      { key: 'env', label: 'Env 2', type: 'string', value: '' }
    ],
    stages: [
      {
        key: 'stage',
        name: 'Stage',
        jobs: [{ key: 'job', name: 'Job', tasks: [{ key: 'wait', name: 'Wait', plugin: 'wait', delaySeconds: 10 }] }]
      }
    ]
  })
  expect(validateConfig(duplicateConfig)).toContain('env')
})

it('hides host and file types while preserving saved values when a visible row is deleted', async () => {
  const hiddenVariables = [
    { key: 'targets', type: 'hosts', value: 'host-1,host-2' },
    { key: 'pkg', type: 'file', value: 'file-default-123' }
  ]
  mountEditor({}, hiddenVariables)
  await button(t('pipelineEditor.variablesWithCount', { count: 1 })).trigger('click')

  expect(wrapper.findAll('option').map(option => option.element.value)).toEqual([
    'string', 'text', 'select', 'boolean'
  ])
  expect(wrapper.find('.mock-acm-device-selector').exists()).toBe(false)
  expect(wrapper.find('input[type="file"]').exists()).toBe(false)
  await button(t('pipelineEditor.delete')).trigger('click')
  expect(button(t('pipelineEditor.variablesWithCount', { count: 0 }))).toBeDefined()

  await button(t('pipelineEditor.done')).trigger('click')
  await button(t('pipelineEditor.save')).trigger('click')
  expect(toApiModel(wrapper.emitted('save')[0][0]).variables).toMatchObject(hiddenVariables)
})

it('replaces the original step after dropping a plugin into another job in drag mode', async () => {
  const success = vi.spyOn(ElMessage, 'success').mockImplementation(() => {})
  const { source, jobA, jobB } = mountOrchestrationEditor()
  const bundle = ATOM_MAP['patch-upgrade-bundle']
  await emitCanvas('select-task', { stageId: source.id, jobId: jobA.id, taskId: jobA.tasks[0].id })
  const drawer = wrapper.getComponent(PipelineConfigDrawer)
  drawer.vm.$emit('reselect-atom', drawer.props('task'))
  await flushPromises()
  expect(wrapper.find('.bk-atom-inline-panel').exists()).toBe(true)

  await emitCanvas('drop-atom', {
    atom: ATOM_MAP['wait-window'],
    stageId: source.id,
    jobId: jobB.id
  })
  expect(canvasJob(source.id, jobB.id).tasks).toHaveLength(2)
  await selectPlugin(bundle.name)

  const tasks = canvasJob(source.id, jobA.id).tasks
  expect(tasks.map(task => task.atomCode)).toEqual(['patch-upgrade-bundle'])
  expect(tasks[0].id).not.toBe(jobA.tasks[0].id)
  const replacementDrawer = wrapper.getComponent(PipelineConfigDrawer)
  expect(replacementDrawer.props('visible')).toBe(true)
  expect(replacementDrawer.props('job').id).toBe(jobA.id)
  expect(replacementDrawer.props('task').id).toBe(tasks[0].id)
  expect(success).toHaveBeenCalledWith(
    t('pipelineEditor.replacedComponent', {
      name: bundle.name,
      preview: bundle.bundlePreview
    })
  )
})

it('adds the selected step to a job moved to a different stage while its picker is open', async () => {
  const { source, destination, jobA } = mountOrchestrationEditor()
  await emitCanvas('add-task', { stageId: source.id, jobId: jobA.id })
  await emitCanvas('drop-node', {
    kind: 'job',
    fromStageId: source.id,
    fromJobId: jobA.id,
    toStageId: destination.id
  })
  expect(canvasJob(source.id, jobA.id)).toBeUndefined()

  await selectPlugin(t('pipeline.atom.command'))

  const tasks = canvasJob(destination.id, jobA.id).tasks
  expect(tasks.map(task => task.atomCode)).toEqual(['wait-window', 'cmd-exec'])
  const drawer = wrapper.getComponent(PipelineConfigDrawer)
  expect(drawer.props('visible')).toBe(true)
  expect(drawer.props('stage').id).toBe(destination.id)
  expect(drawer.props('job').id).toBe(jobA.id)
  expect(drawer.props('task').id).toBe(tasks[1].id)
})

it('applies a delayed remote choice to its original job and keeps the newer picker open', async () => {
  const component = { id: 'remote-step', type: 'task', name: 'Remote waiting step' }
  const detail = Promise.withResolvers()
  vi.mocked(fetchPipelineComponentDetail).mockReturnValueOnce(detail.promise)
  const { source, jobA, jobB } = mountOrchestrationEditor([fromApiComponent(component)])
  await emitCanvas('add-task', { stageId: source.id, jobId: jobA.id })
  await selectPlugin(component.name)
  expect(fetchPipelineComponentDetail).toHaveBeenCalledWith(component.id)

  await emitCanvas('add-task', { stageId: source.id, jobId: jobB.id })
  detail.resolve({
    data: { ...component, content: { key: 'remote-wait', name: component.name, plugin: 'wait' } }
  })
  await flushPromises()

  expect(canvasJob(source.id, jobA.id).tasks.map(task => task.name)).toEqual([
    'Step A',
    component.name
  ])
  expect(canvasJob(source.id, jobB.id).tasks.map(task => task.name)).toEqual(['Step B'])
  expect(wrapper.find('.bk-atom-inline-panel').exists()).toBe(true)

  await selectPlugin(t('pipeline.atom.command'))
  expect(canvasJob(source.id, jobB.id).tasks.map(task => task.atomCode)).toEqual([
    'wait-window',
    'cmd-exec'
  ])
  expect(wrapper.getComponent(PipelineConfigDrawer).props('job').id).toBe(jobB.id)
})
