<template>
  <div class="bk-hosts-var-input">
    <el-input
      v-model="manualHostIds"
      class="bk-hosts-var-input__manual"
      size="small"
      :aria-label="t('pipeline.preview.hostsPlaceholder')"
      :placeholder="t('pipeline.preview.hostsPlaceholder')"
      :disabled="disabled"
    />
    <AcmDeviceSelector
      :model-value="deviceSelection"
      ci-types="[auto]"
      :options="selectorOptions"
      :disabled="disabled"
      @update:model-value="handleSelectionChange"
    />
  </div>
</template>

<script setup>
import { computed, watch } from 'vue'
import { t } from '@/core/i18n'
import AcmDeviceSelector from '@/modules/automation/components/job/schedule/components/AcmDeviceSelector.vue'
import { normalizeAcmDeviceSelection } from '@/modules/automation/components/job/schedule/components/acmDeviceSelector.utils.js'
import {
  getHostAssetType,
  getHostDisplayLabel,
  hostLabelMap,
  registerHostEntries,
  resolveHostIds
} from './usePipelineHostLabels.js'

const props = defineProps({
  modelValue: {
    type: [String, Array],
    default: ''
  },
  disabled: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['update:modelValue'])

const selectorOptions = {
  selectMode: 'host',
  selector: 'multiple',
  get label() {
    return t('pipelineEditor.selectHosts')
  }
}

function getHostIds(devices) {
  return devices.map(item => String(item.key || '').trim()).filter(Boolean)
}

const rawHostIds = computed(() => {
  const raw = props.modelValue
  return typeof raw === 'string' && !/^\s*[[{]/.test(raw) ? raw : null
})

const parsedHosts = computed(() =>
  normalizeAcmDeviceSelection(rawHostIds.value?.split(/[,，]/) ?? props.modelValue)
)

const manualHostIds = computed({
  get() {
    return rawHostIds.value ?? getHostIds(parsedHosts.value).join(',')
  },
  set(value) {
    emit('update:modelValue', value.replaceAll('，', ','))
  }
})

const deviceSelection = computed(() =>
  parsedHosts.value.map(item => {
    const key = String(item.key || '').trim()
    const cached = hostLabelMap[key]
    const value =
      item.value && item.value !== key
        ? item.value
        : cached?.ip || getHostDisplayLabel(key) || key
    const assetType = item.assetType || cached?.assetType || getHostAssetType(key) || ''
    return {
      ...item,
      key,
      value,
      ...(assetType ? { assetType } : {})
    }
  })
)

watch(
  () => getHostIds(parsedHosts.value),
  (ids, _previousIds, onCleanup) => {
    if (!ids.length) return
    const timer = setTimeout(() => void resolveHostIds(ids), 300)
    onCleanup(() => clearTimeout(timer))
  },
  { immediate: true }
)

function handleSelectionChange(nextDevices) {
  const normalized = normalizeAcmDeviceSelection(nextDevices)
  registerHostEntries(normalized)
  emit('update:modelValue', getHostIds(normalized).join(','))
}
</script>

<style scoped lang="scss">
.bk-hosts-var-input {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;

  :deep(.acm-device-selector) {
    width: 100%;
  }

  :deep(.device-chip-list) {
    margin-bottom: 0;
  }
}
</style>
