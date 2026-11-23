<template>
  <section class="implementation-plan" :aria-labelledby="`${id}-title`">
    <header class="implementation-plan__header">
      <h3 :id="`${id}-title`">{{ t('patches.changeControl.plan') }}</h3>
      <p>{{ t('patches.changeControl.serverTime') }}</p>
      <p v-if="!scheduled && immediateHintKey" class="implementation-plan__approval-hint">
        {{ t(immediateHintKey) }}
      </p>
    </header>
    <div class="implementation-plan__dates">
      <div v-if="!scheduled" class="implementation-plan__field">
        <label :for="`${id}-start`">{{ t('patches.changeControl.planStart') }}</label>
        <el-date-picker
          :id="`${id}-start`"
          v-model="startTime"
          type="datetime"
          value-format="YYYY-MM-DD HH:mm:ss"
          :placeholder="t('patches.changeControl.selectDateTime')"
          :disabled="disabled"
          :show-now="!restrictPlanTimes"
          :show-confirm="!startTimeTooEarly"
          :disabled-date="restrictPlanTimes ? disableStartDate : undefined"
          v-bind="restrictPlanTimes ? startTimeLimits : undefined"
          :aria-describedby="restrictPlanTimes ? `${id}-start-hint` : undefined"
          @visible-change="handleStartPickerVisibility"
        />
        <small
          v-if="restrictPlanTimes"
          :id="`${id}-start-hint`"
          class="implementation-plan__field-hint"
          :class="{ 'implementation-plan__field-hint--error': startTimeTooEarly }"
        >
          {{ t('patches.changeControl.planStartMinimum') }}
        </small>
      </div>
      <div class="implementation-plan__field">
        <label :for="`${id}-end`">{{ t('patches.changeControl.planEnd') }}</label>
        <el-date-picker
          :id="`${id}-end`"
          v-model="endTime"
          type="datetime"
          value-format="YYYY-MM-DD HH:mm:ss"
          :placeholder="t('patches.changeControl.selectDateTime')"
          :disabled="disabled"
          :show-now="!minimumEnd"
          :show-confirm="!endTimeTooEarly"
          :disabled-date="minimumEnd ? disableEndDate : undefined"
          v-bind="restrictPlanTimes ? endTimeLimits : undefined"
        />
        <small
          v-if="minimumEnd"
          class="implementation-plan__field-hint"
          :class="{ 'implementation-plan__field-hint--error': endTimeTooEarly }"
          aria-live="polite"
        >
          {{ t('patches.changeControl.planEndMinimum') }}
        </small>
      </div>
    </div>
    <div class="implementation-plan__field">
      <label :for="`${id}-reason`">{{ t('patches.changeControl.reason') }}</label>
      <el-input
        :id="`${id}-reason`"
        v-model="model.applyReason"
        type="textarea"
        :rows="2"
        :disabled="disabled"
      />
    </div>
  </section>
</template>

<script setup>
import { computed, onUnmounted, reactive, ref, useId, watch } from 'vue'
import dayjs from 'dayjs'
import { t } from '@/core/i18n'
import {
  changeControlTimestamp,
  formatChangeControlTime,
  minimumPlanEndTime,
  minimumPlanStartTime
} from '../../utils/changeControl'

const id = useId()
const model = defineModel({ type: Object, required: true })
const props = defineProps({
  scheduled: Boolean,
  disabled: Boolean,
  restrictPlanTimes: Boolean,
  showImmediateApprovalHint: Boolean,
  showImmediateInstallHint: Boolean,
  showImmediateRollbackHint: Boolean
})

const immediateHintKey = computed(() => {
  if (props.showImmediateRollbackHint) return 'patches.changeControl.immediateRollbackPlanHint'
  if (props.showImmediateInstallHint) return 'patches.changeControl.immediateInstallPlanHint'
  if (props.showImmediateApprovalHint) return 'patches.changeControl.immediateApprovalPlanHint'
  return ''
})

const minimumStartTime = ref(minimumPlanStartTime())
const minimumStart = computed(() => pickerMinimum(minimumStartTime.value))
let startPickerTimer

const rejectedTimes = reactive({})
const minimumEndTime = computed(() =>
  props.restrictPlanTimes && !props.scheduled
    ? minimumPlanEndTime(changeControlTimestamp(model.value.planStartTime))
    : undefined
)
const minimumEnd = computed(() => pickerMinimum(minimumEndTime.value))
const startTime = computed({
  get: () => rejectedTimes.planStartTime ?? model.value.planStartTime,
  set(value) {
    const minimum = props.restrictPlanTimes ? minimumPlanStartTime() : undefined
    if (minimum !== undefined) minimumStartTime.value = minimum
    updatePlanTime('planStartTime', value, minimum)
  }
})
const endTime = computed({
  get: () => rejectedTimes.planEndTime ?? model.value.planEndTime,
  set: value => updatePlanTime('planEndTime', value, minimumEndTime.value)
})
const startTimeTooEarly = computed(
  () => props.restrictPlanTimes && isTimeTooEarly(startTime.value, minimumStartTime.value)
)
const endTimeTooEarly = computed(() => isTimeTooEarly(endTime.value, minimumEndTime.value))
const rejectedTimeKey = computed(() => {
  if (rejectedTimes.planStartTime !== undefined) return 'patches.changeControl.planStartMinimum'
  if (endTimeTooEarly.value) return 'patches.changeControl.planEndMinimum'
  return ''
})

defineExpose({ rejectedTimeKey })

watch(
  model,
  () => {
    delete rejectedTimes.planStartTime
    delete rejectedTimes.planEndTime
  },
  { flush: 'sync' }
)
watch(minimumEndTime, () => {
  if (rejectedTimes.planEndTime !== undefined) endTime.value = rejectedTimes.planEndTime
})

const { disabledDate: disableStartDate, ...startTimeLimits } = datePickerLimits(
  minimumStart,
  () => startTime.value
)
const { disabledDate: disableEndDate, ...endTimeLimits } = datePickerLimits(
  minimumEnd,
  () => endTime.value
)

function isTimeTooEarly(value, minimum) {
  const timestamp = changeControlTimestamp(value)
  return timestamp !== undefined && minimum !== undefined && timestamp < minimum
}

function updatePlanTime(field, value, minimum) {
  // Keep rejected input visible for correction while retaining the last accepted plan.
  if (isTimeTooEarly(value, minimum)) {
    rejectedTimes[field] = value
    return
  }
  delete rejectedTimes[field]
  model.value[field] = value
}

function pickerMinimum(timestamp) {
  if (timestamp === undefined) return
  // The picker works with whole seconds and uses the displayed wall-clock time.
  const [date, time] = formatChangeControlTime(Math.ceil(timestamp / 1000) * 1000).split(' ')
  const [hour, minute, second] = time.split(':').map(Number)
  return { date, hour, minute, second }
}

function handleStartPickerVisibility(visible) {
  clearInterval(startPickerTimer)
  if (!visible || !props.restrictPlanTimes) return
  minimumStartTime.value = minimumPlanStartTime()
  startPickerTimer = setInterval(() => {
    minimumStartTime.value = minimumPlanStartTime()
  }, 1000)
}

onUnmounted(() => clearInterval(startPickerTimer))

function datePickerLimits(minimum, getSelectedValue) {
  // Element Plus can omit the date when adjusting the selected time.
  const selectedDate = date => (date ?? dayjs(getSelectedValue() || undefined)).format('YYYY-MM-DD')
  const disabledBefore = length => Array.from({ length }, (_, value) => value)

  return {
    disabledDate(date) {
      return Boolean(minimum.value && dayjs(date).format('YYYY-MM-DD') < minimum.value.date)
    },
    disabledHours(_role, date) {
      if (!minimum.value) return []
      const day = selectedDate(date)
      if (day < minimum.value.date) return disabledBefore(24)
      return day === minimum.value.date ? disabledBefore(minimum.value.hour) : []
    },
    disabledMinutes(hour, _role, date) {
      const limit = minimum.value
      return limit && hour === limit.hour && selectedDate(date) === limit.date
        ? disabledBefore(limit.minute)
        : []
    },
    disabledSeconds(hour, minute, _role, date) {
      const limit = minimum.value
      return limit &&
        hour === limit.hour &&
        minute === limit.minute &&
        selectedDate(date) === limit.date
        ? disabledBefore(limit.second)
        : []
    }
  }
}
</script>

<style scoped>
.implementation-plan {
  display: grid;
  gap: 14px;
  min-width: 0;
  margin: 8px 0;
  padding: 16px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-fill-color-blank);
}

.implementation-plan__header {
  display: grid;
  gap: 4px;
}

.implementation-plan__header h3 {
  margin: 0;
  color: var(--el-text-color-primary);
  font-size: 15px;
  font-weight: 600;
}

.implementation-plan__header p {
  margin: 0;
  color: var(--el-text-color-secondary);
  font-size: 13px;
}

.implementation-plan__header .implementation-plan__approval-hint {
  justify-self: start;
  margin-block-start: 2px;
  padding: 6px 10px;
  border-inline-start: 2px solid var(--el-color-warning);
  border-radius: 4px;
  background: var(--el-color-warning-light-9);
  color: var(--el-text-color-regular);
}

.implementation-plan__dates {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
  gap: 12px 16px;
  align-items: start;
}

.implementation-plan__field {
  display: grid;
  gap: 6px;
  min-width: 0;
}

.implementation-plan__field-hint {
  color: var(--el-text-color-secondary);
}

.implementation-plan__field-hint--error {
  color: var(--el-color-danger);
}

.implementation-plan :deep(.el-date-editor) {
  width: 100%;
}
</style>
