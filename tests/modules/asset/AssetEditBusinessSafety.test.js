import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import AssetEditDialog from '@/modules/asset/components/asset-info/AssetEditDialog.vue'

const api = vi.hoisted(() => ({
  getAssetAttrs: vi.fn(),
  getAssetTypeByAssetId: vi.fn(),
  updateAssetAttrs: vi.fn(),
  listBusinesses: vi.fn(),
  getAssetBusinesses: vi.fn(),
  assignAssetBusinesses: vi.fn()
}))

vi.mock('@/modules/asset/api', () => ({
  assetApi: {
    getAssetAttrs: api.getAssetAttrs,
    getAssetTypeByAssetId: api.getAssetTypeByAssetId,
    updateAssetAttrs: api.updateAssetAttrs
  },
  businessApi: {
    listBusinesses: api.listBusinesses,
    getAssetBusinesses: api.getAssetBusinesses,
    assignAssetBusinesses: api.assignAssetBusinesses
  }
}))

vi.mock('element-plus', () => ({
  ElMessage: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }
}))

const Slot = { template: '<div><slot /><slot name="footer" /></div>' }
const stubs = {
  'el-dialog': {
    props: ['modelValue'],
    emits: ['update:modelValue', 'closed'],
    template: '<section><slot /><slot name="footer" /></section>'
  },
  'el-form': Slot,
  'el-form-item': Slot,
  'el-row': Slot,
  'el-col': Slot,
  'el-input': {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template:
      '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />'
  },
  'el-select': {
    props: ['modelValue', 'disabled'],
    emits: ['update:modelValue'],
    template: '<select data-field="businesses" :disabled="disabled"><slot /></select>'
  },
  'el-option': true,
  'el-button': {
    props: ['disabled'],
    emits: ['click'],
    template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>'
  },
  'el-empty': true
}

const wrappers = []
async function mountEditDialog(assetId = 'ci-1') {
  const wrapper = mount(AssetEditDialog, {
    props: { modelValue: false, assetId },
    global: { stubs, directives: { loading() {} } }
  })
  wrappers.push(wrapper)
  await wrapper.setProps({ modelValue: true })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  api.getAssetAttrs.mockResolvedValue({ HOSTNAME: 'web-01' })
  api.getAssetTypeByAssetId.mockResolvedValue({
    attrs: [{ code: 'HOSTNAME', title: '主机名', editable: true }]
  })
  api.updateAssetAttrs.mockResolvedValue({})
  api.listBusinesses.mockResolvedValue([{ business: '手机银行' }, { business: '网银' }])
  api.getAssetBusinesses.mockResolvedValue({ ciId: 'ci-1', businesses: ['手机银行'] })
  api.assignAssetBusinesses.mockResolvedValue({ updated: 1 })
})

afterEach(() => {
  wrappers.splice(0).forEach(w => w.unmount())
  vi.restoreAllMocks()
})

describe('AssetEditDialog business assignment safety', () => {
  it('lets asset attributes be saved while business membership is loading and ignores late results', async () => {
    let finishBusinessLoad
    api.getAssetBusinesses.mockReturnValueOnce(
      new Promise(resolve => {
        finishBusinessLoad = resolve
      })
    )

    const wrapper = await mountEditDialog('ci-1')
    const vm = wrapper.vm.$.setupState

    expect(vm.businessLoading).toBe(true)
    expect(wrapper.get('[data-field="businesses"]').attributes('disabled')).toBeDefined()
    await wrapper.get('input').setValue('web-02')
    await vm.handleSave()

    expect(api.updateAssetAttrs).toHaveBeenCalledWith('ci-1', { HOSTNAME: 'web-02' })
    expect(api.assignAssetBusinesses).not.toHaveBeenCalled()
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])

    await wrapper.setProps({ modelValue: false })
    api.getAssetBusinesses.mockResolvedValueOnce({ ciId: 'ci-2', businesses: ['网银'] })
    await wrapper.setProps({ modelValue: true, assetId: 'ci-2' })
    await flushPromises()

    finishBusinessLoad({ ciId: 'ci-1', businesses: ['手机银行'] })
    await flushPromises()

    expect(vm.businessLoading).toBe(false)
    expect(vm.selectedBusinesses).toEqual(['网银'])
  })

  it('disables business editing and skips assign when loading current businesses fails', async () => {
    api.getAssetBusinesses.mockRejectedValueOnce({
      response: { data: { message: '查询业务归属超时' } }
    })

    const wrapper = await mountEditDialog('ci-1')
    const vm = wrapper.vm.$.setupState

    expect(vm.businessLoaded).toBe(false)
    expect(wrapper.get('[data-field="businesses"]').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('查询业务归属超时')

    // 即使外部或异常修改了 selectedBusinesses，未成功加载原归属时也不应发 replace 覆盖
    vm.formData.HOSTNAME = 'web-02'
    vm.selectedBusinesses = ['网银']
    await vm.handleSave()

    expect(api.updateAssetAttrs).toHaveBeenCalledWith('ci-1', { HOSTNAME: 'web-02' })
    expect(api.assignAssetBusinesses).not.toHaveBeenCalled()
  })

  it('snapshots assetId and businesses before awaiting attr update so mid-flight close cannot send replace []', async () => {
    let finishAttrSave
    api.updateAssetAttrs.mockReturnValueOnce(
      new Promise(resolve => {
        finishAttrSave = resolve
      })
    )

    const wrapper = await mountEditDialog('ci-1')
    const vm = wrapper.vm.$.setupState

    vm.formData.HOSTNAME = 'web-02'
    vm.selectedBusinesses = ['手机银行', '网银']

    const savePromise = vm.handleSave()
    expect(vm.saving).toBe(true)

    // 保存时取消无效，父组件关闭弹窗后仍按快照提交已确认的内容。
    vm.handleClose()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    await wrapper.setProps({ modelValue: false })

    finishAttrSave({})
    await savePromise

    expect(api.assignAssetBusinesses).toHaveBeenCalledWith({
      ciIds: ['ci-1'],
      businesses: ['手机银行', '网银'],
      mode: 'replace'
    })
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })
})
