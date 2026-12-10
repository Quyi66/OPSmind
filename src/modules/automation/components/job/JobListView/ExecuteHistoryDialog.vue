<template>
  <el-dialog
    v-model="dialogVisible"
    :title="jobTitle ? t('automation.job.namedHistoryTitle', { name: getAutomationToolTitle({ id: jobId, title: jobTitle }) }) : t('automation.job.historyTitle')"
    width="1360px"
    destroy-on-close
    @close="handleClose"
    :close-on-click-modal="true"
  >
    <div class="history-dialog">
      <!-- 筛选栏 -->
      <div class="ops-filter-bar">
        <el-form inline size="small">
          <el-form-item :label="t('automation.workbench.timeRange')">
            <el-select v-model="timeRange" style="width: 120px" @change="handleFilterChange">
              <el-option
                v-for="option in timeRangeOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
          </el-form-item>
          <el-form-item :label="t('automation.workbench.status')">
            <el-select v-model="statusValue" style="width: 120px" @change="handleFilterChange">
              <el-option
                v-for="option in statusOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
          </el-form-item>
          <el-form-item :label="t('automation.workbench.keyword')">
            <el-input
              v-model.trim="keyword"
              :placeholder="t('automation.workbench.searchToolName')"
              clearable
              style="width: 200px"
              @keyup.enter="handleSearch"
            >
              <template #prefix>
                <el-icon>
                  <Search />
                </el-icon>
              </template>
            </el-input>
          </el-form-item>
          <el-form-item>
            <el-button type="primary" @click="handleSearch">
              <el-icon>
                <Search />
              </el-icon>
              {{ t('common.search') }}
            </el-button>
            <el-button @click="handleReset">
              <el-icon>
                <RefreshRight />
              </el-icon>
              {{ t('common.reset') }}
            </el-button>
          </el-form-item>
        </el-form>
      </div>

      <!-- 操作栏 -->
      <!-- <div class="ops-action-bar">
        <span style="flex: 1;"></span>
        <el-button class="toolbar-icon-btn" circle size="small" :loading="tableLoading" @click="handleRefresh" title="刷新">
          <el-icon v-show="!tableLoading"><Refresh /></el-icon>
        </el-button>
      </div> -->

      <!-- 表格区域 -->
      <div class="ops-table-wrapper">
        <el-table
          v-loading="tableLoading"
          :data="tableData"
          max-height="calc(100vh - 400px)"
          @sort-change="handleSortChange"
          :empty-text="tableLoading ? ' ' : t('common.noData')"
        >
          <el-table-column
            prop="startTime"
            :label="t('automation.workbench.startedAt')"
            width="180"
            sortable="custom"
            column-key="start_time"
          />
          <el-table-column prop="jobTitle" :label="t('automation.workbench.tool')" min-width="150" show-overflow-tooltip />
          <el-table-column :label="t('automation.workbench.type')" width="80">
            <template #default="{ row }">
              <span>{{ jobTypeLabel(row.jobTypeKey, row.jobType) }}</span>
            </template>
          </el-table-column>
          <!-- <el-table-column prop="username" label="执行人" width="100" /> -->
          <!-- <el-table-column prop="reviewUser" label="审核人" width="100" /> -->
          <el-table-column prop="duration" :label="t('automation.workbench.duration')" width="100" />
          <el-table-column
            prop="endTime"
            :label="t('automation.workbench.endedAt')"
            width="180"
            sortable="custom"
            column-key="end_time"
          />
          <el-table-column :label="t('automation.workbench.executionNode')" min-width="120">
            <template #default="{ row }">
              <div v-if="row.executor_url" class="node-badges">
                <el-tag
                  v-for="node in row.executor_url.split(',')"
                  :key="node"
                  type="info"
                  size="small"
                  class="node-badge"
                >
                  {{ node }}
                </el-tag>
              </div>
              <span v-else>-</span>
            </template>
          </el-table-column>
          <el-table-column :label="t('automation.workbench.status')" width="120" sortable="custom" column-key="status">
            <template #default="{ row }">
              <RunLogStatusTag
                v-if="row.status"
                :type="statusTagType(row.status)"
                size="small"
                :clickable="!!row.id"
                @click.stop="handleStatusClick(row)"
              >
                {{ statusLabel(row.status) }}
              </RunLogStatusTag>
              <span v-else>-</span>
            </template>
          </el-table-column>
          <el-table-column :label="t('common.actions')" width="150" fixed="right">
            <template #default="{ row }">
              <el-button
                v-if="canDownloadReport(row)"
                text
                type="primary"
                size="small"
                :loading="downloadingReportId === getEffectiveRunId(row)"
                @click="handleDownloadReport(row)"
              >
                {{ t('automation.records.downloadReport') }}
              </el-button>
              <el-button
                v-if="canRerun(row)"
                text
                type="primary"
                size="small"
                @click="handleRerun(row)"
              >
                {{ t('automation.workbench.rerunShort') }}
              </el-button>
              <span v-if="!canDownloadReport(row) && !canRerun(row)">-</span>
            </template>
          </el-table-column>
        </el-table>
      </div>

      <!-- 分页器区域 -->
      <div class="ops-pagination-wrapper">
        <el-pagination
          v-model:current-page="currentPage"
          v-model:page-size="pageSize"
          :total="total"
          :page-sizes="[10, 20, 50]"
          layout="total, sizes, prev, pager, next, jumper"
          background
          @size-change="handlePageSizeChange"
          @current-change="handlePageChange"
        />
      </div>

      <ExecuteResultDialog
        v-if="resultDialogVisible"
        v-model:visible="resultDialogVisible"
        :run-id="resultMeta.runId"
        :job-title="resultMeta.jobTitle"
        :job-id="resultMeta.jobId"
      />
    </div>
  </el-dialog>
</template>

<script setup>
import { t } from '@/core/i18n'

import { getAutomationRunTitle, getAutomationToolTitle } from '@/modules/automation/utils/resourcePresentation'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { formatDateTime } from '@/modules/automation/utils/helpers'
import { Search, RefreshRight } from '@element-plus/icons-vue'
import * as jaoApi from '@/modules/automation/api/jao'
import ExecuteResultDialog from './ExecuteResultDialog.vue'
import {
  JOB_HISTORY_STATUS_OPTIONS,
  JOB_STATUS_LABELS,
  JOB_STATUS_TAG_TYPES
} from '@/modules/automation/constants/jobStatus'
import { isActiveRunStatus, isSuccessfulRunStatus, normalizeRunStatus } from '@/utils/taskStatus'
import RunLogStatusTag from '@/components/shared/RunLogStatusTag.vue'
import { throwIfWorkflowFailed } from '@/utils/workflowResult'
import { downloadRunReport, extractBlobErrorMessage } from '@/modules/automation/utils/reportDownload'

const timeRangeOptions = computed(() => [
  { label: t('common.all'), value: 'all' },
  { label: t('automation.workbench.today'), value: 'today' },
  { label: t('automation.workbench.last7Days'), value: 'last7' },
  { label: t('automation.workbench.last30Days'), value: 'last30' },
  { label: t('automation.workbench.lastYear'), value: 'lastYear' }
])

const timeRangeMap = {
  all: 3650,
  today: 0,
  last7: 7,
  last30: 30,
  lastYear: 365
}

const statusOptions = JOB_HISTORY_STATUS_OPTIONS
const DEFAULT_SORT = { field: 'start_time', order: 'desc' }
const POLLING_INTERVAL = 5000

const props = defineProps({
  visible: { type: Boolean, default: false },
  jobId: { type: String, default: '' },
  jobTitle: { type: String, default: '' },
  autoRefresh: { type: Boolean, default: true },
  highlightRunId: { type: String, default: '' }
})

const emit = defineEmits(['update:visible', 'close'])

const dialogVisible = computed({
  get: () => props.visible,
  set: value => emit('update:visible', value)
})

const timeRange = ref('today')
const statusValue = ref('all')
const keyword = ref('')
const appliedKeyword = ref('')
const tableLoading = ref(false)
const tableData = ref([])
const total = ref(0)
const currentPage = ref(1)
const pageSize = ref(10)
const sortState = ref({ ...DEFAULT_SORT })
const resultDialogVisible = ref(false)
const resultMeta = ref({ runId: '', jobTitle: '' })
const downloadingReportId = ref('')
let pollingTimer = null
let runLogRequestId = 0

watch(resultDialogVisible, visible => {
  if (!visible) {
    resultMeta.value = { runId: '', jobTitle: '' }
  }
})

watch(
  () => [props.visible, props.jobId],
  ([visible, jobId]) => {
    runLogRequestId++
    stopPolling()
    tableLoading.value = false
    if (visible && jobId) {
      currentPage.value = 1
      sortState.value = { ...DEFAULT_SORT }
      fetchRunLogs()
    }
  },
  { immediate: true }
)

// 关键词保留草稿，搜索后才应用；下拉条件立即查询已应用的关键词。

watch(
  () => props.visible,
  visible => {
    if (!visible) {
      stopPolling()
      resetState()
    }
  }
)

function handleClose() {
  runLogRequestId++
  stopPolling()
  const closeRun = resolveCloseRun()
  const status = normalizeRunStatus(closeRun?.status)
  emit('close', {
    jobId: props.jobId,
    runId: String(closeRun?.runId || closeRun?.id || props.highlightRunId || ''),
    status,
    succeeded: isSuccessfulRunStatus(status)
  })
  dialogVisible.value = false
}

onBeforeUnmount(() => {
  runLogRequestId++
  stopPolling()
})

function resetState() {
  timeRange.value = 'today'
  statusValue.value = 'all'
  keyword.value = ''
  appliedKeyword.value = ''
  currentPage.value = 1
  pageSize.value = 10
  total.value = 0
  tableData.value = []
  sortState.value = { ...DEFAULT_SORT }
}

function handleSearch() {
  if (!props.visible || !props.jobId) return
  appliedKeyword.value = keyword.value.trim()
  handleFilterChange()
}

function handleFilterChange() {
  if (!props.visible || !props.jobId) return
  currentPage.value = 1
  fetchRunLogs()
}

function handleReset() {
  timeRange.value = 'today'
  statusValue.value = 'all'
  keyword.value = ''
  appliedKeyword.value = ''
  currentPage.value = 1
  fetchRunLogs()
}

function handleRefresh() {
  if (!props.visible || !props.jobId) return
  fetchRunLogs()
}

function stopPolling() {
  if (!pollingTimer) return
  clearTimeout(pollingTimer)
  pollingTimer = null
}

function schedulePolling() {
  stopPolling()
  if (!props.autoRefresh || !props.visible) return

  const hasRunningTasks = tableData.value.some(row => isActiveRunStatus(row.status))
  const targetRunId = String(props.highlightRunId || '').trim()
  const isWaitingForTargetRun = Boolean(targetRunId) && !findRunById(targetRunId)
  if (!hasRunningTasks && !isWaitingForTargetRun) return

  pollingTimer = setTimeout(() => {
    pollingTimer = null
    fetchRunLogs()
  }, POLLING_INTERVAL)
}

function resolveCloseRun() {
  const targetRunId = String(props.highlightRunId || '').trim()
  if (targetRunId) {
    return findRunById(targetRunId)
  }

  // 未指定目标任务时，列表默认按开始时间倒序，首条即本次关闭所代表的最新运行。
  return tableData.value[0] || null
}

function findRunById(runId) {
  return tableData.value.find(row => String(row.runId || row.id || '') === runId) || null
}

function handlePageChange(page) {
  currentPage.value = page
  fetchRunLogs()
}

function handlePageSizeChange(size) {
  pageSize.value = size
  currentPage.value = 1
  fetchRunLogs()
}

function handleSortChange({ column, order }) {
  const columnKey = column?.columnKey
  if (!order || !columnKey) {
    sortState.value = { ...DEFAULT_SORT }
  } else {
    sortState.value = {
      field: columnKey,
      order: order === 'ascending' ? 'asc' : 'desc'
    }
  }
  currentPage.value = 1
  fetchRunLogs()
}

function statusLabel(status) {
  return JOB_STATUS_LABELS[status] || status || '-'
}

function statusTagType(status) {
  const map = {
    WAITING: 'info',
    RUNNING: 'info',
    CALLBACK: 'warning',
    ERROR: 'danger',
    FAILED: 'danger',
    COMPLETED: 'success',
    INTERRUPTED: 'info'
  }
  return map[status] || JOB_STATUS_TAG_TYPES[status] || 'info'
}

function handleStatusClick(row) {
  if (!row?.id) return
  resultMeta.value = {
    runId: row.id,
    jobId: row.jobId,
    get jobTitle() { return row.jobTitle || props.jobTitle || '' }
  }
  resultDialogVisible.value = true
}

function getEffectiveRunId(row) {
  return String(row?.runId ?? row?.id ?? '').trim()
}

function canDownloadReport(row) {
  const effectiveRunId = getEffectiveRunId(row)
  return Boolean(effectiveRunId) && !isActiveRunStatus(row.status)
}

async function handleDownloadReport(row) {
  const effectiveRunId = getEffectiveRunId(row)
  if (!effectiveRunId || downloadingReportId.value) return
  downloadingReportId.value = effectiveRunId
  try {
    await downloadRunReport(effectiveRunId)
    ElMessage.success(t('automation.records.reportDownloadSuccess'))
  } catch (error) {
    const msg = await extractBlobErrorMessage(error, t('automation.records.reportDownloadFailed'))
    ElMessage.error(msg)
  } finally {
    downloadingReportId.value = ''
  }
}

function canRerun(row) {
  if (!row?.id) return false
  const effectiveRunId = String(row?.runId ?? row?.id ?? '')
  const isBusy = isActiveRunStatus(row.status)
  return !isBusy && row.jobTypeKey === 'script' && !effectiveRunId.startsWith('step_')
}

async function handleRerun(row) {
  try {
    const effectiveRunId = String(row?.runId ?? row?.id ?? '')
    if (!effectiveRunId || effectiveRunId.startsWith('step_')) {
      ElMessage.warning(t('automation.workbench.aggregatedRerunUnsupported'))
      return
    }

    await ElMessageBox.confirm(t('automation.workbench.rerunConfirm', { name: row.jobTitle }), t('automation.workbench.rerun'), {
      closeOnClickModal: false,
      closeOnPressEscape: false,
      type: 'warning',
      confirmButtonText: t('automation.workbench.execute'),
      cancelButtonText: t('common.cancel')
    })

    const response = await jaoApi.executeJob({
      jobId: 'OKPacN',
      params: { runId: effectiveRunId }
    })
    throwIfWorkflowFailed(response, t('automation.workbench.runFailed'))
    ElMessage.success(t('automation.workbench.runSubmitted'))
    handleRefresh()
  } catch (error) {
    if (error !== 'cancel') {
      ElMessage.error(error?.message || t('automation.workbench.runFailed'))
    }
  }
}

async function fetchRunLogs() {
  stopPolling()
  const requestId = ++runLogRequestId
  const jobId = props.jobId
  const isCurrent = () => requestId === runLogRequestId && props.visible && props.jobId === jobId
  if (!props.visible || !jobId) {
    tableData.value = []
    total.value = 0
    return
  }
  tableLoading.value = true
  try {
    const filterKeyword = appliedKeyword.value
    const payload = {
      params: {
        job_id: jobId,
        day: String(timeRangeMap[timeRange.value] ?? 0),
        type: '',
        run_ids: '',
        status: statusValue.value
      },
      size: pageSize.value,
      page: currentPage.value,
      orderBy: `${sortState.value.field} ${sortState.value.order}`,
      filter: filterKeyword ? `job_title:*${filterKeyword}*` : ''
    }
    const response = await jaoApi.fetchJobRunLogs(payload)
    if (!isCurrent()) return
    const data = response?.data ?? response ?? {}
    const records = Array.isArray(data.records)
      ? data.records
      : Array.isArray(data.list)
        ? data.list
        : Array.isArray(data.items)
          ? data.items
          : Array.isArray(data)
            ? data
            : []
    const normalizedRecords = records.map(mapRunLogRecord)
    tableData.value = normalizedRecords
    total.value = Number(data.total ?? data.count ?? normalizedRecords.length) || 0
  } catch (error) {
    if (isCurrent()) ElMessage.error(error?.message || t('automation.workbench.loadRunsFailed'))
  } finally {
    if (isCurrent()) {
      tableLoading.value = false
      schedulePolling()
    }
  }
}

function mapRunLogRecord(record = {}) {
  const jobId = record.job_id ?? record.jobId ?? props.jobId
  const startValue = record.start_time ?? record.startTime ?? record.start
  const endValue = record.end_time ?? record.endTime ?? record.end
  const jobTypeRaw = record.job_type ?? record.jobType ?? record.type ?? ''
  const jobTypeKey = String(jobTypeRaw).toLowerCase()
  const statsRaw = record.stats_json ?? record.statsJson ?? record.stats
  const statsBadges = buildStatsBadges(statsRaw)
  return {
    id: record.id ? String(record.id) : '',
    runId: String(record.runId ?? record.run_id ?? record.id ?? ''),
    jobId,
    get jobTitle() { return getAutomationRunTitle({ ...record, job_id: jobId }) },
    jobType: jobTypeRaw || '-',
    jobTypeKey,
    username: record.username ?? record.user_name ?? '-',
    reviewUser: record.review_user ?? record.audit_user ?? '-',
    duration: formatDuration(startValue, endValue),
    startTime: formatDateTime(startValue),
    endTime: formatDateTime(endValue),
    status: record.status ?? '',
    executor_url: record.executor_url ?? record.executorUrl ?? '',
    ansibleNodes: parseNodes(
      record.ata_url ?? record.ataUrl ?? record.ansible_node ?? record.ansibleNode
    ),
    statsBadges
  }
}

function parseNodes(value) {
  if (!value) return []
  return String(value)
    .split(',')
    .map(node => node.trim())
    .filter(Boolean)
}

function buildStatsBadges(stats) {
  const statsObj = parseStats(stats)
  const defs = [
    { key: 'unreachableHosts', type: 'danger', icon: 'fa fa-ban' },
    { key: 'failedHosts', type: 'warning', icon: 'fa fa-times-circle' },
    { key: 'failedTasks', type: 'danger', icon: 'fa fa-map-marker-times' }
  ]
  return defs
    .filter(def => Number(statsObj[def.key]) > 0)
    .map(def => ({ ...def, count: statsObj[def.key] }))
}

function parseStats(value) {
  if (!value) return {}
  if (typeof value === 'object') return value || {}
  try {
    return JSON.parse(value) || {}
  } catch {
    return {}
  }
}

function jobTypeLabel(typeKey, fallback) {
  const map = {
    script: t('automation.workbench.script'),
    command: t('automation.workbench.command'),
    rest: 'REST',
    process: t('automation.workbench.flow'),
    workflow: t('automation.workbench.workflow'),
    file: t('automation.types.file')
  }
  return map[typeKey] || fallback || '-'
}

function toDate(value) {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function formatDuration(startValue, endValue) {
  const start = toDate(startValue)
  const end = toDate(endValue)
  if (!start || !end) return '-'
  const diffMs = Math.max(0, end.getTime() - start.getTime())
  const totalSeconds = Math.round(diffMs / 1000)
  if (!totalSeconds) return '0s'
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const parts = []
  if (hours) parts.push(`${hours}h`)
  if (minutes) parts.push(`${minutes}m`)
  if (seconds || !parts.length) parts.push(`${seconds}s`)
  return parts.join(' ')
}
</script>

<style scoped lang="scss">
.history-dialog {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.node-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.text-muted {
  color: #c0c4cc;
}
</style>
