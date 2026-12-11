import { describe, expect, it, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const { mockSetCutoffDate, mockMessageSuccess, mockMessageError, mockConfirm } = vi.hoisted(() => ({
  mockSetCutoffDate: vi.fn(),
  mockMessageSuccess: vi.fn(),
  mockMessageError: vi.fn(),
  mockConfirm: vi.fn()
}))

vi.mock('../../api', () => ({
  patchLibraryApi: {
    setCutoffDate: mockSetCutoffDate
  }
}))

vi.mock('element-plus', () => ({
  ElMessage: {
    success: mockMessageSuccess,
    error: mockMessageError
  },
  ElMessageBox: {
    confirm: mockConfirm
  }
}))

import PatchCutoffDialog from './PatchCutoffDialog.vue'

describe('PatchCutoffDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  function mountDialog(cutoffInfo = { cutoffDate: '2026-06-30', updatedBy: 'admin', updatedTime: '2026-12-09T11:23:27' }) {
    return mount(PatchCutoffDialog, {
      props: {
        modelValue: true,
        cutoffInfo
      },
      global: {
        stubs: {
          'el-dialog': {
            template: '<div class="el-dialog-stub"><slot /><slot name="footer" /></div>'
          },
          'el-alert': { template: '<div class="el-alert-stub"><slot name="title" /><slot /></div>' },
          'el-form': { template: '<form><slot /></form>' },
          'el-form-item': { template: '<div><slot /></div>' },
          'el-date-picker': {
            props: ['modelValue'],
            emits: ['update:modelValue'],
            template:
              '<input class="date-input" :value="modelValue || \'\'" @input="$emit(\'update:modelValue\', $event.target.value)" />'
          },
          'el-button': {
            emits: ['click'],
            template: '<button @click="$emit(\'click\')"><slot /></button>'
          }
        }
      }
    })
  }

  it('saves selected cutoff date and emits saved payload', async () => {
    const savedPayload = { cutoffDate: '2026-09-15', updatedBy: 'admin', updatedTime: '2026-12-10T10:00:00' }
    mockSetCutoffDate.mockResolvedValue({ data: savedPayload })

    const wrapper = mountDialog()
    await wrapper.find('.date-input').setValue('2026-09-15')
    const buttons = wrapper.findAll('button')
    await buttons[buttons.length - 1].trigger('click')
    await flushPromises()

    expect(mockSetCutoffDate).toHaveBeenCalledWith('2026-09-15')
    expect(wrapper.emitted('saved')?.[0]?.[0]).toEqual(savedPayload)
    expect(mockMessageSuccess).toHaveBeenCalled()
  })

  it('clears cutoff date when user confirms clear action', async () => {
    mockConfirm.mockResolvedValue('confirm')
    mockSetCutoffDate.mockResolvedValue({ data: { cutoffDate: null, updatedBy: 'admin', updatedTime: '2026-12-10T10:05:00' } })

    const wrapper = mountDialog()
    const clearBtn = wrapper.findAll('button')[0]
    await clearBtn.trigger('click')
    await flushPromises()

    expect(mockConfirm).toHaveBeenCalled()
    expect(mockSetCutoffDate).toHaveBeenCalledWith(null)
    expect(wrapper.emitted('saved')?.[0]?.[0]?.cutoffDate).toBeNull()
  })

  it('blocks saving when the current cutoff has not been verified', async () => {
    const wrapper = mountDialog(null)
    await wrapper.find('.date-input').setValue('2026-09-15')
    const buttons = wrapper.findAll('button')
    await buttons[buttons.length - 1].trigger('click')
    await flushPromises()

    expect(mockSetCutoffDate).not.toHaveBeenCalled()
  })

  it('asks for confirmation before saving a cleared date', async () => {
    mockConfirm.mockRejectedValue('cancel')

    const wrapper = mountDialog()
    await wrapper.find('.date-input').setValue('')
    const buttons = wrapper.findAll('button')
    await buttons[buttons.length - 1].trigger('click')
    await flushPromises()

    expect(mockConfirm).toHaveBeenCalled()
    expect(mockSetCutoffDate).not.toHaveBeenCalled()
  })

  it('keeps the draft when the displayed cutoff changes while editing', async () => {
    const wrapper = mountDialog()
    await wrapper.find('.date-input').setValue('2026-09-15')
    await wrapper.setProps({ cutoffInfo: { cutoffDate: '2026-09-01' } })

    expect(wrapper.find('.date-input').element.value).toBe('2026-09-15')
  })

  it('reports admin-only error on 403 response or intercepted Access denied error', async () => {
    mockSetCutoffDate.mockRejectedValueOnce(new Error('Access denied'))

    const wrapper = mountDialog({ cutoffDate: null, updatedBy: '', updatedTime: '' })
    await wrapper.find('.date-input').setValue('2026-06-30')
    const buttons = wrapper.findAll('button')
    await buttons[buttons.length - 1].trigger('click')
    await flushPromises()

    expect(mockMessageError).toHaveBeenCalled()
    expect(mockMessageError.mock.calls[0][0]).not.toBe('Access denied')
  })
})
