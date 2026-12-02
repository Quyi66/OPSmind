<template>
  <el-drawer
    :model-value="visible"
    :title="`执行预览 · ${pipeline?.name || ''}`"
    size="min(1260px, 88vw)"
    direction="rtl"
    append-to-body
    destroy-on-close
    class="bk-preview-drawer"
    :show-close="!interactionLocked"
    :close-on-press-escape="!interactionLocked"
    :close-on-click-modal="!interactionLocked"
    @update:model-value="onVisibilityChange"
  >
    <div v-if="pipeline && config" class="bk-preview-body" :class="{ 'is-locked': interactionLocked }">
      <div class="bk-preview-banner">
        <i class="fas fa-info-circle" aria-hidden="true" />
        <span>
          当前基于编排 <strong>v{{ version?.number }}</strong> 启动执行。
        </span>
      </div>

      <!-- 1. 基础启动配置 -->
      <section class="bk-preview-card">
        <header class="bk-preview-card__head">
          <strong>启动参数与说明</strong>
        </header>
        <el-form label-width="130px" size="small" require-asterisk-position="right" class="bk-preview-form" :disabled="interactionLocked">
          <div class="bk-preview-form-row bk-preview-form-row--single">
            <el-form-item label="执行备注">
              <el-input v-model.trim="form.note" placeholder="可选：记录本次执行说明" />
            </el-form-item>
          </div>
          <div v-if="paramVariables.length" class="bk-preview-vars-row">
            <el-form-item
              v-for="v in paramVariables"
              :key="v.key"
              :label="v.label || v.key"
              :required="Boolean(v.required)"
            >
              <!-- file 类型变量：对应后端 POST /files 上传 -->
              <div v-if="normalizeVarType(v.type) === 'file'" class="bk-preview-file-field">
                <label class="bk-file-pick-btn">
                  <input
                    type="file"
                    class="bk-file-native"
                    :disabled="interactionLocked"
                    @change="onVarFileUpload($event, v.key)"
                  />
                  <i class="fas fa-upload" aria-hidden="true" />
                  {{ uploadedFiles[v.key]?.name ? '重新上传' : '上传文件' }}
                </label>
                <span v-if="uploadedFiles[v.key]?.name" class="bk-file-badge" :title="uploadedFiles[v.key].name">
                  {{ uploadedFiles[v.key].name }}
                </span>
                <span v-else class="bk-file-placeholder">未上传（通过 ${{'{' + v.key + '}'}} 引用）</span>
              </div>

              <el-input
                v-else-if="v.secret && ['string', 'text', 'hosts'].includes(normalizeVarType(v.type))"
                v-model="form.customParams[v.key]"
                :placeholder="savedSecretKeys.has(v.key) ? '留空使用已保存的值' : `变量 ${v.key}`"
                type="password"
                autocomplete="new-password"
              />

              <!-- select 类型变量 -->
              <el-select
                v-else-if="normalizeVarType(v.type) === 'select'"
                v-model="form.customParams[v.key]"
                style="width: 100%"
                placeholder="请选择"
              >
                <el-option
                  v-for="opt in v.options || []"
                  :key="opt"
                  :label="opt"
                  :value="opt"
                />
              </el-select>

              <!-- boolean 类型变量 -->
              <el-switch
                v-else-if="normalizeVarType(v.type) === 'boolean'"
                v-model="form.customParams[v.key]"
              />

              <!-- text 类型变量 -->
              <el-input
                v-else-if="normalizeVarType(v.type) === 'text'"
                v-model="form.customParams[v.key]"
                type="textarea"
                :rows="2"
                :placeholder="`请输入 ${v.label || v.key}`"
              />

              <!-- hosts 类型变量 -->
              <el-input
                v-else-if="normalizeVarType(v.type) === 'hosts'"
                v-model="form.customParams[v.key]"
                placeholder="输入主机 ID，多个用逗号分隔"
              />

              <!-- string 默认类型 -->
              <el-input
                v-else
                v-model="form.customParams[v.key]"
                :placeholder="`变量 ${v.key}`"
              />
            </el-form-item>
          </div>
        </el-form>
      </section>

      <!-- 2. 选择可执行的插件 -->
      <section class="bk-preview-card bk-preview-card--canvas">
        <header class="bk-preview-card__head">
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">
            <strong>选择可执行的阶段与插件（取消勾选将在本次构建中跳过）</strong>
            <template v-if="remotePreviewSummary">
              <el-tag size="small" type="success" effect="plain">
                预计执行 {{ remotePreviewSummary.run }}
              </el-tag>
              <el-tag v-if="remotePreviewSummary.conditional" size="small" type="warning" effect="plain">
                条件执行 {{ remotePreviewSummary.conditional }}
              </el-tag>
              <el-tag v-if="remotePreviewSummary.skip" size="small" type="info" effect="plain">
                将跳过 {{ remotePreviewSummary.skip }}
              </el-tag>
            </template>
            <span v-else-if="previewPending" role="status" class="bk-file-placeholder">正在预览…</span>
          </div>
          <div class="bk-preview-check-actions">
            <el-button size="small" link type="primary" :disabled="interactionLocked" @click="skippedTaskPaths = []">全选</el-button>
            <el-button size="small" link :disabled="interactionLocked" @click="skipAllOptional">仅保留必需核心步骤</el-button>
          </div>
        </header>

        <el-alert v-if="previewError" type="error" :title="previewError" :closable="false" show-icon />
        <PipelineCanvas
          :config="config"
          :preview-decisions="previewDecisions"
          :preview-reasons="previewReasons"
          :preview-locked="interactionLocked"
          mode="preview"
          :show-trigger-stage="false"
          compact
          v-model:skipped-task-paths="skippedTaskPaths"
        />
      </section>
    </div>

    <template #footer>
      <div class="bk-preview-footer">
        <div class="bk-preview-footer__actions">
          <el-button :disabled="interactionLocked" @click="onVisibilityChange(false)">取消</el-button>
          <el-button type="primary" :loading="interactionLocked || isAnyFileUploading" @click="confirmLaunch">
            <i v-if="!interactionLocked && !isAnyFileUploading" class="fas fa-play" style="margin-right: 5px" aria-hidden="true" />
            {{ isAnyFileUploading ? '文件上传中...' : '执行构建' }}
          </el-button>
        </div>
      </div>
    </template>
  </el-drawer>
</template>

<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import PipelineCanvas from './PipelineCanvas.vue'
import { latestVersion, makeId, normalizeConfig } from './pipelineDemoModel.js'
import {
  extractPipelineErrorMessage,
  previewPipelineBuild,
  unwrapPipelineData,
  uploadPipelineFile
} from '@/modules/automation/api/pipeline'
import { isPipelineNodeSkipped, pipelineNodePath, toSkipPaths } from './pipelineApiAdapter.js'

const props = defineProps({
  visible: { type: Boolean, default: false },
  pipeline: { type: Object, default: null },
  trigger: { type: String, default: 'manual' },
  defaultEnvironment: { type: String, default: '' },
  runningCount: { type: Number, default: 0 },
  launching: { type: Boolean, default: false }
})

const emit = defineEmits(['update:visible', 'launch'])

const version = computed(() => (props.pipeline ? latestVersion(props.pipeline) : null))
const config = computed(() => (version.value ? normalizeConfig(version.value.config) : null))
const paramVariables = computed(() => (config.value?.variables || []).filter(v => v.isParam))
const savedSecretKeys = computed(() => new Set(
  props.pipeline?.isRemote
    ? paramVariables.value.filter(v => v.secret && v.defaultValue === '******').map(v => v.key)
    : []
))

const skippedTaskPaths = ref([])
const uploadedFiles = reactive({})
const form = reactive({
  note: '',
  customParams: {}
})

function normalizeVarType(type) {
  const t = String(type || 'string').toLowerCase()
  if (t === 'enum' || t === 'select') return 'select'
  if (t === 'textarea' || t === 'text') return 'text'
  if (t === 'boolean') return 'boolean'
  if (t === 'hosts') return 'hosts'
  if (t === 'file') return 'file'
  return 'string'
}

const pendingUploads = reactive(new Map())
const isAnyFileUploading = computed(() => pendingUploads.size > 0)
const confirming = ref(false)
const interactionLocked = computed(() => confirming.value || props.launching)
const previewPending = ref(false)
const previewError = ref('')
const previewDecisions = ref({})
const previewReasons = ref({})
let previewDebounceTimer = null
let previewRequestId = 0
let completedPreviewRequestId = -1
let previewPromise = null

const remotePreviewSummary = computed(() => {
  const counts = { run: 0, conditional: 0, skip: 0 }
  for (const action of Object.values(previewDecisions.value)) counts[action.toLowerCase()] += 1
  return counts.run + counts.conditional + counts.skip > 0 ? counts : null
})

function mapPreviewDecisions(body) {
  const decisions = Object.create(null)
  const reasons = Object.create(null)
  const walk = (items, parentPath = '') => {
    if (!Array.isArray(items)) return
    for (const item of items) {
      if (!item) continue
      const path = item.path || (parentPath && item.key ? `${parentPath}/${item.key}` : item.key)
      if (!path) continue
      const action = String(item.action || '').toUpperCase()
      if (action === 'RUN' || action === 'CONDITIONAL' || action === 'SKIP') decisions[path] = action
      if (item.reason) reasons[path] = String(item.reason)
      walk(item.jobs, path)
      walk(item.tasks, path)
    }
  }
  walk(body?.stages ?? body)
  return { decisions, reasons }
}

function missingRequiredParameter() {
  return paramVariables.value.find(v => v.required && !savedSecretKeys.value.has(v.key) &&
    String(form.customParams[v.key] ?? '').trim() === '')
}

function getLaunchParameters() {
  return Object.fromEntries(Object.entries(form.customParams).filter(([key, value]) =>
    value !== '' || !savedSecretKeys.value.has(key)
  ))
}

function refreshRemotePreview(requestId) {
  if (requestId !== previewRequestId) return Promise.resolve(false)
  if (completedPreviewRequestId === requestId) return Promise.resolve(true)
  if (previewPromise) return previewPromise

  previewPending.value = true
  previewError.value = ''
  previewPromise = previewPipelineBuild(props.pipeline.id, {
    params: getLaunchParameters(),
    skip: toSkipPaths(config.value, skippedTaskPaths.value)
  }).then(res => {
    if (requestId !== previewRequestId) return false
    const mapped = mapPreviewDecisions(unwrapPipelineData(res))
    previewDecisions.value = mapped.decisions
    previewReasons.value = mapped.reasons
    completedPreviewRequestId = requestId
    return true
  }).catch(err => {
    if (requestId === previewRequestId) {
      previewError.value = extractPipelineErrorMessage(err, '获取执行预览失败，请重试')
    }
    return false
  }).finally(() => {
    if (requestId === previewRequestId) {
      previewPending.value = false
      previewPromise = null
    }
  })
  return previewPromise
}

function invalidateRemotePreview() {
  previewRequestId += 1
  if (previewDebounceTimer !== null) window.clearTimeout(previewDebounceTimer)
  previewDebounceTimer = null
  previewPromise = null
  previewPending.value = false
  previewError.value = ''
  previewDecisions.value = {}
  previewReasons.value = {}
}

function scheduleRemotePreview() {
  invalidateRemotePreview()
  if (!props.visible || !props.pipeline?.isRemote || !config.value || missingRequiredParameter()) return
  const requestId = previewRequestId
  previewDebounceTimer = window.setTimeout(() => {
    previewDebounceTimer = null
    void refreshRemotePreview(requestId)
  }, 220)
}

watch([skippedTaskPaths, () => form.customParams], scheduleRemotePreview, { deep: true })

async function onVarFileUpload(event, key) {
  const input = event.target
  const file = input.files?.[0]
  if (!file) return
  input.value = ''
  if (interactionLocked.value) return
  if (props.pipeline?.isRemote) {
    delete uploadedFiles[key]
    form.customParams[key] = ''
    const upload = Symbol()
    pendingUploads.set(key, upload)
    try {
      const res = await uploadPipelineFile(file)
      if (pendingUploads.get(key) !== upload) return
      const meta = unwrapPipelineData(res) || {}
      const fileId = String(meta.id || '')
      if (!fileId) throw new Error('文件上传成功但未返回文件 ID')
      uploadedFiles[key] = { id: fileId, name: meta.name || file.name, size: meta.size || file.size }
      // 对齐接口文档 3.4：file 变量启动参数直接传上传返回的 id
      form.customParams[key] = fileId
      ElMessage.success(`文件「${uploadedFiles[key].name}」上传成功`)
    } catch (err) {
      if (pendingUploads.get(key) === upload) {
        ElMessage.error(extractPipelineErrorMessage(err, '文件上传失败'))
      }
    } finally {
      if (pendingUploads.get(key) === upload) pendingUploads.delete(key)
    }
    return
  }
  const fileId = makeId('file')
  uploadedFiles[key] = { id: fileId, name: file.name, size: file.size }
  form.customParams[key] = `/sjxy-console/workflow/api/workflow/pipeline/files/${fileId}/download`
  form.customParams[`${key}.name`] = file.name
}

watch(
  () => [props.visible, props.pipeline?.id, version.value?.number],
  ([open]) => {
    invalidateRemotePreview()
    pendingUploads.clear()
    if (!open || !config.value) return
    form.note = ''
    skippedTaskPaths.value = []
    restoreDefaults()
    scheduleRemotePreview()
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  invalidateRemotePreview()
  pendingUploads.clear()
})

function restoreDefaults() {
  const next = {}
  Object.keys(uploadedFiles).forEach(k => delete uploadedFiles[k])
  for (const v of paramVariables.value) {
    const t = normalizeVarType(v.type)
    if (savedSecretKeys.value.has(v.key)) next[v.key] = ''
    else if (t === 'boolean') next[v.key] = Boolean(v.defaultValue === true || v.defaultValue === 'true')
    else next[v.key] = v.defaultValue ?? ''
  }
  form.customParams = next
}

function skipAllOptional() {
  skippedTaskPaths.value = (config.value?.stages || []).flatMap(stage =>
    (stage.jobs || []).flatMap(job =>
      (job.tasks || []).filter(task => !task.fixed).map(task => pipelineNodePath(stage, job, task))
    )
  )
}

function onVisibilityChange(visible) {
  if (!interactionLocked.value) emit('update:visible', visible)
}

function findReviewStageWithoutRunnableTasks(skipPaths) {
  return (config.value?.stages || []).find(stage => {
    if (stage.checkIn?.mode !== 'manual') return false
    const stagePath = pipelineNodePath(stage)
    if (previewDecisions.value[stagePath] === 'SKIP' ||
        !skipPaths.some(path => path.startsWith(`${stagePath}/`))) return false

    return !(stage.jobs || []).some(job => {
      if (previewDecisions.value[pipelineNodePath(stage, job)] === 'SKIP') return false
      return (job.tasks || []).some(task => {
        const path = pipelineNodePath(stage, job, task)
        return !isPipelineNodeSkipped(skipPaths, path) && previewDecisions.value[path] !== 'SKIP'
      })
    })
  })
}

async function confirmLaunch() {
  if (interactionLocked.value) return
  if (isAnyFileUploading.value) {
    ElMessage.warning('文件正在上传中，请等待上传完成后再执行构建')
    return
  }
  const missingParam = missingRequiredParameter()
  if (missingParam) {
    ElMessage.warning(`请填写必填变量「${missingParam.label || missingParam.key}」`)
    return
  }
  confirming.value = true
  try {
    if (props.pipeline?.isRemote && !(await refreshRemotePreview(previewRequestId))) return
    const skipPaths = toSkipPaths(config.value || {}, skippedTaskPaths.value)
    const reviewStage = props.pipeline?.isRemote && findReviewStageWithoutRunnableTasks(skipPaths)
    if (reviewStage) {
      ElMessage.warning(`审核阶段「${reviewStage.name}」至少保留一个可执行步骤，或通过阶段复选框明确跳过整个阶段`)
      return
    }
    const skippedStepIds = props.pipeline?.isRemote
      ? []
      : (config.value?.stages || []).flatMap(stage =>
          (stage.jobs || []).flatMap(job => (job.tasks || [])
            .filter(task => isPipelineNodeSkipped(skipPaths, pipelineNodePath(stage, job, task)))
            .map(task => task.id))
        )
    emit('launch', {
      trigger: props.trigger,
      note: form.note,
      customParams: getLaunchParameters(),
      skippedStepIds,
      skipPaths
    })
  } finally {
    confirming.value = false
  }
}
</script>

<style scoped lang="scss">
.bk-preview-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
  overflow: hidden;
  min-width: 0;

  &.is-locked {
    pointer-events: none;
    opacity: 0.7;
  }
}

.bk-preview-banner {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: 6px;
  background: var(--el-color-primary-light-9);
  color: var(--el-text-color-primary);
  font-size: 12px;

  i {
    color: var(--el-color-primary);
  }
}

.bk-preview-card {
  flex-shrink: 0;
  min-width: 0;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-bg-color);
  overflow: hidden;
}

.bk-preview-card--canvas {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;

  :deep(.bk-canvas-wrapper) {
    flex: 1;
    min-height: 0;
    border: none;
    border-radius: 0;
  }
}

.bk-preview-card__head {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 14px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  font-size: 13px;
  color: var(--el-text-color-primary);
}

.bk-preview-form {
  padding: 12px 14px;

  :deep(.el-form-item) {
    margin-bottom: 0;
  }
}

.bk-preview-form-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}

.bk-preview-form-row--single {
  grid-template-columns: minmax(0, 1fr);
}

.bk-preview-vars-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 16px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed var(--el-border-color-lighter);
}

.bk-preview-file-field {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
}

.bk-file-pick-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 4px;
  border: 1px solid var(--el-color-primary-light-5);
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-size: 12px;
  cursor: pointer;
  flex-shrink: 0;

  &:hover {
    background: var(--el-color-primary);
    color: #ffffff;
  }
}

.bk-file-native {
  display: none;
}

.bk-file-badge {
  font-size: 12px;
  color: var(--el-text-color-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bk-file-placeholder {
  font-size: 11px;
  color: var(--el-text-color-placeholder);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bk-concurrent-badge {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--el-color-warning-light-9);
  border: 1px solid var(--el-color-warning-light-5);
  color: var(--el-color-warning-dark-2);
  font-size: 11px;
  font-weight: 500;
}

.bk-preview-check-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.bk-preview-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  width: 100%;
}

.bk-random-fail-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid var(--el-color-warning-light-5);
  background: var(--el-color-warning-light-9);
  color: var(--el-color-warning-dark-2);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  user-select: none;
  transition: border-color 0.15s ease, background-color 0.15s ease, box-shadow 0.15s ease;

  i {
    font-size: 11px;
    color: var(--el-color-warning);
  }

  &.is-active {
    border-color: var(--el-color-warning);
    background: var(--el-color-warning-light-8);
    box-shadow: 0 0 0 2px var(--el-color-warning-light-9);
    font-weight: 600;
  }
}

.bk-random-fail-hint {
  margin-right: auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--el-color-warning-dark-2);

  i {
    color: var(--el-color-warning);
  }
}

.bk-preview-footer__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
