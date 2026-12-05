<template>
  <span class="bk-var-picker">
    <ElPopover
      :visible="open"
      role="menu"
      placement="bottom-end"
      :offset="4"
      width="min(290px, calc(100vw - 24px))"
      :show-arrow="false"
      :persistent="false"
      :popper-style="{ padding: '0', minWidth: '0' }"
      @after-enter="focusMenu"
    >
      <template #reference>
        <button
          ref="triggerRef"
          type="button"
          class="bk-var-picker__btn"
          :disabled="disabled"
          :title="t('pipelineEditor.insertVariable')"
          @click.stop.prevent="toggleOpen"
          @keydown.esc="handleEscape"
        >
          <span class="bk-var-picker__icon" aria-hidden="true">{x}</span>
          <span>{{ t('pipelineEditor.insertVariableShort') }}</span>
        </button>
      </template>

      <div ref="menuRef" class="bk-var-picker__menu" @keydown.esc="handleEscape">
        <div v-if="totalCount > 6" class="bk-var-picker__search">
          <input
            v-model.trim="keyword"
            type="text"
            class="bk-var-picker__search-input"
            :placeholder="t('pipelineEditor.searchVariablePlaceholder')"
          />
        </div>

        <div v-if="filteredCustomVars.length" class="bk-var-picker__group">
          <div class="bk-var-picker__group-title">{{ t('pipelineEditor.customVariablesGroup') }}</div>
          <button
            v-for="item in filteredCustomVars"
            :key="item.token"
            type="button"
            class="bk-var-picker__item"
            role="menuitem"
            @click="selectToken(item.token)"
          >
            <code class="bk-var-picker__token">{{ item.token }}</code>
            <span class="bk-var-picker__label" :title="item.label">{{ item.label }}</span>
          </button>
        </div>

        <div v-if="filteredStepOutputs.length" class="bk-var-picker__group">
          <div class="bk-var-picker__group-title">{{ t('pipelineEditor.upstreamOutputsGroup') }}</div>
          <button
            v-for="item in filteredStepOutputs"
            :key="item.token"
            type="button"
            class="bk-var-picker__item"
            role="menuitem"
            @click="selectToken(item.token)"
          >
            <code class="bk-var-picker__token">{{ item.token }}</code>
            <span class="bk-var-picker__label" :title="item.label">{{ item.label }}</span>
          </button>
        </div>

        <div v-if="!hasFilteredItems" class="bk-var-picker__empty">
          {{ keyword ? t('pipelineEditor.noMatchingVariables') : t('pipelineEditor.noAvailableVariables') }}
        </div>
      </div>
    </ElPopover>
  </span>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElPopover } from 'element-plus'
import 'element-plus/theme-chalk/el-popover.css'
import { t } from '@/core/i18n'
import { isHiddenPipelineVariableType } from '@/modules/automation/utils/pipelineVariableVisibility.js'
import { pipelineApiKey } from './pipelineApiAdapter.js'

const OUTPUT_ATOM_CODES = new Set(['cmd-exec', 'gfs-script', 'jao-job', 'command', 'script', 'job'])

const props = defineProps({
  config: { type: Object, default: () => ({}) },
  stageId: { type: String, default: '' },
  jobId: { type: String, default: '' },
  taskId: { type: String, default: '' },
  includeFileName: { type: Boolean, default: true },
  disabled: { type: Boolean, default: false }
})

const emit = defineEmits(['select'])

const open = ref(false)
const keyword = ref('')
const triggerRef = ref(null)
const menuRef = ref(null)

const customVarItems = computed(() => {
  const vars = Array.isArray(props.config?.variables) ? props.config.variables : []
  const items = []
  for (const v of vars) {
    const key = String(v?.key || '').trim()
    if (!key || isHiddenPipelineVariableType(v.type)) continue
    const label = String(v?.label || key).trim()
    items.push({ token: `\${${key}}`, label })
    if (props.includeFileName && String(v?.type || '').trim().toLowerCase() === 'file') {
      items.push({
        token: `\${${key}.name}`,
        label: `${label} (${t('pipelineEditor.fileNameSuffix')})`
      })
    }
  }
  return items
})

const stepOutputItems = computed(() => {
  const stages = Array.isArray(props.config?.stages) ? props.config.stages : []
  const items = []
  const currentStageIndex = props.stageId
    ? stages.findIndex(s => s?.id === props.stageId)
    : stages.length

  for (let sIdx = 0; sIdx < stages.length; sIdx += 1) {
    if (currentStageIndex >= 0 && sIdx > currentStageIndex) break
    const stage = stages[sIdx]
    const jobs = Array.isArray(stage?.jobs) ? stage.jobs : []
    const usedJobKeys = new Set()

    for (const job of jobs) {
      const jobKey = pipelineApiKey(job, 'job', usedJobKeys)
      const isCurrentStage = currentStageIndex >= 0 && sIdx === currentStageIndex
      if (isCurrentStage && !props.taskId) continue
      if (isCurrentStage && props.jobId && job?.id !== props.jobId) continue

      const tasks = Array.isArray(job?.tasks) ? job.tasks : []
      const usedTaskKeys = new Set()
      for (const task of tasks) {
        const taskKey = pipelineApiKey(task, 'task', usedTaskKeys)
        if (isCurrentStage && props.taskId && task?.id === props.taskId) break
        const atomCode = String(task?.atomCode || task?.plugin || '').trim().toLowerCase()
        if (!OUTPUT_ATOM_CODES.has(atomCode)) continue
        items.push({
          token: `\${${jobKey}.${taskKey}.KEY}`,
          label: [stage?.name, job?.name, task?.name].filter(Boolean).join(' / ')
        })
      }
    }
  }
  return items
})

const totalCount = computed(
  () => customVarItems.value.length + stepOutputItems.value.length
)

function matchesKeyword(item) {
  const q = keyword.value.toLowerCase()
  if (!q) return true
  return item.token.toLowerCase().includes(q) || String(item.label || '').toLowerCase().includes(q)
}

const filteredCustomVars = computed(() => customVarItems.value.filter(matchesKeyword))
const filteredStepOutputs = computed(() => stepOutputItems.value.filter(matchesKeyword))
const hasFilteredItems = computed(
  () => filteredCustomVars.value.length > 0 || filteredStepOutputs.value.length > 0
)

function toggleOpen() {
  if (props.disabled) return
  open.value = !open.value
  if (open.value) keyword.value = ''
}

function focusMenu() {
  menuRef.value?.querySelector('input, button')?.focus({ preventScroll: true })
}

function closeAndFocusTrigger() {
  open.value = false
  triggerRef.value?.focus({ preventScroll: true })
}

function selectToken(token) {
  if (props.disabled) return
  closeAndFocusTrigger()
  emit('select', token)
}

watch(
  () => props.disabled,
  disabled => {
    if (disabled) open.value = false
  }
)

function handleDocumentClick(event) {
  if (!open.value) return
  if (!triggerRef.value?.contains(event.target) && !menuRef.value?.contains(event.target)) {
    open.value = false
  }
}

function handleEscape(event) {
  if (!open.value) return
  event.preventDefault()
  event.stopPropagation()
  closeAndFocusTrigger()
}

onMounted(() => {
  document.addEventListener('click', handleDocumentClick, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', handleDocumentClick, true)
})
</script>

<style scoped lang="scss">
.bk-var-picker {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}

.bk-var-picker__btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 6px;
  border: 1px solid var(--el-color-primary-light-6);
  border-radius: 4px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-size: 11px;
  line-height: 1.4;
  cursor: pointer;
  pointer-events: auto;

  &:hover:not(:disabled) {
    background: var(--el-color-primary);
    border-color: var(--el-color-primary);
    color: #ffffff;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.45;
  }
}

.bk-var-picker__icon {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-weight: 600;
}

.bk-var-picker__menu {
  max-height: min(280px, calc(100vh - 24px));
  overflow-y: auto;
  padding: 6px;
}

.bk-var-picker__search {
  margin-bottom: 6px;
}

.bk-var-picker__search-input {
  width: 100%;
  box-sizing: border-box;
  padding: 4px 8px;
  border: 1px solid var(--el-border-color);
  border-radius: 4px;
  background: var(--el-fill-color-blank);
  color: var(--el-text-color-primary);
  font-size: 12px;
  outline: none;

  &:focus {
    border-color: var(--el-color-primary);
  }
}

.bk-var-picker__group + .bk-var-picker__group {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--el-border-color-lighter);
}

.bk-var-picker__group-title {
  padding: 2px 6px 4px;
  font-size: 11px;
  font-weight: 600;
  color: var(--el-text-color-secondary);
}

.bk-var-picker__item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 6px;
  border: none;
  border-radius: 4px;
  background: transparent;
  text-align: left;
  cursor: pointer;

  &:hover {
    background: var(--el-fill-color-light);
  }
}

.bk-var-picker__token {
  font-size: 11px;
  color: var(--el-color-primary);
  flex-shrink: 0;
  max-width: 165px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bk-var-picker__label {
  font-size: 11px;
  color: var(--el-text-color-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bk-var-picker__empty {
  padding: 10px 6px;
  text-align: center;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>
