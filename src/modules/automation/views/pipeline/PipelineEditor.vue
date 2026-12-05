<template>
  <Teleport to="body" :disabled="!isFullscreen">
    <section class="bk-editor-shell" :class="{ 'is-fullscreen': isFullscreen }">
      <!-- 顶部蓝盾编辑器工具栏 -->
      <header class="bk-editor-topbar">
        <div class="bk-editor-topbar__left">
          <strong v-if="isFullscreen" class="bk-fullscreen-title">
            <i class="fas fa-project-diagram" aria-hidden="true" />
            {{ pipeline.name }}
          </strong>
          <span v-if="dirty" class="bk-dirty-pill">
            <i class="fas fa-circle" aria-hidden="true" />
            {{ t('pipelineEditor.unsavedChanges') }}
          </span>
          <span class="bk-version-text">
            {{ t('pipelineEditor.currentVersion', { version: loadedVersion, time: formatTime(activeVersionMeta?.savedAt) }) }}
          </span>
          <span v-if="versionPending" class="bk-version-text" role="status">
            {{ t('pipelineEditor.loadingVersion', { version: selectedVersion }) }}
          </span>
          <el-select
            v-if="pipeline.versions.length > 1"
            v-model="selectedVersion"
            size="small"
            style="width: 175px"
            :aria-label="t('pipelineEditor.switchVersion')"
            @change="loadVersion"
          >
            <el-option
              v-for="ver in [...pipeline.versions].reverse()"
              :key="ver.number"
              :value="ver.number"
              :label="`v${ver.number} · ${formatTime(ver.savedAt)}`"
            />
          </el-select>
          <el-button
            v-if="pipeline.isRemote && loadedVersion !== currentVersion"
            size="small"
            type="warning"
            plain
            :disabled="versionPending"
            @click="confirmRollbackVersion"
          >
            {{ t('pipelineEditor.rollBackToVersion') }}
          </el-button>
        </div>

        <div class="bk-editor-topbar__right">
          <el-button
            size="small"
            :title="t(orchestrationMode === 'drag' ? 'pipelineEditor.dragModeTitle' : 'pipelineEditor.clickModeTitle')"
            @click="setOrchestrationMode(orchestrationMode === 'drag' ? 'click' : 'drag')"
          >
            <i
              class="fas"
              :class="orchestrationMode === 'drag' ? 'fa-th-large' : 'fa-mouse-pointer'"
              style="margin-right: 4px"
              aria-hidden="true"
            />
            {{ t(orchestrationMode === 'drag' ? 'pipelineEditor.dragMode' : 'pipelineEditor.clickMode') }}
          </el-button>
          <el-button
            size="small"
            @click="varsDialogVisible = true"
          >
            <i class="fas fa-sliders-h" style="margin-right: 5px" aria-hidden="true" />
            {{ t('pipelineEditor.variablesWithCount', { count: visibleVariables.length }) }}
          </el-button>
          <el-button
            size="small"
            @click="cronDrawerVisible = true"
          >
            <i class="fas fa-clock" style="margin-right: 5px" aria-hidden="true" />
            {{ t('pipelineEditor.schedule') }}
          </el-button>
          <el-button
            size="small"
            :title="t(isFullscreen ? 'pipelineEditor.exitFullscreenTitle' : 'pipelineEditor.enterFullscreenTitle')"
            @click="toggleFullscreen"
          >
            <i
              class="fas"
              :class="isFullscreen ? 'fa-compress' : 'fa-expand'"
              style="margin-right: 5px"
              aria-hidden="true"
            />
            {{ t(isFullscreen ? 'pipelineEditor.exitFullscreen' : 'pipelineEditor.fullscreen') }}
          </el-button>
          <el-button size="small" :disabled="versionPending || checkingBusinessRestart || !dirty" @click="saveDraft()">
            {{ t('pipelineEditor.save') }}
          </el-button>
          <el-button type="primary" size="small" :disabled="!canSaveAndExecute" @click="saveDraft({ execute: true })">
            <i class="fas fa-play" style="margin-right: 5px" aria-hidden="true" />
            {{ t('pipelineEditor.saveAndRun') }}
          </el-button>
          <el-dropdown trigger="click" @command="handleMoreCommand">
            <el-button size="small" circle :title="t('pipelineEditor.moreActions')">
              <i class="fas fa-ellipsis-v" aria-hidden="true" />
            </el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="export">{{ t('pipelineEditor.exportJson') }}</el-dropdown-item>
                <el-dropdown-item command="duplicate">{{ t('pipelineEditor.duplicatePipeline') }}</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </header>

      <el-alert
        v-if="validationMessage"
        :title="validationMessage"
        type="error"
        :closable="false"
        show-icon
      />

      <!-- 拖拽编排模式：顶部横向插件卡片栏（可收起，释放完整横向画布空间） -->
      <template v-if="orchestrationMode === 'drag'">
        <button
          v-if="dragSideCollapsed"
          type="button"
          class="bk-drag-top-expand-bar"
          @click="dragSideCollapsed = false"
        >
          <i class="fas fa-th-large" aria-hidden="true" />
          <span>{{ t('pipelineEditor.expandPlugins') }}</span>
          <i class="fas fa-chevron-down" aria-hidden="true" />
        </button>

        <PipelineAtomMarketDrawer
          v-else
          :visible="true"
          inline
          drag-mode
          horizontal
          :custom-plugins="customPlugins"
          @collapse="dragSideCollapsed = true"
          @atom-drag-start="draggingAtom = $event"
          @atom-drag-end="draggingAtom = null"
          @edit-custom-plugin="emit('edit-custom-plugin', $event)"
          @delete-custom-plugin="emit('delete-custom-plugin', $event)"
        />
      </template>

      <!-- 简易版：流水线编排画布 + 按需展开右侧配置/插件商店 -->
      <div class="bk-editor-workspace">
        <div class="bk-editor-canvas-col" @click="handleCanvasBlankClick">
          <PipelineCanvas
            :config="draft"
            mode="edit"
            :distinct-final-stage="!pipeline.isRemote"
            :show-trigger-stage="false"
            :selected-type="selection.type"
            :selected-id="selectedEntityId"
            :dragging-atom="draggingAtom"
            @select-stage="openConfig('stage', { stageId: $event })"
            @select-checkin="openConfig('checkin', { stageId: $event })"
            @select-job="openConfig('job', $event)"
            @select-task="openConfig('task', $event)"
            @add-stage="handleAddStage"
            @insert-stage="handleInsertStage"
            @copy-stage="handleCopyStage"
            @move-stage="handleMoveStage"
            @remove-stage="handleRemoveStage"
            @add-job="handleAddJob"
            @add-task="openAtomMarketForAdd"
            @drop-node="handleDropNode"
            @drop-atom="handleDropAtom"
            @save-as-plugin="handleSaveAsPlugin"
          />
        </div>

        <PipelineAtomMarketDrawer
          v-if="atomMarketVisible"
          v-model:visible="atomMarketVisible"
          inline
          :can-back="Boolean(atomMarketTarget?.task)"
          :current-atom-code="atomMarketTarget?.task?.atomCode || ''"
          :custom-plugins="customPlugins"
          @back="handleBackFromAtomMarket"
          @select="applySelectedAtom"
          @edit-custom-plugin="emit('edit-custom-plugin', $event)"
          @delete-custom-plugin="emit('delete-custom-plugin', $event)"
        />

        <PipelineConfigDrawer
          v-else
          v-model:visible="drawerVisible"
          inline
          :config="draft"
          :selection-type="selection.type"
          :stage="selectedStage"
          :job="selectedJob"
          :task="selectedTask"
          :system-tools="systemTools"
          :reload-tools="reloadTools"
          :cac-templates="cacTemplates"
          :gfs-scripts="gfsScripts"
          @reselect-atom="openAtomMarketForReselect"
          @move-task="moveSelectedTask"
          @change-task-position="handleChangeTaskPosition"
          @copy-job="handleCopyJob"
          @remove-selected="removeSelectedEntity"
          @save-as-plugin="handleSaveAsPlugin"
          @business-list-loaded="rememberBusinessList"
        />
      </div>
    </section>

    <!-- 流水线全局变量配置弹窗（对齐后端 variables[].type：string/text/select/boolean/hosts/file） -->
    <el-dialog
      v-model="varsDialogVisible"
      :title="t('pipelineEditor.globalVariables')"
      width="920px"
      append-to-body
    >
      <div class="bk-vars-dialog">
        <div class="bk-vars-dialog__top">
          <span>
            <I18nT keypath="pipelineEditor.variableUsage" :i18n="i18n.global">
              <template #variable><code v-pre>${key}</code></template>
              <template #ansible><code v-pre>{{ key }}</code></template>
            </I18nT>
            <I18nT keypath="pipelineEditor.scriptVariableUsage" :i18n="i18n.global">
              <template #variable><code v-pre>${key}</code></template>
            </I18nT>
            <I18nT
              v-if="!isHiddenPipelineVariableType('file')"
              keypath="pipelineEditor.fileVariableUsage"
              :i18n="i18n.global"
            >
              <template #type><code>file</code></template>
              <template #variable><code v-pre>${key}</code></template>
              <template #name><code v-pre>${key.name}</code></template>
              <template #ansibleUrl><code v-pre>{{ key }}</code></template>
              <template #ansibleName><code v-pre>{{ key_name }}</code></template>
              <template #ansibleLookup><code v-pre>{{ vars['key.name'] }}</code></template>
            </I18nT>
            {{ t('pipelineEditor.keepVariablesSecret') }}
          </span>
          <el-button size="small" type="primary" plain @click="addVariable">
            <i class="fas fa-plus" style="margin-right: 4px" aria-hidden="true" />
            {{ t('pipelineEditor.addVariable') }}
          </el-button>
        </div>
        <div v-if="variableValidationIssues.length" class="bk-vars-validation-banner" role="alert">
          <i class="fas fa-exclamation-circle" aria-hidden="true" />
          <span>{{ variableValidationIssues[0].message }}</span>
        </div>
        <el-table :data="visibleVariables" size="small" :empty-text="t('pipelineEditor.noVariables')">
          <el-table-column :label="t('pipelineEditor.variableKey')" width="135">
            <template #default="{ row }">
              <el-input
                v-model.trim="row.key"
                size="small"
                :class="{ 'is-invalid-var-key': invalidVariables.has(row) }"
                :placeholder="t('pipelineEditor.variableKeyExample')"
              />
            </template>
          </el-table-column>
          <el-table-column :label="t('pipelineEditor.displayName')" width="110">
            <template #default="{ row }">
              <el-input v-model.trim="row.label" size="small" :placeholder="t('pipelineEditor.displayNamePlaceholder')" />
            </template>
          </el-table-column>
          <el-table-column :label="t('pipelineEditor.type')" width="115">
            <template #default="{ row }">
              <el-select
                :model-value="row.type"
                size="small"
                style="width: 100%"
                @update:model-value="type => onVariableTypeChange(row, type)"
              >
                <el-option :label="t('pipelineEditor.singleLineText')" value="string" />
                <el-option :label="t('pipelineEditor.multiLineText')" value="text" />
                <el-option :label="t('pipelineEditor.dropdown')" value="select" />
                <el-option :label="t('pipelineEditor.boolean')" value="boolean" />
                <el-option
                  v-if="!isHiddenPipelineVariableType('hosts')"
                  :label="t('pipelineEditor.hostList')"
                  value="hosts"
                />
                <el-option
                  v-if="!isHiddenPipelineVariableType('file')"
                  :label="t('pipelineEditor.fileUpload')"
                  value="file"
                />
              </el-select>
            </template>
          </el-table-column>
          <el-table-column :label="t('pipelineEditor.defaultOrOptions')" min-width="200">
            <template #default="{ row }">
              <template v-if="getVariableType(row.type) === 'file'">
                <div class="bk-var-file-default">
                  <label class="bk-var-file-pick" :class="{ 'is-disabled': isVariableFileUploading(row) }">
                    <input
                      type="file"
                      class="bk-var-file-native"
                      :disabled="isVariableFileUploading(row)"
                      @change="onVariableDefaultFileUpload(row, $event)"
                    />
                    <i class="fas fa-upload" aria-hidden="true" />
                    {{
                      isVariableFileUploading(row)
                        ? t('pipelineEditor.uploadingDefaultFile')
                        : (row.defaultValue ? t('pipelineEditor.replaceDefaultFile') : t('pipelineEditor.uploadDefaultFile'))
                    }}
                  </label>
                  <span
                    v-if="row.defaultValue"
                    class="bk-var-file-badge"
                    :title="String(row.defaultValue)"
                  >
                    <span class="bk-var-file-badge__text">{{ formatDefaultFileLabel(row.defaultValue) }}</span>
                    <button
                      type="button"
                      class="bk-var-file-clear"
                      :title="t('pipelineEditor.clearDefaultFile')"
                      @click="setVariableDefault(row, '')"
                    >
                      <i class="fas fa-times" aria-hidden="true" />
                    </button>
                  </span>
                  <span v-else class="bk-var-file-tip">{{ t('pipelineEditor.uploadAtLaunch') }}</span>
                </div>
              </template>
              <template v-else-if="getVariableType(row.type) === 'select' || row.type === 'ENUM'">
                <el-input
                  :model-value="getVariableOptionsText(row)"
                  size="small"
                  :placeholder="t('pipelineEditor.commaSeparatedOptions')"
                  @update:model-value="val => setVariableOptions(row, val)"
                  @blur="formatVariableOptionsText(row)"
                />
                <el-select
                  :model-value="row.defaultValue"
                  size="small"
                  clearable
                  style="width: 100%; margin-top: 4px"
                  :placeholder="t('pipelineEditor.selectDefault')"
                  @update:model-value="value => setVariableDefault(row, value)"
                  @clear="setVariableDefault(row, '')"
                >
                  <el-option v-for="option in row.options || []" :key="option" :label="option" :value="option" />
                </el-select>
              </template>
              <template v-else-if="getVariableType(row.type) === 'boolean'">
                <el-switch
                  :model-value="row.defaultValue === true"
                  :aria-label="t('pipelineEditor.defaultValue')"
                  @update:model-value="value => setVariableDefault(row, value)"
                />
                <span
                  v-if="row.secret && row.defaultValue === '******'"
                  class="bk-var-file-tip"
                  style="margin-left: 8px"
                >
                  ******
                </span>
              </template>
              <PipelineHostsVarInput
                v-else-if="getVariableType(row.type) === 'hosts' && !row.secret"
                :model-value="row.defaultValue"
                @update:model-value="value => setVariableDefault(row, value)"
              />
              <el-input
                v-else
                :model-value="row.defaultValue"
                size="small"
                :type="row.secret ? 'password' : (row.type === 'text' ? 'textarea' : 'text')"
                :placeholder="t('pipelineEditor.defaultValue')"
                @update:model-value="value => setVariableDefault(row, value)"
              />
            </template>
          </el-table-column>
          <el-table-column :label="t('pipelineEditor.required')" width="56" align="center">
            <template #default="{ row }">
              <el-checkbox v-model="row.required" />
            </template>
          </el-table-column>
          <el-table-column :label="t('pipelineEditor.editableAtLaunch')" width="76" align="center">
            <template #default="{ row }">
              <el-checkbox v-model="row.isParam" />
            </template>
          </el-table-column>
          <el-table-column :label="t('pipelineEditor.secret')" width="56" align="center">
            <template #default="{ row }">
              <el-checkbox v-model="row.secret" />
            </template>
          </el-table-column>
          <el-table-column :label="t('pipelineEditor.actions')" width="60" align="center">
            <template #default="{ row }">
              <el-button type="danger" link size="small" @click="removeVariable(row)">
                {{ t('pipelineEditor.delete') }}
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <template #footer>
        <el-button type="primary" size="small" @click="varsDialogVisible = false">{{ t('pipelineEditor.done') }}</el-button>
      </template>
    </el-dialog>

    <PipelineCronDrawer
      v-model:visible="cronDrawerVisible"
      :pipeline="pipeline"
      :variables="draft.variables || []"
    />
  </Teleport>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { I18nT } from 'vue-i18n'
import { i18n, t } from '@/core/i18n'
import { businessApi } from '@/modules/asset/api'
import PipelineCanvas from './PipelineCanvas.vue'
import PipelineConfigDrawer from './PipelineConfigDrawer.vue'
import PipelineAtomMarketDrawer from './PipelineAtomMarketDrawer.vue'
import PipelineCronDrawer from './PipelineCronDrawer.vue'
import PipelineHostsVarInput from './PipelineHostsVarInput.vue'
import { isHiddenPipelineVariableType } from '@/modules/automation/utils/pipelineVariableVisibility.js'
import { ATOM_MAP } from './pipelineConstants.js'
import {
  extractPipelineErrorMessage,
  fetchPipelineComponentDetail,
  fetchPipelineVersionModel,
  unwrapPipelineData,
  uploadPipelineFile
} from '@/modules/automation/api/pipeline'
import { getPipelineFileName, rememberPipelineFileMeta } from './pipelineFileMeta.js'
import { cloneComponentWithFreshKeys, fromApiComponent, fromApiModel } from './pipelineApiAdapter.js'
import {
  clone,
  formatTime,
  getLiteralRestartBusiness,
  getVariableValidationIssues,
  latestVersion,
  makeId,
  makeJob,
  makeStage,
  makeTask,
  normalizeConfig,
  validateConfig
} from './pipelineModel.js'
import {
  applyCanvasDrop,
  expandAtomSelection,
  insertAtomAtCanvasDrop,
  repositionTaskInPatchJob,
  syncDefaultStageNames,
  syncJobTaskPositions
} from './patchPipelineModel.js'

const props = defineProps({
  pipeline: { type: Object, required: true },
  mode: { type: String, default: 'editor' },
  fullscreen: { type: Boolean, default: false },
  customPlugins: { type: Array, default: () => [] },
  systemTools: { type: Array, default: () => [] },
  reloadTools: { type: Function, default: null },
  systemSchedules: { type: Array, default: () => [] },
  cacTemplates: { type: Array, default: () => [] },
  gfsScripts: { type: Array, default: () => [] }
})

const emit = defineEmits([
  'save',
  'try-trigger',
  'duplicate',
  'export-json',
  'rollback-version',
  'update:fullscreen',
  'save-custom-plugin',
  'edit-custom-plugin',
  'delete-custom-plugin'
])

const currentVersion = computed(() => latestVersion(props.pipeline)?.number || 1)
const selectedVersion = ref(currentVersion.value)
const loadedVersion = ref(currentVersion.value)
const savedConfig = ref(normalizeConfig(latestVersion(props.pipeline)?.config || {}))
const draft = ref(clone(savedConfig.value))
const variableDefaultSources = new WeakMap()
const uploadingVarFiles = reactive(new Map())
const versionPending = computed(() => selectedVersion.value !== loadedVersion.value)
let versionRequestId = 0
const validationMessage = ref('')
const checkingBusinessRestart = ref(false)
let knownBusinesses = []

const drawerVisible = ref(false)
const atomMarketVisible = ref(false)
const varsDialogVisible = ref(false)
const cronDrawerVisible = ref(false)
const atomMarketTarget = shallowRef(null)
const pendingTaskReplacements = new WeakMap()
const orchestrationMode = ref('drag') // 'drag' | 'click'
const dragSideCollapsed = ref(false)
const draggingAtom = ref(null)
const isFullscreen = ref(Boolean(props.fullscreen))
let prevBodyOverflow = ''

watch(
  () => props.fullscreen,
  val => {
    if (isFullscreen.value !== Boolean(val)) {
      isFullscreen.value = Boolean(val)
      setBodyOverflow(isFullscreen.value)
    }
  }
)

function setOrchestrationMode(nextMode) {
  if (orchestrationMode.value === nextMode) return
  orchestrationMode.value = nextMode
  draggingAtom.value = null
  closeAtomMarket()
  if (nextMode === 'drag') {
    drawerVisible.value = false
    dragSideCollapsed.value = false
  }
}

function setBodyOverflow(lock) {
  if (typeof document === 'undefined' || !document.body) return
  if (lock) {
    if (document.body.style.overflow !== 'hidden') {
      prevBodyOverflow = document.body.style.overflow
    }
    document.body.style.overflow = 'hidden'
  } else {
    document.body.style.overflow = prevBodyOverflow
  }
}

function toggleFullscreen() {
  isFullscreen.value = !isFullscreen.value
  emit('update:fullscreen', isFullscreen.value)
  setBodyOverflow(isFullscreen.value)
}

function handleKeydown(event) {
  if (event.key === 'Escape' && isFullscreen.value) {
    isFullscreen.value = false
    emit('update:fullscreen', false)
    setBodyOverflow(false)
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  if (isFullscreen.value) setBodyOverflow(true)
})

onBeforeUnmount(() => {
  versionRequestId += 1
  window.removeEventListener('keydown', handleKeydown)
  if (isFullscreen.value) setBodyOverflow(false)
})

const selection = reactive({
  type: '', // 'stage' | 'checkin' | 'job' | 'task'
  stageId: '',
  jobId: '',
  taskId: ''
})

const activeVersionMeta = computed(() =>
  props.pipeline.versions.find(v => v.number === loadedVersion.value) || latestVersion(props.pipeline)
)

const dirty = computed(() => JSON.stringify(draft.value) !== JSON.stringify(savedConfig.value))
const canSaveAndExecute = computed(
  () => !versionPending.value && !checkingBusinessRestart.value && (loadedVersion.value === currentVersion.value || dirty.value)
)

const selectedStage = computed(() =>
  draft.value.stages.find(s => s.id === selection.stageId) || null
)
const selectedJob = computed(() =>
  selectedStage.value?.jobs.find(j => j.id === selection.jobId) || null
)
const selectedTask = computed(() =>
  selectedJob.value?.tasks.find(t => t.id === selection.taskId) || null
)

const selectedEntityId = computed(() => {
  if (selection.type === 'task') return selection.taskId
  if (selection.type === 'job') return selection.jobId
  if (selection.type === 'stage' || selection.type === 'checkin') return selection.stageId
  return ''
})

watch([() => props.pipeline.id, currentVersion], ([pipelineId], [previousPipelineId]) => {
  versionRequestId += 1
  if (pipelineId !== previousPipelineId) knownBusinesses = []
  selectedVersion.value = currentVersion.value
  applyLoadedVersion(currentVersion.value, latestVersion(props.pipeline)?.config)
})

function closeAtomMarket() {
  atomMarketVisible.value = false
  atomMarketTarget.value = null
}

function setCanvasSelection(type, ids = {}) {
  selection.type = type
  selection.stageId = ids.stageId || ''
  selection.jobId = ids.jobId || ''
  selection.taskId = ids.taskId || ''
}

function openConfig(type, ids) {
  closeAtomMarket()
  dragSideCollapsed.value = false
  setCanvasSelection(type, ids)
  drawerVisible.value = true
}

function handleCanvasBlankClick(event) {
  if (!drawerVisible.value && !atomMarketTarget.value) return
  const target = event?.target
  if (
    target &&
    typeof target.closest === 'function' &&
    target.closest('.bk-stage-card, .bk-add-stage-box, .bk-conn-plus, button, input, .el-select, .el-popper')
  ) {
    return
  }
  drawerVisible.value = false
  closeAtomMarket()
  setCanvasSelection('')
}

function handleAddStage(runAfterFailure = false) {
  const isFinally = runAfterFailure && !props.pipeline.isRemote
  const needsBusinessRole =
    !isFinally &&
    Boolean(draft.value.patchMode) &&
    !draft.value.stages.some(s => s.role === 'business' || s.id === 'patch-business')
  const defaultTask = makeTask(
    'wait-window',
    isFinally ? t('pipelineEditor.defaultCleanupWaitStep') : t('pipelineEditor.defaultWaitStep'),
    '',
    { flowControl: { waitBeforeSec: 5 } }
  )
  const stage = makeStage(
    isFinally
      ? t('pipelineEditor.defaultCleanupStage')
      : t('pipeline.defaults.stageNumber', { number: draft.value.stages.length + 1 }),
    [makeJob(isFinally ? t('pipelineEditor.defaultCleanupJob') : t('pipelineEditor.defaultRunJob'), [defaultTask], t('pipelineEditor.noHostsSpecified'), { hosts: [] })],
    false,
    { isFinally, ...(needsBusinessRole ? { role: 'business' } : {}) }
  )
  if (runAfterFailure && !isFinally) stage.flowControl.runCondition = 'ALWAYS'
  if (isFinally) {
    draft.value.stages.push(stage)
  } else {
    const finalIdx = draft.value.stages.findIndex(s => s.isFinally)
    if (finalIdx >= 0) draft.value.stages.splice(finalIdx, 0, stage)
    else draft.value.stages.push(stage)
  }
  syncDefaultStageNames(draft.value)
  openConfig('stage', { stageId: stage.id })
}

function handleInsertStage(index) {
  const defaultTask = makeTask('wait-window', t('pipelineEditor.defaultWaitStep'), '', { flowControl: { waitBeforeSec: 5 } })
  const stage = makeStage(t('pipeline.defaults.stageNumber', { number: index + 1 }), [
    makeJob(t('pipelineEditor.defaultRunJob'), [defaultTask], t('pipelineEditor.noHostsSpecified'), { hosts: [] })
  ])
  draft.value.stages.splice(index, 0, stage)
  syncDefaultStageNames(draft.value)
  openConfig('stage', { stageId: stage.id })
}

function handleCopyStage(stageId) {
  const idx = draft.value.stages.findIndex(s => s.id === stageId)
  if (idx < 0) return
  const src = draft.value.stages[idx]
  if (src.isFinally) {
    ElMessage.warning(t('pipelineEditor.oneFinalStageOnly'))
    return
  }
  const copy = cloneComponentWithFreshKeys(src, 'stage')
  copy.name = `${src.name}_copy`
  draft.value.stages.splice(idx + 1, 0, copy)
  syncDefaultStageNames(draft.value)
}

function handleMoveStage({ index, direction }) {
  const dest = index + direction
  if (dest < 0 || dest >= draft.value.stages.length) return
  if (draft.value.stages[dest]?.isFinally) return
  const [item] = draft.value.stages.splice(index, 1)
  draft.value.stages.splice(dest, 0, item)
  syncDefaultStageNames(draft.value)
}

function handleRemoveStage(stageId) {
  if (draft.value.stages.length <= 1) return
  draft.value.stages = draft.value.stages.filter(s => s.id !== stageId)
  syncDefaultStageNames(draft.value)
  if (selection.stageId === stageId) drawerVisible.value = false
}

function handleAddJob(stageId) {
  const stage = draft.value.stages.find(s => s.id === stageId)
  if (!stage) return
  const isPatchBusiness = Boolean(
    draft.value.patchMode && (stage.role === 'business' || stage.id === 'patch-business')
  )
  const isRollback = draft.value.patchMode === 'rollback'
  const tasks = isPatchBusiness
    ? isRollback
      ? [
          makeTask('patch-rollback', t('pipelineEditor.patchRollback'), 'yum history undo', { fixed: true }),
          makeTask('system-reboot', 'reboot', 'reboot', { fixed: true })
        ]
      : [makeTask('patch-upgrade-bundle', t('pipelineEditor.upgradePackages'), 'yum update + reboot', { fixed: true })]
    : [makeTask('wait-window', t('pipelineEditor.defaultWaitStep'), '', { flowControl: { waitBeforeSec: 5 } })]
  const job = makeJob(
    t(isPatchBusiness ? 'pipelineEditor.defaultBusinessJob' : 'pipelineEditor.defaultParallelJob', {
      number: stage.jobs.length + 1
    }),
    tasks,
    isPatchBusiness ? t('pipelineEditor.hostsFromPatchWizard') : t('pipelineEditor.noHostsSpecified'),
    isPatchBusiness ? {} : { hosts: [] }
  )
  stage.jobs.push(job)
  openConfig('job', { stageId: stage.id, jobId: job.id })
}

function handleCopyJob(jobId) {
  if (!selectedStage.value) return
  const idx = selectedStage.value.jobs.findIndex(j => j.id === jobId)
  if (idx < 0) return
  const copy = cloneComponentWithFreshKeys(selectedStage.value.jobs[idx], 'job')
  copy.name = `${copy.name}_copy`
  copy.tasks.forEach(t => {
    delete t.fixed
  })
  selectedStage.value.jobs.splice(idx + 1, 0, copy)
  openConfig('job', { stageId: selectedStage.value.id, jobId: copy.id })
}

function openAtomMarketForAdd({ stageId, jobId }) {
  const stage = draft.value.stages.find(item => item.id === stageId)
  const job = stage?.jobs.find(item => item.id === jobId)
  if (!job) return
  atomMarketTarget.value = { job }
  setCanvasSelection('job', { stageId, jobId })
  drawerVisible.value = false
  atomMarketVisible.value = true
}

function openAtomMarketForReselect(task) {
  atomMarketTarget.value = { task }
  drawerVisible.value = false
  atomMarketVisible.value = true
}

function findAtomMarketJob(config, target) {
  for (const stage of config.stages) {
    const job = stage.jobs.find(item =>
      target.job ? item === target.job : item.tasks.includes(target.task)
    )
    if (job) return { stage, job }
  }
  return null
}

function handleBackFromAtomMarket() {
  const target = atomMarketTarget.value
  closeAtomMarket()
  if (!target?.task) return
  const location = findAtomMarketJob(draft.value, target)
  if (!location) return
  setCanvasSelection('task', {
    stageId: location.stage.id,
    jobId: location.job.id,
    taskId: target.task.id
  })
  drawerVisible.value = true
}

async function resolveRemoteAtomIfNeeded(atom) {
  if (!atom?.isRemote || atom.contentLoaded) return atom
  try {
    const res = await fetchPipelineComponentDetail(atom.remoteId || atom.id)
    const hydrated = fromApiComponent(unwrapPipelineData(res))
    Object.assign(atom, hydrated)
    return hydrated
  } catch (err) {
    ElMessage.error(extractPipelineErrorMessage(err, t('pipelineEditor.loadComponentFailed', { name: atom.name })))
    return null
  }
}

async function applySelectedAtom(rawAtom) {
  const target = atomMarketTarget.value
  if (!target) return
  const config = draft.value
  if (target.task) pendingTaskReplacements.set(target.task, target)

  const atom = await resolveRemoteAtomIfNeeded(rawAtom)
  if (config !== draft.value) return
  if (target.task) {
    if (pendingTaskReplacements.get(target.task) !== target) return
    pendingTaskReplacements.delete(target.task)
  }

  const location = atom && findAtomMarketJob(config, target)
  if (!location) {
    if (atomMarketTarget.value === target) closeAtomMarket()
    return
  }

  const { stage, job } = location
  const ids = { stageId: stage.id, jobId: job.id }
  if (atom.template && ['stage', 'job'].includes(atom.scope)) {
    const inserted = insertAtomAtCanvasDrop(config, atom, ids)
    if (inserted && atomMarketTarget.value === target) openConfig(inserted.type, inserted)
    return
  }

  const taskId = applyAtomToJob(job, target.task, atom, Boolean(config.patchMode))
  if (atomMarketTarget.value === target) openConfig('task', { ...ids, taskId })
}

function applyAtomToJob(job, task, atom, fixedPatchBundle) {
  if (task && atom.scope === 'task' && atom.template) {
    Object.assign(task, clone(atom.template), {
      id: task.id,
      apiKey: task.apiKey,
      stepId: task.stepId,
      fixed: task.fixed
    })
    return task.id
  }
  if (task && !atom.isBundle) {
    task.atomCode = atom.atomCode
    task.type = atom.legacyType
    task.name = atom.name
    task.target = atom.defaultTarget
    task.version = atom.version
    task.params = clone(atom.defaultParams)
    if (atom.atomCode === 'service-probe') {
      if (!task.flowControl) task.flowControl = {}
      task.flowControl.waitBeforeSec = 60
    }
    return task.id
  }

  const tasks = expandAtomSelection(atom, { fixedPatchBundle })
  if (task) {
    job.tasks.splice(job.tasks.indexOf(task), 1, ...tasks)
  } else {
    job.tasks.push(...tasks)
  }
  syncJobTaskPositions(job)
  if (atom.isBundle) {
    const message = task ? 'pipelineEditor.replacedComponent' : 'pipelineEditor.addedComponent'
    ElMessage.success(t(message, { name: atom.name, preview: atom.bundlePreview }))
  }
  return tasks[0].id
}

function moveSelectedTask(direction) {
  if (!selectedJob.value || !selectedTask.value || selectedTask.value.fixed) return
  const idx = selectedJob.value.tasks.indexOf(selectedTask.value)
  const dest = idx + direction
  if (dest < 0 || dest >= selectedJob.value.tasks.length) return
  const [item] = selectedJob.value.tasks.splice(idx, 1)
  selectedJob.value.tasks.splice(dest, 0, item)
  syncJobTaskPositions(selectedJob.value)
}

function handleChangeTaskPosition(position) {
  if (!selectedJob.value || !selectedTask.value || selectedTask.value.fixed) return
  repositionTaskInPatchJob(selectedJob.value, selectedTask.value, position)
}

function handleDropNode(payload) {
  const moved = applyCanvasDrop(draft.value, payload)
  if (moved && drawerVisible.value) setCanvasSelection(moved.type, moved)
}

async function handleDropAtom(payload) {
  draggingAtom.value = null
  const atom = await resolveRemoteAtomIfNeeded(payload?.atom)
  if (!atom) return
  const inserted = insertAtomAtCanvasDrop(draft.value, atom, payload)
  if (inserted) {
    if (!atomMarketVisible.value) setCanvasSelection(inserted.type, inserted)
    ElMessage.success(t('pipelineEditor.droppedPlugin', { name: atom.name }))
  }
}

function removeSelectedEntity() {
  if (selection.type === 'task' && selectedJob.value && selectedTask.value) {
    if (selectedTask.value.fixed || selectedJob.value.tasks.length <= 1) return
    const idx = selectedJob.value.tasks.indexOf(selectedTask.value)
    selectedJob.value.tasks.splice(idx, 1)
    drawerVisible.value = false
  } else if (selection.type === 'job' && selectedStage.value && selectedJob.value) {
    if (selectedStage.value.jobs.length <= 1) return
    const idx = selectedStage.value.jobs.indexOf(selectedJob.value)
    selectedStage.value.jobs.splice(idx, 1)
    drawerVisible.value = false
  } else if (selection.type === 'stage' && selectedStage.value) {
    handleRemoveStage(selectedStage.value.id)
  }
}

const visibleVariables = computed(() =>
  draft.value.variables.filter(variable => variable && !isHiddenPipelineVariableType(variable.type))
)
const variableValidationIssues = computed(() =>
  getVariableValidationIssues(draft.value?.variables || [])
)
const invalidVariables = computed(
  () => new Set(variableValidationIssues.value.map(item => draft.value.variables[item.index]))
)

function addVariable() {
  const existingKeys = new Set((draft.value.variables || []).map(v => String(v?.key || '').trim()))
  let idx = (draft.value.variables || []).length + 1
  while (existingKeys.has(`var_${idx}`)) idx += 1
  draft.value.variables.push({
    key: `var_${idx}`,
    label: t('pipelineEditor.defaultVariableLabel', { number: idx }),
    type: 'string',
    options: [],
    defaultValue: '',
    description: '',
    isParam: true,
    required: false,
    secret: false,
    readOnly: false
  })
}

function removeVariable(variable) {
  const index = draft.value.variables.indexOf(variable)
  if (index !== -1) draft.value.variables.splice(index, 1)
}

function getVariableType(type) {
  return String(type || 'string')
    .trim()
    .toLowerCase()
}

function isVariableFileUploading(variable) {
  return uploadingVarFiles.has(variable)
}

function formatDefaultFileLabel(fileId) {
  const id = String(fileId || '').trim()
  if (!id) return ''
  return getPipelineFileName(id) || t('pipelineEditor.defaultFileIdLabel', { id })
}

async function onVariableDefaultFileUpload(variable, event) {
  const input = event.target
  const file = input.files?.[0]
  if (!file || uploadingVarFiles.has(variable)) return
  input.value = ''

  if (props.pipeline?.isRemote) {
    const token = Symbol()
    uploadingVarFiles.set(variable, token)
    try {
      const res = await uploadPipelineFile(file)
      if (uploadingVarFiles.get(variable) !== token) return
      const meta = unwrapPipelineData(res) || {}
      const fileId = String(meta.id || '').trim()
      if (!fileId) throw new Error(t('pipeline.preview.missingFileId'))
      const fileName = meta.name || file.name
      rememberPipelineFileMeta(fileId, { name: fileName, size: meta.size || file.size })
      setVariableDefault(variable, fileId)
      ElMessage.success(t('pipeline.preview.uploaded', { name: fileName }))
    } catch (err) {
      if (uploadingVarFiles.get(variable) === token) {
        ElMessage.error(extractPipelineErrorMessage(err, t('pipeline.preview.uploadFailed')))
      }
    } finally {
      if (uploadingVarFiles.get(variable) === token) uploadingVarFiles.delete(variable)
    }
    return
  }

  const fileId = makeId('file')
  rememberPipelineFileMeta(fileId, { name: file.name, size: file.size })
  setVariableDefault(variable, fileId)
  ElMessage.success(t('pipeline.preview.uploaded', { name: file.name }))
}

function setVariableDefault(variable, value) {
  variableDefaultSources.delete(variable)
  variable.defaultValue = value
  variable.value = value
}

function getCompatibleVariableDefault(variable, type, value) {
  if (type === 'boolean') return String(value).trim().toLowerCase() === 'true'
  if (type === 'file') return ''
  if (type === 'select' || type === 'enum') {
    return Array.isArray(variable.options) && variable.options.includes(value) ? value : ''
  }
  return typeof value === 'boolean' ? '' : value
}

function onVariableTypeChange(variable, nextType) {
  const previousType = getVariableType(variable.type)
  const type = getVariableType(nextType)
  variable.type = nextType
  if (type === previousType) return

  // Convert from the last explicit default, before any temporary type changes.
  const source = variableDefaultSources.get(variable) || {
    type: previousType,
    defaultValue: variable.defaultValue,
    value: variable.value
  }
  if (type === source.type) {
    variable.defaultValue = source.defaultValue
    variable.value = source.value
    variableDefaultSources.delete(variable)
    return
  }

  variableDefaultSources.set(variable, source)
  const sourceValue = source.defaultValue ?? source.value ?? ''
  const value = getCompatibleVariableDefault(variable, type, sourceValue)
  variable.defaultValue = value
  variable.value = value
}

function getVariableOptionsText(variable) {
  if (typeof variable?.optionsText === 'string') return variable.optionsText
  return Array.isArray(variable?.options) ? variable.options.join(',') : ''
}

function setVariableOptions(variable, value) {
  const text = String(value ?? '')
  variable.optionsText = text
  variable.options = Array.from(new Set(text.split(/[,，\n]/).map(s => s.trim()).filter(Boolean)))
  if (!variable.options.includes(variable.defaultValue)) variable.defaultValue = ''
}

function formatVariableOptionsText(variable) {
  if (!variable) return
  variable.optionsText = Array.isArray(variable.options) ? variable.options.join(',') : ''
}

function applyLoadedVersion(number, config) {
  loadedVersion.value = number
  savedConfig.value = normalizeConfig(config || {})
  draft.value = clone(savedConfig.value)
  validationMessage.value = ''
  drawerVisible.value = false
  closeAtomMarket()
}

async function loadVersion(number) {
  const requestId = ++versionRequestId
  if (number === loadedVersion.value) return
  const version = props.pipeline.versions.find(v => v.number === number)
  try {
    let config = version?.config
    if (!config && version && props.pipeline.isRemote) {
      const res = await fetchPipelineVersionModel(props.pipeline.id, number)
      const body = unwrapPipelineData(res)
      config = fromApiModel(body?.model || body || {})
    }
    if (requestId !== versionRequestId) return
    if (!config) throw new Error(t('pipelineEditor.versionNotFound', { version: number }))
    applyLoadedVersion(number, config)
  } catch (err) {
    if (requestId !== versionRequestId) return
    selectedVersion.value = loadedVersion.value
    ElMessage.error(extractPipelineErrorMessage(err, t('pipelineEditor.loadVersionFailed', { version: number })))
  }
}

async function confirmRollbackVersion() {
  if (!props.pipeline.isRemote || versionPending.value || loadedVersion.value === currentVersion.value) return
  const version = loadedVersion.value
  const pipelineId = props.pipeline.id
  try {
    await ElMessageBox.confirm(
      t('pipelineEditor.confirmRollbackMessage', { version }),
      t('pipelineEditor.rollbackVersionTitle'),
      { type: 'warning', confirmButtonText: t('pipelineEditor.confirmRollback'), cancelButtonText: t('pipelineEditor.cancel') }
    )
    if (!versionPending.value && loadedVersion.value === version && props.pipeline.id === pipelineId) {
      emit('rollback-version', version)
    }
  } catch {
    /* cancelled */
  }
}

function rememberBusinessList(list) {
  if (Array.isArray(list)) knownBusinesses = list
}

async function saveDraft({ execute = false } = {}) {
  if (versionPending.value || checkingBusinessRestart.value || (execute && !canSaveAndExecute.value)) return
  if (uploadingVarFiles.size > 0) {
    ElMessage.warning(t('pipelineEditor.waitDefaultFileUpload'))
    return
  }
  validationMessage.value = validateConfig(draft.value)
  if (validationMessage.value) return

  if (draft.value.stages.some(stage => stage.jobs.some(job => job.tasks.some(getLiteralRestartBusiness)))) {
    const requestId = versionRequestId
    checkingBusinessRestart.value = true
    try {
      const businesses = await businessApi.listBusinesses()
      if (requestId === versionRequestId) rememberBusinessList(businesses)
    } catch {
      // If the refresh fails, only reject configurations contradicted by the last successful list.
    } finally {
      checkingBusinessRestart.value = false
    }
    if (versionPending.value || requestId !== versionRequestId) return
    if (uploadingVarFiles.size > 0) {
      ElMessage.warning(t('pipelineEditor.waitDefaultFileUpload'))
      return
    }
    validationMessage.value = validateConfig(draft.value, knownBusinesses)
    if (validationMessage.value) return
  }

  if (!execute) {
    if (dirty.value) emit('save', clone(draft.value))
    else ElMessage.info(t('pipelineEditor.noUnsavedChanges'))
    return
  }
  if (!canSaveAndExecute.value) return
  if (draft.value.settings?.disabled) {
    ElMessage.warning(t('pipelineEditor.pipelineDisabled'))
    return
  }
  emit('try-trigger', {
    trigger: 'manual',
    config: dirty.value ? clone(draft.value) : null
  })
}

function handleMoreCommand(command) {
  if (command === 'export') emit('export-json', clone(draft.value))
  else if (command === 'duplicate') emit('duplicate', clone(draft.value))
}

async function handleSaveAsPlugin(payload) {
  if (!payload) return
  const kind = payload.kind || 'task'
  const sourceNode =
    kind === 'stage' ? payload.stage : kind === 'job' ? payload.job : payload.task || payload
  if (!sourceNode) return

  const comboTasks =
    kind === 'stage'
      ? (sourceNode.jobs || []).flatMap(j => j.tasks || [])
      : kind === 'job'
        ? sourceNode.tasks || []
        : null

  if (comboTasks && !comboTasks.length) {
    ElMessage.warning(t('pipelineEditor.noStepsToSave'))
    return
  }

  const existingNames = new Set(
    (props.customPlugins || []).map(item => String(item?.name || '').trim().toLowerCase())
  )

  try {
    const { value } = await ElMessageBox.prompt(
      t('pipelineEditor.saveReusableComponentDescription'),
      t('pipelineEditor.saveReusableComponent'),
      {
        inputValue: sourceNode.name || t('pipelineEditor.defaultCustomComponentName'),
        inputPlaceholder: t('pipelineEditor.componentNamePlaceholder'),
        confirmButtonText: t('pipelineEditor.save'),
        cancelButtonText: t('pipelineEditor.cancel'),
        inputValidator: val => {
          const trimmed = String(val || '').trim()
          if (!trimmed) return t('pipelineEditor.componentNamePlaceholder')
          if (existingNames.has(trimmed.toLowerCase())) {
            return t('pipelineEditor.componentNameInUse', { name: trimmed })
          }
          return true
        }
      }
    )
    const pluginName = String(value || '').trim()
    if (!pluginName) return
    const id = makeId('cplug')

    if (comboTasks) {
      emit('save-custom-plugin', {
        id,
        atomCode: `custom:${id}`,
        baseAtomCode: comboTasks[0]?.atomCode || 'cmd-exec',
        category: 'custom',
        isCustom: true,
        isBundle: comboTasks.length > 1,
        bundlePreview: t('pipelineEditor.bundlePreview', { count: comboTasks.length }),
        name: pluginName,
        scope: kind,
        template: clone(sourceNode),
        version: 'custom',
        icon: 'fa-puzzle-piece',
        color: '#6366f1',
        legacyType: 'command',
        defaultTarget: t('pipelineEditor.stepCount', { count: comboTasks.length }),
        comboTasks: clone(comboTasks)
      })
      dragSideCollapsed.value = false
      return
    }

    const baseAtom = ATOM_MAP[sourceNode.atomCode] || {}
    emit('save-custom-plugin', {
      id,
      atomCode: `custom:${id}`,
      baseAtomCode: sourceNode.atomCode || 'cmd-exec',
      category: 'custom',
      isCustom: true,
      name: pluginName,
      scope: 'task',
      template: clone(sourceNode),
      version: 'custom',
      icon: 'fa-puzzle-piece',
      color: '#6366f1',
      legacyType: sourceNode.type || baseAtom.legacyType || 'command',
      defaultTarget: sourceNode.target || '',
      defaultParams: clone(sourceNode.params || {}),
      flowControl: clone(sourceNode.flowControl || {}),
      port: sourceNode.port,
      timeout: sourceNode.timeout,
      patchType: sourceNode.patchType,
      toolId: sourceNode.toolId
    })
    dragSideCollapsed.value = false
  } catch {
    /* User canceled */
  }
}
</script>

<style scoped lang="scss">
.bk-editor-shell {
  display: flex;
  flex-direction: column;
  gap: 6px;
  height: calc(100vh - 186px);
  min-height: 520px;

  &.is-fullscreen {
    position: fixed;
    top: 0;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 1950;
    width: 100vw;
    height: 100vh;
    padding: 8px 12px;
    box-sizing: border-box;
    background: var(--el-bg-color-page);
    overflow: hidden;

    .bk-editor-workspace {
      flex: 1;
      height: auto;
      min-height: 0;
    }

    .bk-editor-canvas-col {
      display: flex;
      flex-direction: column;
      overflow: auto;
    }

    :deep(.bk-canvas-wrapper) {
      flex: 1;
      min-height: 100%;
    }
  }
}

.bk-drag-top-expand-bar {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  padding: 7px 14px;
  border: 1px dashed var(--el-border-color);
  border-radius: 8px;
  background: var(--el-bg-color);
  color: var(--el-text-color-regular);
  font-size: 12px;
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease, background-color 0.15s ease;

  i:first-child {
    color: var(--el-color-primary);
  }

  &:hover {
    border-color: var(--el-color-primary);
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }
}

.bk-fullscreen-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding-right: 10px;
  margin-right: 2px;
  border-right: 1px solid var(--el-border-color-light);
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);

  i {
    color: var(--el-color-primary);
  }
}

.bk-editor-topbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 7px 12px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-bg-color);
}

.bk-editor-topbar__left,
.bk-editor-topbar__right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.bk-mode-switch {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: 6px;
  background: var(--el-fill-color-light);
  border: 1px solid var(--el-border-color-lighter);
}

.bk-mode-switch__btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--el-text-color-regular);
  font-size: 12px;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;

  &:hover {
    color: var(--el-color-primary);
  }

  &.is-active {
    background: var(--el-bg-color);
    color: var(--el-color-primary);
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
  }
}

.bk-drag-side-dock {
  width: 360px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-bg-color);
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.bk-drag-side-tabs {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  align-items: center;
  gap: 4px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  flex-shrink: 0;
}

.bk-drag-side-collapse-btn {
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--el-text-color-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;

  &:hover {
    background: var(--el-bg-color);
    color: var(--el-color-primary);
  }
}

.bk-drag-side-expand-bar {
  width: 34px;
  flex-shrink: 0;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-bg-color);
  color: var(--el-text-color-regular);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 12px 4px;
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease, background-color 0.15s ease;

  span {
    writing-mode: vertical-rl;
    letter-spacing: 2px;
    font-size: 12px;
    font-weight: 500;
  }

  &:hover {
    border-color: var(--el-color-primary-light-5);
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }
}

.bk-drag-side-tab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 6px 10px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--el-text-color-regular);
  font-size: 12px;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;

  &:hover:not(:disabled) {
    color: var(--el-color-primary);
  }

  &.is-active {
    background: var(--el-bg-color);
    color: var(--el-color-primary);
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.bk-drag-side-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;

  :deep(.bk-atom-inline-panel),
  :deep(.bk-config-inline-panel) {
    width: 100%;
    border: none;
    border-radius: 0;
  }
}

.bk-dirty-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 4px;
  background: var(--el-color-warning-light-9);
  color: var(--el-color-warning-dark-2);
  font-size: 12px;
  font-weight: 500;

  i {
    font-size: 7px;
    color: var(--el-color-warning);
  }
}

.bk-version-text {
  font-size: 12px;
  color: var(--el-text-color-regular);
}

.bk-editor-tabs {
  :deep(.el-tabs__header) {
    margin: 0 0 12px;
    background: var(--el-bg-color);
    padding: 0 16px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 8px;
  }

  :deep(.el-tabs__nav-wrap::after) {
    display: none;
  }
}

.bk-panel-card {
  padding: 16px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-bg-color);
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.bk-panel-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;

  h3 {
    margin: 0;
    font-size: 14px;
    color: var(--el-text-color-primary);
  }

  p {
    margin: 3px 0 0;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
}

.bk-var-file-default {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.bk-var-file-pick {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 4px;
  border: 1px solid var(--el-color-primary-light-5);
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-size: 11px;
  line-height: 1.5;
  cursor: pointer;
  flex-shrink: 0;

  &:hover:not(.is-disabled) {
    background: var(--el-color-primary);
    color: #ffffff;
  }

  &.is-disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.bk-var-file-native {
  position: absolute;
  inset: 0;
  opacity: 0;
  width: 100%;
  cursor: inherit;
}

.bk-var-file-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 150px;
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid var(--el-border-color-light);
  background: var(--el-fill-color-lighter);
  color: var(--el-text-color-regular);
  font-size: 11px;
}

.bk-var-file-badge__text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bk-var-file-clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  font-size: 11px;

  &:hover {
    color: var(--el-color-danger);
  }
}

.bk-vars-validation-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  margin-bottom: 10px;
  border-radius: 6px;
  border: 1px solid var(--el-color-danger-light-5);
  background: var(--el-color-danger-light-9);
  color: var(--el-color-danger);
  font-size: 12px;
}

.is-invalid-var-key {
  :deep(.el-input__wrapper) {
    box-shadow: 0 0 0 1px var(--el-color-danger) inset;
  }
}

.bk-trigger-grid,
.bk-notice-grid {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.bk-trigger-card,
.bk-notice-card {
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  padding: 12px 14px;
  background: var(--el-bg-color);
}

.bk-trigger-card__head,
.bk-notice-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;

  strong {
    display: block;
    font-size: 13px;
    color: var(--el-text-color-primary);
  }

  small {
    display: block;
    margin-top: 2px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
}

.bk-trigger-card__body {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--el-border-color-lighter);
}

.bk-cron-basic,
.bk-webhook-form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.bk-remote-curl {
  display: block;
  padding: 8px 10px;
  border-radius: 6px;
  background: #1e1e1e;
  color: #d4d4d4;
  font-family: Consolas, 'Courier New', monospace;
  font-size: 12px;
  overflow-x: auto;
}

.bk-settings-layout {
  display: grid;
  grid-template-columns: 200px minmax(0, 1fr);
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-bg-color);
  min-height: 280px;
  overflow: hidden;
}

.bk-settings-menu {
  border-right: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 10px 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;

  button {
    padding: 9px 12px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--el-text-color-regular);
    font-size: 13px;
    text-align: left;
    cursor: pointer;

    &:hover {
      background: var(--el-fill-color-light);
    }

    &.is-active {
      background: var(--el-color-primary-light-9);
      color: var(--el-color-primary);
      font-weight: 600;
    }
  }
}

.bk-editor-workspace {
  display: flex;
  align-items: stretch;
  gap: 12px;
  flex: 1;
  min-height: 0;
}

.bk-editor-canvas-col {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: auto;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-bg-color-page);

  :deep(.bk-canvas-wrapper) {
    flex: 1;
    min-height: 100%;
    border: none;
    border-radius: 0;
    background: transparent;
  }
}

.bk-settings-panel {
  padding: 18px 20px;

  :deep(.el-input-number) {
    width: 180px;
    height: 30px !important;
    line-height: 28px !important;

    .el-input__wrapper {
      padding-left: 36px !important;
      padding-right: 36px !important;
    }

    .el-input__inner {
      text-align: center !important;
      height: 28px !important;
      line-height: 28px !important;
    }

    .el-input-number__decrease,
    .el-input-number__increase {
      width: 30px;
      height: 28px !important;
      line-height: 28px !important;
      top: 1px;
    }
  }
}

.bk-alias-preview {
  display: block;
  margin-top: 5px;
  font-size: 12px;
  color: var(--el-text-color-regular);

  strong {
    color: var(--el-color-primary);
  }
}

.bk-two-col {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.bk-vars-dialog {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.bk-vars-dialog__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 12px;
  color: var(--el-text-color-regular);

  code {
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--el-fill-color-light);
    color: var(--el-color-primary);
  }
}

.bk-var-file-tip {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>
