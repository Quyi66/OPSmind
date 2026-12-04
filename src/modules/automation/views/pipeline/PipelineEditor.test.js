import { mount } from '@vue/test-utils'
import { computed } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'
import { t } from '@/core/i18n'
import PipelineEditor from './PipelineEditor.vue'
import { fromApiModel, toApiModel } from './pipelineApiAdapter.js'
import { validateConfig } from './pipelineModel.js'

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

afterEach(() => wrapper?.unmount())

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
  wrapper = mount(PipelineEditor, {
    props: { pipeline: { id: 'pipeline', versions: [{ number: 1, config }] } },
    global: {
      stubs: {
        Teleport: true,
        PipelineCanvas: true,
        PipelineConfigDrawer: true,
        PipelineAtomMarketDrawer: true,
        PipelineCronDrawer: true,
        'el-button': { template: '<button><slot /></button>' },
        'el-checkbox': true,
        'el-dialog': {
          props: ['modelValue'],
          template: '<div v-if="modelValue"><slot /><slot name="footer" /></div>'
        },
        'el-dropdown': true,
        'el-input': {
          props: ['modelValue'],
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
        'el-table-column': TableColumn
      }
    }
  })
}

function button(text) {
  return wrapper.findAll('button').find(candidate => candidate.text() === text)
}

async function saveVariable() {
  await button(t('pipelineEditor.done')).trigger('click')
  await button(t('pipelineEditor.save')).trigger('click')
  return toApiModel(wrapper.emitted('save')[0][0]).variables[0]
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
