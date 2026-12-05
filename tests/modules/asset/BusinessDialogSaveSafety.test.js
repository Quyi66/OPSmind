import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import AssignBusinessDialog from '@/modules/asset/components/asset-info/AssignBusinessDialog.vue'
import BusinessEditDialog from '@/modules/asset/components/business/BusinessEditDialog.vue'

const api = vi.hoisted(() => ({
  assignAssetBusinesses: vi.fn(),
  listBusinesses: vi.fn(),
  saveBusiness: vi.fn(),
  validate: vi.fn()
}))

vi.mock('@/modules/asset/api', () => ({ businessApi: api }))
vi.mock('element-plus', () => ({
  ElMessage: { error: vi.fn(), success: vi.fn(), warning: vi.fn() }
}))

const Slot = { template: '<div><slot /></div>' }
const stubs = {
  'el-dialog': {
    props: ['showClose'],
    template: '<div><slot /><slot name="footer" /></div>'
  },
  'el-form': {
    setup(_, { expose }) {
      expose({ validate: api.validate, clearValidate: vi.fn() })
    },
    template: '<div><slot /></div>'
  },
  'el-form-item': Slot,
  'el-radio-group': Slot,
  'el-button': Slot,
  'el-alert': true,
  'el-input': true,
  'el-option': true,
  'el-radio': true,
  'el-select': true,
  'el-switch': true
}

let wrapper

beforeEach(() => {
  vi.resetAllMocks()
  api.listBusinesses.mockResolvedValue([])
  api.validate.mockResolvedValue(true)
})

afterEach(() => {
  wrapper?.unmount()
})

function mountDialog(component, props) {
  wrapper = mount(component, {
    props: { modelValue: true, ...props },
    global: { stubs }
  })
  return wrapper.vm.$.setupState
}

function deferWrite(method) {
  let finish
  method.mockReturnValueOnce(
    new Promise(resolve => {
      finish = resolve
    })
  )
  return finish
}

function expectCloseBlocked(vm) {
  const close = vi.fn()
  vm.handleBeforeClose(close)
  vm.handleClose()
  expect(close).not.toHaveBeenCalled()
  expect(wrapper.emitted('update:modelValue')).toBeUndefined()
}

describe('business dialog save safety', () => {
  it('submits a business once and preserves a reopened editor when the previous save finishes', async () => {
    const finish = deferWrite(api.saveBusiness)
    const vm = mountDialog(BusinessEditDialog, { businessData: { business: '业务甲' } })
    vm.form.business = '业务甲新版'

    const pendingSave = vm.handleSave()
    await vm.handleSave()
    await flushPromises()

    expect(api.saveBusiness).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        business: '业务甲新版',
        originalName: '业务甲'
      })
    )
    expectCloseBlocked(vm)

    await wrapper.setProps({ modelValue: false })
    await wrapper.setProps({ modelValue: true, businessData: { business: '业务乙' } })
    vm.form.business = '业务乙草稿'
    finish({ business: '业务甲新版' })
    await pendingSave

    expect(wrapper.emitted('saved')).toHaveLength(1)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(vm.form.business).toBe('业务乙草稿')

    api.saveBusiness.mockResolvedValueOnce({ business: '业务乙草稿' })
    await vm.handleSave()
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
  })

  it('keeps the submitted targets and leaves a reopened bulk assignment intact', async () => {
    const finish = deferWrite(api.assignAssetBusinesses)
    const vm = mountDialog(AssignBusinessDialog, { ciIds: ['ci-1', 'ci-2'] })
    vm.formData.mode = 'replace'
    vm.formData.businesses = ['业务甲']

    const pendingSave = vm.handleSave()
    await vm.handleSave()
    await flushPromises()

    expect(api.assignAssetBusinesses).toHaveBeenCalledExactlyOnceWith({
      ciIds: ['ci-1', 'ci-2'],
      businesses: ['业务甲'],
      mode: 'replace'
    })
    expectCloseBlocked(vm)

    await wrapper.setProps({ modelValue: false })
    await wrapper.setProps({ modelValue: true, ciIds: ['ci-3'] })
    vm.formData.businesses = ['业务乙']
    finish({ updated: 2 })
    await pendingSave

    expect(wrapper.emitted('saved')).toHaveLength(1)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(vm.formData).toEqual({ mode: 'add', businesses: ['业务乙'] })

    api.assignAssetBusinesses.mockResolvedValueOnce({ updated: 1 })
    await vm.handleSave()
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
  })
})
