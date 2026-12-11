<template>
  <el-dialog
    v-model="visible"
    :title="t('patches.catalog.cutoffDialogTitle')"
    width="520px"
    append-to-body
    :close-on-click-modal="false"
    :close-on-press-escape="!saving"
    :show-close="!saving"
  >
    <div class="cutoff-dialog-body">
      <el-alert
        type="info"
        :closable="false"
        show-icon
        class="cutoff-alert"
      >
        <template #title>{{ t('patches.catalog.cutoffRuleTitle') }}</template>
        <ul class="cutoff-rule-list">
          <li>{{ t('patches.catalog.cutoffRuleMatch') }}</li>
          <li>{{ t('patches.catalog.cutoffRuleDefault') }}</li>
          <li>{{ t('patches.catalog.cutoffRuleRescan') }}</li>
        </ul>
      </el-alert>

      <el-form label-position="top" :disabled="!cutoffInfo || saving" class="cutoff-form">
        <el-form-item :label="t('patches.catalog.cutoffDateLabel')">
          <el-date-picker
            v-model="draftDate"
            type="date"
            format="YYYY-MM-DD"
            value-format="YYYY-MM-DD"
            clearable
            :placeholder="t('patches.catalog.cutoffDatePlaceholder')"
            style="width: 100%"
          />
        </el-form-item>

        <div v-if="cutoffInfo?.updatedBy || cutoffInfo?.updatedTime" class="cutoff-meta">
          <span v-if="cutoffInfo.updatedBy">
            {{ t('patches.catalog.cutoffUpdatedBy', { user: cutoffInfo.updatedBy }) }}
          </span>
          <span v-if="cutoffInfo.updatedTime">
            {{ t('patches.catalog.cutoffUpdatedTime', { time: formatUpdatedTime(cutoffInfo.updatedTime) }) }}
          </span>
        </div>
      </el-form>
    </div>

    <template #footer>
      <div class="cutoff-footer">
        <el-button
          v-if="cutoffInfo?.cutoffDate"
          type="warning"
          plain
          :disabled="saving"
          @click="handleClearCutoff"
        >
          {{ t('patches.catalog.cutoffClearAction') }}
        </el-button>
        <div class="cutoff-footer-right">
          <el-button :disabled="saving" @click="visible = false">
            {{ t('common.cancel') }}
          </el-button>
          <el-button type="primary" :disabled="!cutoffInfo" :loading="saving" @click="handleSave">
            {{ t('common.save') }}
          </el-button>
        </div>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { t } from '@/core/i18n'
import { patchLibraryApi } from '../../api'

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

const visible = defineModel({ type: Boolean, default: false })

const props = defineProps({
  cutoffInfo: {
    type: Object,
    default: null
  }
})

const emit = defineEmits(['saved'])

const draftDate = ref(null)
const saving = ref(false)

watch(
  visible,
  open => {
    if (open) {
      draftDate.value = props.cutoffInfo?.cutoffDate || null
    }
  },
  { immediate: true }
)

function formatUpdatedTime(value) {
  if (!value) return '-'
  return String(value).replace('T', ' ').slice(0, 19)
}

function extractErrorText(error, fallback) {
  const status = error?.response?.status
  if (status === 403 || error?.message === 'Access denied') {
    return t('patches.catalog.cutoffAdminOnly')
  }
  const data = error?.response?.data
  if (typeof data === 'string' && data.trim()) return data.trim()
  if (data && typeof data === 'object') {
    const msg = data.message || data.detail || data.error || data.title
    if (typeof msg === 'string' && msg.trim()) return msg.trim()
  }
  return error?.message || fallback
}

async function submitCutoff(value) {
  if (!props.cutoffInfo || saving.value) return
  const normalized = value ? String(value).trim() : null
  if (normalized && !DATE_PATTERN.test(normalized)) {
    ElMessage.error(t('patches.catalog.cutoffInvalidFormat'))
    return
  }

  saving.value = true
  try {
    const response = await patchLibraryApi.setCutoffDate(normalized)
    const data = response?.data?.data ?? response?.data ?? response ?? { cutoffDate: normalized }
    ElMessage.success(
      normalized
        ? t('patches.catalog.cutoffSavedSuccess', { date: normalized })
        : t('patches.catalog.cutoffClearedSuccess')
    )
    emit('saved', data)
    visible.value = false
  } catch (error) {
    ElMessage.error(extractErrorText(error, t('patches.catalog.cutoffSaveFailed')))
  } finally {
    saving.value = false
  }
}

function handleSave() {
  if (!draftDate.value && props.cutoffInfo?.cutoffDate) {
    void handleClearCutoff()
    return
  }
  void submitCutoff(draftDate.value)
}

async function handleClearCutoff() {
  if (!props.cutoffInfo?.cutoffDate || saving.value) return
  try {
    await ElMessageBox.confirm(t('patches.catalog.cutoffClearConfirm'), t('common.confirm'), {
      type: 'warning',
      closeOnClickModal: false,
      closeOnPressEscape: false
    })
    await submitCutoff(null)
  } catch {
    // cancelled
  }
}
</script>

<style scoped lang="scss">
.cutoff-dialog-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.cutoff-rule-list {
  margin: 6px 0 0;
  padding-left: 18px;
  line-height: 1.65;
  font-size: 12px;
}

.cutoff-form :deep(.el-form-item) {
  margin-bottom: 8px;
}

.cutoff-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.cutoff-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.cutoff-footer-right {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}
</style>
