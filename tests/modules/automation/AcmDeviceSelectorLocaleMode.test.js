import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { setLocale, t } from '@/core/i18n'
import Selector from '@/modules/automation/components/job/schedule/components/AcmDeviceSelector.vue'
import Dialog from '@/modules/automation/components/job/schedule/components/AcmDeviceSelectorDialog.vue'
import TagSelector from '@/modules/automation/components/job/schedule/components/acm/TagSelector.vue'

const api = vi.hoisted(() => ({
  types: vi.fn().mockResolvedValue({ data: { linux: { title: 'Linux' } } }),
  tags: vi.fn().mockResolvedValue({ data: [{ name: '集群_HTTP业务', hostCount: 2 }, { name: '集群_手机银行', hostCount: 2 }] })
}))
vi.mock('@/modules/automation/api/jao', () => ({
  getAcmCiTypes: api.types,
  getAcmCiTypesAuto: api.types,
  queryAcmTags: api.tags
}))
const Slot = { template: '<div><slot /><slot name="footer" /></div>' }
let wrapper
afterEach(async () => {
  wrapper?.unmount()
  await setLocale('zh-CN', { persist: false })
  vi.clearAllMocks()
})

describe('Device selector options language changes', () => {
  it('preserves the open group tab and selected devices when translated options are replaced', async () => {
    await setLocale('zh-CN', { persist: false })
    const modes = ref('host,group,tag')
    const devices = [{ key: 'raw-host', value: '原始主机', assetType: 'linux' }]
    const Parent = defineComponent({ setup() {
      const options = computed(() => ({ selectMode: modes.value, selector: 'multiple', label: t('inspection.templates.selectHosts') }))
      return () => h(Selector, { modelValue: devices, options: options.value })
    } })
    wrapper = mount(Parent, { global: { stubs: {
      'el-dialog': Slot, 'el-tabs': Slot, 'el-tab-pane': Slot, 'el-scrollbar': Slot, 'el-button': Slot,
      'el-tag': Slot, 'el-tooltip': Slot, 'el-input': true, 'el-select': true, 'el-option': true,
      InstanceSelector: true, GroupSelector: true, TagSelector: true, InputFilter: true, RecentlySelector: true,
      DeviceSelectionSummary: true
    }, directives: { loading() {} } } })
    const selector = wrapper.findComponent(Selector)
    selector.vm.$.setupState.dialogVisible = true
    await flushPromises()
    const dialog = wrapper.findComponent(Dialog)
    const vm = dialog.vm.$.setupState
    vm.currentMode = 'group'
    await flushPromises()
    const calls = api.types.mock.calls.length
    await setLocale('en-US', { persist: false })
    await flushPromises()
    expect(dialog.props('options').label).toBe('Select inspection hosts')
    expect(selector.find('.device-summary').text()).toContain('1 item selected')
    expect(t('selection.selectedCount', { count: 0 })).toBe('0 items selected')
    expect(t('selection.selectedCount', { count: 2 })).toBe('2 items selected')
    expect(vm.currentMode).toBe('group')
    expect(vm.allSelectedHosts[0]).toMatchObject(devices[0])
    expect(api.types).toHaveBeenCalledTimes(calls)
    expect(selector.emitted('update:modelValue')).toBeUndefined()
    modes.value = 'tag,host'
    await flushPromises()
    expect(vm.currentMode).toBe('tag')
    expect(vm.allSelectedHosts[0].key).toBe('raw-host')
  })

  it('defaults activeCiType to options.defaultCiType when no host is selected yet', async () => {
    api.types.mockResolvedValueOnce({
      data: {
        windows: { title: 'Windows主机' },
        linux: { title: 'Linux主机' }
      }
    })
    wrapper = mount(Dialog, {
      props: {
        modelValue: true,
        ciTypes: '[auto]',
        initialSelection: [],
        options: { selectMode: 'host,group,tag', defaultCiType: 'linux' }
      },
      global: {
        stubs: {
          'el-dialog': Slot, 'el-tabs': Slot, 'el-tab-pane': Slot, 'el-scrollbar': Slot, 'el-button': Slot,
          'el-tag': Slot, 'el-tooltip': Slot, 'el-input': true, 'el-select': true, 'el-option': true,
          InstanceSelector: true, GroupSelector: true, TagSelector: true, InputFilter: true, RecentlySelector: true,
          DeviceSelectionSummary: true
        },
        directives: { loading() {} }
      }
    })
    await flushPromises()
    expect(wrapper.vm.$.setupState.activeCiType).toBe('linux')
  })

  it('displays localized [标签] badge instead of raw [tag] for selected tags', async () => {
    await setLocale('zh-CN', { persist: false })
    wrapper = mount(Selector, {
      props: {
        modelValue: [
          { key: '#集群_HTTP业务', value: '集群_HTTP业务', runType: 'tag', assetType: 'linux' },
          { key: '#重加载标签', value: '#重加载标签' }
        ]
      },
      global: {
        stubs: {
          'el-dialog': Slot, 'el-tabs': Slot, 'el-tab-pane': Slot, 'el-scrollbar': Slot, 'el-button': Slot,
          'el-tag': Slot, 'el-tooltip': Slot, 'el-input': true, 'el-select': true, 'el-option': true,
          AcmDeviceSelectorDialog: true
        }
      }
    })
    const text = wrapper.find('.device-chip-list').text()
    expect(text).toContain('集群_HTTP业务')
    expect(text).toContain('[标签]')
    expect(text).not.toContain('[tag]')
    expect(text).toContain('重加载标签')
  })

  it('renders a numeric saved device value as text', () => {
    wrapper = mount(Selector, {
      props: { modelValue: [{ key: 97, value: 97 }] },
      global: { stubs: { 'el-tag': Slot, AcmDeviceSelectorDialog: true } }
    })

    expect(wrapper.get('.device-chip-item').text()).toBe('97')
  })

  it('marks previously selected #-prefixed tags as checked when TagSelector reopens', async () => {
    wrapper = mount(TagSelector, {
      props: {
        ciType: 'linux',
        modelValue: [
          { key: '#集群_手机银行', value: '#集群_手机银行' },
          { key: '#集群_HTTP业务', value: '集群_HTTP业务', runType: 'tag' }
        ]
      },
      global: {
        stubs: {
          'el-check-tag': {
            props: ['checked'],
            emits: ['change'],
            template: '<button :data-checked="String(checked)" @click="$emit(\'change\', !checked)"><slot /></button>'
          }
        }
      }
    })
    await flushPromises()
    const buttons = wrapper.findAll('button')
    expect(buttons).toHaveLength(2)
    expect(buttons[0].attributes('data-checked')).toBe('true')
    expect(buttons[1].attributes('data-checked')).toBe('true')

    await buttons[1].trigger('click')
    expect(wrapper.emitted('update:modelValue')[0][0]).toEqual([
      { key: '#集群_HTTP业务', value: '集群_HTTP业务', runType: 'tag' }
    ])
  })

  it('selects and removes tags independently when their names differ only by a trailing space', async () => {
    api.tags.mockResolvedValueOnce({ data: [{ name: 'Ops' }, { name: 'Ops ' }] })
    const savedTag = { key: '#Ops ', value: 'Ops', runType: 'tag', assetType: 'linux' }
    wrapper = mount(Dialog, {
      props: {
        modelValue: true,
        closeOnConfirm: false,
        initialSelection: [savedTag],
        options: { selectMode: 'host,tag' }
      },
      global: {
        stubs: {
          'el-dialog': Slot,
          'el-tabs': Slot,
          'el-tab-pane': Slot,
          'el-card': Slot,
          'el-tag': Slot,
          'el-button': { template: '<button><slot /></button>' },
          'el-check-tag': {
            props: ['checked'],
            emits: ['change'],
            template: '<button :aria-pressed="checked" @click="$emit(\'change\', !checked)"><slot /></button>'
          },
          InstanceSelector: true,
          DeviceSelectionSummary: true
        },
        directives: { loading() {} }
      }
    })
    await flushPromises()

    const [plainTag, trailingSpaceTag] = wrapper.getComponent(TagSelector).findAll('button')
    const confirm = wrapper.findAll('button').find(button => button.text() === t('selection.confirm'))
    expect(plainTag.attributes('aria-pressed')).toBe('false')
    expect(trailingSpaceTag.attributes('aria-pressed')).toBe('true')

    await plainTag.trigger('click')
    await confirm.trigger('click')
    expect(wrapper.emitted('confirm').at(-1)[0].map(tag => tag.key)).toEqual(['#Ops ', '#Ops'])

    await trailingSpaceTag.trigger('click')
    await confirm.trigger('click')
    expect(wrapper.emitted('confirm').at(-1)[0].map(tag => tag.key)).toEqual(['#Ops'])
  })
})
