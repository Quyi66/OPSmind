<template>
  <el-dialog
    :model-value="modelValue"
    title="标记规避"
    width="580px"
    destroy-on-close
    :show-close="!submitting"
    :before-close="handleBeforeClose"
    :close-on-click-modal="false"
    :close-on-press-escape="false"
    @update:model-value="handleVisibleChange"
  >
    <div class="mitigation-dialog-body">
      <div class="selection-summary">
        <div class="selection-summary__main">
          已选择
          <strong>{{ normalizedStatusIds.length }}</strong>
          条漏洞记录
          <template v-if="summaryMetaText">（{{ summaryMetaText }}）</template>
        </div>
        <div class="selection-summary__hint">
          关联后，所选漏洞将标记为「已规避」，默认扫描结果和相关统计将不再包含这些漏洞。可在「规避方案」页面查看或移除关联，移除全部关联后，漏洞才会重新出现在默认扫描结果中。
        </div>
      </div>

      <el-form
        ref="formRef"
        :model="form"
        :rules="formRules"
        label-width="96px"
        size="small"
        @submit.prevent
      >
        <el-form-item label="关联方式" prop="mode">
          <el-radio-group v-model="form.mode" @change="handleModeChange">
            <el-radio-button value="create">新建方案</el-radio-button>
            <el-radio-button value="existing">关联已有方案</el-radio-button>
          </el-radio-group>
        </el-form-item>

        <template v-if="form.mode === 'create'">
          <el-form-item label="方案名称" prop="name">
            <el-input
              v-model="form.name"
              placeholder="请输入规避方案名称，如：关闭 sshd 端口转发"
              maxlength="128"
              show-word-limit
              clearable
            />
          </el-form-item>
          <el-form-item label="措施说明" prop="content">
            <el-input
              v-model="form.content"
              type="textarea"
              :rows="4"
              placeholder="请输入已采取的规避措施及操作说明，如：sshd_config 设置 AllowTcpForwarding no 并重启 sshd"
              maxlength="2000"
              show-word-limit
            />
          </el-form-item>
        </template>

        <template v-else>
          <el-form-item label="已有方案" prop="mitigationId">
            <div class="existing-select-row">
              <el-select
                v-model="form.mitigationId"
                filterable
                clearable
                :loading="listLoading"
                placeholder="请选择已有的规避方案"
                no-data-text="暂无已有规避方案，可切换为「新建方案」"
                style="flex: 1"
              >
                <el-option
                  v-for="item in existingList"
                  :key="item.id"
                  :label="item.name"
                  :value="item.id"
                >
                  <div class="mitigation-option">
                    <span class="mitigation-option__name" :title="item.name">{{ item.name }}</span>
                    <span class="mitigation-option__meta">
                      {{ item.hostCount ?? 0 }} 台主机 / {{ item.cveCount ?? 0 }} 个 CVE
                    </span>
                  </div>
                </el-option>
              </el-select>
              <el-button
                :loading="listLoading"
                title="刷新方案列表"
                @click="loadExistingMitigations"
              >
                刷新
              </el-button>
            </div>
          </el-form-item>

          <div v-if="selectedPlan" class="selected-plan-preview">
            <div class="selected-plan-preview__header">
              <span class="selected-plan-preview__title">{{ selectedPlan.name }}</span>
              <span class="selected-plan-preview__meta">
                {{ selectedPlan.hostCount ?? 0 }} 台主机 · {{ selectedPlan.cveCount ?? 0 }} 个 CVE
              </span>
            </div>
            <div class="selected-plan-preview__content">
              {{ selectedPlan.content || '暂无措施说明' }}
            </div>
            <div class="selected-plan-preview__footer">
              <span>创建人：{{ selectedPlan.createdBy || '-' }}</span>
              <span v-if="selectedPlan.createdAt">
                创建时间：{{ formatDateTime(selectedPlan.createdAt) }}
              </span>
            </div>
          </div>
        </template>
      </el-form>
    </div>

    <template #footer>
      <div class="dialog-footer">
        <el-button size="small" :disabled="submitting" @click="handleVisibleChange(false)">
          取消
        </el-button>
        <el-button
          type="primary"
          size="small"
          :loading="submitting"
          :disabled="normalizedStatusIds.length === 0"
          @click="handleSubmit"
        >
          确定标记
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { mitigationApi } from '../../api'
import { formatDateTime } from '../../composables/useFormatters'
import { extractMitigationErrorMessage, notifyMitigationChanged } from '../../utils/mitigation'

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false
  },
  statusIds: {
    type: Array,
    default: () => []
  },
  selectedRows: {
    type: Array,
    default: () => []
  }
})

const emit = defineEmits(['update:modelValue', 'success'])

const formRef = ref(null)
const submitting = ref(false)
const listLoading = ref(false)
const existingList = ref([])

const form = reactive({
  mode: 'create',
  name: '',
  content: '',
  mitigationId: ''
})

const normalizedStatusIds = computed(() =>
  Array.from(
    new Set(
      (Array.isArray(props.statusIds) ? props.statusIds : [])
        .map(id => String(id ?? '').trim())
        .filter(Boolean)
    )
  )
)

const summaryMetaText = computed(() => {
  const rows = Array.isArray(props.selectedRows) ? props.selectedRows : []
  if (!rows.length) return ''

  const hosts = new Set(
    rows
      .map(row => String(row?.host_key || row?.hostKey || row?.host_id || row?.hostId || '').trim())
      .filter(Boolean)
  )
  const cves = new Set(
    rows.map(row => String(row?.vul_id || row?.vulId || '').trim()).filter(Boolean)
  )

  const parts = []
  if (hosts.size > 0) parts.push(`涉及 ${hosts.size} 台主机`)
  if (cves.size > 0) parts.push(`${cves.size} 个 CVE`)
  return parts.join('、')
})

const selectedPlan = computed(() => {
  if (!form.mitigationId) return null
  return existingList.value.find(item => item.id === form.mitigationId) || null
})

const formRules = computed(() => {
  if (form.mode === 'create') {
    return {
      name: [
        {
          required: true,
          validator: (_rule, value, callback) => {
            if (!String(value || '').trim()) {
              callback(new Error('请输入规避方案名称'))
              return
            }
            callback()
          },
          trigger: 'blur'
        }
      ]
    }
  }

  return {
    mitigationId: [
      {
        required: true,
        message: '请选择已有规避方案',
        trigger: 'change'
      }
    ]
  }
})

function resetForm() {
  form.mode = 'create'
  form.name = ''
  form.content = ''
  form.mitigationId = ''
  nextTick(() => {
    formRef.value?.clearValidate()
  })
}

let dialogSessionId = 0
let listLoadSeq = 0
let activeSubmitSeq = 0

async function loadExistingMitigations() {
  const seq = ++listLoadSeq
  listLoading.value = true
  try {
    const res = await mitigationApi.list()
    if (seq !== listLoadSeq || !props.modelValue) return
    existingList.value = Array.isArray(res) ? res : []
  } catch (error) {
    if (seq !== listLoadSeq) return
    console.error('Failed to load mitigation list:', error)
    ElMessage.error(extractMitigationErrorMessage(error, '获取已有规避方案列表失败'))
    existingList.value = []
  } finally {
    if (seq === listLoadSeq) {
      listLoading.value = false
    }
  }
}

function handleBeforeClose(done) {
  if (submitting.value) return
  done()
}

function handleVisibleChange(visible) {
  if (!visible && submitting.value) return
  emit('update:modelValue', visible)
}

function handleModeChange(mode) {
  nextTick(() => {
    formRef.value?.clearValidate()
  })
  if (mode === 'existing' && existingList.value.length === 0 && !listLoading.value) {
    loadExistingMitigations()
  }
}

watch(
  () => props.modelValue,
  visible => {
    dialogSessionId += 1
    if (visible) {
      resetForm()
      loadExistingMitigations()
    } else {
      listLoadSeq += 1
      listLoading.value = false
      activeSubmitSeq += 1
      submitting.value = false
    }
  }
)

async function handleSubmit() {
  if (!formRef.value || submitting.value) return
  if (normalizedStatusIds.value.length === 0) {
    ElMessage.warning('请先选择至少一条漏洞记录')
    return
  }

  try {
    await formRef.value.validate()
  } catch {
    return
  }

  const sessionId = dialogSessionId
  const submitSeq = ++activeSubmitSeq
  const submitStatusIds = [...normalizedStatusIds.value]
  const submitMode = form.mode
  const submitName = form.name.trim()
  const submitContent = form.content.trim()
  const submitMitigationId = form.mitigationId
  const submitPlanName = selectedPlan.value?.name || ''

  submitting.value = true
  try {
    if (submitMode === 'create') {
      const created = await mitigationApi.create({
        name: submitName,
        content: submitContent,
        statusIds: submitStatusIds
      })
      notifyMitigationChanged()
      ElMessage.success(`已新建规避方案「${created?.name || submitName}」并关联漏洞`)
      if (sessionId === dialogSessionId && props.modelValue) {
        emit('success', {
          mode: 'create',
          mitigationId: created?.id ?? null,
          mitigationName: created?.name || submitName,
          addedCount: submitStatusIds.length
        })
        emit('update:modelValue', false)
      }
    } else {
      const added = await mitigationApi.addItems(submitMitigationId, submitStatusIds)
      const addedCount = typeof added === 'number' ? added : Number(added ?? 0)
      notifyMitigationChanged()
      if (Number.isFinite(addedCount) && addedCount === 0) {
        ElMessage.info(`所选漏洞已关联到「${submitPlanName || '该方案'}」，未产生重复关联`)
      } else {
        ElMessage.success(
          `已成功关联 ${Number.isFinite(addedCount) ? addedCount : submitStatusIds.length} 条漏洞到「${submitPlanName || '规避方案'}」`
        )
      }
      if (sessionId === dialogSessionId && props.modelValue) {
        emit('success', {
          mode: 'existing',
          mitigationId: submitMitigationId,
          mitigationName: submitPlanName,
          addedCount: Number.isFinite(addedCount) ? addedCount : submitStatusIds.length
        })
        emit('update:modelValue', false)
      }
    }
  } catch (error) {
    console.error('Failed to mark mitigation:', error)
    ElMessage.error(extractMitigationErrorMessage(error, '标记规避失败，请稍后重试'))
  } finally {
    if (submitSeq === activeSubmitSeq) {
      submitting.value = false
    }
  }
}
</script>

<style scoped lang="scss">
.mitigation-dialog-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.selection-summary {
  padding: 10px 14px;
  background: var(--el-fill-color-light);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
}

.selection-summary__main {
  font-size: 13px;
  color: var(--el-text-color-primary);
  margin-bottom: 4px;

  strong {
    color: var(--el-color-primary);
    font-weight: 600;
    margin: 0 2px;
  }
}

.selection-summary__hint {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  line-height: 1.5;
}

.existing-select-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.mitigation-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.mitigation-option__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mitigation-option__meta {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.selected-plan-preview {
  margin-left: 96px;
  padding: 12px 14px;
  background: var(--el-fill-color-lighter);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  font-size: 12px;
}

.selected-plan-preview__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 6px;
}

.selected-plan-preview__title {
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.selected-plan-preview__meta {
  flex-shrink: 0;
  color: var(--el-text-color-secondary);
}

.selected-plan-preview__content {
  color: var(--el-text-color-regular);
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 120px;
  overflow-y: auto;
  margin-bottom: 8px;
}

.selected-plan-preview__footer {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  color: var(--el-text-color-secondary);
}

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
