<template>
  <el-dialog
    v-model="visible"
    :title="t('asset.editAsset')"
    width="1060px"
    :close-on-click-modal="false"
    :close-on-press-escape="false"
    :show-close="!saving"
    :before-close="handleBeforeClose"
  >
    <div v-loading="loading" class="asset-edit">
      <template v-if="!loading && visibleAttrs.length > 0">
        <el-form :model="formData" label-width="120px" class="asset-form" @submit.prevent>
          <el-row :gutter="20">
            <el-col :span="24">
              <el-form-item :label="t('asset.belongBusiness')" class="asset-form-item">
                <el-select
                  v-model="selectedBusinesses"
                  multiple
                  filterable
                  clearable
                  collapse-tags
                  collapse-tags-tooltip
                  :loading="businessLoading"
                  :disabled="!canEditBusiness || !businessLoaded || businessLoading || saving"
                  :placeholder="t('asset.selectBusinessesPlaceholder')"
                  style="width: 100%"
                >
                  <el-option
                    v-for="item in businessOptions"
                    :key="item.business"
                    :label="item.business"
                    :value="item.business"
                  />
                </el-select>
                <div v-if="businessLoadError" class="business-load-error">
                  <span>
                    {{ t('asset.businessAssignLoadFailedHint', { message: businessLoadError }) }}
                  </span>
                  <el-button
                    link
                    type="primary"
                    size="small"
                    :disabled="businessLoading || saving"
                    @click="retryLoadBusinesses"
                  >
                    {{ t('common.retry') }}
                  </el-button>
                </div>
                <div v-else class="business-field-hint">{{ t('asset.businessEditFieldHint') }}</div>
              </el-form-item>
            </el-col>
            <el-col v-for="attr in visibleAttrs" :key="attr.code" :span="12">
              <el-form-item :label="attr.title" :required="attr.required" class="asset-form-item">
                <template v-if="attr.editable">
                  <el-input
                    v-model="formData[attr.code]"
                    :placeholder="t('asset.attrPlaceholder', { name: attr.title })"
                    clearable
                    style="width: 100%"
                  />
                </template>
                <template v-else>
                  <span class="readonly-value">{{ formData[attr.code] || '-' }}</span>
                </template>
              </el-form-item>
            </el-col>
          </el-row>
        </el-form>
      </template>
      <el-empty v-else-if="!loading" :description="t('common.noData')" />
    </div>
    <template #footer>
      <el-button :disabled="saving" @click="handleClose">{{ t('common.cancel') }}</el-button>
      <el-button type="primary" :disabled="loading" :loading="saving" @click="handleSave">
        {{ t('common.save') }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { t } from '@/core/i18n'

import { ref, computed, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { assetApi, businessApi } from '../../api'
import { canWriteBusiness, extractBusinessErrorMessage } from '../../utils/businessRules'

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false
  },
  assetId: {
    type: String,
    default: ''
  }
})

const emit = defineEmits(['update:modelValue', 'saved'])

const visible = computed({
  get: () => props.modelValue,
  set: val => emit('update:modelValue', val)
})

const loading = ref(false)
const saving = ref(false)
const assetType = ref(null)
const formData = ref({})
const originalData = ref({})
const businessOptions = ref([])
const selectedBusinesses = ref([])
const originalBusinesses = ref([])
const businessLoading = ref(false)
const businessLoaded = ref(false)
const businessLoadError = ref('')
const canEditBusiness = computed(() => canWriteBusiness())
let detailRequestId = 0
let businessRequestId = 0

// 特殊处理：这些字段即使 editable 为 false 也允许编辑
const specialEditableFields = ['IP']

// 判断字段是否可编辑
const isFieldEditable = attr => {
  if (attr.editable) return true
  if (specialEditableFields.includes(attr.code)) return true
  return false
}

// 扁平化属性列表，忽略分组标题并保留原始顺序
const visibleAttrs = computed(() => {
  if (!assetType.value?.attrs) return []

  return assetType.value.attrs
    .filter(attr => attr.code && attr.input?.control !== 'hidden')
    .map(attr => ({
      ...attr,
      editable: isFieldEditable(attr)
    }))
})

const hasBusinessSelectionChanged = () => {
  const prev = [...originalBusinesses.value].sort()
  const next = [...selectedBusinesses.value].sort()
  if (prev.length !== next.length) return true
  return prev.some((item, idx) => item !== next[idx])
}

const loadBusinessState = async assetId => {
  if (!assetId) return
  const reqId = ++businessRequestId
  businessLoading.value = true
  businessLoaded.value = false
  businessLoadError.value = ''
  try {
    const [businesses, assetBiz] = await Promise.all([
      businessApi.listBusinesses(),
      businessApi.getAssetBusinesses(assetId)
    ])
    if (reqId !== businessRequestId || props.assetId !== assetId) return
    businessOptions.value = Array.isArray(businesses) ? businesses : []
    const currentBizList = Array.isArray(assetBiz?.businesses) ? [...assetBiz.businesses] : []
    originalBusinesses.value = currentBizList
    selectedBusinesses.value = [...currentBizList]
    businessLoaded.value = true
  } catch (error) {
    if (reqId !== businessRequestId || props.assetId !== assetId) return
    console.error('加载资产所属业务失败:', error)
    businessLoaded.value = false
    businessLoadError.value = extractBusinessErrorMessage(error, t('asset.businessLoadFailed'))
  } finally {
    if (reqId === businessRequestId) {
      businessLoading.value = false
    }
  }
}

const retryLoadBusinesses = () => {
  if (!props.assetId || businessLoading.value || saving.value) return
  loadBusinessState(props.assetId)
}

// 加载资产详情
const loadAssetDetail = async targetAssetId => {
  const reqId = ++detailRequestId
  loading.value = true
  try {
    const [attrs, typeInfo] = await Promise.all([
      assetApi.getAssetAttrs(targetAssetId),
      assetApi.getAssetTypeByAssetId(targetAssetId)
    ])
    if (reqId !== detailRequestId || props.assetId !== targetAssetId) return
    originalData.value = { ...attrs }
    formData.value = { ...attrs }
    assetType.value = typeInfo
  } catch (error) {
    if (reqId !== detailRequestId) return
    console.error('加载资产详情失败:', error)
    ElMessage.error(t('asset.assetDetailFailed'))
  } finally {
    if (reqId === detailRequestId) {
      loading.value = false
    }
  }
}

// 保存
const handleSave = async () => {
  if (saving.value || loading.value || !props.assetId) return

  // 在保存开始时快照资产 ID、属性与所属业务，防止异步期间表单重置导致误发 replace 空数组
  const targetAssetId = props.assetId
  const editRequestId = detailRequestId
  const attrsSnapshot = { ...formData.value }
  const businessesSnapshot = [...selectedBusinesses.value]

  let hasAttrChanges = false
  for (const key in attrsSnapshot) {
    if (attrsSnapshot[key] !== originalData.value[key]) {
      hasAttrChanges = true
      break
    }
  }
  const hasBizChanges =
    canEditBusiness.value && businessLoaded.value && hasBusinessSelectionChanged()

  if (!hasAttrChanges && !hasBizChanges) {
    ElMessage.info(t('asset.noChanges'))
    return
  }

  saving.value = true
  try {
    // 1. 先保存资产属性（原有接口）
    if (hasAttrChanges) {
      await assetApi.updateAssetAttrs(targetAssetId, attrsSnapshot)
      if (editRequestId === detailRequestId) {
        originalData.value = { ...attrsSnapshot }
      }
    }

    // 2. 再单独设置资产所属业务（mode=replace，仅使用保存前快照）
    if (hasBizChanges) {
      await businessApi.assignAssetBusinesses({
        ciIds: [targetAssetId],
        businesses: businessesSnapshot,
        mode: 'replace'
      })
      if (editRequestId === detailRequestId) {
        originalBusinesses.value = [...businessesSnapshot]
      }
    }

    ElMessage.success(t('asset.saved'))
    emit('saved')
    if (editRequestId === detailRequestId) {
      visible.value = false
    }
  } catch (error) {
    console.error('保存失败:', error)
    ElMessage.error(extractBusinessErrorMessage(error, t('asset.saveFailed')))
  } finally {
    saving.value = false
  }
}

const handleBeforeClose = done => {
  if (saving.value) return
  done()
}

// 关闭弹窗
const handleClose = () => {
  if (saving.value) return
  visible.value = false
}

const resetForm = () => {
  detailRequestId += 1
  businessRequestId += 1
  loading.value = false
  formData.value = {}
  originalData.value = {}
  assetType.value = null
  businessOptions.value = []
  selectedBusinesses.value = []
  originalBusinesses.value = []
  businessLoading.value = false
  businessLoaded.value = false
  businessLoadError.value = ''
}

watch(
  [visible, () => props.assetId],
  ([isVisible, assetId], previous, onCleanup) => {
    if (!isVisible || !assetId) return
    onCleanup(resetForm)
    void loadAssetDetail(assetId)
    void loadBusinessState(assetId)
  },
  { immediate: true }
)
</script>

<style scoped lang="scss">
.asset-edit {
  min-height: 200px;
  padding-right: 4px;
}

.asset-form {
  padding-top: 16px;
}

.asset-form-item {
  margin-bottom: 18px;
}

.business-field-hint {
  width: 100%;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
  margin-top: 4px;
}

.business-load-error {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-color-danger);
  margin-top: 4px;
}

.readonly-value {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  color: var(--el-text-color-secondary);
  font-size: 14px;
  line-height: 1.5;
  word-break: break-all;
}
</style>
