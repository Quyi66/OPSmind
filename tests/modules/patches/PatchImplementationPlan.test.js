import { ElDatePicker, ElInput } from 'element-plus'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import PatchImplementationPlan from '@/modules/patches/components/change-control/PatchImplementationPlan.vue'

let wrapper

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', function () {
    return { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() }
  })
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function mountPlan(modelValue = {}) {
  wrapper = mount(PatchImplementationPlan, {
    attachTo: document.body,
    props: { modelValue, restrictPlanTimes: true },
    global: {
      components: { 'el-date-picker': ElDatePicker, 'el-input': ElInput },
      stubs: { teleport: true, 'el-input': false }
    }
  })
  return wrapper.findAllComponents(ElDatePicker)
}

async function selectFirstAllowedMinute(picker) {
  await picker.findAll('.el-date-picker__time-header input')[1].trigger('focus')
  const [, minutes] = picker.findAll('.el-time-spinner__list')
  const items = minutes.findAll('li')
  expect(items[2].classes()).toContain('is-disabled')
  expect(items[3].classes()).not.toContain('is-disabled')
  await items[3].trigger('click')
}

async function openPicker(picker) {
  picker.getComponent({ name: 'Picker' }).vm.$emit('visible-change', true)
  await flushPromises()
}

it('opens the start picker empty and applies the Shanghai minimum to the selected date', async () => {
  vi.setSystemTime(new Date('2026-11-22T23:58:25.100+08:00'))
  const model = reactive({})
  const [start, end] = mountPlan(model)
  await openPicker(start)
  const [date, time] = start.findAll('.el-date-picker__time-header input')
  expect(date.element.value).toBe('')
  expect(time.element.value).toBe('')
  expect(start.props('showNow')).toBe(false)
  expect(end.props('disabledDate')).toBeUndefined()
  expect(start.props('disabledDate')(new Date(2026, 10, 22))).toBe(true)
  expect(start.props('disabledDate')(new Date(2026, 10, 23))).toBe(false)
  expect(model.planStartTime).toBeUndefined()

  const day = start.findAll('.el-date-table td.available').find(cell => cell.text() === '23')
  await day.trigger('click')
  await selectFirstAllowedMinute(start)
  expect(model.planStartTime).toBe('2026-11-23 00:03:26')
})

it('opens the end picker empty and updates the minimum when the planned start changes', async () => {
  vi.setSystemTime(new Date('2026-11-22T23:50:00+08:00'))
  const [, end] = mountPlan()
  const model = reactive({ planStartTime: '2026-11-22 23:58:26' })
  await wrapper.setProps({ modelValue: model })
  await openPicker(end)
  const [date, time] = end.findAll('.el-date-picker__time-header input')
  expect(date.element.value).toBe('')
  expect(time.element.value).toBe('')
  expect(end.props('showNow')).toBe(false)
  expect(end.props('disabledDate')(new Date(2026, 10, 22))).toBe(true)
  expect(end.props('disabledDate')(new Date(2026, 10, 23))).toBe(false)

  const day = end.findAll('.el-date-table td.available').find(cell => cell.text() === '23')
  await day.trigger('click')
  await selectFirstAllowedMinute(end)
  expect(model.planEndTime).toBe('2026-11-23 00:03:26')

  await wrapper.setProps({
    modelValue: { planStartTime: '2026-11-23 00:10:00', planEndTime: '2026-11-23 00:03:26' }
  })
  expect(wrapper.find('.implementation-plan__field-hint--error').exists()).toBe(true)

  await wrapper.setProps({ modelValue: { planEndTime: '2026-11-23 00:03:26' } })
  expect(end.props('showNow')).toBe(true)
  expect(end.props('disabledDate')).toBeUndefined()
  expect(end.props('disabledMinutes')(0, 'start')).toEqual([])
  expect(wrapper.find('.implementation-plan__field-hint--error').exists()).toBe(false)
})

it('requires a valid time before confirming the first available start date', async () => {
  vi.setSystemTime(new Date('2026-11-22T09:00:00+08:00'))
  const model = reactive({})
  const [start] = mountPlan(model)
  await openPicker(start)

  const day = start.findAll('.el-date-table td.available').find(cell => cell.text() === '22')
  await day.trigger('click')

  expect(model.planStartTime).toBeUndefined()
  expect(start.props('showConfirm')).toBe(false)
  expect(wrapper.find('.implementation-plan__field-hint--error').exists()).toBe(true)

  await start.findAll('.el-date-picker__time-header input')[1].trigger('focus')
  await start.get('.el-time-spinner__list').findAll('li')[9].trigger('click')

  expect(model.planStartTime).toBe('2026-11-22 09:05:00')
  expect(start.props('showConfirm')).toBe(true)
})

it('blocks confirmation when a selected start falls below the advancing minimum', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(new Date('2026-11-22T09:00:00+08:00'))
  const [start] = mountPlan({ planStartTime: '2026-11-22 09:05:00' })
  await openPicker(start)
  const [date, time] = start.findAll('.el-date-picker__time-header input')
  expect(date.element.value).toBe('2026-11-22')
  expect(time.element.value).toBe('09:05:00')
  expect(start.props('showConfirm')).toBe(true)

  await vi.advanceTimersByTimeAsync(1000)

  expect(start.props('showConfirm')).toBe(false)
  expect(wrapper.find('.implementation-plan__field-hint--error').exists()).toBe(true)
})

it('keeps a typed end before the minimum in the picker until it is corrected', async () => {
  vi.setSystemTime(new Date('2026-11-22T09:00:00+08:00'))
  const model = reactive({ planStartTime: '2026-11-22 09:05:00' })
  const [, end] = mountPlan(model)
  const input = end.get('.el-date-editor input')
  await input.setValue('2026-11-22 09:09:59')

  expect(end.props('modelValue')).toBe('2026-11-22 09:09:59')
  expect(end.props('showConfirm')).toBe(false)
  expect(model.planEndTime).toBeUndefined()

  await input.setValue('2026-11-22 09:10:00')

  expect(model.planEndTime).toBe('2026-11-22 09:10:00')
  expect(end.props('showConfirm')).toBe(true)
  expect(wrapper.find('.implementation-plan__field-hint--error').exists()).toBe(false)
})
