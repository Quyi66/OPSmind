<template>
  <div class="acm-device-selector">
    <!-- 有设备时的显示 -->
    <div v-if="displayDevices.length" class="device-list-container">
      <div class="device-header">
        <div
          class="device-summary btn btn-sm btn-default op-hover-trigger"
          :class="{ 'pe-none': disabled }"
          role="button"
          :tabindex="disabled ? -1 : 0"
          :aria-disabled="disabled"
          :aria-label="t('selection.reselect')"
          @click="handleOpenSelector"
          @keydown.enter.prevent="handleOpenSelector"
          @keydown.space.prevent="handleOpenSelector"
        >
          <span
            v-if="!disabled"
            class="op-hover-to-show clear-btn"
            :title="t('selection.clearAll')"
            @click.stop="handleClearAll"
          >
            <i class="fa fa-times" />
          </span>
          <span>
            {{ t('selection.selectedCount', { count: devices.length }) }}
          </span>
        </div>
        <el-input
          v-if="displayDevices.length > 10"
          v-model="filterText"
          class="device-filter"
          :placeholder="t('selection.searchDevices')"
          clearable
          size="small"
        >
          <template #prefix>
            <i
              class="fa fa-search"
              style="color: var(--el-text-color-secondary); margin-right: 4px"
            />
          </template>
        </el-input>
      </div>

      <ul class="device-chip-list" v-if="showTagList">
        <li
          v-for="device in displayedOutsideDevices"
          :key="device.originalIndex"
          class="device-chip-item"
        >
          <el-tag
            type="primary"
            :closable="!disabled"
            @close="handleRemove(device.originalIndex)"
            size="default"
          >
            {{ device.display }}
            <span v-if="device.runType" class="run-type">[{{ formatRunTypeLabel(device.runType) }}]</span>
            <span v-if="device.totalHosts" class="total-hosts">({{ device.totalHosts }})</span>
          </el-tag>
        </li>
      </ul>
      <div
        v-if="showTagList && displayedOutsideDevices.length === 0"
        class="text-muted text-center py-2"
        style="font-size: 13px"
      >
        {{ t('selection.noDevicesMatch') }}
      </div>
      <div v-if="showTagList && hasMoreOutsideDevices" style="margin-top: 8px; text-align: left">
        <el-button link type="primary" size="small" @click="loadMoreOutsideDevices">
          {{
            t('selection.loadMoreDevices', {
              shown: displayedOutsideDevices.length,
              total: filteredDevices.length
            })
          }}
        </el-button>
      </div>
    </div>

    <!-- 无设备时的空状态 -->
    <div v-else class="empty-state">
      <el-button size="small" :disabled="disabled" @click="handleOpenSelector">
        <i class="fal fa-server me-1" />
        {{ options.label || t('hostUser.selectDevices') }}
      </el-button>
    </div>

    <!-- 设备选择器对话框 -->
    <AcmDeviceSelectorDialog
      v-model="dialogVisible"
      :ci-types="ciTypes"
      :options="selectorOptions"
      :initial-selection="devices"
      @confirm="handleConfirm"
    />
  </div>
</template>

<script setup>
import { t } from '@/core/i18n'

import { ref, computed, nextTick, watch } from 'vue'
import AcmDeviceSelectorDialog from './AcmDeviceSelectorDialog.vue'

const props = defineProps({
  modelValue: { type: Array, default: () => [] },
  ciTypes: { type: [String, Array], default: '[auto]' },
  mcheckType: { type: String, default: 'map' },
  disabled: { type: Boolean, default: false },
  options: { type: Object, default: () => ({}) },
  showTagList: { type: Boolean, default: true }
})

const emit = defineEmits(['update:modelValue', 'change', 'blur'])

const dialogVisible = ref(false)
const filterText = ref('')

// 触发表单验证
function triggerValidation(val) {
  emit('update:modelValue', val)
  // 使用 nextTick 确保值已更新后再触发事件
  nextTick(() => {
    emit('change', val)
    emit('blur', val)
  })
}

const devices = computed({
  get: () => props.modelValue,
  set: val => triggerValidation(val)
})

function formatRunTypeLabel(runType) {
  const key = String(runType || '').trim().toLowerCase()
  if (key === 'tag') return t('selection.tags')
  if (key === 'group') return t('selection.groups')
  if (key === 'all') return t('selection.all')
  if (key === 'host') return t('selection.devices')
  return runType
}

// 用于显示的设备列表（提取显示文本）
const displayDevices = computed(() => {
  return devices.value.map((device, index) => {
    if (typeof device === 'object' && device !== null) {
      const key = String(device.key || '')
      const isTagKey = key.startsWith('#')
      const runType = device.runType || (isTagKey ? 'tag' : '')
      const rawDisplay = String(
        device.value || (isTagKey ? key.slice(1) : key) || t('selection.deviceFallback', { p0: index + 1 })
      )
      const display = rawDisplay.startsWith('#') && runType === 'tag' ? rawDisplay.slice(1) : rawDisplay
      return {
        display,
        runType,
        totalHosts: device.total_hosts || device.totalHosts || 0,
        original: device,
        originalIndex: index
      }
    }
    const str = String(device)
    if (str.startsWith('#')) {
      return {
        display: str.slice(1),
        runType: 'tag',
        totalHosts: 0,
        original: device,
        originalIndex: index
      }
    }
    return {
      display: str,
      runType: '',
      totalHosts: 0,
      original: device,
      originalIndex: index
    }
  })
})

// 过滤后的设备列表
const filteredDevices = computed(() => {
  if (!filterText.value) return displayDevices.value
  const keyword = filterText.value.toLowerCase()
  return displayDevices.value.filter(d => d.display.toLowerCase().includes(keyword))
})

const displayedOutsideCount = ref(30)
watch([filteredDevices, filterText], () => {
  displayedOutsideCount.value = 30
})

const displayedOutsideDevices = computed(() => {
  return filteredDevices.value.slice(0, displayedOutsideCount.value)
})

const hasMoreOutsideDevices = computed(() => {
  return filteredDevices.value.length > displayedOutsideCount.value
})

function loadMoreOutsideDevices() {
  displayedOutsideCount.value += 50
}

const isSingleSelector = computed(() => selectorOptions.value.selector === 'single')

const selectorOptions = computed(() => ({
  selectMode: 'host,group,tag,input,recently',
  selector: 'multiple',
  ...props.options
}))

function handleOpenSelector() {
  if (props.disabled) return
  dialogVisible.value = true
}

function handleRemove(index) {
  if (props.disabled) return
  const newList = [...devices.value]
  newList.splice(index, 1)
  devices.value = newList
}

function handleClearAll() {
  if (props.disabled) return
  devices.value = []
}

function handleConfirm(selectedHosts) {
  // 保留完整的对象格式（包含 assetType）
  const normalizedHosts = Array.isArray(selectedHosts) ? selectedHosts : []
  devices.value = isSingleSelector.value ? normalizedHosts.slice(0, 1) : normalizedHosts
}
</script>

<style scoped>
.acm-device-selector {
  --device-selector-summary-bg: var(--el-fill-color-blank);
  --device-selector-summary-hover-bg: var(--el-fill-color-light);
  --device-selector-summary-text: var(--el-text-color-primary);
  --device-selector-summary-strong-text: var(--el-color-primary);
  --device-selector-summary-hover-border: var(--el-color-primary);
  --device-selector-clear-text: var(--el-text-color-placeholder);
  --device-selector-clear-hover-text: var(--el-color-danger);
  --device-selector-run-type-text: var(--el-text-color-secondary);
  --device-selector-total-hosts-text: var(--el-color-success);
  width: 100%;
}

.device-list-container {
  display: block;
}

.device-header {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 12px;
  margin-bottom: 8px;
}

.device-summary {
  display: inline-flex;
  align-items: center;
  position: relative;
  min-width: 80px;
  height: 32px;
  padding: 0 24px 0 12px;
  font-size: 12px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 4px;
  background: var(--device-selector-summary-bg);
  color: var(--device-selector-summary-text);
  cursor: pointer;
  transition:
    border-color 0.15s,
    background-color 0.15s,
    color 0.15s;
}

.device-summary strong {
  color: var(--device-selector-summary-strong-text);
  font-weight: 700;
}

.device-summary:hover {
  border-color: var(--device-selector-summary-hover-border);
  background: var(--device-selector-summary-hover-bg);
}

.device-summary.pe-none {
  cursor: default;
}

.op-hover-trigger .op-hover-to-show {
  opacity: 0;
  transition: opacity 0.15s;
}

.op-hover-trigger:hover .op-hover-to-show {
  opacity: 1;
}

.clear-btn {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--device-selector-clear-text);
  cursor: pointer;
}

.clear-btn:hover {
  color: var(--device-selector-clear-hover-text);
}

.device-filter {
  width: 160px;
  margin-left: auto;
}

.device-filter.autohide {
  transition:
    width 0.2s,
    opacity 0.2s;
}

.device-chip-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  max-height: 10rem;
  overflow-y: auto;
}

.device-chip-item {
  display: inline-block;
}

.run-type {
  color: var(--device-selector-run-type-text);
  font-size: 12px;
}

.total-hosts {
  color: var(--device-selector-total-hosts-text);
  font-size: 12px;
}

.empty-state {
  display: block;
}

.me-1 {
  margin-right: 4px;
}
</style>
