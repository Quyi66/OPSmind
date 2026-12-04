<template>
  <el-drawer
    :model-value="visible"
    :title="t('pipeline.preview.title', { name: pipeline?.name || '' })"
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
          {{ t('pipeline.preview.version', { version: 'v' + version?.number }) }}
        </span>
      </div>

      <!-- 1. 基础启动配置 -->
      <section class="bk-preview-card">
        <header class="bk-preview-card__head">
          <strong>{{ t('pipeline.preview.parameters') }}</strong>
        </header>
        <el-form label-width="130px" size="small" require-asterisk-position="right" class="bk-preview-form" :disabled="interactionLocked">
          <div class="bk-preview-form-row bk-preview-form-row--single">
            <el-form-item :label="t('pipeline.preview.note')">
              <el-input v-model.trim="form.note" :placeholder="t('pipeline.preview.noteHint')" />
            </el-form-item>
          </div>
          <div v-if="visibleParamVariables.length" class="bk-preview-vars-row">
            <el-form-item
              v-for="v in visibleParamVariables"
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
                  {{ (uploadedFiles[v.key]?.name || form.customParams[v.key]) ? t('pipeline.preview.uploadAgain') : t('pipeline.preview.upload') }}
                </label>
                <span v-if="uploadedFiles[v.key]?.name" class="bk-file-badge" :title="uploadedFiles[v.key].name">
                  {{ uploadedFiles[v.key].name }}
                </span>
                <span
                  v-else-if="form.customParams[v.key]"
                  class="bk-file-badge"
                  :title="String(form.customParams[v.key])"
                >
                  {{ formatPreviewFileLabel(form.customParams[v.key]) }}
                </span>
                <span v-else class="bk-file-placeholder">{{ t('pipeline.preview.noFile') }}</span>
              </div>

              <el-input
                v-else-if="v.secret && ['string', 'text', 'hosts'].includes(normalizeVarType(v.type))"
                v-model="form.customParams[v.key]"
                :placeholder="savedSecretKeys.has(v.key) ? t('pipeline.preview.keepSecret') : t('pipeline.preview.variable', { name: v.key })"
                type="password"
                autocomplete="new-password"
              />

              <!-- select 类型变量 -->
              <el-select
                v-else-if="normalizeVarType(v.type) === 'select'"
                v-model="form.customParams[v.key]"
                style="width: 100%"
                :placeholder="t('pipeline.preview.select')"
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
                :placeholder="t('pipeline.preview.enterVariable', { name: v.label || v.key })"
              />

              <!-- hosts 类型变量 -->
              <PipelineHostsVarInput
                v-else-if="normalizeVarType(v.type) === 'hosts'"
                v-model="form.customParams[v.key]"
                :disabled="interactionLocked"
              />

              <!-- string 默认类型 -->
              <el-input
                v-else
                v-model="form.customParams[v.key]"
                :placeholder="t('pipeline.preview.variable', { name: v.key })"
              />
            </el-form-item>
          </div>
          <div v-if="readonlyVariables.length" class="bk-preview-readonly-vars">
            <button
              type="button"
              class="bk-readonly-vars-toggle"
              :aria-expanded="readonlyVarsExpanded"
              @click="readonlyVarsExpanded = !readonlyVarsExpanded"
            >
              <i
                class="fas"
                :class="readonlyVarsExpanded ? 'fa-chevron-down' : 'fa-chevron-right'"
                aria-hidden="true"
              />
              <span>{{ t('pipeline.preview.readonlyVariables', { count: readonlyVariables.length }) }}</span>
            </button>
            <div v-if="readonlyVarsExpanded" class="bk-readonly-vars-grid">
              <div v-for="v in readonlyVariables" :key="v.key" class="bk-readonly-var-item">
                <span class="bk-readonly-var-name">
                  <strong>{{ v.label || v.key }}</strong>
                  <code>{{ v.key }}</code>
                </span>
                <span class="bk-readonly-var-value" :title="formatReadonlyVariableValue(v)">
                  {{ formatReadonlyVariableValue(v) }}
                </span>
              </div>
            </div>
          </div>
        </el-form>
      </section>

      <!-- 2. 选择可执行的插件 -->
      <section class="bk-preview-card bk-preview-card--canvas">
        <header class="bk-preview-card__head">
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">
            <strong>{{ t('pipeline.preview.taskSelection') }}</strong>
            <template v-if="remotePreviewSummary">
              <el-tag size="small" type="success" effect="plain">
                {{ t('pipeline.preview.expected', { count: remotePreviewSummary.run }) }}
              </el-tag>
              <el-tag v-if="remotePreviewSummary.conditional" size="small" type="warning" effect="plain">
                {{ t('pipeline.preview.conditional', { count: remotePreviewSummary.conditional }) }}
              </el-tag>
              <el-tag v-if="remotePreviewSummary.skip" size="small" type="info" effect="plain">
                {{ t('pipeline.preview.skip', { count: remotePreviewSummary.skip }) }}
              </el-tag>
            </template>
            <span v-else-if="previewPending" role="status" class="bk-file-placeholder">{{ t('pipeline.preview.loading') }}</span>
          </div>
          <div class="bk-preview-check-actions">
            <el-button
              size="small"
              plain
              type="primary"
              :disabled="interactionLocked || skippedTaskPaths.length === 0"
              @click="skippedTaskPaths = []"
            >
              {{ t('pipeline.preview.selectAll') }}
            </el-button>
            <el-button
              v-if="hasFixedTasks && optionalTaskPaths.length"
              size="small"
              plain
              :disabled="interactionLocked || onlyFixedTasksSelected"
              @click="skipAllOptional"
            >
              {{ t('pipeline.preview.requiredOnly') }}
            </el-button>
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
          <el-button :disabled="interactionLocked" @click="onVisibilityChange(false)">{{ t('pipeline.preview.cancel') }}</el-button>
          <el-button type="primary" :loading="interactionLocked || isAnyFileUploading" @click="confirmLaunch">
            <i v-if="!interactionLocked && !isAnyFileUploading" class="fas fa-play" style="margin-right: 5px" aria-hidden="true" />
            {{ isAnyFileUploading ? t('pipeline.preview.uploading') : t('pipeline.preview.run') }}
          </el-button>
        </div>
      </div>
    </template>
  </el-drawer>
</template>

<script setup>
import { message, messageRef } from '@/core/i18n/feedback'
import { t } from '@/core/i18n'
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import PipelineCanvas from './PipelineCanvas.vue'
import PipelineHostsVarInput from './PipelineHostsVarInput.vue'
import { latestVersion, makeId, normalizeConfig } from './pipelineModel.js'
import {
  extractPipelineErrorMessage,
  previewPipelineBuild,
  unwrapPipelineData,
  uploadPipelineFile
} from '@/modules/automation/api/pipeline'
import { isPipelineNodeSkipped, pipelineNodePath, toSkipPaths } from './pipelineApiAdapter.js'
import { getPipelineFileName, rememberPipelineFileMeta } from './pipelineFileMeta.js'
import { isHiddenPipelineVariableType } from '@/modules/automation/utils/pipelineVariableVisibility.js'
import { getHostDisplayLabel, resolveHostIds } from './usePipelineHostLabels.js'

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
const visibleParamVariables = computed(() =>
  paramVariables.value.filter(v => !isHiddenPipelineVariableType(v.type))
)
const readonlyVariables = computed(() =>
  (config.value?.variables || []).filter(v => !v.isParam && !isHiddenPipelineVariableType(v.type))
)
const readonlyVarsExpanded = ref(false)
const savedSecretKeys = computed(() => new Set(
  props.pipeline?.isRemote
    ? paramVariables.value.filter(v => v.secret && v.defaultValue === '******').map(v => v.key)
    : []
))

function formatPreviewFileLabel(fileId) {
  const id = String(fileId || '').trim()
  if (!id) return ''
  return getPipelineFileName(id) || t('pipeline.preview.defaultFileId', { id })
}

function formatReadonlyVariableValue(variable) {
  if (!variable) return '—'
  if (variable.secret) return '******'
  const varType = normalizeVarType(variable.type)
  const raw = variable.defaultValue ?? variable.value
  if (varType === 'boolean') {
    return raw === true || String(raw).trim().toLowerCase() === 'true' ? 'true' : 'false'
  }
  if (varType === 'hosts') {
    const ids = String(raw ?? '')
      .replaceAll('，', ',')
      .split(',')
      .map(item => item.trim())
      .filter(Boolean)
    if (!ids.length) return '—'
    return ids.map(id => getHostDisplayLabel(id)).join(', ')
  }
  if (varType === 'file') {
    const id = String(raw ?? '').trim()
    return id ? formatPreviewFileLabel(id) : '—'
  }
  const text = String(raw ?? '').trim()
  return text || '—'
}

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
const previewError = messageRef()
const previewDecisions = ref({})
const previewReasons = ref({})
let previewDebounceTimer = null
let previewRequestId = 0
let completedPreviewRequestId = -1
let previewPromise = null

const previewTasks = computed(() => (config.value?.stages || []).flatMap(stage => {
  const stagePath = pipelineNodePath(stage)
  return (stage.jobs || []).flatMap(job => {
    const jobPath = pipelineNodePath(stage, job)
    return (job.tasks || []).map(task => ({
      stagePath,
      jobPath,
      path: pipelineNodePath(stage, job, task),
      fixed: Boolean(task.fixed)
    }))
  })
}))

const optionalTaskPaths = computed(() => previewTasks.value.filter(task => !task.fixed).map(task => task.path))
const hasFixedTasks = computed(() => optionalTaskPaths.value.length < previewTasks.value.length)
const onlyFixedTasksSelected = computed(() => optionalTaskPaths.value.every(path =>
  isPipelineNodeSkipped(skippedTaskPaths.value, path)
))

const remotePreviewSummary = computed(() => {
  if (!Object.keys(previewDecisions.value).length) return null
  const counts = { run: 0, conditional: 0, skip: 0 }
  for (const task of previewTasks.value) {
    const action = taskPreviewAction(task, skippedTaskPaths.value)
    if (action) counts[action.toLowerCase()] += 1
  }
  return counts.run + counts.conditional + counts.skip > 0 ? counts : null
})

function taskPreviewAction(task, skipPaths) {
  if (isPipelineNodeSkipped(skipPaths, task.path)) return 'SKIP'
  const actions = [task.stagePath, task.jobPath, task.path].map(path => previewDecisions.value[path])
  if (actions.includes('SKIP')) return 'SKIP'
  if (actions.includes('CONDITIONAL')) return 'CONDITIONAL'
  return actions[2]
}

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

  if (previewDebounceTimer !== null) window.clearTimeout(previewDebounceTimer)
  previewDebounceTimer = null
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
      previewError.value = extractPipelineErrorMessage(err, '') || message('pipeline.preview.loadFailed')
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
  previewPending.value = true
  previewDebounceTimer = window.setTimeout(() => void refreshRemotePreview(requestId), 220)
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
      if (!fileId) throw new Error(t('pipeline.preview.missingFileId'))
      uploadedFiles[key] = { id: fileId, name: meta.name || file.name, size: meta.size || file.size }
      rememberPipelineFileMeta(fileId, uploadedFiles[key])
      // 对齐接口文档 3.4：file 变量启动参数直接传上传返回的 id
      form.customParams[key] = fileId
      ElMessage.success(t('pipeline.preview.uploaded', { name: uploadedFiles[key].name }))
    } catch (err) {
      if (pendingUploads.get(key) === upload) {
        ElMessage.error(extractPipelineErrorMessage(err, t('pipeline.preview.uploadFailed')))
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
    readonlyVarsExpanded.value = false
    restoreDefaults()
    const readonlyHostIds = readonlyVariables.value
      .filter(v => normalizeVarType(v.type) === 'hosts' && !v.secret)
      .flatMap(v =>
        String(v.defaultValue ?? v.value ?? '')
          .replaceAll('，', ',')
          .split(',')
          .map(item => item.trim())
          .filter(Boolean)
      )
    if (readonlyHostIds.length) void resolveHostIds(readonlyHostIds)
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
  skippedTaskPaths.value = toSkipPaths(config.value, [...skippedTaskPaths.value, ...optionalTaskPaths.value])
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

    return !previewTasks.value.some(task => task.stagePath === stagePath && taskPreviewAction(task, skipPaths) !== 'SKIP')
  })
}

async function confirmLaunch() {
  if (interactionLocked.value) return
  if (isAnyFileUploading.value) {
    ElMessage.warning(t('pipeline.preview.waitUpload'))
    return
  }
  const missingParam = missingRequiredParameter()
  if (missingParam) {
    const key = isHiddenPipelineVariableType(missingParam.type)
      ? 'pipeline.validation.hiddenVariableRequired'
      : 'pipeline.preview.required'
    ElMessage.warning(t(key, { name: missingParam.label || missingParam.key }))
    return
  }
  confirming.value = true
  try {
    if (props.pipeline?.isRemote && !(await refreshRemotePreview(previewRequestId))) return
    const skipPaths = toSkipPaths(config.value || {}, skippedTaskPaths.value)
    const reviewStage = props.pipeline?.isRemote && findReviewStageWithoutRunnableTasks(skipPaths)
    if (reviewStage) {
      ElMessage.warning(t('pipeline.preview.stageReview', { stage: reviewStage.name }))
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
  min-height: 100%;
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
  flex: 1 0 auto;
  display: flex;
  flex-direction: column;

  :deep(.bk-canvas-wrapper) {
    flex: 1 0 auto;
    height: auto;
    overflow: visible;
    border: none;
    border-radius: 0;
  }

  :deep(.bk-canvas-scroll) {
    // Keep the stage height in the drawer's scrollable layout.
    flex: 1 0 auto;
    overflow: auto hidden;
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

.bk-preview-readonly-vars {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px dashed var(--el-border-color-lighter);
}

.bk-readonly-vars-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 0;
  border: none;
  background: transparent;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  cursor: pointer;

  &:hover {
    color: var(--el-color-primary);
  }
}

.bk-readonly-vars-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 16px;
  margin-top: 8px;
}

.bk-readonly-var-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  font-size: 12px;
  min-width: 0;
}

.bk-readonly-var-name {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;

  strong {
    font-weight: 500;
    color: var(--el-text-color-primary);
  }

  code {
    font-size: 11px;
    color: var(--el-color-primary);
  }
}

.bk-readonly-var-value {
  color: var(--el-text-color-regular);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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

<style lang="scss">
.bk-preview-drawer {
  .el-drawer__header {
    margin-bottom: 0;
    padding: 14px 20px;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }

  .el-drawer__body {
    padding: 12px 20px 16px;
    overflow-y: auto;
  }

  .el-drawer__footer {
    padding: 12px 20px;
    border-top: 1px solid var(--el-border-color-lighter);
  }
}
</style>
