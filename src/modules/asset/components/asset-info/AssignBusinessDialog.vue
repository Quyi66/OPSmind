<template>
  <el-dialog
    v-model="visible"
    :title="t('asset.assignBusinessTitle')"
    width="520px"
    :close-on-click-modal="false"
    :close-on-press-escape="false"
    :show-close="!saving"
    :before-close="handleBeforeClose"
  >
    <div class="assign-business-body">
      <el-alert
        v-if="exceedsLimit"
        type="error"
        :closable="false"
        show-icon
        style="margin-bottom: 16px"
        :title="t('asset.businessAssignLimitExceeded', { max: MAX_ASSIGN_ASSETS, count: ciIds.length })"
      />
      <el-alert
        v-else
        type="info"
        :closable="false"
        show-icon
        style="margin-bottom: 16px"
        :title="t('asset.businessAssignSelectedHint', { count: ciIds.length })"
      />

      <el-form
        ref="formRef"
        :model="formData"
        :rules="formRules"
        :disabled="saving"
        :validate-on-rule-change="false"
        label-position="top"
        @submit.prevent
      >
        <el-form-item :label="t('asset.businessAssignMode')" prop="mode">
          <el-radio-group v-model="formData.mode">
            <el-radio value="add">{{ t('asset.businessAssignModeAdd') }}</el-radio>
            <el-radio value="remove">{{ t('asset.businessAssignModeRemove') }}</el-radio>
            <el-radio value="replace">{{ t('asset.businessAssignModeReplace') }}</el-radio>
          </el-radio-group>
          <div class="field-hint">{{ modeDescription }}</div>
        </el-form-item>

        <el-form-item :label="t('asset.belongBusiness')" prop="businesses">
          <el-select
            v-model="formData.businesses"
            multiple
            filterable
            clearable
            collapse-tags
            collapse-tags-tooltip
            :loading="loadingBusinesses"
            :placeholder="t('asset.selectBusinessesPlaceholder')"
            style="width: 100%"
          >
            <el-option
              v-for="item in businessOptions"
              :key="item.business"
              :label="item.business"
              :value="item.business"
            >
              <div class="business-option-row">
                <span>{{ item.business }}</span>
                <span class="business-option-count">
                  {{ t('asset.hostCount', { count: item.assetCount ?? 0 }) }}
                </span>
              </div>
            </el-option>
          </el-select>
          <div class="field-hint">{{ t('asset.businessMustExistHint') }}</div>
        </el-form-item>
      </el-form>
    </div>

    <template #footer>
      <el-button :disabled="saving" @click="handleClose">{{ t('common.cancel') }}</el-button>
      <el-button
        type="primary"
        :loading="saving"
        :disabled="exceedsLimit || ciIds.length === 0"
        @click="handleSave"
      >
        {{ t('common.save') }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { t } from '@/core/i18n'
import { useLocalizedValidation } from '@/core/i18n/validation'
import { businessApi } from '../../api'
import { MAX_ASSIGN_ASSETS, extractBusinessErrorMessage } from '../../utils/businessRules'

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false
  },
  ciIds: {
    type: Array,
    default: () => []
  }
})

const emit = defineEmits(['update:modelValue', 'saved'])

const visible = computed({
  get: () => props.modelValue,
  set: val => emit('update:modelValue', val)
})

const formRef = ref(null)
useLocalizedValidation(formRef)

const loadingBusinesses = ref(false)
const saving = ref(false)
const businessOptions = ref([])
let dialogVersion = 0

const formData = ref({
  mode: 'add',
  businesses: []
})

const exceedsLimit = computed(() => props.ciIds.length > MAX_ASSIGN_ASSETS)

const modeDescription = computed(() => {
  if (formData.value.mode === 'add') return t('asset.businessAssignModeAddHint')
  if (formData.value.mode === 'remove') return t('asset.businessAssignModeRemoveHint')
  return t('asset.businessAssignModeReplaceHint')
})

const formRules = computed(() => ({
  mode: [{ required: true, message: t('asset.selectOperation'), trigger: 'change' }],
  businesses:
    formData.value.mode === 'replace'
      ? []
      : [
          {
            type: 'array',
            required: true,
            min: 1,
            message: t('asset.selectBusinessesRequired'),
            trigger: 'change'
          }
        ]
}))

const loadBusinesses = async activeDialog => {
  loadingBusinesses.value = true
  try {
    const list = await businessApi.listBusinesses()
    if (activeDialog === dialogVersion) {
      businessOptions.value = Array.isArray(list) ? list : []
    }
  } catch (error) {
    if (activeDialog !== dialogVersion) return
    console.error('加载业务列表失败:', error)
    ElMessage.error(extractBusinessErrorMessage(error, t('asset.businessLoadFailed')))
  } finally {
    if (activeDialog === dialogVersion) loadingBusinesses.value = false
  }
}

const handleSave = async () => {
  if (!visible.value || saving.value || exceedsLimit.value) return
  if (!props.ciIds.length) {
    ElMessage.warning(t('asset.selectAssetsBusiness'))
    return
  }

  const activeDialog = dialogVersion
  const payload = {
    ciIds: [...props.ciIds],
    businesses: [...formData.value.businesses],
    mode: formData.value.mode
  }
  saving.value = true
  try {
    const valid = await formRef.value?.validate().catch(() => false)
    if (!valid || activeDialog !== dialogVersion || !visible.value) return

    const res = await businessApi.assignAssetBusinesses(payload)
    const updated = Number(res?.updated ?? payload.ciIds.length)
    ElMessage.success(t('asset.businessAssignedSuccess', { count: updated }))
    if (activeDialog === dialogVersion && visible.value) visible.value = false
    emit('saved')
  } catch (error) {
    console.error('设置资产所属业务失败:', error)
    ElMessage.error(extractBusinessErrorMessage(error, t('asset.saveFailed')))
  } finally {
    saving.value = false
  }
}

const handleBeforeClose = done => {
  if (!saving.value) done()
}

const handleClose = () => {
  if (!saving.value) visible.value = false
}

watch(
  [visible, () => props.ciIds],
  ([isVisible]) => {
    dialogVersion += 1
    if (!isVisible) return

    formData.value = { mode: 'add', businesses: [] }
    businessOptions.value = []
    formRef.value?.clearValidate?.()
    loadBusinesses(dialogVersion)
  },
  { immediate: true }
)
</script>

<style scoped lang="scss">
.field-hint {
  width: 100%;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
  margin-top: 4px;
}

.business-option-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.business-option-count {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>
