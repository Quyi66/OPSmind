import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import AcmDeviceSelectorDialog from '@/modules/automation/components/job/schedule/components/AcmDeviceSelectorDialog.vue'
import InstanceSelector from '@/modules/automation/components/job/schedule/components/acm/InstanceSelector.vue'
import CronJobParamsSection from '@/modules/automation/components/job/components/CronJobParamsSection.vue'
import {
  __resetHostLabelCacheForTest,
  collectHostIdsFromConfig,
  hostLabelMap,
  resolveHostIds
} from '@/modules/automation/views/pipeline/usePipelineHostLabels'

const jaoMocks = vi.hoisted(() => ({
  getAcmCiTypes: vi.fn(),
  getAcmCiTypesAuto: vi.fn(),
  queryAcmInstances: vi.fn(),
  queryAcmGroups: vi.fn(),
  queryAcmTags: vi.fn()
}))

vi.mock('@/modules/automation/api/jao', () => jaoMocks)
vi.mock('@/core/api', () => ({ useApi: () => ({ get: vi.fn().mockResolvedValue({ data: {} }) }) }))

const Slot = { template: '<div><slot /><slot name="header" /><slot name="footer" /></div>' }

function createTableStub(toggleRowSelection, clearSelection) {
  return defineComponent({
    name: 'ElTable',
    props: { data: { type: Array, default: () => [] } },
    emits: ['selection-change'],
    setup(_, { expose, slots }) {
      expose({ toggleRowSelection, clearSelection })
      return () => h('div', slots.default?.())
    }
  })
}

function createDialogStubs(ElTableStub) {
  return {
    'el-alert': true,
    'el-dialog': Slot,
    'el-card': Slot,
    'el-tabs': Slot,
    'el-tab-pane': Slot,
    'el-popover': Slot,
    'el-button': Slot,
    'el-tag': Slot,
    'el-badge': { props: ['value'], template: '<span class="badge-stub">{{ value }}</span>' },
    'el-select': true,
    'el-option': true,
    'el-input': true,
    'el-tree': true,
    'el-pagination': true,
    'el-table': ElTableStub,
    'el-table-column': true,
    DeviceSelectionSummary: true
  }
}

let wrapper
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  __resetHostLabelCacheForTest()
  vi.clearAllMocks()
})

describe('AcmDeviceSelectorDialog & CronJobParamsSection untyped host ID handling', () => {
  it('syncs untyped initial hosts into activeCiType, checks the matching table row, and enriches IP display', async () => {
    jaoMocks.getAcmCiTypesAuto.mockResolvedValue({
      data: {
        linux: { title: 'Linux服务器' },
        windows: { title: 'Windows服务器' }
      }
    })
    jaoMocks.queryAcmInstances.mockResolvedValue({
      data: {
        total: 2,
        records: [
          { id: 'other1', IP: '192.168.1.97', hostname: 'kylin-arm' },
          { id: 'ALlVjq', IP: '192.168.1.101', hostname: 'localhost' }
        ]
      }
    })
    jaoMocks.queryAcmGroups.mockResolvedValue({ data: [] })
    jaoMocks.queryAcmTags.mockResolvedValue({ data: [] })

    const toggleRowSelection = vi.fn()
    const clearSelection = vi.fn()
    const ElTableStub = createTableStub(toggleRowSelection, clearSelection)

    wrapper = mount(AcmDeviceSelectorDialog, {
      props: {
        modelValue: true,
        ciTypes: '[auto]',
        options: { selectMode: 'host', selector: 'multiple' },
        initialSelection: [{ key: 'ALlVjq', value: 'ALlVjq', assetType: '' }]
      },
      global: {
        stubs: createDialogStubs(ElTableStub),
        directives: { loading() {} }
      }
    })

    await flushPromises()
    await flushPromises()

    const vm = wrapper.vm.$.setupState
    expect(vm.activeCiType).toBe('linux')
    expect(vm.selectedHostsByCiType).toEqual([
      { key: 'ALlVjq', value: '192.168.1.101', assetType: 'linux' }
    ])
    expect(vm.allSelectedHosts).toEqual([
      { key: 'ALlVjq', value: '192.168.1.101', assetType: 'linux' }
    ])
    expect(wrapper.find('.badge-stub').text()).toBe('1')
    expect(wrapper.findComponent(InstanceSelector).exists()).toBe(true)
    expect(toggleRowSelection).toHaveBeenCalledTimes(1)
    expect(toggleRowSelection).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'ALlVjq', IP: '192.168.1.101' }),
      true
    )
  })

  it('does not select another asset sharing the same IP or drop an off-page host sharing an IP', async () => {
    jaoMocks.queryAcmGroups.mockResolvedValue({ data: [] })
    jaoMocks.queryAcmTags.mockResolvedValue({ data: [] })
    jaoMocks.queryAcmInstances.mockResolvedValue({
      data: {
        total: 3,
        records: [
          { id: 'id-A', IP: '10.0.0.1', hostname: 'host-a' },
          { id: 'id-B', IP: '10.0.0.1', hostname: 'host-b' },
          { id: 'id-C', IP: '10.0.0.2', hostname: 'host-c' }
        ]
      }
    })

    const toggleRowSelection = vi.fn()
    const clearSelection = vi.fn()
    const ElTableStub = createTableStub(toggleRowSelection, clearSelection)

    wrapper = mount(InstanceSelector, {
      props: {
        ciType: 'linux',
        modelValue: [
          { key: 'id-A', value: 'id-A', assetType: 'linux' },
          { key: 'id-offpage', value: '10.0.0.1', assetType: 'linux' }
        ]
      },
      global: {
        stubs: {
          'el-popover': Slot,
          'el-button': Slot,
          'el-select': true,
          'el-option': true,
          'el-input': true,
          'el-tree': true,
          'el-pagination': true,
          'el-table': ElTableStub,
          'el-table-column': true
        },
        directives: { loading() {} }
      }
    })

    await flushPromises()
    await flushPromises()

    // Only id-A matches; id-B shares 10.0.0.1 but has a different ID so must NOT be checked
    expect(toggleRowSelection).toHaveBeenCalledTimes(1)
    expect(toggleRowSelection).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'id-A', IP: '10.0.0.1' }),
      true
    )

    // User selects id-C on current page alongside id-A; off-page host sharing 10.0.0.1 must stay preserved
    wrapper.findComponent(ElTableStub).vm.$emit('selection-change', [
      { id: 'id-A', IP: '10.0.0.1' },
      { id: 'id-C', IP: '10.0.0.2' }
    ])
    await flushPromises()

    const emitted = wrapper.emitted('update:modelValue')
    const latest = emitted[emitted.length - 1][0]
    expect(latest.map(item => item.key)).toEqual(['id-offpage', 'id-A', 'id-C'])
  })

  it('keeps untyped Windows host unassigned on initial Linux tab and checks it without duplicates on Windows tab', async () => {
    jaoMocks.getAcmCiTypesAuto.mockResolvedValue({
      data: {
        linux: { title: 'Linux服务器' },
        windows: { title: 'Windows服务器' }
      }
    })
    jaoMocks.queryAcmInstances.mockImplementation(({ ciType }) => {
      if (ciType === 'windows') {
        return Promise.resolve({
          data: { total: 1, records: [{ id: 'win-1', IP: '10.0.0.50', hostname: 'win-srv' }] }
        })
      }
      return Promise.resolve({
        data: { total: 1, records: [{ id: 'lin-1', IP: '10.0.0.10', hostname: 'lin-srv' }] }
      })
    })
    jaoMocks.queryAcmGroups.mockResolvedValue({ data: [] })
    jaoMocks.queryAcmTags.mockResolvedValue({ data: [] })

    const toggleRowSelection = vi.fn()
    const clearSelection = vi.fn()
    const ElTableStub = createTableStub(toggleRowSelection, clearSelection)

    wrapper = mount(AcmDeviceSelectorDialog, {
      props: {
        modelValue: true,
        ciTypes: '[auto]',
        options: { selectMode: 'host', selector: 'multiple' },
        initialSelection: [{ key: 'win-1', value: 'win-1', assetType: '' }]
      },
      global: {
        stubs: createDialogStubs(ElTableStub),
        directives: { loading() {} }
      }
    })

    await flushPromises()
    await flushPromises()

    const vm = wrapper.vm.$.setupState
    expect(vm.activeCiType).toBe('linux')
    // Must remain untyped rather than stamped as linux
    expect(vm.allSelectedHosts).toEqual([{ key: 'win-1', value: 'win-1', assetType: '' }])
    expect(toggleRowSelection).not.toHaveBeenCalled()

    // Switch to windows tab -> win-1 is checked and assigned assetType='windows' with zero duplicates
    vm.activeCiType = 'windows'
    await flushPromises()
    await flushPromises()

    expect(toggleRowSelection).toHaveBeenCalled()
    expect(
      toggleRowSelection.mock.calls.every(
        ([row, selected]) => row.id === 'win-1' && row.IP === '10.0.0.50' && selected === true
      )
    ).toBe(true)
    expect(vm.allSelectedHosts).toEqual([
      { key: 'win-1', value: '10.0.0.50', assetType: 'windows' }
    ])
  })

  it('waits for concurrent in-flight host resolution and updates CronJobParamsSection once cached', async () => {
    let resolveTypes
    const typesDeferred = new Promise(resolve => {
      resolveTypes = resolve
    })
    jaoMocks.getAcmCiTypesAuto.mockReturnValue(typesDeferred)
    jaoMocks.queryAcmInstances.mockResolvedValue({
      data: {
        records: [{ id: 'ALlVjq', IP: '192.168.1.101', hostname: 'localhost' }]
      }
    })

    // Simulate pipeline canvas already resolving ALlVjq in flight
    const canvasResolvePromise = resolveHostIds(['ALlVjq'])

    const params = ref([
      {
        name: 'var_hosts',
        label: '动态主机',
        type: 'host',
        defaultValue: [{ key: 'ALlVjq', value: 'ALlVjq', assetType: '' }]
      }
    ])

    wrapper = mount(CronJobParamsSection, {
      props: {
        params: params.value,
        pipeline: true
      },
      global: {
        stubs: {
          'el-form-item': Slot,
          'el-select': true,
          'el-option': true,
          'el-switch': true,
          'el-input': true,
          AcmDeviceSelector: { props: ['modelValue'], template: '<div class="selector-stub" />' }
        }
      }
    })

    await flushPromises()
    // Still unresolved while canvas request is in flight
    expect(params.value[0].defaultValue[0].value).toBe('ALlVjq')

    // Complete the in-flight canvas request
    resolveTypes({ data: { linux: { title: 'Linux服务器' } } })
    await canvasResolvePromise
    await flushPromises()

    // CronJobParamsSection must receive the resolved IP & assetType
    expect(params.value[0].defaultValue).toEqual([
      { key: 'ALlVjq', value: '192.168.1.101', assetType: 'linux' }
    ])
  })

  it.each([
    ['switching to Windows', ['windows']],
    ['switching to Windows and back to Linux', ['windows', 'linux']]
  ])('ignores the original Linux response after %s', async (_, ciTypes) => {
    let resolveOldRequest
    const oldRequest = new Promise(resolve => {
      resolveOldRequest = resolve
    })
    const initialHost = { key: 'linux-1', value: 'linux-1', assetType: '' }
    jaoMocks.getAcmCiTypesAuto.mockResolvedValue({ data: { linux: {}, windows: {} } })
    jaoMocks.queryAcmGroups.mockResolvedValue({ data: [] })
    jaoMocks.queryAcmTags.mockResolvedValue({ data: [] })
    jaoMocks.queryAcmInstances
      .mockImplementationOnce(() => oldRequest)
      .mockImplementation(async ({ ciType }) => ({
        data: { records: [{ id: `${ciType}-latest`, IP: '10.0.0.2' }] }
      }))

    const toggleRowSelection = vi.fn()
    const ElTableStub = createTableStub(toggleRowSelection, vi.fn())
    wrapper = mount(AcmDeviceSelectorDialog, {
      props: {
        modelValue: true,
        ciTypes: '[auto]',
        options: { selectMode: 'host', selector: 'multiple' },
        initialSelection: [initialHost]
      },
      global: { stubs: createDialogStubs(ElTableStub), directives: { loading() {} } }
    })
    await flushPromises()

    const state = wrapper.vm.$.setupState
    expect(jaoMocks.queryAcmInstances).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ ciType: 'linux' })
    )
    for (const ciType of ciTypes) {
      state.activeCiType = ciType
      await flushPromises()
    }
    resolveOldRequest({ data: { records: [{ id: 'linux-1', IP: '10.0.0.1' }] } })
    await flushPromises()

    expect(wrapper.getComponent(ElTableStub).props('data')).toEqual([
      { id: `${ciTypes.at(-1)}-latest`, IP: '10.0.0.2' }
    ])
    expect(toggleRowSelection).not.toHaveBeenCalled()
    expect(state.allSelectedHosts).toEqual([initialHost])
  })

  it('confirms both group selections when Linux and Windows share the select-all key', async () => {
    jaoMocks.getAcmCiTypesAuto.mockResolvedValue({ data: { linux: {}, windows: {} } })
    jaoMocks.queryAcmGroups.mockResolvedValue({ data: [] })
    wrapper = mount(AcmDeviceSelectorDialog, {
      props: {
        modelValue: true,
        ciTypes: '[auto]',
        options: { selectMode: 'group', selector: 'multiple' }
      },
      global: {
        stubs: {
          ...createDialogStubs(createTableStub(vi.fn(), vi.fn())),
          'el-checkbox': true,
          'el-dropdown': true,
          'el-scrollbar': true,
          'el-tree': { methods: { setCheckedKeys() {} }, template: '<div />' }
        },
        directives: { loading() {} }
      }
    })
    await flushPromises()
    await wrapper.get('.group-selector .tree-header').trigger('click')

    wrapper.vm.$.setupState.activeCiType = 'windows'
    await flushPromises()
    await wrapper.get('.group-selector .tree-header').trigger('click')
    await wrapper.get('.selector-footer [type="primary"]').trigger('click')

    expect(wrapper.emitted('confirm')).toEqual([
      [
        [
          { key: '@@', value: '@@(linux)', runType: 'group', assetType: 'linux' },
          { key: '@@', value: '@@(windows)', runType: 'group', assetType: 'windows' }
        ]
      ]
    ])
  })

  it('ignores a pending select-all response when the asset type changes', async () => {
    let resolveSelectAll
    const selectAllResponse = new Promise(resolve => {
      resolveSelectAll = resolve
    })
    jaoMocks.getAcmCiTypesAuto.mockResolvedValue({ data: { linux: {}, windows: {} } })
    jaoMocks.queryAcmGroups.mockResolvedValue({ data: [] })
    jaoMocks.queryAcmTags.mockResolvedValue({ data: [] })
    jaoMocks.queryAcmInstances
      .mockImplementationOnce(async () => ({ data: { total: 2, records: [] } }))
      .mockImplementationOnce(() => selectAllResponse)
      .mockResolvedValue({ data: { records: [{ id: 'win-1', IP: '10.0.0.2' }] } })

    const toggleRowSelection = vi.fn()
    const ElTableStub = createTableStub(toggleRowSelection, vi.fn())
    wrapper = mount(AcmDeviceSelectorDialog, {
      props: {
        modelValue: true,
        ciTypes: '[auto]',
        options: { selectMode: 'host', selector: 'multiple' }
      },
      global: { stubs: createDialogStubs(ElTableStub), directives: { loading() {} } }
    })
    await flushPromises()
    await wrapper.get('.select-all-btn').trigger('click')
    expect(jaoMocks.queryAcmInstances).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ ciType: 'linux', pageSize: 2 })
    )

    wrapper.vm.$.setupState.activeCiType = 'windows'
    await flushPromises()
    resolveSelectAll({ data: { records: [{ id: 'lin-1', IP: '10.0.0.1' }] } })
    await flushPromises()

    expect(wrapper.getComponent(ElTableStub).props('data')).toEqual([
      { id: 'win-1', IP: '10.0.0.2' }
    ])
    expect(toggleRowSelection).not.toHaveBeenCalled()
    expect(wrapper.vm.$.setupState.allSelectedHosts).toEqual([])
  })

  it('reapplies a cached IP without an asset type when a different schedule uses the same ID', async () => {
    hostLabelMap['host-1'] = { ip: '10.0.0.1' }
    const makeParams = () =>
      ref([
        {
          name: 'hosts',
          type: 'host',
          defaultValue: [{ key: 'host-1', value: 'host-1', assetType: '' }]
        }
      ])
    const firstParams = makeParams()
    wrapper = mount(CronJobParamsSection, {
      props: { params: firstParams.value, pipeline: true },
      global: {
        stubs: {
          'el-form-item': Slot,
          'el-select': true,
          'el-option': true,
          'el-switch': true,
          'el-input': true,
          AcmDeviceSelector: { props: ['modelValue'], template: '<div />' }
        }
      }
    })
    await flushPromises()
    expect(firstParams.value[0].defaultValue[0].value).toBe('10.0.0.1')

    const secondParams = makeParams()
    await wrapper.setProps({ params: secondParams.value })
    await flushPromises()

    expect(secondParams.value[0].defaultValue).toEqual([
      { key: 'host-1', value: '10.0.0.1', assetType: '' }
    ])
    expect(jaoMocks.queryAcmInstances).not.toHaveBeenCalled()
  })

  it.each([
    ['JSON IDs', '["HOST_A","HOST_B"]', ['HOST_A', 'HOST_B']],
    ['CSV IDs', 'HOST_A，HOST_B, HOST_A', ['HOST_A', 'HOST_B']],
    ['a single host object', { hostId: 'HOST_A' }, ['HOST_A']],
    [
      'a mixed list',
      ['HOST_A', { id: 'HOST_B' }, '/group', '${dynamic}', '@@'],
      ['HOST_A', 'HOST_B']
    ]
  ])('collects the actual IDs from %s for pipeline preloading', (_, defaultValue, ids) => {
    expect(collectHostIdsFromConfig({ variables: [{ type: 'hosts', defaultValue }] })).toEqual(ids)
  })
})
