<template>
  <div class="command-console">
    <div class="console-body">
      <div v-if="!isFileMode" class="console-toolbar">
        <el-button size="small" @click="handleHistory">
          <i class="fas fa-history"></i>
          {{ t('automation.records.records') }}
        </el-button>
        <el-button size="small" :disabled="!command" @click="handleClearCommand">
          <i class="fas fa-eraser"></i>
          {{ t('automation.command.clear') }}
        </el-button>
      </div>

      <el-form label-position="top" class="console-form">
        <el-form-item :label="t('automation.command.host')">
          <AcmDeviceSelector
            v-model="hosts"
            ci-types="[auto]"
            :options="{
              selectMode: isFileMode ? 'host,input,recently' : 'host,group,tag,input,recently',
              selector: 'multiple',
              label: t('automation.command.selectHosts')
            }"
          />
        </el-form-item>

        <el-form-item :label="t('automation.command.syntax')">
          <el-select v-model="commandType" :placeholder="t('automation.command.syntaxRequired')" class="grammar-select">
            <el-option label="cmd" value="cmd" />
            <el-option label="shell" value="shell" />
            <el-option label="python" value="python" />
            <el-option label="playbook" value="playbook" />
            <el-option label="powershell" value="powershell" />
            <el-option :label="t('automation.command.fileMode')" value="file" />
          </el-select>
        </el-form-item>

        <el-form-item v-if="!isFileMode" :label="t('automation.command.commands')" class="command-form-item">
          <div class="command-editor-field">
            <div class="code-editor">
              <div class="line-numbers">
                <span v-for="n in lineCount" :key="n">{{ n }}</span>
              </div>
              <textarea
                v-model="command"
                class="code-textarea"
                :placeholder="t('automation.command.commandPlaceholder')"
                @input="updateLineCount"
              ></textarea>
            </div>
            <div class="form-tip">{{ t('automation.command.lineCount', { count: lineCount }) }}</div>
          </div>
        </el-form-item>

        <CommandFilePanel
          v-else
          :hosts="hosts"
          @back="handleBack"
        />
      </el-form>

      <!-- 底部按钮 -->
      <div v-if="!isFileMode" class="form-actions">
        <el-button type="primary" :loading="executing" @click="executeCommand">
          <i class="fas fa-check"></i>
          {{ t('automation.command.execute') }}
        </el-button>
        <el-button @click="handleBack">
          <i class="fas fa-reply"></i>
          {{ t('automation.command.back') }}
        </el-button>
      </div>
    </div>

    <!-- 运行记录对话框 -->
    <el-dialog
      v-model="historyDialogVisible"
      :title="t('automation.records.records')"
      :width="isEnglish ? 'min(1200px, calc(100vw - 32px))' : '1200px'"
      class="console-history-dialog"
      :class="{ 'is-english': isEnglish }"
      :close-on-click-modal="true"
    >
      <div class="history-toolbar">
        <el-input
          v-model="historySearchKeyword"
          :placeholder="t('automation.command.historySearch')"
          style="width: 300px"
          clearable
          @input="historyCurrentPage = 1"
          @clear="historyCurrentPage = 1"
          @keyup.enter="historyCurrentPage = 1"
        />
      </div>

      <el-table
        :data="paginatedHistoryData"
        max-height="calc(100vh - 450px)"
        :default-sort="historySort"
        @sort-change="handleHistorySortChange"
      >
        <el-table-column prop="cmd" :label="t('automation.command.commands')" :min-width="isEnglish ? 144 : undefined" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="text-ellipsis">{{ row.cmd }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="type" :label="t('automation.command.syntax')" width="80" />
        <el-table-column prop="hostname" :label="t('automation.command.host')" :min-width="isEnglish ? 132 : undefined" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="text-ellipsis">{{ row.hostname?.join(',') }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="createdAt" :label="t('automation.command.createdAt')" width="180" sortable="custom" />
        <el-table-column prop="createdBy" :label="t('automation.command.createdBy')" width="100" />
        <el-table-column prop="lastRunTime" :label="t('automation.command.lastExecutedAt')" width="180" sortable="custom" />
        <el-table-column prop="runNumber" :label="t('automation.command.executionCount')" :width="isEnglish ? 134 : 110" sortable="custom" />
        <el-table-column :label="t('common.actions')" :width="isEnglish ? 160 : 100" fixed="right" align="left">
          <template #default="{ row }">
            <el-button text type="primary" size="small" @click="handleUseHistory(row)">
              {{ t('automation.command.fillConsole') }}
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <div class="history-pagination">
        <el-pagination
          v-model:current-page="historyCurrentPage"
          v-model:page-size="historyPageSize"
          :page-sizes="[10, 25, 50, 100]"
          :total="filteredHistoryData.length"
          layout="total, sizes, prev, pager, next, jumper"
          background
          @size-change="handleHistoryPageSizeChange"
          @current-change="handleHistoryPageChange"
        />
      </div>

      <template #footer>
        <el-button @click="historyDialogVisible = false">{{ t('common.close') }}</el-button>
      </template>
    </el-dialog>

    <!-- 日志查看器对话框 -->
    <el-dialog
      v-model="logViewerVisible"
      :title="t('automation.command.executionProcess')"
      width="900px"
      class="log-viewer-dialog"
      :close-on-click-modal="true"
      @close="closeLogViewer"
    >
      <div class="log-viewer-header">
        <div class="log-status">
          <el-tag
            :type="
              logStatus === 'RUNNING' ? 'warning' : logStatus === 'COMPLETED' ? 'success' : 'info'
            "
            size="small"
          >
            {{
              logStatus === 'RUNNING' ? t('automation.job.running') : logStatus === 'COMPLETED' ? t('automation.workbench.done') : logStatus
            }}
          </el-tag>
          <el-switch
            v-model="autoScroll"
            :active-text="t('automation.command.autoScroll')"
            size="small"
            style="margin-left: 16px"
          />
        </div>
      </div>
      <div class="log-viewer-content">
        <pre ref="logContentRef" class="log-output">{{ logContent || t('automation.command.waitingOutput') }}</pre>
      </div>
      <template #footer>
        <el-button
          v-if="currentLogRunId"
          type="primary"
          plain
          :loading="downloadingReport"
          @click="handleDownloadConsoleReport"
        >
          <i v-show="!downloadingReport" class="fas fa-file-excel" style="margin-right: 4px"></i>
          {{ t('automation.records.downloadReport') }}
        </el-button>
        <el-button @click="closeLogViewer">{{ t('common.close') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { currentLocale, t } from '@/core/i18n'

import { ref, computed, onUnmounted } from 'vue'
import { ElMessage } from 'element-plus'
import { useApi } from '@/core/api'
import AcmDeviceSelector from '@/modules/automation/components/job/schedule/components/AcmDeviceSelector.vue'
import CommandFilePanel from '@/modules/automation/components/command/CommandFilePanel.vue'
import { sortCommandRows } from '@/modules/automation/utils/commandListSort'
import { downloadRunReport, extractBlobErrorMessage } from '@/modules/automation/utils/reportDownload'

const emit = defineEmits(['back'])

// 状态
const commandType = ref('')
const isFileMode = computed(() => commandType.value === 'file')
const hosts = ref([])
const command = ref('')
const executing = ref(false)
const lineCount = ref(1)

// 运行记录
const isEnglish = computed(() => currentLocale.value === 'en-US')
const historyDialogVisible = ref(false)
const historyData = ref([])
const historyCurrentPage = ref(1)
const historyPageSize = ref(10)
const historySearchKeyword = ref('')
const historySort = ref({ prop: null, order: null })

// 日志查看器
const logViewerVisible = ref(false)
const logContent = ref('')
const logStatus = ref('')
const logContentRef = ref(null)
const autoScroll = ref(true)
const currentLogRunId = ref('')
const downloadingReport = ref(false)
let websocket = null

// 过滤后的历史数据
const filteredHistoryData = computed(() => {
  const keyword = historySearchKeyword.value.trim().toLowerCase()
  if (!keyword) {
    return historyData.value
  }
  return historyData.value.filter(
    item =>
      (item.cmd && item.cmd.toLowerCase().includes(keyword)) ||
      (item.type && item.type.toLowerCase().includes(keyword)) ||
      (item.hostname && item.hostname.join(',').toLowerCase().includes(keyword)) ||
      (item.createdBy && item.createdBy.toLowerCase().includes(keyword))
  )
})

// 先排序全部匹配记录，再分页
const sortedHistoryData = computed(() =>
  sortCommandRows(filteredHistoryData.value, historySort.value)
)
const paginatedHistoryData = computed(() => {
  const start = (historyCurrentPage.value - 1) * historyPageSize.value
  const end = start + historyPageSize.value
  return sortedHistoryData.value.slice(start, end)
})

function handleHistorySortChange({ prop, order }) {
  historySort.value = { prop, order }
  historyCurrentPage.value = 1
}

// 更新行号
function updateLineCount() {
  const lines = command.value.split('\n').length
  lineCount.value = Math.max(lines, 1)
}

// 执行命令
async function executeCommand() {
  if (!hosts.value.length) {
    ElMessage.error(t('automation.command.targetHostsRequired'))
    return
  }
  if (!commandType.value) {
    ElMessage.error(t('automation.command.syntaxRequired'))
    return
  }
  if (!command.value.trim()) {
    ElMessage.error(t('automation.command.commandRequired'))
    return
  }

  executing.value = true

  try {
    const request = {
      commands: [],
      consoleCmd: [
        {
          name: 'console',
          cmd: command.value,
          type: commandType.value
        }
      ],
      hosts: hosts.value
    }

    const response = await useApi().post('/workflow/api/workflow/console-log/run', request)
    const result = response.data || response

    ElMessage.success(t('automation.command.submitted'))

    if (result.runId) {
      openLogViewer(result.runId)
    }
  } catch (error) {
    console.error('执行命令失败:', error)
    ElMessage.error(t('automation.command.executeFailedReason', { reason: error?.message || t('automation.file.unknownError') }))
  } finally {
    executing.value = false
  }
}

// 返回
function handleBack() {
  emit('back')
}

// 查看运行记录
async function handleHistory() {
  try {
    const response = await useApi().get('/workflow/api/workflow/console-log')
    const logs = response.data || response || []

    historyData.value = logs.map(log => {
      const cmdConfig = JSON.parse(log.cmdConfig || '[]')
      const hostConfig = JSON.parse(log.hostConfig || '[]')
      const hostNames = hostConfig.map(h => h.value)

      return {
        id: log.id,
        cmd: cmdConfig[0]?.cmd || '',
        type: cmdConfig[0]?.type || '',
        hostname: hostNames,
        hostConfig,
        createdAt: formatDate(log.createdAt),
        createdBy: log.createdBy,
        lastRunTime: formatDate(log.lastRunTime),
        runNumber: log.runNumber
      }
    })

    historyCurrentPage.value = 1
    historyDialogVisible.value = true
  } catch (error) {
    console.error('加载运行记录失败:', error)
    ElMessage.error(t('automation.command.historyFailed'))
  }
}

// 使用历史记录
function handleUseHistory(row) {
  command.value = row.cmd
  commandType.value = row.type
  hosts.value = row.hostConfig || []
  updateLineCount()
  historyDialogVisible.value = false
}

function handleClearCommand() {
  command.value = ''
  updateLineCount()
}

// 分页变化
function handleHistoryPageSizeChange() {
  historyCurrentPage.value = 1
}

function handleHistoryPageChange(page) {
  historyCurrentPage.value = page
}

// 格式化日期
function formatDate(dateStr) {
  if (!dateStr) return ''
  const date = new Date(dateStr)
  return date
    .toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    })
    .replace(/\//g, '-')
}

// 获取 WebSocket URL
function getWebsocketUrl(runId) {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  const host = window.location.host
  return `${protocol}//${host}/sjxy-ws/log/${runId}`
}

// 打开日志查看器
function openLogViewer(runId) {
  currentLogRunId.value = String(runId || '')
  logContent.value = ''
  logStatus.value = 'RUNNING'
  logViewerVisible.value = true

  const wsUrl = getWebsocketUrl(runId)

  websocket = new WebSocket(wsUrl)

  websocket.onopen = () => {}

  websocket.onmessage = event => {
    try {
      const data = JSON.parse(event.data)
      const message = data.message || event.data
      logContent.value += message

      if (autoScroll.value && logContentRef.value) {
        setTimeout(() => {
          logContentRef.value.scrollTop = logContentRef.value.scrollHeight
        }, 50)
      }
    } catch {
      logContent.value += event.data
    }
  }

  websocket.onclose = () => {
    logStatus.value = 'COMPLETED'
  }

  websocket.onerror = error => {
    console.error('WebSocket error:', error)
    logStatus.value = 'ERROR'
  }
}

// 关闭日志查看器
function closeLogViewer() {
  if (websocket && websocket.readyState === WebSocket.OPEN) {
    websocket.close()
  }
  websocket = null
  logViewerVisible.value = false
}

async function handleDownloadConsoleReport() {
  if (!currentLogRunId.value || downloadingReport.value) return
  downloadingReport.value = true
  try {
    await downloadRunReport(currentLogRunId.value)
    ElMessage.success(t('automation.records.reportDownloadSuccess'))
  } catch (error) {
    const msg = await extractBlobErrorMessage(error, t('automation.records.reportDownloadFailed'))
    ElMessage.error(msg)
  } finally {
    downloadingReport.value = false
  }
}

// 组件卸载时清理
onUnmounted(() => {
  closeLogViewer()
})
</script>

<style scoped lang="scss">
.command-console {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  width: 100%;
  background: var(--el-bg-color);
}

.console-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 16px;
  overflow: hidden;
  position: relative;
}

.console-toolbar {
  flex-shrink: 0;
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 16px;
  margin-bottom: 16px;
}

.form-tip {
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.console-form {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  max-width: 100%;
  overflow: hidden;
}

.console-form :deep(.el-form-item__content) {
  display: block;
  width: 100%;
}

.console-form :deep(.el-form-item) {
  flex-shrink: 0;
}

.console-form :deep(.command-form-item) {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  margin-bottom: 0;
}

.console-form :deep(.command-form-item .el-form-item__content) {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  width: 100%;
}

.command-editor-field {
  width: 100%;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.grammar-select {
  width: 240px;
}

.code-editor {
  display: flex;
  flex: 1;
  min-height: 320px;
  width: 100%;
  border-bottom: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
  overflow: hidden;
  height: auto;
  background: #1e1e2e;
}

.line-numbers {
  display: flex;
  flex-direction: column;
  padding: 12px 8px;
  background: #2d2d3a;
  color: #6c7086;
  font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', 'Consolas', monospace;
  font-size: 13px;
  line-height: 1.5;
  text-align: right;
  min-width: 40px;
  user-select: none;

  span {
    height: 1.5em;
  }
}

.code-textarea {
  flex: 1;
  min-height: 0;
  height: 100%;
  min-width: 0;
  padding: 12px;
  border: none;
  resize: none;
  background: #1e1e2e;
  color: #cdd6f4;
  font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', 'Consolas', monospace;
  font-size: 13px;
  line-height: 1.5;
  outline: none;

  &::placeholder {
    color: #6c7086;
  }
}

.form-tip {
  display: block;
  margin-top: 8px;
  line-height: 1.5;
}

.form-actions {
  flex-shrink: 0;
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  padding-top: 16px;
}

.text-ellipsis {
  display: block;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  max-width: 180px;
}

.history-toolbar {
  margin-bottom: 16px;
}

.history-toolbar :deep(.el-input) {
  width: 300px;
}

.history-toolbar {
  margin-bottom: 16px;
}

.history-pagination {
  display: flex;
  justify-content: flex-end;
  padding: 16px 0 0;
}

.console-history-dialog.is-english {
  :deep(th.el-table__cell .cell) {
    white-space: nowrap;
  }

  .history-pagination :deep(.el-pagination) {
    flex-wrap: wrap;
    justify-content: flex-end;
  }
}

// 日志查看器样式
.log-viewer-header {
  margin-bottom: 16px;
}

.log-status {
  display: flex;
  align-items: center;
}

.log-viewer-content {
  background: #1e1e2e;
  border-radius: 6px;
  overflow: hidden;
}

.log-output {
  height: 400px;
  overflow: auto;
  padding: 16px;
  margin: 0;
  color: #cdd6f4;
  font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', 'Consolas', monospace;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
}

:deep(.el-input__wrapper) {
  border-radius: 4px;
}

:deep(.el-dialog__header) {
  border-top: 1px solid var(--el-border-color-lighter);
  padding: 16px 20px;
  margin: 0;
}

:deep(.el-dialog__body) {
  padding: 20px;
}

:deep(.el-dialog__footer) {
  border-top: 1px solid var(--el-border-color-lighter);
  padding: 12px 20px;
}

@media (max-width: 1200px) {
  .console-toolbar,
  .history-toolbar,
  .form-actions {
    flex-direction: column;
    align-items: flex-start;
  }

  .grammar-select,
  .history-toolbar :deep(.el-input) {
    width: 100%;
  }
}
</style>
