<template>
  <div class="remote-file-panel">
    <!-- 顶部路径与操作栏 -->
    <div class="file-toolbar">
      <div class="file-path-bar">
        <el-button
          size="small"
          :disabled="!parentPath || loading || detachedRollbackResult"
          :title="t('automation.remoteFile.parentDir')"
          @click="handleGoParent"
        >
          <i class="fas fa-level-up-alt" />
        </el-button>
        <el-input
          v-model="pathInput"
          :disabled="loading"
          size="small"
          clearable
          class="path-input"
          :placeholder="t('automation.remoteFile.pathPlaceholder')"
          @keyup.enter="handleRead()"
        >
          <template #prefix>
            <i class="fas fa-folder-open path-prefix-icon" />
          </template>
        </el-input>
        <el-button
          type="primary"
          size="small"
          :loading="reading"
          :disabled="saving"
          @click="handleRead()"
        >
          <i v-show="!reading" class="fas fa-download" style="margin-right: 4px" />
          {{ t('automation.remoteFile.read') }}
        </el-button>
      </div>

      <div class="file-toolbar-actions">
        <el-button
          size="small"
          :disabled="loading"
          @click="openHistoryDrawer"
        >
          <i class="fas fa-history" style="margin-right: 4px" />
          {{ t('automation.remoteFile.writeHistory') }}
        </el-button>
        <el-button
          v-if="lastRunId"
          size="small"
          :loading="downloadingReport"
          @click="handleDownloadReport"
        >
          <i v-show="!downloadingReport" class="fas fa-file-excel" style="margin-right: 4px" />
          {{ t('automation.records.downloadReport') }}
        </el-button>
      </div>
    </div>

    <!-- 异步轮询提示 -->
    <el-alert
      v-if="polling"
      type="info"
      :closable="false"
      show-icon
      class="file-banner"
      :title="t('automation.remoteFile.pollingTip')"
    />

    <!-- 前台轮询等待超时提示（保留 runId 供继续查询） -->
    <el-alert
      v-if="pendingPollContext && !polling"
      type="warning"
      :closable="false"
      show-icon
      class="file-banner"
    >
      <template #title>
        <div class="pending-poll-banner">
          <span>
            {{
              pendingPollContext.type === 'write'
                ? t('automation.remoteFile.writePollTimeoutPending')
                : t('automation.remoteFile.readPollTimeout')
            }}
          </span>
          <el-button
            type="warning"
            size="small"
            plain
            :loading="loading"
            @click="handleResumePendingPoll"
          >
            {{ t('automation.remoteFile.continuePolling') }}
          </el-button>
        </div>
      </template>
    </el-alert>

    <!-- 顶层接口错误提示 -->
    <el-alert
      v-if="topLevelError"
      type="error"
      :closable="true"
      show-icon
      class="file-banner"
      :title="topLevelError"
      @close="topLevelError = ''"
    />

    <!-- 多主机结果标签栏 -->
    <div v-if="hostFiles.length > 1" class="host-tabs-bar">
      <span class="host-tabs-label">{{ t('automation.remoteFile.hostResults') }}:</span>
      <div class="host-tabs-list">
        <button
          v-for="item in hostFiles"
          :key="item.host"
          type="button"
          :disabled="loading"
          class="host-tab-chip"
          :class="{ 'is-active': activeHostKey === item.host }"
          @click="selectHostResult(item)"
        >
          <span class="host-tab-ip">{{ item.host }}</span>
          <el-tag size="small" :type="getFileStatusTagType(item.status)" effect="light">
            {{ getFileStatusLabel(item.status) }}
          </el-tag>
        </button>
      </div>
      <el-tag v-if="hasMd5Divergence" size="small" type="warning" effect="plain">
        {{ t('automation.remoteFile.hostsContentDiffers') }}
      </el-tag>
    </div>

    <!-- 主内容区域 -->
    <div v-loading="loading && !polling" class="file-workspace">
      <!-- 1. 目录视图 (DIR) -->
      <div v-if="viewMode === 'dir'" class="dir-view">
        <div class="dir-header">
          <div class="dir-meta">
            <i class="fas fa-folder text-warning" />
            <strong class="dir-path">{{ activeResolvedPath }}</strong>
            <el-tag size="small" type="info" effect="plain">
              {{ t('automation.remoteFile.entryCount', { count: directoryEntries.length }) }}
            </el-tag>
            <el-tag v-if="directoryEntries.length >= 1000" size="small" type="warning" effect="plain">
              {{ t('automation.remoteFile.maxEntriesTip') }}
            </el-tag>
          </div>
          <el-input
            v-model="dirFilterKeyword"
            size="small"
            clearable
            class="dir-filter-input"
            :placeholder="t('automation.remoteFile.filterEntries')"
          />
        </div>
        <div class="dir-table-wrap">
          <el-table
            :data="filteredDirectoryEntries"
            size="small"
            height="100%"
            class="dir-table"
            @row-click="handleEntryClick"
          >
            <el-table-column :label="t('automation.remoteFile.entryName')" min-width="260">
              <template #default="{ row }">
                <div class="dir-entry-cell">
                  <i
                    :class="row.dir ? 'fas fa-folder dir-icon--folder' : 'fas fa-file-alt dir-icon--file'"
                  />
                  <span class="dir-entry-name">{{ row.name }}</span>
                </div>
              </template>
            </el-table-column>
            <el-table-column :label="t('automation.remoteFile.entryType')" width="120">
              <template #default="{ row }">
                <el-tag size="small" :type="row.dir ? 'warning' : 'info'" effect="plain">
                  {{ row.dir ? t('automation.remoteFile.directory') : t('automation.remoteFile.file') }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column :label="t('common.actions')" width="110" align="right">
              <template #default="{ row }">
                <el-button text type="primary" size="small" @click.stop="handleEntryClick(row)">
                  {{ row.dir ? t('automation.remoteFile.openDir') : t('automation.remoteFile.openFile') }}
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </div>

      <!-- 2. 文件编辑器视图 (OK / NEW / WRITTEN) -->
      <div v-else-if="viewMode === 'editor'" class="editor-view">
        <div class="editor-meta-bar">
          <div class="editor-meta-left">
            <el-tag v-if="isNewFile" size="small" type="warning" effect="dark">
              {{ t('automation.remoteFile.newFileBadge') }}
            </el-tag>
            <el-tag v-else-if="isDirty" size="small" type="warning" effect="plain">
              {{ t('automation.remoteFile.unsavedBadge') }}
            </el-tag>
            <span class="editor-path" :title="activeResolvedPath">{{ activeResolvedPath }}</span>
            <el-tag size="small" type="info" effect="plain">{{ editorLanguage }}</el-tag>
            <el-select
              v-if="isNewFile"
              v-model="editorEncoding"
              size="small"
              class="encoding-select"
            >
              <el-option v-for="enc in REMOTE_FILE_ENCODINGS" :key="enc" :label="enc" :value="enc" />
            </el-select>
            <el-tag v-else size="small" type="info" effect="plain">{{ editorEncoding }}</el-tag>
            <span class="meta-text">{{ formatByteSize(currentByteSize) }}</span>
            <span v-if="currentMd5" class="meta-text md5-text" :title="currentMd5">
              MD5: {{ currentMd5.slice(0, 12) }}…
            </span>
          </div>
          <div class="editor-meta-right">
            <el-button
              v-if="canFormat"
              size="small"
              plain
              :disabled="detachedRollbackResult"
              @click="handleFormatContent"
            >
              <i class="fas fa-magic" style="margin-right: 4px" />
              {{ t('automation.remoteFile.formatDocument') }}
            </el-button>
            <el-button
              size="small"
              plain
              :disabled="!isDirty || detachedRollbackResult"
              @click="handleRevertEdits"
            >
              {{ t('automation.remoteFile.revertChanges') }}
            </el-button>
          </div>
        </div>

        <div class="editor-container">
          <codemirror
            :model-value="editorDisplayContent"
            :disabled="loading || detachedRollbackResult"
            :style="{ height: '100%' }"
            :autofocus="false"
            :indent-with-tab="true"
            :tab-size="2"
            :extensions="cmExtensions"
            @update:model-value="updateEditorContent"
          />
        </div>
      </div>

      <!-- 3. 状态/错误提示视图 (NOT_FILE / NO_PERMISSION / TOO_LARGE / BINARY / ERROR) -->
      <div v-else-if="viewMode === 'status'" class="status-view">
        <el-result
          :icon="activeStatusResult.icon"
          :title="activeStatusResult.title"
          :sub-title="activeStatusResult.subtitle"
        >
          <template #extra>
            <el-button type="primary" size="small" @click="handleRead()">
              {{ t('automation.remoteFile.retryRead') }}
            </el-button>
            <el-button
              v-if="activeFileResult?.status === 'NOT_FOUND'"
              size="small"
              @click="confirmNewFile(activeFileResult)"
            >
              {{ t('automation.remoteFile.createFile') }}
            </el-button>
          </template>
        </el-result>
      </div>

      <!-- 4. 初始空态 -->
      <div v-else class="empty-view">
        <el-empty :description="t('automation.remoteFile.emptyHint')" :image-size="72" />
      </div>
    </div>

    <!-- 底部操作栏 -->
    <div class="file-footer">
      <div class="file-footer-left">
        <span v-if="viewMode === 'editor'" class="footer-hint" :title="writeTargets.map(host => host.value).join(', ')">
          {{ detachedRollbackResult
            ? t('automation.remoteFile.rollbackDetachedHint')
            : writeTargets.length > 1
            ? t('automation.remoteFile.multiHostWriteHint', { count: writeTargets.length })
            : writeTargets.length
              ? t('automation.remoteFile.writeTargetHint', { host: writeTargets[0].value })
              : t('automation.remoteFile.readTargetsHint') }}
        </span>
      </div>
      <div class="file-footer-right">
        <el-button
          v-if="viewMode === 'editor'"
          type="primary"
          :loading="saving"
          :disabled="reading || !writeTargets.length || pendingWriteConfirmation"
          @click="handleSave()"
        >
          <i v-show="!saving" class="fas fa-save" style="margin-right: 5px" />
          {{ t('automation.remoteFile.save') }}
        </el-button>
        <el-button @click="emit('back')">
          <i class="fas fa-reply" style="margin-right: 4px" />
          {{ t('automation.command.back') }}
        </el-button>
      </div>
    </div>

    <!-- CHANGED 冲突处理对话框 -->
    <el-dialog
      v-model="conflictDialogVisible"
      :title="t('automation.remoteFile.conflictTitle')"
      width="620px"
      :close-on-click-modal="false"
      append-to-body
    >
      <el-alert
        type="warning"
        show-icon
        :closable="false"
        :title="t('automation.remoteFile.conflictDesc')"
        class="mb-3"
      />
      <el-table :data="conflictFiles" size="small" max-height="240">
        <el-table-column prop="host" :label="t('execution.ui.host')" width="160" />
        <el-table-column prop="path" :label="t('automation.remoteFile.filePath')" min-width="160" show-overflow-tooltip />
        <el-table-column :label="t('automation.remoteFile.conflictReason')" min-width="180">
          <template #default="{ row }">
            {{
              row.md5
                ? t('automation.remoteFile.fileModifiedExternally')
                : t('automation.remoteFile.fileDeletedExternally')
            }}
          </template>
        </el-table-column>
        <el-table-column prop="md5" :label="t('automation.remoteFile.currentMd5')" min-width="150" show-overflow-tooltip>
          <template #default="{ row }">{{ row.md5 || '-' }}</template>
        </el-table-column>
      </el-table>
      <template #footer>
        <el-button @click="conflictDialogVisible = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" plain :disabled="!canRetryConflict" @click="handleReloadFromConflict">
          {{ t('automation.remoteFile.reloadFromHost') }}
        </el-button>
        <el-button type="danger" :loading="saving" :disabled="!canRetryConflict" @click="handleForceOverwrite">
          {{ t('automation.remoteFile.forceOverwrite') }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 写入历史抽屉 -->
    <el-drawer
      v-model="historyDrawerVisible"
      :title="t('automation.remoteFile.writeHistory')"
      size="72%"
      destroy-on-close
      append-to-body
    >
      <div class="history-drawer-body">
        <div class="history-filter-bar">
          <el-form :inline="true" size="small" @submit.prevent>
            <el-form-item :label="t('automation.remoteFile.filePath')">
              <el-input
                v-model="historyFilters.path"
                clearable
                style="width: 260px"
                :placeholder="t('automation.remoteFile.historyPathPlaceholder')"
                @keyup.enter="handleHistorySearch"
                @clear="handleHistorySearch"
              />
            </el-form-item>
            <el-form-item :label="t('automation.remoteFile.hostIp')">
              <el-input
                v-model="historyFilters.host"
                clearable
                style="width: 180px"
                :placeholder="t('automation.remoteFile.historyHostPlaceholder')"
                @keyup.enter="handleHistorySearch"
                @clear="handleHistorySearch"
              />
            </el-form-item>
            <el-form-item>
              <el-button type="primary" :loading="historyLoading" @click="handleHistorySearch">
                {{ t('common.search') }}
              </el-button>
              <el-button @click="handleHistoryReset">{{ t('common.reset') }}</el-button>
            </el-form-item>
          </el-form>
        </div>

        <el-table
          v-loading="historyLoading"
          :data="historyRecords"
          size="small"
          height="calc(100vh - 230px)"
        >
          <el-table-column prop="createdTime" :label="t('automation.remoteFile.writtenAt')" width="170">
            <template #default="{ row }">{{ formatDateTime(row.createdTime) }}</template>
          </el-table-column>
          <el-table-column prop="path" :label="t('automation.remoteFile.filePath')" min-width="200" show-overflow-tooltip />
          <el-table-column prop="hosts" :label="t('automation.command.host')" min-width="140" show-overflow-tooltip />
          <el-table-column prop="encoding" :label="t('automation.remoteFile.encoding')" width="95" />
          <el-table-column prop="size" :label="t('automation.remoteFile.fileSize')" width="90">
            <template #default="{ row }">{{ formatByteSize(row.size) }}</template>
          </el-table-column>
          <el-table-column prop="createdBy" :label="t('automation.remoteFile.operator')" width="100" show-overflow-tooltip />
          <el-table-column prop="md5" label="MD5" width="120" show-overflow-tooltip>
            <template #default="{ row }">{{ row.md5 ? row.md5.slice(0, 10) + '…' : '-' }}</template>
          </el-table-column>
          <el-table-column :label="t('common.actions')" width="150" fixed="right">
            <template #default="{ row }">
              <el-button text type="primary" size="small" @click="handleViewHistoryDetail(row)">
                {{ t('automation.remoteFile.viewVersion') }}
              </el-button>
              <el-button text type="warning" size="small" @click="handleRollbackHistoryRow(row)">
                {{ t('automation.remoteFile.rollback') }}
              </el-button>
            </template>
          </el-table-column>
        </el-table>

        <div class="history-pagination">
          <el-pagination
            v-model:current-page="historyPagination.page"
            v-model:page-size="historyPagination.size"
            :page-sizes="[10, 20, 50]"
            :total="historyPagination.total"
            layout="total, sizes, prev, pager, next"
            background
            small
            @size-change="handleHistorySizeChange"
            @current-change="loadHistory"
          />
        </div>
      </div>
    </el-drawer>

    <!-- 历史版本内容预览弹窗 -->
    <el-dialog
      v-model="historyDetailVisible"
      :title="t('automation.remoteFile.versionDetailTitle')"
      width="920px"
      destroy-on-close
      append-to-body
    >
      <div v-loading="historyDetailLoading" class="history-detail-body">
        <el-descriptions v-if="historyDetail" :column="3" border size="small" class="mb-3">
          <el-descriptions-item :label="t('automation.remoteFile.filePath')" :span="2">
            {{ historyDetail.path }}
          </el-descriptions-item>
          <el-descriptions-item :label="t('automation.remoteFile.encoding')">
            {{ historyDetail.encoding || 'UTF-8' }}
          </el-descriptions-item>
          <el-descriptions-item :label="t('automation.command.host')">
            {{ historyDetail.hosts || '-' }}
          </el-descriptions-item>
          <el-descriptions-item :label="t('automation.remoteFile.operator')">
            {{ historyDetail.createdBy || '-' }}
          </el-descriptions-item>
          <el-descriptions-item :label="t('automation.remoteFile.writtenAt')">
            {{ formatDateTime(historyDetail.createdTime) }}
          </el-descriptions-item>
        </el-descriptions>
        <div class="history-detail-editor">
          <codemirror
            :model-value="historyDetail?.content ?? ''"
            :style="{ height: '420px' }"
            :autofocus="false"
            :disabled="true"
            :extensions="historyCmExtensions"
          />
        </div>
      </div>
      <template #footer>
        <el-button @click="historyDetailVisible = false">{{ t('common.close') }}</el-button>
        <el-button
          v-if="historyDetail"
          type="primary"
          plain
        :loading="reading"
          @click="handleLoadHistoryToEditor(historyDetail)"
        >
          {{ t('automation.remoteFile.loadIntoEditor') }}
        </el-button>
        <el-button
          v-if="historyDetail"
          type="warning"
          :loading="saving || resolvingRollbackHosts"
          @click="handleConfirmRollback(historyDetail)"
        >
          {{ t('automation.remoteFile.rollbackNow') }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 回滚目标主机确认弹窗（仅限该历史记录关联的主机） -->
    <el-dialog
      v-model="rollbackDialogVisible"
      :title="t('automation.remoteFile.rollback')"
      width="520px"
      :close-on-click-modal="false"
      :close-on-press-escape="!resolvingRollbackHosts"
      :show-close="!resolvingRollbackHosts"
      append-to-body
    >
      <div v-if="pendingRollbackDetail" class="rollback-dialog-body">
        <el-alert
          type="warning"
          show-icon
          :closable="false"
          :title="t('automation.remoteFile.rollbackScopeHint')"
          class="mb-3"
        />
        <el-descriptions :column="1" border size="small" class="mb-3">
          <el-descriptions-item :label="t('automation.remoteFile.filePath')">
            {{ pendingRollbackDetail.path }}
          </el-descriptions-item>
          <el-descriptions-item :label="t('automation.remoteFile.writtenAt')">
            {{ formatDateTime(pendingRollbackDetail.createdTime) }}
          </el-descriptions-item>
        </el-descriptions>
        <div class="rollback-hosts-section">
          <div class="rollback-hosts-label">
            {{ t('automation.remoteFile.rollbackTargetHosts') }}
          </div>
          <el-checkbox-group
            v-model="selectedRollbackHostIps"
            :disabled="resolvingRollbackHosts"
            class="rollback-hosts-list"
          >
            <el-checkbox
              v-for="ip in rollbackCandidateIps"
              :key="ip"
              :value="ip"
              :label="ip"
            >
              {{ ip }}
            </el-checkbox>
          </el-checkbox-group>
        </div>
      </div>
      <template #footer>
        <el-button :disabled="saving || resolvingRollbackHosts" @click="rollbackDialogVisible = false">
          {{ t('common.cancel') }}
        </el-button>
        <el-button
          type="warning"
          :disabled="!selectedRollbackHostIps.length || resolvingRollbackHosts"
          :loading="saving || resolvingRollbackHosts"
          @click="executeRollback"
        >
          {{ t('automation.remoteFile.rollbackNow') }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { t } from '@/core/i18n'
import { computed, defineAsyncComponent, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  fetchRemoteFileHistory,
  fetchRemoteFileHistoryDetail,
  getRemoteFileResult,
  readRemoteFile,
  writeRemoteFile
} from '@/modules/automation/api/command'
import { getAcmCiTypesAuto, searchAcmByAttr } from '@/modules/automation/api/jao'
import { formatDateTime } from '@/modules/automation/utils/helpers'
import { downloadRunReport, extractBlobErrorMessage } from '@/modules/automation/utils/reportDownload'
import {
  MAX_REMOTE_FILE_BYTES,
  REMOTE_FILE_ENCODINGS,
  REMOTE_FILE_POLL_INTERVAL_MS,
  REMOTE_FILE_POLL_TIMEOUT_MS,
  formatByteSize,
  formatRemoteFileContent,
  getContentByteSize,
  getParentRemotePath,
  inspectRemoteFileHosts,
  isConcreteRemoteFileHost,
  isWindowsAssetType,
  isWindowsPath,
  joinRemotePath,
  matchHistoryHostsByIp,
  parseHistoryHostIps,
  sortDirectoryEntries,
  summarizeFileResults
} from './remoteFile.utils'

const Codemirror = defineAsyncComponent(() => import('vue-codemirror').then(m => m.Codemirror))

let codemirrorModulesPromise = null
function loadCodemirrorModules() {
  if (!codemirrorModulesPromise) {
    codemirrorModulesPromise = Promise.all([
      import('@codemirror/lang-javascript'),
      import('@codemirror/lang-python'),
      import('@codemirror/lang-json'),
      import('@codemirror/lang-xml'),
      import('@codemirror/lang-yaml'),
      import('@codemirror/lang-markdown'),
      import('@codemirror/lang-html'),
      import('@codemirror/lang-css'),
      import('@codemirror/lang-sql'),
      import('@codemirror/theme-one-dark'),
      import('@codemirror/view')
    ]).then(([
      { javascript },
      { python },
      { json },
      { xml },
      { yaml },
      { markdown },
      { html },
      { css },
      { sql },
      { oneDark },
      { EditorView }
    ]) => ({
      javascript,
      python,
      json,
      xml,
      yaml,
      markdown,
      html,
      css,
      sql,
      oneDark,
      EditorView
    }))
  }
  return codemirrorModulesPromise
}

function buildExtensions(mods, language, readOnly = false) {
  if (!mods) return []
  const exts = [mods.oneDark, mods.EditorView.lineWrapping]
  if (readOnly) {
    exts.push(mods.EditorView.editable.of(false))
  }
  const lang = String(language || 'plaintext').toLowerCase()
  switch (lang) {
    case 'json':
      exts.push(mods.json())
      break
    case 'yaml':
      exts.push(mods.yaml())
      break
    case 'xml':
      exts.push(mods.xml())
      break
    case 'html':
      exts.push(mods.html())
      break
    case 'python':
      exts.push(mods.python())
      break
    case 'sql':
      exts.push(mods.sql())
      break
    case 'markdown':
      exts.push(mods.markdown())
      break
    case 'javascript':
    case 'java':
      exts.push(mods.javascript())
      break
    case 'css':
      exts.push(mods.css())
      break
    default:
      break
  }
  return exts
}

const props = defineProps({
  hosts: {
    type: Array,
    default: () => []
  }
})

const emit = defineEmits(['back'])

// 基础状态
const pathInput = ref('')
const activeResolvedPath = ref('')
const viewMode = ref('empty') // 'empty' | 'dir' | 'editor' | 'status'
const reading = ref(false)
const saving = ref(false)
const polling = ref(false)
const topLevelError = ref('')
const lastRunId = ref('')
const downloadingReport = ref(false)

// 多主机结果与当前选中主机
const hostFiles = ref([])
const readHosts = shallowRef([])
const readSelectionKey = ref('')
const restrictedWriteHosts = shallowRef(null)
const activeHostKey = ref('')
const activeFileResult = ref(null)

// 目录视图
const directoryEntries = ref([])
const dirFilterKeyword = ref('')

// 编辑器状态
const editorContent = ref('')
const savedContent = ref('')
const editorEncoding = ref('UTF-8')
const editorLanguage = ref('plaintext')
const isNewFile = ref(false)
const editorLineEnding = ref('\n')
const cmExtensions = shallowRef([])
const historyCmExtensions = shallowRef([])

// 冲突弹窗
const conflictDialogVisible = ref(false)
const conflictFiles = ref([])
const pendingConflict = shallowRef(null)

// 写入历史抽屉 & 详情弹窗
const historyDrawerVisible = ref(false)
const historyLoading = ref(false)
const historyRecords = ref([])
const historyFilters = reactive({ path: '', host: '' })
const historyPagination = reactive({ page: 1, size: 20, total: 0 })
const historyDetailVisible = ref(false)
const historyDetailLoading = ref(false)
const historyDetail = ref(null)
const rollbackDialogVisible = ref(false)
const pendingRollbackDetail = ref(null)
const rollbackCandidateIps = ref([])
const selectedRollbackHostIps = ref([])
const resolvingRollbackHosts = ref(false)
const pendingPollContext = shallowRef(null)

let disposed = false
let historyViewRequestId = 0
let rollbackDetailRequestId = 0
let cachedAutoCiTypes = null

class RemoteFilePollTimeoutError extends Error {
  constructor(runId) {
    super('REMOTE_FILE_POLL_TIMEOUT')
    this.name = 'RemoteFilePollTimeoutError'
    this.runId = runId
  }
}

watch(historyDrawerVisible, visible => {
  if (!visible) rollbackDetailRequestId += 1
})

const loading = computed(() => reading.value || saving.value)
const savedEncoding = computed(() => activeFileResult.value?.encoding || 'UTF-8')
const currentMd5 = computed(() => isExistingFile(activeFileResult.value) ? activeFileResult.value.md5 || '' : '')
const isDirty = computed(() => viewMode.value === 'editor' && (
  isNewFile.value || editorContent.value !== savedContent.value || editorEncoding.value !== savedEncoding.value
))
const editorDisplayContent = computed(() => editorContent.value.replace(/\r\n?/g, '\n'))
const currentByteSize = computed(() =>
  getContentByteSize(editorContent.value, editorEncoding.value) ??
  (editorContent.value === savedContent.value && editorEncoding.value === activeFileResult.value?.encoding
    ? activeFileResult.value.size
    : null)
)
const inspectedHosts = computed(() => inspectRemoteFileHosts(props.hosts))
const selectionKey = computed(() => JSON.stringify(inspectedHosts.value.hosts.map(host => JSON.stringify([
  host.key, host.value, host.assetType, host.runType
])).sort()))
const activeHost = computed(() => findFileHost(readHosts.value, activeHostKey.value))
const detachedRollbackResult = computed(() => Boolean(activeHost.value) && readSelectionKey.value === null)
const pendingWriteConfirmation = computed(() => pendingPollContext.value?.type === 'write')
const windowsPath = computed(() => {
  const assetType = activeHost.value?.assetType || inspectedHosts.value.hosts[0]?.assetType
  return assetType ? isWindowsAssetType(assetType) : undefined
})
const parentPath = computed(() => getParentRemotePath(activeResolvedPath.value || pathInput.value, windowsPath.value))
const canFormat = computed(() => editorLanguage.value.toLowerCase() === 'json')
const hasMd5Divergence = computed(() => summarizeFileResults(hostFiles.value).hasMd5Divergence)
const writeTargets = computed(() => {
  const file = activeFileResult.value
  if (viewMode.value !== 'editor' || !file?.path || file.path !== pathInput.value ||
    !activeHost.value || readSelectionKey.value !== selectionKey.value) return []
  if (file.status === 'NOT_FOUND' && isNewFile.value) return [activeHost.value]
  if (!isExistingFile(file) || !/^[\da-f]{32}$/i.test(file.md5 || '')) return []

  // 一次批量保存只应用到读取时与当前文件路径、内容和编码一致的主机；
  // 若当前草稿来自历史版本载入，则进一步限定在历史记录关联的主机范围内。
  const targets = hostFiles.value
    .filter(result =>
      isExistingFile(result) &&
      result.path === file.path &&
      result.md5 === file.md5 &&
      result.encoding === file.encoding
    )
    .map(result => findFileHost(readHosts.value, result.host))
    .filter(Boolean)
  const scopedTargets = restrictedWriteHosts.value
    ? targets.filter(host => includesFileHost(restrictedWriteHosts.value, host))
    : targets
  return [...new Set(scopedTargets)]
})
const canRetryConflict = computed(() => Boolean(
  pendingConflict.value?.request.hosts.length && pendingConflict.value.selectionKey === selectionKey.value
))

const filteredDirectoryEntries = computed(() => {
  const kw = dirFilterKeyword.value.trim().toLowerCase()
  if (!kw) return directoryEntries.value
  return directoryEntries.value.filter(item => String(item.name || '').toLowerCase().includes(kw))
})

const activeStatusResult = computed(() => {
  const file = activeFileResult.value
  if (!file) {
    return { icon: 'info', title: '', subtitle: '' }
  }
  switch (file.status) {
    case 'NOT_FOUND':
      return {
        icon: 'warning',
        title: t('automation.remoteFile.status.NOT_FOUND'),
        subtitle: file.path || pathInput.value
      }
    case 'NOT_FILE':
      return {
        icon: 'error',
        title: t('automation.remoteFile.status.NOT_FILE'),
        subtitle: file.message || t('automation.remoteFile.notFileHint')
      }
    case 'NO_PERMISSION':
      return {
        icon: 'error',
        title: t('automation.remoteFile.status.NO_PERMISSION'),
        subtitle: file.message || t('automation.remoteFile.noPermissionHint')
      }
    case 'TOO_LARGE':
      return {
        icon: 'warning',
        title: t('automation.remoteFile.status.TOO_LARGE'),
        subtitle: t('automation.remoteFile.tooLargeHint', { size: formatByteSize(file.size) })
      }
    case 'BINARY':
      return {
        icon: 'warning',
        title: t('automation.remoteFile.status.BINARY'),
        subtitle: t('automation.remoteFile.binaryHint')
      }
    default:
      return {
        icon: 'error',
        title: t('automation.remoteFile.status.ERROR'),
        subtitle: file.message || t('automation.file.unknownError')
      }
  }
})

async function refreshEditorExtensions(language) {
  try {
    const mods = await loadCodemirrorModules()
    cmExtensions.value = buildExtensions(mods, language, false)
  } catch {
    cmExtensions.value = []
  }
}

async function refreshHistoryExtensions(pathOrLang) {
  try {
    const mods = await loadCodemirrorModules()
    const lang = inferLanguageFromPath(pathOrLang)
    historyCmExtensions.value = buildExtensions(mods, lang, true)
  } catch {
    historyCmExtensions.value = []
  }
}

function inferLanguageFromPath(path = '') {
  const ext = String(path || '').split('.').pop()?.toLowerCase() || ''
  const map = {
    json: 'json',
    yml: 'yaml',
    yaml: 'yaml',
    xml: 'xml',
    html: 'html',
    htm: 'html',
    py: 'python',
    sql: 'sql',
    md: 'markdown',
    js: 'javascript',
    java: 'java',
    css: 'css'
  }
  return map[ext] || 'plaintext'
}

watch(editorLanguage, lang => {
  void refreshEditorExtensions(lang)
}, { immediate: true })

onBeforeUnmount(() => {
  disposed = true
})

function extractErrorMessage(error, fallback) {
  const data = error?.response?.data
  if (typeof data === 'string' && data.trim()) return data.trim()
  if (data && typeof data === 'object') {
    const msg = data.message || data.detail || data.error || data.title
    if (typeof msg === 'string' && msg.trim()) return msg.trim()
  }
  return error?.message || fallback
}

function validateHostsBeforeRequest() {
  const inspected = inspectedHosts.value
  if (!inspected.hosts.length) {
    ElMessage.error(t('automation.command.targetHostsRequired'))
    return null
  }
  if (inspected.hosts.some(host => !isConcreteHost(host))) {
    ElMessage.warning(t('automation.remoteFile.selectConcreteHosts'))
    return null
  }
  if (inspected.mixed) {
    ElMessage.error(t('automation.remoteFile.mixedPlatformError'))
    return null
  }
  return inspected.hosts
}

function isConcreteHost(host) {
  return isConcreteRemoteFileHost(host)
}

function findFileHost(hosts, hostId) {
  const matches = hosts.filter(host =>
    isConcreteHost(host) && [host.value, host.key].some(id => String(id) === String(hostId))
  )
  return matches.length === 1 ? matches[0] : null
}

function includesFileHost(hosts, target) {
  return hosts.some(host =>
    isConcreteHost(host) &&
    String(host.key) === String(target.key) &&
    String(host.value) === String(target.value) &&
    String(host.assetType).toLowerCase() === String(target.assetType).toLowerCase()
  )
}

function isExistingFile(file) {
  return file?.status === 'OK' || file?.status === 'WRITTEN'
}

function unwrapPayload(response) {
  const body = response?.data ?? response
  if (body && typeof body === 'object' && body.data && typeof body.data === 'object' && ('files' in body.data || 'finished' in body.data || 'runId' in body.data)) {
    return body.data
  }
  return body || {}
}

async function waitForFileResult(initialPayload, rememberRun = true) {
  let payload = initialPayload
  const runId = payload.runId
  const deadline = Date.now() + REMOTE_FILE_POLL_TIMEOUT_MS
  while (payload.finished === false && runId) {
    const currentRunId = String(runId || payload.runId)
    if (rememberRun && currentRunId) lastRunId.value = currentRunId
    const remainingMs = deadline - Date.now()
    if (remainingMs <= 0) {
      throw new RemoteFilePollTimeoutError(currentRunId)
    }
    polling.value = true
    await new Promise(resolve => setTimeout(resolve, Math.min(REMOTE_FILE_POLL_INTERVAL_MS, remainingMs)))
    if (disposed) return null
    if (Date.now() >= deadline) {
      throw new RemoteFilePollTimeoutError(currentRunId)
    }
    const resp = await getRemoteFileResult(runId)
    if (disposed) return null
    payload = unwrapPayload(resp)
  }

  if (payload.finished === false) throw new Error(t('automation.remoteFile.emptyResult'))
  if (rememberRun && (runId || payload.runId)) lastRunId.value = String(runId || payload.runId)
  polling.value = false
  return payload
}

function getFileStatusLabel(status) {
  const key = `automation.remoteFile.status.${status}`
  const translated = t(key)
  return translated === key ? (status || '-') : translated
}

function getFileStatusTagType(status) {
  switch (status) {
    case 'OK':
    case 'WRITTEN':
      return 'success'
    case 'DIR':
      return 'primary'
    case 'NOT_FOUND':
    case 'CHANGED':
    case 'TOO_LARGE':
    case 'BINARY':
      return 'warning'
    case 'NOT_FILE':
    case 'NO_PERMISSION':
    case 'ERROR':
      return 'danger'
    default:
      return 'info'
  }
}

async function confirmNewFile(file) {
  if (loading.value || !file?.path || file.status !== 'NOT_FOUND') return
  if (!activeHost.value || readSelectionKey.value !== selectionKey.value) {
    ElMessage.warning(t('automation.remoteFile.readTargetsHint'))
    return
  }
  try {
    await ElMessageBox.confirm(
      t('automation.remoteFile.notFoundCreateConfirm', { host: file.host, path: file.path }),
      t('automation.remoteFile.status.NOT_FOUND'),
      {
        type: 'warning',
        confirmButtonText: t('automation.remoteFile.createFile'),
        cancelButtonText: t('common.cancel'),
        closeOnClickModal: false
      }
    )
  } catch {
    return
  }
  if (disposed || loading.value || file !== activeFileResult.value || readSelectionKey.value !== selectionKey.value) return

  activeResolvedPath.value = file.path
  pathInput.value = file.path
  restrictedWriteHosts.value = null
  editorContent.value = ''
  savedContent.value = ''
  editorEncoding.value = 'UTF-8'
  editorLanguage.value = inferLanguageFromPath(file.path)
  editorLineEnding.value = '\n'
  isNewFile.value = true
  viewMode.value = 'editor'
}

function applyFileResultToView(file) {
  restrictedWriteHosts.value = null
  if (!file) {
    viewMode.value = 'empty'
    return
  }
  activeHostKey.value = file.host || ''
  activeFileResult.value = file

  activeResolvedPath.value = file.path || ''
  if (file.path) pathInput.value = file.path

  if (isExistingFile(file)) {
    editorContent.value = file.content ?? ''
    savedContent.value = file.content ?? ''
    editorEncoding.value = file.encoding || 'UTF-8'
    editorLanguage.value = file.language || 'plaintext'
    editorLineEnding.value = editorContent.value.match(/\r\n|\r|\n/)?.[0] ?? '\n'
    isNewFile.value = false
    viewMode.value = 'editor'
    return
  }

  if (file.status === 'DIR') {
    directoryEntries.value = sortDirectoryEntries(file.entries || [])
    dirFilterKeyword.value = ''
    viewMode.value = 'dir'
    return
  }

  viewMode.value = 'status'
}

async function selectHostResult(file) {
  if (
    loading.value ||
    conflictDialogVisible.value ||
    rollbackDialogVisible.value ||
    activeFileResult.value === file
  ) {
    return
  }
  if (isDirty.value) {
    try {
      await ElMessageBox.confirm(
        t('automation.remoteFile.switchHostDiscardConfirm'),
        t('common.confirm'),
        {
          type: 'warning',
          confirmButtonText: t('automation.remoteFile.discardAndSwitch'),
          cancelButtonText: t('common.cancel'),
          closeOnClickModal: false
        }
      )
    } catch {
      return
    }
    if (
      disposed ||
      loading.value ||
      conflictDialogVisible.value ||
      rollbackDialogVisible.value ||
      !hostFiles.value.includes(file)
    ) {
      return
    }
  }
  applyFileResultToView(file)
}

function applyReadPayload(
  finalPayload,
  {
    hosts,
    targetPath,
    requestSelectionKey,
    preferredHost = '',
    background = false,
    mergeIntoExisting = false
  }
) {
  if (finalPayload.error) {
    topLevelError.value = finalPayload.error
  }

  const incomingFiles = Array.isArray(finalPayload.files) ? finalPayload.files : []
  if (background && !incomingFiles.length) return undefined

  const canMerge =
    mergeIntoExisting &&
    readSelectionKey.value === requestSelectionKey &&
    hostFiles.value.length > 0

  let candidatePool = incomingFiles
  if (canMerge) {
    const validIncoming = incomingFiles
      .filter(file => findFileHost(hosts, file.host) && (!file.path || file.path === targetPath))
      .map(file => ({ ...file, path: file.path || targetPath }))

    if (!validIncoming.length) {
      if (!finalPayload.error) {
        ElMessage.warning(t('automation.remoteFile.emptyResult'))
      }
      return undefined
    }

    const incomingByHost = new Map(validIncoming.map(file => [file.host, file]))
    const merged = hostFiles.value.map(existing => incomingByHost.get(existing.host) || existing)
    for (const [hostKey, file] of incomingByHost.entries()) {
      if (!merged.some(item => item.host === hostKey)) {
        merged.push(file)
      }
    }
    hostFiles.value = merged

    const mergedReadHosts = [...readHosts.value]
    for (const host of hosts) {
      if (!includesFileHost(mergedReadHosts, host)) {
        mergedReadHosts.push(host)
      }
    }
    readHosts.value = mergedReadHosts
    readSelectionKey.value = requestSelectionKey
    candidatePool = validIncoming
  } else {
    hostFiles.value = incomingFiles
    readHosts.value = hosts
    readSelectionKey.value = requestSelectionKey

    if (!incomingFiles.length) {
      viewMode.value = 'empty'
      activeFileResult.value = null
      activeResolvedPath.value = ''
      activeHostKey.value = ''
      if (!finalPayload.error) {
        ElMessage.warning(t('automation.remoteFile.emptyResult'))
      }
      return undefined
    }
  }

  // 优先展示指定主机，其次展示 OK 或 DIR 的主机，否则展示第一台
  const preferred =
    (preferredHost && candidatePool.find(f => f.status === 'OK' && String(f.host) === String(preferredHost))) ||
    (preferredHost && candidatePool.find(f => String(f.host) === String(preferredHost))) ||
    candidatePool.find(f => f.status === 'OK' && findFileHost(hosts, f.host)) ||
    candidatePool.find(f => f.status === 'OK') ||
    candidatePool.find(f => f.status === 'DIR') ||
    candidatePool[0]

  applyFileResultToView(preferred)

  if (preferred.status === 'NOT_FILE') {
    ElMessage.error(t('automation.remoteFile.notFileHint'))
  } else if (preferred.status === 'NO_PERMISSION') {
    ElMessage.error(t('automation.remoteFile.noPermissionHint'))
  } else if (preferred.status === 'TOO_LARGE') {
    ElMessage.warning(t('automation.remoteFile.tooLargeHint', { size: formatByteSize(preferred.size) }))
  } else if (preferred.status === 'BINARY') {
    ElMessage.warning(t('automation.remoteFile.binaryHint'))
  } else if (preferred.status === 'ERROR') {
    ElMessage.error(preferred.message || t('automation.remoteFile.readFailed'))
  }

  return preferred
}

async function handleRead(
  overridePath,
  { targets, promptNotFound = true, preferredHost = '', background = false, mergeIntoExisting = false } = {}
) {
  if (disposed || loading.value || conflictDialogVisible.value || rollbackDialogVisible.value) return
  const hosts = targets ?? validateHostsBeforeRequest()
  if (!hosts?.length) return

  const targetPath = String(overridePath ?? pathInput.value)
  if (!targetPath) {
    ElMessage.error(t('automation.remoteFile.pathRequired'))
    return
  }

  pathInput.value = targetPath
  topLevelError.value = ''
  pendingConflict.value = null
  if (!background) pendingPollContext.value = null
  const requestSelectionKey = selectionKey.value
  reading.value = true
  let preferred

  try {
    const response = await readRemoteFile({
      hosts,
      path: targetPath
    })
    if (disposed) return

    const finalPayload = await waitForFileResult(unwrapPayload(response), !background)
    if (!finalPayload || disposed || (background && requestSelectionKey !== selectionKey.value)) return

    preferred = applyReadPayload(finalPayload, {
      hosts,
      targetPath,
      requestSelectionKey,
      preferredHost,
      background,
      mergeIntoExisting
    })
  } catch (error) {
    if (disposed || (background && requestSelectionKey !== selectionKey.value)) return
    if (error instanceof RemoteFilePollTimeoutError) {
      if (!background) {
        if (!mergeIntoExisting) readSelectionKey.value = ''
        pendingPollContext.value = {
          type: 'read',
          runId: error.runId,
          hosts,
          targetPath,
          requestSelectionKey,
          promptNotFound,
          preferredHost,
          mergeIntoExisting
        }
        ElMessage.warning(t('automation.remoteFile.readPollTimeout'))
      }
      return
    }
    if (!background) readSelectionKey.value = ''
    const msg = extractErrorMessage(error, t('automation.remoteFile.readFailed'))
    topLevelError.value = msg
    ElMessage.error(msg)
  } finally {
    reading.value = false
    polling.value = false
  }
  if (promptNotFound && preferred?.status === 'NOT_FOUND') void confirmNewFile(activeFileResult.value)
  return preferred
}

function handleEntryClick(entry) {
  if (!entry?.name || readSelectionKey.value !== selectionKey.value) return
  const basePath = activeResolvedPath.value || pathInput.value
  const nextPath = joinRemotePath(basePath, entry.name, windowsPath.value)
  void handleRead(nextPath, { targets: activeHost.value ? [activeHost.value] : undefined })
}

function handleGoParent() {
  if (!parentPath.value || detachedRollbackResult.value) return
  const host = readSelectionKey.value === selectionKey.value ? activeHost.value : null
  void handleRead(parentPath.value, { targets: host ? [host] : undefined })
}

function updateEditorContent(content) {
  if (loading.value || conflictDialogVisible.value || detachedRollbackResult.value) return
  editorContent.value = content.replace(/\r\n?|\n/g, editorLineEnding.value)
}

function handleFormatContent() {
  if (loading.value || detachedRollbackResult.value) return
  const { formatted, supported, error } = formatRemoteFileContent(editorContent.value, editorLanguage.value)
  if (!supported) {
    ElMessage.info(t('automation.remoteFile.formatUnsupported'))
    return
  }
  if (error) {
    ElMessage.error(t('automation.remoteFile.formatFailed', { reason: error }))
    return
  }
  updateEditorContent(formatted)
  ElMessage.success(t('automation.remoteFile.formatted'))
}

function handleRevertEdits() {
  if (loading.value || detachedRollbackResult.value) return
  restrictedWriteHosts.value = null
  editorContent.value = savedContent.value
  editorEncoding.value = savedEncoding.value
  editorLineEnding.value = savedContent.value.match(/\r\n|\r|\n/)?.[0] ?? editorLineEnding.value
}

async function handleSave() {
  if (loading.value || conflictDialogVisible.value || rollbackDialogVisible.value || viewMode.value !== 'editor') return
  if (pendingWriteConfirmation.value) {
    ElMessage.warning(t('automation.remoteFile.writePollTimeoutPending'))
    return
  }
  if (!writeTargets.value.length) {
    ElMessage.warning(t('automation.remoteFile.readTargetsHint'))
    return
  }
  const request = {
    hosts: writeTargets.value,
    path: activeFileResult.value.path,
    content: editorContent.value,
    encoding: editorEncoding.value
  }
  if (!isNewFile.value) request.expectedMd5 = activeFileResult.value.md5
  await submitFileWrite(request, selectionKey.value)
}

function applyWritePayload(finalPayload, request, requestSelectionKey, replaceView) {
  if (finalPayload.error) {
    topLevelError.value = finalPayload.error
  }

  const files = Array.isArray(finalPayload.files) ? finalPayload.files : []
  const matchingFiles = files.filter(file =>
    findFileHost(request.hosts, file.host) && (file.path === request.path || (file.status === 'CHANGED' && !file.path))
  )
  const { writtenFiles, changedFiles } = summarizeFileResults(matchingFiles)
  if (writtenFiles.length && requestSelectionKey === selectionKey.value) {
    updateWrittenFiles(writtenFiles, request, requestSelectionKey, replaceView)
  }
  if (changedFiles.length) {
    const conflictHosts = request.hosts.filter(host => changedFiles.some(file =>
      findFileHost(request.hosts, file.host) === host && (!file.path || file.path === request.path)
    ))
    const retryRequest = { ...request, hosts: conflictHosts }
    delete retryRequest.expectedMd5
    pendingConflict.value = { request: retryRequest, selectionKey: requestSelectionKey, replaceView }
    conflictFiles.value = changedFiles.map(file => ({ ...file, path: file.path || request.path }))
    conflictDialogVisible.value = true
    if (writtenFiles.length) {
      ElMessage.warning(
        t('automation.remoteFile.partialWriteWithConflict', {
          written: writtenFiles.length,
          changed: changedFiles.length
        })
      )
    }
    const otherError = files.find(file => file.status !== 'WRITTEN' && file.status !== 'CHANGED')
    if (otherError) ElMessage.error(formatWriteError(otherError))
    return false
  }

  const errorFiles = files.filter(f => f.status !== 'WRITTEN')
  const confirmedHosts = new Set(writtenFiles.map(file => findFileHost(request.hosts, file.host)))
  if (finalPayload.error || errorFiles.length || files.length !== matchingFiles.length ||
    confirmedHosts.size !== request.hosts.length) {
    ElMessage.error(finalPayload.error || formatWriteError(errorFiles[0]))
    return false
  }

  conflictDialogVisible.value = false
  ElMessage.success(t('automation.remoteFile.savedSuccess'))
  return true
}

async function submitFileWrite(request, requestSelectionKey, { replaceView = false } = {}) {
  if (disposed || loading.value || requestSelectionKey !== selectionKey.value) return false
  const byteSize = getContentByteSize(request.content, request.encoding)
  if (byteSize !== null && byteSize > MAX_REMOTE_FILE_BYTES) {
    ElMessage.error(t('automation.remoteFile.exceedsSizeLimit'))
    return false
  }
  topLevelError.value = ''
  pendingConflict.value = null
  pendingPollContext.value = null
  saving.value = true

  try {
    const response = await writeRemoteFile(request)
    if (disposed) return false

    const finalPayload = await waitForFileResult(unwrapPayload(response))
    if (!finalPayload || disposed) return false

    return applyWritePayload(finalPayload, request, requestSelectionKey, replaceView)
  } catch (error) {
    if (disposed) return false
    if (error instanceof RemoteFilePollTimeoutError) {
      pendingPollContext.value = {
        type: 'write',
        runId: error.runId,
        request,
        requestSelectionKey,
        replaceView
      }
      ElMessage.warning(t('automation.remoteFile.writePollTimeoutPending'))
      return false
    }
    const msg = extractErrorMessage(error, t('automation.remoteFile.writeFailed'))
    topLevelError.value = msg
    ElMessage.error(msg)
    return false
  } finally {
    saving.value = false
    polling.value = false
  }
}

async function handleResumePendingPoll() {
  const ctx = pendingPollContext.value
  if (!ctx?.runId || disposed || loading.value || conflictDialogVisible.value || rollbackDialogVisible.value) {
    return
  }

  topLevelError.value = ''
  if (ctx.type === 'write') {
    saving.value = true
  } else {
    reading.value = true
  }

  let preferred
  try {
    const resp = await getRemoteFileResult(ctx.runId)
    if (disposed) return
    const finalPayload = await waitForFileResult(unwrapPayload(resp), true)
    if (!finalPayload || disposed) return

    pendingPollContext.value = null
    if (ctx.type === 'write') {
      applyWritePayload(finalPayload, ctx.request, ctx.requestSelectionKey, ctx.replaceView)
    } else {
      preferred = applyReadPayload(finalPayload, ctx)
    }
  } catch (error) {
    if (disposed) return
    if (error instanceof RemoteFilePollTimeoutError) {
      pendingPollContext.value = { ...ctx, runId: error.runId || ctx.runId }
      ElMessage.warning(
        ctx.type === 'write'
          ? t('automation.remoteFile.writePollTimeoutPending')
          : t('automation.remoteFile.readPollTimeout')
      )
      return
    }
    const fallback =
      ctx.type === 'write' ? t('automation.remoteFile.writeFailed') : t('automation.remoteFile.readFailed')
    const msg = extractErrorMessage(error, fallback)
    topLevelError.value = msg
    ElMessage.error(msg)
  } finally {
    reading.value = false
    saving.value = false
    polling.value = false
  }

  if (ctx.type === 'read' && ctx.promptNotFound && preferred?.status === 'NOT_FOUND') {
    void confirmNewFile(activeFileResult.value)
  }
}

function updateWrittenFiles(files, request, requestSelectionKey, replaceView) {
  const previous = replaceView ? [] : hostFiles.value
  const byHost = new Map(previous.map(file => [file.host, file]))
  for (const file of files) {
    const path = file.path || request.path
    byHost.set(file.host, {
      ...file,
      path,
      content: request.content,
      encoding: request.encoding,
      language: byHost.get(file.host)?.language || inferLanguageFromPath(path)
    })
  }
  hostFiles.value = [...byHost.values()]

  if (replaceView) {
    readHosts.value = request.hosts
    readSelectionKey.value = request.hosts.every(host => includesFileHost(inspectedHosts.value.hosts, host))
      ? requestSelectionKey
      : null
    applyFileResultToView(hostFiles.value[0])
  } else if (files.some(file => file.host === activeHostKey.value)) {
    const file = hostFiles.value.find(result => result.host === activeHostKey.value)
    applyFileResultToView(file)
  }
}

function formatWriteError(file) {
  if (!file) return t('automation.remoteFile.writeFailed')
  const hostPrefix = file.host ? `[${file.host}] ` : ''
  switch (file.status) {
    case 'NOT_FILE':
      return `${hostPrefix}${t('automation.remoteFile.notFileHint')}`
    case 'NO_PERMISSION':
      return `${hostPrefix}${t('automation.remoteFile.noPermissionHint')}`
    case 'TOO_LARGE':
      return `${hostPrefix}${t('automation.remoteFile.exceedsSizeLimit')}`
    default:
      return `${hostPrefix}${file.message || getFileStatusLabel(file.status)}`
  }
}

function handleReloadFromConflict() {
  if (!canRetryConflict.value || loading.value) return
  const { hosts, path } = pendingConflict.value.request
  conflictDialogVisible.value = false
  void handleRead(path, {
    targets: hosts,
    preferredHost: hosts[0]?.value || '',
    mergeIntoExisting: true
  })
}

function handleForceOverwrite() {
  if (!canRetryConflict.value || loading.value) return
  const { request, selectionKey: requestSelectionKey, replaceView } = pendingConflict.value
  conflictDialogVisible.value = false
  void submitFileWrite(request, requestSelectionKey, { replaceView })
}

async function handleDownloadReport() {
  if (!lastRunId.value || downloadingReport.value) return
  downloadingReport.value = true
  try {
    await downloadRunReport(lastRunId.value)
    ElMessage.success(t('automation.records.reportDownloadSuccess'))
  } catch (error) {
    const msg = await extractBlobErrorMessage(error, t('automation.records.reportDownloadFailed'))
    ElMessage.error(msg)
  } finally {
    downloadingReport.value = false
  }
}

// ==================== 写入历史 ====================

function openHistoryDrawer() {
  historyFilters.path = activeResolvedPath.value || ''
  historyFilters.host = activeHostKey.value || ''
  historyPagination.page = 1
  historyDrawerVisible.value = true
  void loadHistory()
}

function handleHistorySearch() {
  historyPagination.page = 1
  void loadHistory()
}

function handleHistoryReset() {
  historyFilters.path = ''
  historyFilters.host = ''
  historyPagination.page = 1
  void loadHistory()
}

function handleHistorySizeChange() {
  historyPagination.page = 1
  void loadHistory()
}

async function loadHistory() {
  historyLoading.value = true
  try {
    const response = await fetchRemoteFileHistory({
      path: historyFilters.path,
      host: historyFilters.host,
      page: historyPagination.page,
      size: historyPagination.size
    })
    const payload = response?.data?.data ?? response?.data ?? response ?? {}
    historyRecords.value = Array.isArray(payload.records) ? payload.records : []
    historyPagination.total = Number(payload.total ?? historyRecords.value.length) || 0
  } catch (error) {
    ElMessage.error(extractErrorMessage(error, t('automation.remoteFile.historyLoadFailed')))
    historyRecords.value = []
    historyPagination.total = 0
  } finally {
    historyLoading.value = false
  }
}

async function loadHistoryDetailRecord(id) {
  const response = await fetchRemoteFileHistoryDetail(id)
  return response?.data?.data ?? response?.data ?? response ?? null
}

async function handleViewHistoryDetail(row) {
  if (disposed || rollbackDialogVisible.value || resolvingRollbackHosts.value) return
  const requestId = ++historyViewRequestId
  rollbackDetailRequestId += 1
  historyDetailVisible.value = true
  historyDetailLoading.value = true
  historyDetail.value = null
  try {
    const detail = await loadHistoryDetailRecord(row.id)
    if (disposed || requestId !== historyViewRequestId || !historyDetailVisible.value) return
    historyDetail.value = detail
    await refreshHistoryExtensions(detail?.path || row.path)
  } catch (error) {
    if (disposed || requestId !== historyViewRequestId || !historyDetailVisible.value) return
    ElMessage.error(extractErrorMessage(error, t('automation.remoteFile.historyDetailFailed')))
    historyDetailVisible.value = false
  } finally {
    if (requestId === historyViewRequestId) historyDetailLoading.value = false
  }
}

async function handleLoadHistoryToEditor(detail) {
  if (!detail?.path || loading.value || rollbackDialogVisible.value || resolvingRollbackHosts.value) return
  if (typeof detail.content !== 'string') {
    ElMessage.error(t('automation.remoteFile.historyContentUnavailable'))
    return
  }
  const historyIps = parseHistoryHostIps(detail.hosts)
  const selected = inspectedHosts.value.hosts.filter(isConcreteHost)
  const { matched, ambiguousIps } = matchHistoryHostsByIp(historyIps, selected)
  if (ambiguousIps.length) {
    ElMessage.warning(t('automation.remoteFile.rollbackHostsAmbiguous', { hosts: ambiguousIps.join(', ') }))
    return
  }
  if (!matched.length) {
    ElMessage.warning(t('automation.remoteFile.historyHostsNotSelected'))
    return
  }
  if (inspectRemoteFileHosts(matched).mixed) {
    ElMessage.warning(t('automation.remoteFile.mixedPlatformError'))
    return
  }
  rollbackDetailRequestId += 1
  const preferredHost = matched.find(host => host.value === activeHostKey.value)?.value ?? matched[0].value
  const file = await handleRead(detail.path, {
    targets: matched,
    promptNotFound: false,
    preferredHost,
    mergeIntoExisting: true
  })
  if (disposed) return
  if (!isExistingFile(file) || file.path !== detail.path || !writeTargets.value.length) {
    ElMessage.warning(t('automation.remoteFile.historyReadRequired'))
    return
  }
  restrictedWriteHosts.value = matched
  editorContent.value = detail.content
  editorEncoding.value = detail.encoding || 'UTF-8'
  editorLineEnding.value = editorContent.value.match(/\r\n|\r|\n/)?.[0] ?? editorLineEnding.value
  historyDetailVisible.value = false
  historyDrawerVisible.value = false
  ElMessage.info(t('automation.remoteFile.loadedToEditorHint'))
}

async function handleRollbackHistoryRow(row) {
  if (disposed || loading.value || rollbackDialogVisible.value || resolvingRollbackHosts.value) return
  const requestId = ++rollbackDetailRequestId
  try {
    const detail = await loadHistoryDetailRecord(row.id)
    if (disposed || requestId !== rollbackDetailRequestId || !detail) return
    handleConfirmRollback(detail)
  } catch (error) {
    if (!disposed && requestId === rollbackDetailRequestId) {
      ElMessage.error(extractErrorMessage(error, t('automation.remoteFile.historyDetailFailed')))
    }
  }
}

async function fetchCompatibleRollbackCiTypes(expectWindows) {
  const defaultType = expectWindows ? 'windows' : 'linux'
  const byLower = new Map()

  if (!cachedAutoCiTypes && typeof getAcmCiTypesAuto === 'function') {
    try {
      const res = await getAcmCiTypesAuto()
      const raw = res?.data?.data ?? res?.data ?? res
      const list = Array.isArray(raw)
        ? raw.map(item => (typeof item === 'string' ? item : item?.code)).filter(Boolean)
        : raw && typeof raw === 'object'
          ? Object.keys(raw).filter(Boolean)
          : []
      if (list.length) {
        cachedAutoCiTypes = list
      }
    } catch {
      // 动态类型获取失败时使用当前已选同平台类型与默认类型兜底
    }
  }

  for (const rawType of cachedAutoCiTypes || []) {
    const type = String(rawType || '').trim()
    if (type && isWindowsAssetType(type) === expectWindows) {
      byLower.set(type.toLowerCase(), type)
    }
  }

  for (const host of inspectedHosts.value.hosts) {
    const type = String(host?.assetType || '').trim()
    if (type && isWindowsAssetType(type) === expectWindows && !byLower.has(type.toLowerCase())) {
      byLower.set(type.toLowerCase(), type)
    }
  }

  if (!byLower.has(defaultType)) {
    byLower.set(defaultType, defaultType)
  }

  return [...byLower.values()]
}

async function resolveRollbackHostsByIps(targetIps, filePath) {
  const expectWindows = isWindowsPath(filePath)
  const ciTypes = await fetchCompatibleRollbackCiTypes(expectWindows)
  const responses = await Promise.all(
    ciTypes.map(async ciType => {
      const response = await searchAcmByAttr(ciType, 'IP', targetIps)
      return { ciType, response }
    })
  )

  const candidates = []
  for (const { ciType, response } of responses) {
    const data = response?.data?.data ?? response?.data ?? response
    const records = Array.isArray(data) ? data : Array.isArray(data?.found) ? data.found : data?.records
    if (!Array.isArray(records)) continue
    for (const item of records) {
      candidates.push({
        key: item?.id ?? item?.ci_id ?? item?.ciId,
        value: item?.IP ?? item?.ip,
        assetType: item?.assetType || item?.ciType || ciType
      })
    }
  }

  return matchHistoryHostsByIp(
    targetIps,
    candidates.filter(host => isWindowsAssetType(host.assetType) === expectWindows)
  )
}

function handleConfirmRollback(detail) {
  if (disposed || !detail?.path || loading.value || conflictDialogVisible.value ||
    rollbackDialogVisible.value || resolvingRollbackHosts.value) return
  if (typeof detail.content !== 'string') {
    ElMessage.error(t('automation.remoteFile.historyContentUnavailable'))
    return
  }
  const hostIps = parseHistoryHostIps(detail.hosts)
  if (!hostIps.length) {
    ElMessage.error(t('automation.remoteFile.rollbackNoAssociatedHosts'))
    return
  }

  rollbackDetailRequestId += 1
  pendingRollbackDetail.value = detail
  rollbackCandidateIps.value = hostIps
  selectedRollbackHostIps.value = [...hostIps]
  rollbackDialogVisible.value = true
}

async function executeRollback() {
  const detail = pendingRollbackDetail.value
  const associatedIps = parseHistoryHostIps(detail?.hosts)
  const targetIps = [...selectedRollbackHostIps.value]
  if (disposed || !rollbackDialogVisible.value || !detail?.path || typeof detail.content !== 'string' ||
    !targetIps.length || targetIps.some(ip => !associatedIps.includes(ip)) ||
    loading.value || resolvingRollbackHosts.value || conflictDialogVisible.value) return

  const requestSelectionKey = selectionKey.value
  const outerSelection = inspectedHosts.value
  const stillConfirmed = () =>
    !disposed && rollbackDialogVisible.value && pendingRollbackDetail.value === detail &&
    requestSelectionKey === selectionKey.value &&
    selectedRollbackHostIps.value.length === targetIps.length &&
    targetIps.every(ip => selectedRollbackHostIps.value.includes(ip))

  resolvingRollbackHosts.value = true
  let resolution
  try {
    resolution = await resolveRollbackHostsByIps(targetIps, detail.path)
  } catch (error) {
    if (stillConfirmed()) {
      ElMessage.error(extractErrorMessage(error, t('automation.remoteFile.rollbackHostsUnresolved', {
        hosts: targetIps.join(', ')
      })))
    }
    return
  } finally {
    resolvingRollbackHosts.value = false
  }
  if (!stillConfirmed() || loading.value || conflictDialogVisible.value) return

  const { matched: hosts, missingIps, ambiguousIps } = resolution
  if (ambiguousIps.length) {
    ElMessage.error(t('automation.remoteFile.rollbackHostsAmbiguous', { hosts: ambiguousIps.join(', ') }))
    return
  }
  if (missingIps.length) {
    ElMessage.error(
      t('automation.remoteFile.rollbackHostsUnresolved', {
        hosts: missingIps.join(', ')
      })
    )
    return
  }

  const targetsSelected = hosts.every(host => includesFileHost(outerSelection.hosts, host))
  const samePathLoaded =
    targetsSelected &&
    readSelectionKey.value === requestSelectionKey &&
    hosts.every(host =>
      includesFileHost(readHosts.value, host) &&
      hostFiles.value.some(file => file.path === detail.path && findFileHost([host], file.host))
    )

  rollbackDialogVisible.value = false
  historyDetailVisible.value = false
  historyDrawerVisible.value = false
  const succeeded = await submitFileWrite(
    {
      hosts,
      path: detail.path,
      content: detail.content,
      encoding: detail.encoding || 'UTF-8'
    },
    requestSelectionKey,
    { replaceView: !samePathLoaded }
  )

  if (!succeeded || disposed || requestSelectionKey !== selectionKey.value) return
  const hasOtherOuterHosts = outerSelection.hosts.some(host => !includesFileHost(hosts, host))
  if (!samePathLoaded && targetsSelected && hasOtherOuterHosts && !outerSelection.mixed) {
    await handleRead(detail.path, {
      targets: outerSelection.hosts,
      promptNotFound: false,
      preferredHost: hosts[0].value,
      background: true
    })
  }
}
</script>

<style scoped lang="scss">
.remote-file-panel {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  gap: 12px;
}

.file-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.file-path-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 280px;
}

.path-input {
  flex: 1;
  max-width: 680px;
}

.path-prefix-icon {
  color: var(--el-text-color-secondary);
}

.file-toolbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.file-banner {
  flex-shrink: 0;
}

.pending-poll-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.host-tabs-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 8px 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-fill-color-extra-light);
}

.host-tabs-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-regular);
}

.host-tabs-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.host-tab-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  border: 1px solid var(--el-border-color);
  border-radius: 4px;
  background: var(--el-bg-color);
  color: var(--el-text-color-primary);
  font-size: 12px;
  cursor: pointer;
  transition: border-color 0.2s, background-color 0.2s;

  &:hover {
    border-color: var(--el-color-primary);
  }

  &.is-active {
    border-color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }
}

.host-tab-ip {
  font-family: 'Monaco', 'Menlo', 'Consolas', monospace;
}

.file-workspace {
  flex: 1;
  min-height: 360px;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  overflow: hidden;
  background: var(--el-bg-color);
}

.dir-view,
.editor-view {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}

.dir-header,
.editor-meta-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 8px 12px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  flex-shrink: 0;
}

.dir-meta,
.editor-meta-left,
.editor-meta-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.dir-path,
.editor-path {
  font-family: 'Monaco', 'Menlo', 'Consolas', monospace;
  font-size: 13px;
  color: var(--el-text-color-primary);
  word-break: break-all;
}

.dir-filter-input {
  width: 220px;
}

.dir-table-wrap {
  flex: 1;
  min-height: 0;
}

.dir-table {
  :deep(.el-table__row) {
    cursor: pointer;
  }
}

.dir-entry-cell {
  display: flex;
  align-items: center;
  gap: 8px;
}

.dir-icon--folder {
  color: var(--el-color-warning);
}

.dir-icon--file {
  color: var(--el-text-color-secondary);
}

.dir-entry-name {
  font-family: 'Monaco', 'Menlo', 'Consolas', monospace;
  font-size: 13px;
}

.encoding-select {
  width: 112px;
}

.meta-text {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.md5-text {
  font-family: 'Monaco', 'Menlo', 'Consolas', monospace;
}

.editor-container {
  flex: 1;
  min-height: 320px;
  overflow: hidden;

  :deep(.cm-editor) {
    height: 100%;
    font-size: 13px;
  }

  :deep(.cm-scroller) {
    overflow: auto;
    font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', 'Consolas', monospace;
  }
}

.status-view,
.empty-view {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.file-footer {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 4px;
}

.footer-hint {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.file-footer-right {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-left: auto;
}

.history-drawer-body {
  display: flex;
  flex-direction: column;
  height: 100%;
  gap: 12px;
}

.history-pagination {
  display: flex;
  justify-content: flex-end;
  padding-top: 8px;
}

.history-detail-editor {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  overflow: hidden;

  :deep(.cm-editor) {
    font-size: 13px;
  }
}

.mb-3 {
  margin-bottom: 12px;
}

.rollback-hosts-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.rollback-hosts-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}

.rollback-hosts-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-fill-color-extra-light);
}
</style>
