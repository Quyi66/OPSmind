<template>
  <el-dialog
    v-model="dialogVisible"
    :title="dialogTitle"
    width="1260px"
    :z-index="zIndex"
    append-to-body
    destroy-on-close
    class="execute-result-dialog-wrapper"
    @close="handleClose"
    :close-on-click-modal="true"
  >
    <div class="result-dialog" v-loading="loading && !isLiveRefreshing">
      <div v-if="isLiveRefreshing" class="live-refresh-banner">
        <span class="live-dot" />
        <span>{{ t('execution.ui.liveRefresh') }}</span>
      </div>
      <div class="result-dialog-tabs-wrap" :class="{ 'has-report-action': Boolean(props.runId) }">
        <el-button
          v-if="props.runId"
          size="small"
          type="primary"
          plain
          class="download-report-btn"
          :loading="downloadingReport"
          @click="handleDownloadReport"
        >
          <i v-show="!downloadingReport" class="fas fa-file-excel" style="margin-right: 4px" />
          {{ t('automation.records.downloadReport') }}
        </el-button>
        <el-tabs v-model="activeTab">
        <el-tab-pane
          v-for="tab in visibleTabs"
          :key="tab.name"
          :label="tab.label"
          :name="tab.name"
          lazy
        >
          <template v-if="tab.name === 'overview'">
            <el-scrollbar class="overview-scroll">
              <template v-if="result">
                <div v-if="!hasHostInfo" class="overview-header">
                  <div class="overview-status">
                    <div class="status-chip" :class="statusClass">{{ summary.statusLabel }}</div>
                    <div class="status-duration">{{ summary.duration }}</div>
                    <div class="status-range">
                      <span>{{ summary.startTime }}</span>
                      <span class="status-sep">→</span>
                      <span>{{ summary.endTime }}</span>
                    </div>
                  </div>
                  <div class="overview-meta">
                    <div class="meta-item">
                      <span class="meta-label">{{ t('execution.ui.executionChannel') }}</span>
                      <span class="meta-value">
                        <el-tag
                          size="small"
                          :type="
                            summary.connectionType === 'mixed'
                              ? 'warning'
                              : summary.isAgentConnection
                                ? 'success'
                                : summary.connectionType === 'ssh'
                                  ? 'info'
                                  : 'warning'
                          "
                        >
                          {{ summary.connectionTypeLabel }}
                        </el-tag>
                      </span>
                    </div>
                    <div v-if="summary.agentVersion" class="meta-item">
                      <span class="meta-label">{{ t('execution.ui.agentVersion') }}</span>
                      <span class="meta-value">{{ summary.agentVersion }}</span>
                    </div>
                    <div class="meta-item">
                      <span class="meta-label">{{ t('execution.ui.operator') }}</span>
                      <span class="meta-value">{{ summary.username }}</span>
                    </div>
                  </div>
                </div>
                <JobUpgradeOverview v-if="isAnsibleJob" :ansible-contents="ansibleContents" />

                <div
                  v-if="summary.resultMessage"
                  class="result-message"
                  :class="{ 'is-warning': summary.resultMessageHasWarning }"
                >
                  <i
                    :class="
                      summary.resultMessageHasWarning
                        ? 'fa fa-exclamation-triangle result-message-icon'
                        : 'fa fa-info-circle result-message-icon'
                    "
                  />
                  <div class="result-message-text">{{ summary.resultMessage }}</div>
                </div>

                <div
                  v-if="
                    summary.errorTitle ||
                    summary.errorDetails ||
                    (summary.errorList && summary.errorList.length)
                  "
                  class="result-error"
                >
                  <div class="error-title-bar">
                    <i class="fa fa-exclamation-triangle error-icon" />
                    <span class="error-title">{{ summary.errorTitle }}</span>
                  </div>
                  <div v-if="summary.errorList && summary.errorList.length" class="error-list">
                    <div v-for="(err, idx) in summary.errorList" :key="idx" class="error-item">
                      <span class="error-bullet">•</span>
                      <span class="error-text">{{ err }}</span>
                    </div>
                  </div>
                  <pre v-if="summary.errorDetails" class="error-details">{{
                    summary.errorDetails
                  }}</pre>
                </div>

                <div v-if="batches.length && !hasHostInfo" class="result-section">
                  <div class="section-header">
                    <span>{{ t('execution.ui.batchStatus') }}</span>
                  </div>
                  <div class="batch-list">
                    <div v-for="batch in batches" :key="batch.batch" class="batch-card">
                      <div class="batch-card__header">
                        <div>
                          <span class="batch-name">{{ batch.batch }}</span>
                          <span class="batch-status" :class="`is-${batch.status?.toLowerCase?.()}`">
                            {{ statusLabel(batch.status) }}
                          </span>
                        </div>
                        <span class="batch-meta">
                          {{ t('execution.ui.hostCount', { count: batch.machineCount ?? 0 }) }}
                        </span>
                      </div>
                      <div v-if="batch.steps && batch.steps.length" class="batch-steps">
                        <div v-for="step in batch.steps" :key="step.name" class="batch-step">
                          <div class="batch-step__title">
                            <span>{{ step.name }}</span>
                            <el-tag size="small" :type="statusTagType(step.status)">
                              {{ statusLabel(step.status) }}
                            </el-tag>
                          </div>
                          <p class="batch-step__message">{{ step.message }}</p>
                        </div>
                      </div>
                      <div v-else class="batch-step__message">{{ t('execution.ui.noSteps') }}</div>
                    </div>
                  </div>
                </div>
              </template>
              <el-empty v-else :description="t('execution.ui.noExecution')" />
            </el-scrollbar>
          </template>

          <template v-else-if="tab.name === 'process'">
            <div v-if="processModelPretty" class="process-tab">
              <el-alert
                :title="t('execution.ui.processPlaceholder')"
                type="info"
                :closable="false"
                class="mb-3"
              />
              <el-scrollbar max-height="calc(100vh - 260px)" class="process-scroll">
                <pre class="process-json">{{ processModelPretty }}</pre>
              </el-scrollbar>
            </div>
            <el-empty v-else :description="t('execution.ui.noProcess')" />
          </template>

          <template v-else-if="tab.name === 'hosts'">
            <div v-if="ansibleTreeData.length" class="hosts-pane">
              <div class="hosts-tree-panel">
                <div class="tree-toolbar">
                  <el-input
                    v-model="hostFilterText"
                    size="small"
                    :placeholder="t('execution.ui.searchHosts')"
                    clearable
                  >
                    <template #prefix>
                      <i class="fa fa-search" />
                    </template>
                  </el-input>
                  <el-dropdown trigger="click" @command="handleHostAction">
                    <el-button text circle size="small">
                      <i class="fa fa-ellipsis-v" />
                    </el-button>
                    <template #dropdown>
                      <el-dropdown-menu>
                        <el-dropdown-item command="export" :disabled="!ansibleContents.length">
                          <span>{{ t('execution.ui.exportOutput') }}</span>
                        </el-dropdown-item>
                        <el-dropdown-item divided command="merge">
                          <span>{{ t('execution.ui.mergeBatches') }}</span>
                          <i v-if="mergeBatches" class="fa fa-check dropdown-check" />
                        </el-dropdown-item>
                        <el-dropdown-item command="expand">
                          {{
                            treeExpandAll
                              ? t('execution.ui.collapseAll')
                              : t('execution.ui.expandAll')
                          }}
                        </el-dropdown-item>
                      </el-dropdown-menu>
                    </template>
                  </el-dropdown>
                </div>
                <el-scrollbar class="tree-scroll">
                  <el-tree
                    :key="treeRenderKey"
                    ref="hostTreeRef"
                    :data="ansibleTreeData"
                    :props="treeProps"
                    node-key="id"
                    highlight-current
                    :default-expand-all="treeExpandAll"
                    :expand-on-click-node="false"
                    :filter-node-method="filterHostNode"
                    @node-click="handleTreeNodeClick"
                  >
                    <template #default="{ data }">
                      <div class="tree-node" :class="`is-${data.type}`">
                        <div class="tree-node__label">
                          <i v-if="data.type === 'group'" class="fa fa-book" />
                          <i v-else-if="data.type === 'play'" class="fa fa-play-circle" />
                          <i v-else-if="data.type === 'host'" class="fa fa-server" />
                          <span>{{ data.label }}</span>
                        </div>
                        <template v-if="data.type === 'play'">
                          <span class="tree-node__meta">{{ data.hostCount }}</span>
                        </template>
                        <template v-else-if="data.type === 'host'">
                          <el-tag size="small" :type="taskStatusTag(data.status)">
                            {{ taskStatusLabel(data.status) }}
                          </el-tag>
                        </template>
                      </div>
                    </template>
                  </el-tree>
                </el-scrollbar>
              </div>
              <div class="hosts-detail-panel">
                <template v-if="selectedHost">
                  <div class="host-detail-header">
                    <div>
                      <div class="host-detail-title">
                        <h4>{{ selectedHost.title }}</h4>
                        <span v-if="selectedHost.delegateHost" class="delegate-badge">
                          Delegate: {{ selectedHost.delegateHost }}
                        </span>
                      </div>
                      <div class="host-detail-meta">
                        <el-tag size="small" :type="taskStatusTag(selectedHost.status)">
                          {{ taskStatusLabel(selectedHost.status) }}
                        </el-tag>
                        <span>{{ selectedHost.batchTitle }}</span>
                        <span>·</span>
                        <span>{{ selectedHost.playTitle }}</span>
                      </div>
                    </div>
                    <el-input
                      v-model="hostTaskSearch"
                      size="small"
                      :placeholder="t('execution.ui.searchTasks')"
                      clearable
                      class="host-task-search"
                    >
                      <template #prefix>
                        <i class="fa fa-search" />
                      </template>
                    </el-input>
                  </div>
                  <div v-if="hostStatusChips.length" class="host-status-filters">
                    <span
                      v-for="chip in hostStatusChips"
                      :key="chip.status"
                      class="host-status-chip"
                      :class="{ active: hostStatusFilter === chip.status }"
                      @click="toggleHostStatus(chip.status)"
                    >
                      <span>{{ taskStatusLabel(chip.status) }}</span>
                      <span class="chip-count">{{ chip.count }}</span>
                    </span>
                  </div>
                  <el-scrollbar class="host-task-list">
                    <template v-if="filteredHostTasks.length">
                      <div
                        v-for="task in filteredHostTasks"
                        :key="task.id"
                        class="host-task-card"
                        :class="`is-${task.status}`"
                      >
                        <div class="host-task-card__header">
                          <div class="host-task-card__title">
                            <span v-if="task.delegateHost" class="delegate-badge">
                              {{ task.delegateHost }}
                            </span>
                            <span class="task-name">{{ taskTitle(task) }}</span>
                          </div>
                          <el-tag size="small" :type="taskStatusTag(task.status)">
                            {{ taskStatusLabel(task.status) }}
                          </el-tag>
                        </div>
                        <pre v-if="task.output" class="host-task-card__output">{{
                          task.output
                        }}</pre>
                      </div>
                    </template>
                    <el-empty v-else :description="t('execution.ui.noTasks')" />
                  </el-scrollbar>
                </template>
                <el-empty v-else :description="t('execution.ui.selectHost')" />
              </div>
            </div>
            <el-empty v-else :description="t('execution.ui.noHostOutput')" />
          </template>

          <template v-else-if="tab.name === 'list'">
            <div
              v-if="
                filteredListRows.length ||
                listPlayOptions.length ||
                listHostOptions.length ||
                listKeyword ||
                selectedPlayFilter ||
                selectedHostFilter
              "
              class="list-view"
            >
              <div class="ops-filter-bar">
                <el-form :inline="true" size="small">
                  <el-form-item :label="t('execution.ui.play')" v-if="listPlayOptions.length">
                    <el-select
                      v-model="selectedPlayFilter"
                      :placeholder="t('execution.ui.allPlays')"
                      clearable
                      style="width: 180px"
                    >
                      <el-option
                        v-for="play in listPlayOptions"
                        :key="play"
                        :label="play"
                        :value="play"
                      />
                    </el-select>
                  </el-form-item>
                  <el-form-item :label="t('execution.ui.targetHost')" v-if="listHostOptions.length">
                    <el-select
                      v-model="selectedHostFilter"
                      :placeholder="t('execution.ui.allHosts')"
                      clearable
                      style="width: 180px"
                    >
                      <el-option
                        v-for="host in listHostOptions"
                        :key="host"
                        :label="host"
                        :value="host"
                      />
                    </el-select>
                  </el-form-item>
                  <el-form-item>
                    <el-input
                      v-model="listKeyword"
                      :placeholder="t('execution.ui.searchRows')"
                      clearable
                      :style="{ width: currentLocale === 'en-US' ? '264px' : '240px' }"
                    >
                      <template #prefix>
                        <i class="fa fa-search" />
                      </template>
                    </el-input>
                  </el-form-item>
                </el-form>
              </div>
              <el-table
                :data="paginatedListRows"
                :height="'calc(100vh - 350px)'"
                class="result-table"
              >
                <el-table-column
                  prop="host"
                  :label="t('execution.ui.host')"
                  width="180"
                  show-overflow-tooltip
                />
                <el-table-column
                  prop="executorUrl"
                  :label="t('execution.ui.executor')"
                  width="220"
                  show-overflow-tooltip
                />
                <el-table-column
                  prop="task"
                  :label="t('execution.ui.task')"
                  min-width="220"
                  show-overflow-tooltip
                >
                  <template #default="{ row }">{{ taskTitle(row) }}</template>
                </el-table-column>
                <el-table-column
                  prop="play"
                  :label="t('execution.ui.play')"
                  width="200"
                  show-overflow-tooltip
                />
                <el-table-column :label="t('common.status')" width="100">
                  <template #default="{ row }">
                    <el-tag size="small" :type="taskStatusTag(row.status)">
                      {{ taskStatusLabel(row.status) }}
                    </el-tag>
                  </template>
                </el-table-column>
                <el-table-column
                  prop="output"
                  :label="t('execution.ui.output')"
                  min-width="240"
                  show-overflow-tooltip
                />
              </el-table>
              <div
                class="pagination-wrapper"
                style="margin-top: 12px; display: flex; justify-content: flex-end"
              >
                <el-pagination
                  v-model:current-page="listCurrentPage"
                  v-model:page-size="listPageSize"
                  :page-sizes="[50, 100, 200, 500]"
                  layout="total, sizes, prev, pager, next, jumper"
                  :total="filteredListRows.length"
                />
              </div>
            </div>
            <el-empty v-else :description="t('execution.ui.noTaskData')" />
          </template>

          <template v-else-if="tab.name === 'raw'">
            <div v-if="ansibleRawOutput" class="raw-output">
              <div class="raw-toolbar">
                <el-button
                  size="small"
                  type="primary"
                  plain
                  :disabled="!downloadUrl"
                  @click="openDownload"
                >
                  <i class="fa fa-file-export mr-1" />
                  {{ t('execution.ui.downloadAnsible') }}
                </el-button>
              </div>
              <el-scrollbar max-height="calc(100vh - 260px)" class="raw-scroll">
                <div class="raw-code-container">
                  <div
                    v-for="line in rawOutputLines"
                    :key="line.id"
                    class="raw-code-line"
                    :style="{ paddingLeft: `${line.indent}ch` }"
                  >
                    {{ line.text || ' ' }}
                  </div>
                </div>
                <div
                  v-if="ansibleRawOutput.length > 500000 && !showFullRawOutput"
                  class="load-all-wrapper"
                  style="text-align: center; margin-top: 10px; padding-bottom: 20px"
                >
                  <el-button type="primary" plain @click="showFullRawOutput = true">
                    <i class="fa fa-download mr-1" />
                    {{
                      t('execution.ui.loadAll', {
                        size: (ansibleRawOutput.length / 1024).toFixed(0)
                      })
                    }}
                  </el-button>
                  <p
                    style="font-size: 14px; color: var(--el-text-color-secondary); margin-top: 8px"
                  >
                    {{ t('execution.ui.largeOutput') }}
                  </p>
                </div>
              </el-scrollbar>
            </div>
            <el-empty v-else :description="t('execution.ui.noRawOutput')" />
          </template>

          <template v-else-if="tab.name === 'output'">
            <div class="output-tab">
              <AnsibleLogViewer
                :run-id="props.runId"
                :status="result?.status || ''"
                :active="activeTab === 'output'"
              />
            </div>
          </template>

          <template v-else-if="tab.name === 'rest'">
            <div class="rest-tab">
              <div class="rest-meta">
                <div class="rest-meta__item">
                  <span class="rest-meta__label">{{ t('execution.ui.statusCode') }}</span>
                  <el-tag :type="statusTagType(result ? result.status : '')">
                    {{ restDetail.statusCode }}
                  </el-tag>
                </div>
                <div class="rest-meta__item">
                  <span class="rest-meta__label">Content-Type</span>
                  <span>{{ restDetail.contentType }}</span>
                </div>
              </div>
              <pre v-if="restDetail.error" class="rest-error">{{ restDetail.error }}</pre>
              <el-scrollbar v-else max-height="calc(100vh - 260px)" class="rest-payload">
                <pre>{{ restDetail.payload }}</pre>
              </el-scrollbar>
            </div>
          </template>
        </el-tab-pane>
      </el-tabs>
      </div>
    </div>
  </el-dialog>
</template>

<script setup>
import { computed, ref, shallowRef, watch, nextTick, onBeforeUnmount } from 'vue'
import { ElMessage } from 'element-plus'
import { formatDateTime } from '@/modules/automation/utils/helpers'
import * as jaoApi from '@/modules/automation/api/jao'
import {
  JOB_STATUS_LABELS,
  JOB_STATUS_TAG_TYPES,
  TASK_STATUS_LABELS
} from '@/modules/automation/constants/jobStatus'
import { isActiveRunStatus, isSuccessfulRunStatus, normalizeRunStatus } from '@/utils/taskStatus'
import { AGENT_ERROR_MESSAGES, agentApi } from '@/modules/asset/api'
import { authService } from '@/core/auth'
import { translateText } from '@/utils/i18n'
import { getAutomationRunTitle } from '@/modules/automation/utils/resourcePresentation'
import AnsibleLogViewer from '../AnsibleLogViewer.vue'
import JobUpgradeOverview from './JobUpgradeOverview.vue'
import { downloadRunReport, extractBlobErrorMessage } from '@/modules/automation/utils/reportDownload'
import { t, currentLocale } from '@/core/i18n'

const ANSIBLE_JOB_TYPES = ['script', 'command', 'process', 'file']
const TASK_STATUS_TAGS = {
  ok: 'success',
  changed: 'success',
  failed: 'danger',
  unreachable: 'danger',
  ignored: 'info',
  skipped: 'info',
  running: 'warning',
  unknown: 'info'
}
const HOST_STATUS_PRIORITY = [
  'unreachable',
  'failed',
  'changed',
  'ok',
  'ignored',
  'skipped',
  'running',
  'unknown'
]
const treeProps = { label: 'label', children: 'children' }

const props = defineProps({
  visible: { type: Boolean, default: false },
  runId: { type: String, default: '' },
  jobTitle: { type: String, default: '' },
  jobId: { type: [String, Number], default: '' },
  loadResult: { type: Function, default: null },
  zIndex: { type: Number, default: undefined }
})

const emit = defineEmits(['update:visible', 'settled', 'close'])

const dialogVisible = computed({
  get: () => props.visible,
  set: value => emit('update:visible', value)
})

const activeTab = ref('overview')
const loading = ref(false)
const downloadingReport = ref(false)
// result 体量很大（数千台主机），使用 shallowRef 避免深层响应式代理带来的初始化开销
const result = shallowRef(null)
const dialogTitle = computed(() =>
  props.jobTitle
    ? t('execution.ui.titleWithName', {
        name: getAutomationRunTitle({
          job_title: props.jobTitle,
          job_id: props.jobId || result.value?.job_id || result.value?.jobId
        })
      })
    : t('execution.ui.title')
)
// 仅在对应标签页被访问后才计算其重型数据
const visitedTabs = ref({ overview: true })
const executionChannelInfo = ref({})
let executionChannelRequestSequence = 0
const pollTimer = ref()
const hasObservedActiveRun = ref(false)
let resultRequestSequence = 0
// 任务处于活跃状态时会持续轮询，用于在弹窗顶部提示数据正在实时刷新
const isLiveRefreshing = computed(
  () => props.visible && isActiveRunStatus(normalizeRunStatus(result.value?.status))
)
const jobType = computed(() => normalizeJobType(result.value?.jobType ?? result.value?.job_type))
const isAnsibleJob = computed(() => ANSIBLE_JOB_TYPES.includes(jobType.value))
const isProcessJob = computed(() => jobType.value === 'process')
const isRestJob = computed(() => jobType.value === 'rest')
const processModelData = computed(() => parseProcessModel(result.value))
const processModelPretty = computed(() =>
  processModelData.value ? JSON.stringify(processModelData.value, null, 2) : ''
)
const ansibleArtifacts = computed(() => buildAnsibleArtifacts(result.value, isAnsibleJob.value))
const ansibleContents = computed(() => ansibleArtifacts.value.contents)
const ansibleRawOutput = computed(() => {
  const contents = ansibleContents.value
  return contents.length ? JSON.stringify(contents, null, 2) : ''
})
const ansibleHostRows = computed(() =>
  visitedTabs.value.list ? summarizeHostRows(ansibleContents.value) : []
)
const hostTreeRef = ref(null)
const hostFilterText = ref('')
const hostTaskSearch = ref('')
const mergeBatches = ref(true)
const treeRenderKey = ref(0)
const treeExpandAll = ref(true)
const selectedHost = ref(null)
const hostStatusFilter = ref('')
const selectedPlayFilter = ref('')
const selectedHostFilter = ref('')
const listKeyword = ref('')
const listCurrentPage = ref(1)
const listPageSize = ref(50)
const showFullRawOutput = ref(false)
const ansibleTreeData = computed(() =>
  visitedTabs.value.hosts
    ? buildHostTree(ansibleContents.value, { mergeBatches: mergeBatches.value }).tree
    : []
)

const hasHostInfo = computed(() => {
  if (!isAnsibleJob.value || !ansibleContents.value.length) return false
  return ansibleContents.value.some(content => {
    const plays = Array.isArray(content?.plays) ? content.plays : []
    return plays.some(play => {
      const tasks = Array.isArray(play?.tasks) ? play.tasks : []
      return tasks.some(task => Array.isArray(task?.hosts) && task.hosts.length > 0)
    })
  })
})

const hostTaskStats = computed(() => computeStatusStats(selectedHost.value?.tasks || []))
const hostStatusChips = computed(() => buildStatusChips(hostTaskStats.value))
const filteredHostTasks = computed(() =>
  filterHostTasks(selectedHost.value, hostStatusFilter.value, hostTaskSearch.value)
)
const listPlayOptions = computed(() => buildListPlayOptions(ansibleHostRows.value))
const listHostOptions = computed(() => buildListHostOptions(ansibleHostRows.value))
const filteredListRows = computed(() =>
  filterListRows(ansibleHostRows.value, {
    play: selectedPlayFilter.value,
    host: selectedHostFilter.value,
    keyword: listKeyword.value
  })
)

const paginatedListRows = computed(() => {
  const start = (listCurrentPage.value - 1) * listPageSize.value
  return filteredListRows.value.slice(start, start + listPageSize.value)
})

watch([selectedPlayFilter, selectedHostFilter, listKeyword], () => {
  listCurrentPage.value = 1
})

const truncatedAnsibleRawOutput = computed(() => {
  if (!ansibleRawOutput.value) return ''
  if (showFullRawOutput.value) return ansibleRawOutput.value
  const MAX_LEN = 500000
  return ansibleRawOutput.value.length > MAX_LEN
    ? t('execution.ui.truncated', { content: ansibleRawOutput.value.slice(0, MAX_LEN) })
    : ansibleRawOutput.value
})

const rawOutputLines = computed(() => {
  const content = truncatedAnsibleRawOutput.value
  if (!content) return []
  return content.split('\n').map((line, index) => {
    const trimmed = line.trimStart()
    return {
      id: index,
      text: trimmed,
      indent: line.length - trimmed.length
    }
  })
})

const restDetail = computed(() => buildRestDetail(result.value))
const downloadUrl = computed(() =>
  props.runId ? `/sjxy-console/workflow/api/workflow/runlogs/ansible/${props.runId}` : ''
)
const visibleTabs = computed(() => {
  const tabs = [{ name: 'overview', label: t('execution.ui.overview') }]
  if (isProcessJob.value) {
    tabs.push({ name: 'process', label: t('execution.ui.process') })
  }
  if (isAnsibleJob.value) {
    tabs.push(
      { name: 'hosts', label: t('execution.ui.hostsTab') },
      { name: 'list', label: t('execution.ui.listTab') },
      { name: 'raw', label: t('execution.ui.rawTab') },
      { name: 'output', label: 'Output' }
    )
  }
  if (isRestJob.value) {
    tabs.push({ name: 'rest', label: t('execution.ui.apiTab') })
  }
  return tabs
})

watch(
  () => [props.visible, props.runId],
  ([visible, runId]) => {
    stopResultPolling()
    if (visible && runId) {
      activeTab.value = 'overview'
      hasObservedActiveRun.value = false
      fetchResult()
    }
  },
  { immediate: true }
)

watch(
  () => props.visible,
  visible => {
    if (!visible) {
      stopResultPolling()
      resetState()
    }
  }
)

watch(
  activeTab,
  tab => {
    if (tab && !visitedTabs.value[tab]) {
      visitedTabs.value = { ...visitedTabs.value, [tab]: true }
    }
  },
  { immediate: true }
)

watch(visibleTabs, tabs => {
  if (!tabs.length) return
  const exists = tabs.some(tab => tab.name === activeTab.value)
  if (!exists) {
    activeTab.value = tabs[0].name
  }
})

watch(hostFilterText, () => {
  nextTick(applyHostFilter)
})

watch(
  () => ansibleTreeData.value,
  tree => {
    nextTick(() => {
      applyHostFilter()
      syncHostSelection(tree)
    })
  }
)

watch(treeRenderKey, () => {
  nextTick(applyHostFilter)
})

watch(
  () => ansibleContents.value,
  () => {
    hostFilterText.value = ''
    hostTaskSearch.value = ''
    selectedPlayFilter.value = ''
    selectedHostFilter.value = ''
    listKeyword.value = ''
    listCurrentPage.value = 1
    showFullRawOutput.value = false
  }
)

watch(
  () => listPlayOptions.value,
  options => {
    if (!options.length) {
      selectedPlayFilter.value = ''
      return
    }
    if (options.length === 1) {
      selectedPlayFilter.value = options[0]
      return
    }
    if (!options.includes(selectedPlayFilter.value)) {
      selectedPlayFilter.value = ''
    }
  },
  { immediate: true }
)

watch(
  () => listHostOptions.value,
  options => {
    if (!options.length) {
      selectedHostFilter.value = ''
      return
    }
    if (!options.includes(selectedHostFilter.value)) {
      selectedHostFilter.value = ''
    }
  },
  { immediate: true }
)

function handleClose() {
  const status = normalizeRunStatus(result.value?.status)
  stopResultPolling()
  emit('close', {
    runId: props.runId,
    status,
    succeeded: isSuccessfulRunStatus(status)
  })
  dialogVisible.value = false
  resetState()
}

function resetState() {
  resultRequestSequence += 1
  loading.value = false
  activeTab.value = 'overview'
  visitedTabs.value = { overview: true }
  result.value = null
  executionChannelInfo.value = {}
  executionChannelRequestSequence += 1
  hasObservedActiveRun.value = false
  hostFilterText.value = ''
  hostTaskSearch.value = ''
  mergeBatches.value = true
  treeRenderKey.value += 1
  treeExpandAll.value = true
  selectedHost.value = null
  hostStatusFilter.value = ''
  selectedPlayFilter.value = ''
  selectedHostFilter.value = ''
  listKeyword.value = ''
  listCurrentPage.value = 1
  showFullRawOutput.value = false
}

async function fetchResult() {
  const runId = props.runId
  if (!props.visible || !runId) return
  const requestId = ++resultRequestSequence
  const isCurrentRequest = () =>
    requestId === resultRequestSequence && props.visible && props.runId === runId
  loading.value = true
  try {
    const data = props.loadResult
      ? await props.loadResult(runId)
      : await jaoApi.getExecuteResult(runId).then(response => response?.data ?? response ?? null)
    if (!isCurrentRequest()) return
    result.value = data
    void refreshExecutionChannelInfo(result.value)
    syncResultPolling(result.value)
  } catch (error) {
    if (!isCurrentRequest()) return
    stopResultPolling()
    ElMessage.error(error?.message || t('execution.ui.fetchFailed'))
  } finally {
    if (isCurrentRequest()) loading.value = false
  }
}

function syncResultPolling(data) {
  const status = normalizeRunStatus(data?.status)
  if (isActiveRunStatus(status)) {
    hasObservedActiveRun.value = true
    scheduleResultPolling()
    return
  }

  stopResultPolling()
  if ((hasObservedActiveRun.value || props.loadResult) && status && props.runId) {
    emit('settled', {
      runId: props.runId,
      status
    })
    hasObservedActiveRun.value = false
  }
}

function scheduleResultPolling(delay = 3000) {
  stopResultPolling()
  pollTimer.value = window.setTimeout(() => {
    pollTimer.value = undefined
    void fetchResult()
  }, delay)
}

function stopResultPolling() {
  if (pollTimer.value) {
    clearTimeout(pollTimer.value)
    pollTimer.value = undefined
  }
}

const KNOWN_MSG_MAP = {
  'app_secops.log.exec_script_fail': 'execution.ui.scriptFailed',
  'app_secops.log.exec_install_fail': 'execution.ui.installFailed',
  'app_secops.log.exec_scan_fail': 'execution.ui.scanFailed',
  'app_secops.log.exec_rollback_fail': 'execution.ui.rollbackFailed',
  'acm.common.log.conn_failed': 'execution.ui.connectivityFailed',
  'acm.common.log.collect_failed': 'execution.ui.collectionFailed'
}

function translateAgentErrorText(value) {
  const text = String(value || '').trim()
  if (!text) return text
  const matchedCode = Object.keys(AGENT_ERROR_MESSAGES).find(code => text.includes(code))
  if (!matchedCode) return text
  const translated = t(
    `execution.agentErrors.${matchedCode}`,
    {},
    AGENT_ERROR_MESSAGES[matchedCode]
  )
  return text === matchedCode
    ? translated
    : t('execution.ui.agentDetails', { message: translated, details: text })
}

function isIgnorableDebugMsg(msgStr) {
  if (!msgStr || typeof msgStr !== 'string') return true
  const s = msgStr.trim()
  if (!s) return true
  if (s.startsWith('export_data_file_name is')) return true
  if (s.startsWith('secops_func is')) return true
  if (s.startsWith('full_pkgs:')) return true
  if (s.startsWith('target_nvr_pkgs=')) return true
  if (s.startsWith('latest_only_pkgs=')) return true
  return false
}

function parseJsonDeep(input) {
  let curr = input
  for (let i = 0; i < 3; i++) {
    if (typeof curr === 'string') {
      const trimmed = curr.trim()
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          curr = JSON.parse(trimmed)
        } catch {
          break
        }
      } else {
        break
      }
    } else {
      break
    }
  }
  return curr
}

function extractMsgsFromMsgInfo(msgInfo) {
  const extractedMsgs = []
  if (!msgInfo) return extractedMsgs

  const infoObj = parseJsonDeep(msgInfo)

  if (typeof infoObj === 'object' && infoObj !== null) {
    const plays = Array.isArray(infoObj?.plays) ? infoObj.plays : []
    plays.forEach(play => {
      const tasks = Array.isArray(play?.tasks) ? play.tasks : []
      tasks.forEach(task => {
        const hosts = Array.isArray(task?.hosts) ? task.hosts : []
        hosts.forEach(h => {
          const msgVal = h.msg || h.message || h.stderr || h.stdout
          if (typeof msgVal === 'string' && msgVal.trim()) {
            if (!isIgnorableDebugMsg(msgVal)) {
              const hostKey = h.hostKey || h.host || h.name
              const hostPrefix = hostKey ? `[${hostKey}] ` : ''
              const formatted = `${hostPrefix}${msgVal.trim()}`
              if (!extractedMsgs.includes(formatted)) {
                extractedMsgs.push(formatted)
              }
            }
          }
        })
      })
    })
  }

  if (extractedMsgs.length === 0 && typeof msgInfo === 'string') {
    const msgRegex = /"msg"\s*:\s*"((?:[^"\\]|\\.)*)"/g
    let match
    while ((match = msgRegex.exec(msgInfo)) !== null) {
      try {
        const unescaped = JSON.parse(`"${match[1]}"`)
        if (typeof unescaped === 'string' && !isIgnorableDebugMsg(unescaped)) {
          if (!extractedMsgs.includes(unescaped)) {
            extractedMsgs.push(unescaped)
          }
        }
      } catch {
        if (!isIgnorableDebugMsg(match[1])) {
          extractedMsgs.push(match[1])
        }
      }
    }
  }

  return extractedMsgs
}

function extractMsgsFromAnsibleContents(contents) {
  const msgs = []
  if (!Array.isArray(contents)) return msgs

  contents.forEach(content => {
    const plays = Array.isArray(content?.plays) ? content.plays : []
    plays.forEach(play => {
      const tasks = Array.isArray(play?.tasks) ? play.tasks : []
      tasks.forEach(task => {
        const hosts = Array.isArray(task?.hosts) ? task.hosts : []
        hosts.forEach(h => {
          // 必须包含失败/不可达/非零退出码标示才判定为错误节点
          const isFailedHost =
            h.failed || h.unreachable || (h.rc !== undefined && h.rc !== 0 && h.rc !== 0.0)
          if (isFailedHost) {
            const msgVal = h.msg || h.message || h.stderr || h.stdout
            if (typeof msgVal === 'string' && msgVal.trim()) {
              if (!isIgnorableDebugMsg(msgVal)) {
                const hostKey = h.hostKey || h.host || h.name
                const hostPrefix = hostKey ? `[${hostKey}] ` : ''
                const formatted = `${hostPrefix}${msgVal.trim()}`
                if (!msgs.includes(formatted)) {
                  msgs.push(formatted)
                }
              }
            }
          }
        })
      })
    })
  })

  return msgs
}

function parseJobExecutionError(errorRaw, ansibleContents = [], jobStatus = '') {
  const isStatusFailed = ['FAILED', 'ERROR'].includes(String(jobStatus).toUpperCase())

  if (!errorRaw && (!ansibleContents || !ansibleContents.length)) {
    return { title: '', list: [], details: '' }
  }

  // 状态成功且没有后端显式错误文本时，不展示错误
  if (!isStatusFailed && !errorRaw) {
    return { title: '', list: [], details: '' }
  }

  const lines = String(errorRaw || '')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
  let failedTaskCount = null
  const messagesList = []
  let isJsonFormatted = false

  lines.forEach(line => {
    let obj = null
    try {
      obj = JSON.parse(line)
    } catch {
      const msgIdMatch = /"msg_id"\s*:\s*"([^"]+)"/.exec(line)
      if (msgIdMatch) {
        obj = { msg_id: msgIdMatch[1] }
      }
    }

    if (obj) {
      isJsonFormatted = true

      if (obj.FailedTask !== undefined) {
        failedTaskCount = obj.FailedTask
        return
      }

      if (obj.msg_id) {
        const msgId = obj.msg_id
        let translated = Object.hasOwn(KNOWN_MSG_MAP, msgId) ? t(KNOWN_MSG_MAP[msgId]) : ''
        if (!translated) {
          const i18nVal = translateText(`#{${msgId}}`)
          translated = i18nVal && i18nVal !== msgId && !i18nVal.includes('#{') ? i18nVal : msgId
        }

        if (translated && !messagesList.includes(translated)) {
          messagesList.push(translated)
        }

        if (obj.msg_info) {
          const msgs = extractMsgsFromMsgInfo(obj.msg_info)
          msgs.forEach(m => {
            if (!messagesList.includes(m)) {
              messagesList.push(m)
            }
          })
        }
      } else if (obj.message || obj.error || obj.msg) {
        const msg = obj.message || obj.error || obj.msg
        if (typeof msg === 'string' && !isIgnorableDebugMsg(msg) && !messagesList.includes(msg)) {
          messagesList.push(msg)
        }
      }
    }
  })

  // 只有当真正的失败节点存在时，才提取 ansibleContents 中的 msg
  const ansibleMsgs = extractMsgsFromAnsibleContents(ansibleContents)
  ansibleMsgs.forEach(m => {
    if (!messagesList.includes(m)) {
      messagesList.push(m)
    }
  })

  // 如果作业状态成功，且没有提取到真正失败节点的报错，不展示错误框
  if (!isStatusFailed && messagesList.length === 0) {
    return { title: '', list: [], details: '' }
  }

  if (isJsonFormatted || ansibleMsgs.length > 0 || isStatusFailed) {
    const title =
      failedTaskCount !== null
        ? t('execution.ui.failureCount', { count: failedTaskCount })
        : t('execution.ui.executionFailed')

    if (messagesList.length === 0 && isStatusFailed) {
      messagesList.push(t('execution.ui.noErrorDetails'))
    }

    return {
      title,
      list: messagesList.map(translateAgentErrorText),
      details: ''
    }
  }

  const [firstLine = '', ...rest] = lines
  return {
    title: translateAgentErrorText(firstLine) || t('execution.ui.executionError'),
    list: [],
    details: rest.join('\n')
  }
}

const AGENT_CONNECTION_TYPES = ['koreops_agent', 'agent', 'oplus_agent']

function normalizeConnectionType(value) {
  const connectionType = String(value || '').toLowerCase()
  if (AGENT_CONNECTION_TYPES.includes(connectionType)) return 'koreops_agent'
  if (connectionType === 'ssh') return 'ssh'
  if (connectionType === 'mixed') return 'mixed'
  return ''
}

function firstDefined(...values) {
  return values.find(value => value !== undefined && value !== null && value !== '')
}

function joinDisplayValues(value) {
  const values = Array.isArray(value) ? value : value ? [value] : []
  return [
    ...new Set(
      values
        .flatMap(item => String(item).split(','))
        .map(item => item.trim())
        .filter(Boolean)
    )
  ].join(', ')
}

function getDirectExecutionChannelInfo(data) {
  const detail = data?.detail || {}
  return {
    connectionType: normalizeConnectionType(
      firstDefined(
        data?.executionChannel,
        data?.execution_channel,
        data?.connectionType,
        data?.connection_type,
        detail.executionChannel,
        detail.execution_channel,
        detail.connectionType,
        detail.connection_type
      )
    ),
    agentVersion: joinDisplayValues(
      firstDefined(
        data?.agentVersion,
        data?.agent_version,
        detail.agentVersion,
        detail.agent_version
      )
    )
  }
}

function extractResultHostIds(data) {
  const detail = data?.detail || {}
  const params = data?.params || detail.params || {}
  const ids = []
  const append = value => {
    if (Array.isArray(value)) {
      value.forEach(append)
      return
    }
    if (value && typeof value === 'object') {
      const id = value.hostId || value.host_id || value.id || value.key
      if (id) ids.push(String(id))
      return
    }
    if (value !== undefined && value !== null && value !== '') {
      String(value)
        .split(',')
        .map(item => item.trim())
        .filter(Boolean)
        .forEach(id => ids.push(id))
    }
  }

  ;[
    data?.hostIds,
    data?.host_ids,
    data?.targetHostIds,
    data?.target_host_ids,
    detail.hostIds,
    detail.host_ids,
    detail.targetHostIds,
    detail.target_host_ids,
    params.hostIds,
    params.host_ids
  ].forEach(append)

  return [...new Set(ids)]
}

async function refreshExecutionChannelInfo(data) {
  const sequence = ++executionChannelRequestSequence
  const directInfo = getDirectExecutionChannelInfo(data)
  executionChannelInfo.value = directInfo
  const hostIds = extractResultHostIds(data)
  if (hostIds.length === 0) return

  try {
    const infos = []
    for (let index = 0; index < hostIds.length; index += 100) {
      const response = await agentApi.getHostAgentInfo(hostIds.slice(index, index + 100))
      if (Array.isArray(response)) infos.push(...response)
    }
    if (sequence !== executionChannelRequestSequence || infos.length === 0) return
    const returnedHostIds = new Set(infos.map(info => String(info?.hostId || '')).filter(Boolean))
    if (returnedHostIds.size !== hostIds.length) return

    const channels = [
      ...new Set(infos.map(info => normalizeConnectionType(info?.connectionType)).filter(Boolean))
    ]
    executionChannelInfo.value = {
      ...directInfo,
      connectionType: channels.length > 1 ? 'mixed' : channels[0] || directInfo.connectionType,
      agentVersion:
        joinDisplayValues(infos.map(info => info?.agentVersion).filter(Boolean)) ||
        directInfo.agentVersion
    }
  } catch (error) {
    if (sequence === executionChannelRequestSequence) {
      console.warn('获取任务目标的 Agent 通道信息失败:', error)
    }
  }
}

const summary = computed(() => {
  const data = result.value || {}
  const start = data.startTime || data.start_time
  const end = data.endTime || data.end_time
  const status = data.status || ''
  const parsedError = parseJobExecutionError(data.error || '', ansibleContents.value, status)
  const rawMessage =
    typeof data.message === 'string'
      ? data.message.trim()
      : typeof data.detail?.message === 'string'
        ? data.detail.message.trim()
        : ''
  const duplicateErrorMessage =
    rawMessage &&
    (rawMessage === parsedError.title ||
      (Array.isArray(parsedError.list) && parsedError.list.includes(rawMessage)))
  const resultMessage = duplicateErrorMessage ? '' : rawMessage
  const resultMessageHasWarning =
    Boolean(resultMessage) &&
    (/不存在|失败|错误|跳过|error|failed/i.test(resultMessage) ||
      ['ERROR', 'FAILED'].includes(String(status).toUpperCase()))
  const connectionType = executionChannelInfo.value.connectionType || ''
  const isAgentConnection = connectionType === 'koreops_agent'
  return {
    status,
    statusLabel: JOB_STATUS_LABELS[status] || status || '-',
    duration: formatDuration(start, end),
    startTime: formatDateTime(start),
    endTime: formatDateTime(end),
    username: data.username || '-',
    connectionType,
    isAgentConnection,
    connectionTypeLabel:
      connectionType === 'mixed'
        ? t('execution.ui.mixedChannel')
        : isAgentConnection
          ? 'Agent (koreops_agent)'
          : connectionType === 'ssh'
            ? 'SSH'
            : t('execution.taskStatus.unknown'),
    agentVersion: executionChannelInfo.value.agentVersion || '',
    resultMessage,
    resultMessageHasWarning,
    errorTitle: parsedError.title,
    errorList: parsedError.list,
    errorDetails: parsedError.details
  }
})

const statusClass = computed(() => {
  const status = summary.value.status?.toLowerCase?.()
  return status ? `status-${status}` : 'status-default'
})

const batches = computed(() => {
  const batchList = result.value?.detail?.batches
  if (!Array.isArray(batchList)) return []
  return batchList.map(batch => ({
    ...batch,
    steps: formatBatchSteps(batch.steps)
  }))
})

function statusLabel(status) {
  return JOB_STATUS_LABELS[status] || status || '-'
}

function statusTagType(status) {
  return JOB_STATUS_TAG_TYPES[status] || 'info'
}

function taskStatusLabel(status) {
  return TASK_STATUS_LABELS[status] || status || TASK_STATUS_LABELS.unknown
}

function taskStatusTag(status) {
  return TASK_STATUS_TAGS[status] || 'info'
}

async function openDownload() {
  if (!downloadUrl.value) return
  try {
    const authHeaders = authService.getAuthHeaders()
    const response = await fetch(downloadUrl.value, {
      method: 'GET',
      headers: authHeaders
    })

    if (!response.ok) throw new Error(t('execution.ui.downloadFailed'))

    const blob = await response.blob()
    const blobUrl = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = blobUrl
    link.download = `ansible-output-${props.runId || Date.now()}.json`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    window.URL.revokeObjectURL(blobUrl)

    ElMessage.success(t('execution.ui.downloadSuccess'))
  } catch (error) {
    console.error('下载失败:', error)
    ElMessage.error(t('execution.ui.downloadFailed'))
  }
}

function handleHostAction(command) {
  switch (command) {
    case 'export':
      exportHostView()
      break
    case 'merge':
      toggleMergeMode()
      break
    case 'expand':
      toggleTreeExpand()
      break
    default:
      break
  }
}

function exportHostView() {
  if (!ansibleRawOutput.value) {
    ElMessage.warning(t('execution.ui.noExportData'))
    return
  }
  const blob = new Blob([ansibleRawOutput.value], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `ansible-output-${props.runId || Date.now()}.json`
  link.click()
  URL.revokeObjectURL(url)
}

async function handleDownloadReport() {
  if (!props.runId || downloadingReport.value) return
  downloadingReport.value = true
  try {
    await downloadRunReport(props.runId)
    ElMessage.success(t('automation.records.reportDownloadSuccess'))
  } catch (error) {
    const msg = await extractBlobErrorMessage(error, t('automation.records.reportDownloadFailed'))
    ElMessage.error(msg)
  } finally {
    downloadingReport.value = false
  }
}

function toggleMergeMode() {
  mergeBatches.value = !mergeBatches.value
  treeExpandAll.value = true
  treeRenderKey.value += 1
  resetHostSelection()
}

function toggleTreeExpand() {
  treeExpandAll.value = !treeExpandAll.value
  treeRenderKey.value += 1
}

function applyHostFilter() {
  let tree = hostTreeRef.value
  if (Array.isArray(tree)) {
    tree = tree[0]
  }
  if (!tree) return
  tree.filter(hostFilterText.value.trim())
}

function filterHostNode(value, data) {
  if (!value) return true
  const keyword = value.toLowerCase()
  return String(data.label || '')
    .toLowerCase()
    .includes(keyword)
}

function handleTreeNodeClick(data) {
  if (data.type !== 'host') {
    return
  }
  selectedHost.value = data.host
  hostStatusFilter.value = ''
  hostTaskSearch.value = ''
}

function findHostNode(nodes, hostId = '') {
  for (const node of nodes || []) {
    if (node.type === 'host' && (!hostId || node.id === hostId)) {
      return node
    }
    const matchedChild = findHostNode(node.children, hostId)
    if (matchedChild) {
      return matchedChild
    }
  }
  return null
}

function syncHostSelection(tree) {
  const previousHostId = selectedHost.value?.id || ''
  const hostNode = (previousHostId && findHostNode(tree, previousHostId)) || findHostNode(tree)

  if (!hostNode) {
    resetHostSelection()
    return
  }

  if (hostNode.id !== previousHostId) {
    hostStatusFilter.value = ''
    hostTaskSearch.value = ''
  }
  selectedHost.value = hostNode.host

  let treeInstance = hostTreeRef.value
  if (Array.isArray(treeInstance)) {
    treeInstance = treeInstance[0]
  }
  treeInstance?.setCurrentKey?.(hostNode.id)
}

function toggleHostStatus(status) {
  hostStatusFilter.value = hostStatusFilter.value === status ? '' : status
}

function resetHostSelection() {
  selectedHost.value = null
  hostStatusFilter.value = ''
  hostTaskSearch.value = ''
}

function formatBatchSteps(stepsObj) {
  if (!stepsObj || typeof stepsObj !== 'object') return []
  return Object.entries(stepsObj).map(([name, step]) => ({
    name,
    status: step?.status || '',
    message: parseStepMessage(step?.message)
  }))
}

function parseStepMessage(message) {
  if (!message) return '-'
  try {
    const parsed = JSON.parse(message)
    if (typeof parsed === 'object') {
      return Object.entries(parsed)
        .map(([key, value]) => `${key}: ${String(value)}`)
        .join(' | ')
    }
    return String(parsed)
  } catch {
    return String(message)
  }
}

function formatDuration(start, end) {
  const startDate = start ? new Date(start) : null
  const endDate = end ? new Date(end) : null
  if (
    !startDate ||
    !endDate ||
    Number.isNaN(startDate.getTime()) ||
    Number.isNaN(endDate.getTime())
  ) {
    return '-'
  }
  const diffMs = Math.max(0, endDate.getTime() - startDate.getTime())
  const totalSeconds = Math.round(diffMs / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const pad = num => String(num).padStart(2, '0')
  return `${hours}:${pad(minutes)}:${pad(seconds)}`
}

function normalizeJobType(value) {
  return (value || '').toString().trim().toLowerCase()
}

function parseProcessModel(data) {
  if (!data?.configJson) return null
  const parsed = safeJsonParse(data.configJson, null)
  return parsed?.processModel ?? null
}

function buildAnsibleArtifacts(data, enabled) {
  if (!enabled || !data) {
    return { contents: [], raw: '' }
  }
  const batches = Array.isArray(data.data) ? data.data : []
  const contents = []
  batches.forEach(batch => {
    const output = batch?.output
    if (!output) return
    const parsed = safeJsonParse(output, null)
    if (parsed) {
      if (typeof parsed === 'object' && parsed !== null) {
        parsed._executorUrl = batch?.executorUrl ?? batch?.executor_url ?? ''
      }
      contents.push(parsed)
    }
  })
  return {
    contents,
    raw: ''
  }
}

function summarizeHostRows(contents) {
  const rows = []
  let counter = 0
  contents.forEach((content, contentIndex) => {
    const executorUrl = content?._executorUrl ?? ''
    const plays = Array.isArray(content?.plays) ? content.plays : []
    plays.forEach((play, playIndex) => {
      const playName = play?.play?.name || play?.name || `Play ${contentIndex + 1}-${playIndex + 1}`
      const tasks = Array.isArray(play?.tasks) ? play.tasks : []
      tasks.forEach(task => {
        const taskName = task?.task?.name || ''
        const hosts = Array.isArray(task?.hosts) ? task.hosts : []
        hosts.forEach((host, hostIndex) => {
          const hostKey = host?.hostKey ?? host?.host ?? host?.name ?? `host-${hostIndex}`
          const parsedHost = parseHostKey(hostKey)
          rows.push({
            id: `row-${counter++}`,
            host: parsedHost.targetHost || parsedHost.delegateHost || hostKey,
            delegateHost: parsedHost.delegateHost,
            executorUrl: executorUrl || '',
            play: playName,
            task: taskName,
            taskNameKey: taskName ? '' : 'execution.ui.unnamedTask',
            status: detectHostStatus(host),
            output: formatHostOutput(host)
          })
        })
      })
    })
  })
  return rows.slice(0, 500)
}

function buildHostTree(contents, { mergeBatches }) {
  const tree = []
  let groupIndex = 0
  let hostAutoId = 0

  const addGroup = (label, plays) => {
    const groupId = `group-${groupIndex++}`
    const groupNode = { id: groupId, label, type: 'group', children: [] }
    plays.forEach((play, playIndex) => {
      const playId = `${groupId}-play-${playIndex}`
      const playNode = {
        id: playId,
        label: play.title,
        type: 'play',
        hostCount: play.hosts.length,
        children: []
      }
      play.hosts.forEach(host => {
        const hostId = `${playId}-host-${hostAutoId++}`
        const hostNode = {
          id: hostId,
          label: host.title,
          type: 'host',
          status: host.status,
          host: { ...host, id: hostId }
        }
        playNode.children.push(hostNode)
      })
      if (playNode.children.length) {
        groupNode.children.push(playNode)
      }
    })
    if (groupNode.children.length) {
      tree.push(groupNode)
    }
  }

  if (mergeBatches) {
    const mergedPlays = []
    contents.forEach(content => {
      mergedPlays.push(...extractPlays(content, { batchTitle: 'Playbook' }))
    })
    if (mergedPlays.length) {
      addGroup('Playbook', mergedPlays)
    }
  } else {
    contents.forEach((content, index) => {
      const batchTitle = `Playbook ${index + 1}`
      const plays = extractPlays(content, { batchTitle })
      if (plays.length) {
        addGroup(batchTitle, plays)
      }
    })
  }

  return { tree }
}

function extractPlays(content, meta = {}) {
  const plays = Array.isArray(content?.plays) ? content.plays : []
  return plays.map((play, playIndex) => {
    const title = play?.play?.name || play?.name || `Play ${playIndex + 1}`
    return {
      title,
      batchTitle: meta.batchTitle || 'Playbook',
      hosts: collectHostsFromPlay(play, {
        playTitle: title,
        batchTitle: meta.batchTitle || 'Playbook'
      })
    }
  })
}

function collectHostsFromPlay(play, meta) {
  const hostMap = new Map()
  const tasks = Array.isArray(play?.tasks) ? play.tasks : []
  tasks.forEach((task, taskIndex) => {
    const taskName = task?.task?.name || ''
    const hosts = Array.isArray(task?.hosts) ? task.hosts : []
    hosts.forEach((host, hostIndex) => {
      const hostKey = host?.hostKey ?? host?.host ?? host?.name ?? `host-${taskIndex}-${hostIndex}`
      const parsedHost = parseHostKey(hostKey)
      const mapKey = parsedHost.targetHost || parsedHost.delegateHost || hostKey
      let hostEntry = hostMap.get(mapKey)
      if (!hostEntry) {
        hostEntry = {
          title: mapKey,
          delegateHost: parsedHost.delegateHost,
          playTitle: meta.playTitle,
          batchTitle: meta.batchTitle,
          status: detectHostStatus(host),
          tasks: []
        }
        hostMap.set(mapKey, hostEntry)
      }
      const taskStatus = detectHostStatus(host)
      hostEntry.tasks.push({
        id: `${mapKey}-task-${hostEntry.tasks.length}`,
        name: taskName,
        taskNameKey: taskName ? '' : 'execution.ui.taskNumber',
        taskNameParams: { number: taskIndex + 1 },
        status: taskStatus,
        output: formatHostOutput(host),
        delegateHost: parsedHost.delegateHost
      })
      hostEntry.status = pickDominantStatus(hostEntry.status, taskStatus)
    })
  })
  return Array.from(hostMap.values())
}

function pickDominantStatus(current, nextStatus) {
  if (!current) return nextStatus || 'unknown'
  if (!nextStatus) return current
  return statusPriority(nextStatus) < statusPriority(current) ? nextStatus : current
}

function statusPriority(status) {
  const idx = HOST_STATUS_PRIORITY.indexOf(status)
  return idx === -1 ? HOST_STATUS_PRIORITY.length : idx
}

function computeStatusStats(tasks) {
  return tasks.reduce((acc, task) => {
    const key = task.status || 'unknown'
    acc[key] = (acc[key] || 0) + 1
    return acc
  }, {})
}

function buildStatusChips(stats) {
  const chips = []
  HOST_STATUS_PRIORITY.forEach(status => {
    if (stats[status]) {
      chips.push({ status, count: stats[status] })
    }
  })
  Object.entries(stats).forEach(([status, count]) => {
    if (!HOST_STATUS_PRIORITY.includes(status)) {
      chips.push({ status, count })
    }
  })
  return chips
}

function taskTitle(task) {
  return (
    task.name ||
    task.task ||
    t(task.taskNameKey || 'execution.ui.unnamedTask', task.taskNameParams || {})
  )
}

function filterHostTasks(host, statusFilter, keyword) {
  if (!host) return []
  const term = keyword.trim().toLowerCase()
  return host.tasks.filter(task => {
    const statusMatch = !statusFilter || task.status === statusFilter
    if (!statusMatch) return false
    if (!term) return true
    const output = task.output ? task.output.toLowerCase() : ''
    const taskName = taskTitle(task).toLowerCase()
    return taskName.includes(term) || output.includes(term)
  })
}

function buildListPlayOptions(rows) {
  const set = new Set()
  rows.forEach(row => {
    if (row.play) {
      set.add(row.play)
    }
  })
  return Array.from(set)
}

function buildListHostOptions(rows) {
  const set = new Set()
  rows.forEach(row => {
    if (row.host) {
      set.add(row.host)
    }
  })
  return Array.from(set)
}

function filterListRows(rows, filters) {
  const { play = '', host = '', keyword = '' } = filters || {}
  const term = keyword.trim().toLowerCase()
  return rows.filter(row => {
    if (play && row.play !== play) return false
    if (host && row.host !== host) return false
    if (!term) return true
    const output = row.output ? row.output.toLowerCase() : ''
    const task = taskTitle(row).toLowerCase()
    const rowHost = row.host ? row.host.toLowerCase() : ''
    const delegate = row.delegateHost ? row.delegateHost.toLowerCase() : ''
    const executorUrl = row.executorUrl ? row.executorUrl.toLowerCase() : ''
    return (
      output.includes(term) ||
      task.includes(term) ||
      rowHost.includes(term) ||
      delegate.includes(term) ||
      executorUrl.includes(term)
    )
  })
}

function detectHostStatus(host) {
  if (!host || typeof host !== 'object') return 'unknown'
  if (host.unreachable) return 'unreachable'
  if (host.failed) return 'failed'
  if (host.changed) return 'changed'
  if (host.ok) return 'ok'
  if (host.ignored) return 'ignored'
  if (host.skipped || host.skipping) return 'skipped'
  return host.running ? 'running' : 'unknown'
}

function parseHostKey(hostKey) {
  if (!hostKey) return { targetHost: '', delegateHost: '' }
  const matches = /([^\s]+)(?:\s*->\s*(.+))?/.exec(hostKey)
  return {
    targetHost: matches?.[1] ?? hostKey,
    delegateHost: matches?.[2] ?? ''
  }
}

function formatHostOutput(host) {
  const value = host?.stdout ?? host?.stderr ?? host?.msg ?? host?.output
  if (!value) return ''
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

function buildRestDetail(data) {
  if (!data) {
    return { statusCode: '-', contentType: '-', payload: '-', error: '' }
  }
  return {
    statusCode: data.detail?.statusCode ?? data.detail?.status ?? '-',
    contentType: data.detail?.contentType ?? data.detail?.headers?.['Content-Type'] ?? '-',
    payload: formatJsonPayload(data.data ?? data.detail?.payload ?? {}),
    error: data.error ?? ''
  }
}

function formatJsonPayload(value) {
  if (value == null || value === '') return t('execution.ui.empty')
  if (typeof value === 'string') {
    const parsed = safeJsonParse(value, null)
    return parsed ? JSON.stringify(parsed, null, 2) : value
  }
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

function safeJsonParse(input, fallback = {}) {
  if (!input) return fallback
  try {
    return typeof input === 'string' ? JSON.parse(input) : input
  } catch {
    return fallback
  }
}

onBeforeUnmount(() => {
  resultRequestSequence += 1
  stopResultPolling()
})
</script>

<style scoped>
.live-refresh-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 13px;
  color: var(--el-color-success);
  background: var(--el-color-success-light-9);
  border: 1px solid var(--el-color-success-light-7);
}

.live-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--el-color-success);
  animation: live-pulse 1.4s ease-in-out infinite;
}

@keyframes live-pulse {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.35;
    transform: scale(0.7);
  }
}

.result-dialog {
  --result-text-secondary: var(--el-text-color-secondary);
  --result-text-placeholder: var(--el-text-color-placeholder);
  --result-surface-soft: var(--el-fill-color-light);
  --result-danger-bg: var(--el-color-danger-light-9);
  --result-danger-border: var(--el-color-danger-light-5);
  --result-danger-text: var(--el-color-danger);
  --result-success-bg: var(--el-color-success-light-9);
  --result-success-border: var(--el-color-success-light-5);
  --result-success-text: var(--el-color-success);
  --result-primary-bg: var(--el-color-primary-light-9);
  --result-primary-border: var(--el-color-primary-light-5);
  --result-primary-text: var(--el-color-primary);
  --result-neutral-bg: var(--el-fill-color-light);
  --result-neutral-border: var(--el-border-color-light);
  --result-neutral-text: var(--el-text-color-secondary);
  --result-neutral-strong: var(--el-text-color-regular);
  height: 100%;
  min-height: 0;
}

.result-dialog-tabs-wrap {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.download-report-btn {
  position: absolute;
  top: 4px;
  right: 0;
  z-index: 2;
}

.result-dialog :deep(.el-tabs) {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.result-dialog :deep(.el-tabs__content) {
  flex: 1;
  min-height: 0;
}

.result-dialog :deep(.el-tab-pane) {
  height: 100%;
}

:deep(.el-tabs__header) {
  margin-bottom: 8px !important;
}

.result-dialog-tabs-wrap.has-report-action :deep(.el-tabs__header) {
  padding-right: 152px;
}

:deep(.el-tabs__content) {
  padding-top: 4px !important;
}

.overview-scroll {
  height: 100%;
}

.overview-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.overview-status {
  display: flex;
  align-items: center;
  gap: 16px;
}

.status-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 4px 14px;
  border-radius: 999px;
  font-weight: 600;
  border: 1px solid transparent;
}

.status-duration {
  font-size: 22px;
  font-weight: 600;
}

.status-range {
  font-size: 14px;
  color: var(--result-text-secondary);
  display: flex;
  align-items: center;
  gap: 6px;
}

.status-sep {
  color: var(--result-text-placeholder);
}

.status-failed {
  background: var(--result-danger-bg);
  border-color: var(--result-danger-border);
  color: var(--result-danger-text);
}

.status-success {
  background: var(--result-success-bg);
  border-color: var(--result-success-border);
  color: var(--result-success-text);
}

.status-waiting {
  background: var(--result-neutral-bg);
  border-color: var(--result-neutral-border);
  color: var(--result-neutral-text);
}

.status-default {
  background: var(--result-neutral-bg);
  border-color: var(--result-neutral-border);
  color: var(--result-neutral-strong);
}

.overview-meta {
  display: flex;
  gap: 24px;
}

.meta-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.meta-label {
  font-size: 14px;
  color: var(--result-text-secondary);
}

.meta-value {
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.result-message {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  border: 1px solid var(--el-color-info-light-5, #c8c9cc);
  background: var(--el-color-info-light-9, #f4f4f5);
  color: var(--el-text-color-primary);
  border-radius: 8px;
  padding: 12px 16px;
  margin-top: 16px;
  margin-bottom: 16px;
  font-size: 13px;
  line-height: 1.6;

  &.is-warning {
    border-color: var(--el-color-warning-light-5, #f3d19e);
    background: var(--el-color-warning-light-9, #fdf6ec);
    color: var(--el-color-warning-dark-2, #b88230);
  }
}

.result-message-icon {
  margin-top: 3px;
  flex-shrink: 0;
  font-size: 14px;
}

.result-message-text {
  white-space: pre-wrap;
  word-break: break-word;
}

.result-error {
  border: 1px solid var(--result-danger-border);
  background: var(--result-danger-bg);
  border-radius: 8px;
  padding: 14px 16px;
  margin-top: 16px;
  margin-bottom: 16px;
}

.error-title-bar {
  display: flex;
  align-items: center;
  gap: 8px;
}

.error-icon {
  color: var(--result-danger-text);
  font-size: 15px;
}

.error-title {
  margin: 0;
  color: var(--result-danger-text);
  font-weight: 600;
  font-size: 14px;
}

.error-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 8px;
  max-height: 360px;
  overflow-y: auto;
  padding-right: 4px;
}

.error-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: var(--result-danger-text);
  font-size: 13px;
  line-height: 1.5;
}

.error-bullet {
  font-weight: bold;
}

.error-text {
  word-break: break-all;
}

.error-details {
  margin: 8px 0 0;
  font-family: Consolas, 'SFMono-Regular', Menlo, Monaco, monospace;
  font-size: 13px;
  color: var(--result-danger-text);
  white-space: pre-wrap;
  word-break: break-all;
  max-height: 360px;
  overflow-y: auto;
  padding-right: 4px;
}

.result-section {
  margin-top: 24px;
}

.section-header {
  font-weight: 600;
  margin-bottom: 12px;
}

.batch-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.batch-card {
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  padding: 12px 16px;
  background: var(--el-bg-color);
}

.batch-card__header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.batch-name {
  font-weight: 600;
  margin-right: 12px;
}

.batch-status {
  font-size: 14px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--result-neutral-bg);
  color: var(--result-neutral-text);
}

.batch-status.is-failed {
  background: var(--result-danger-bg);
  color: var(--result-danger-text);
}

.batch-card__header .batch-meta {
  font-size: 14px;
  color: var(--result-text-secondary);
}

.batch-steps {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.batch-step__title {
  display: flex;
  align-items: center;
  gap: 12px;
  font-weight: 500;
}

.batch-step__message {
  margin: 4px 0 0;
  font-size: 14px;
  color: var(--el-text-color-regular);
  white-space: pre-line;
}

.tab-placeholder {
  padding: 48px 0;
  text-align: center;
  color: var(--result-text-placeholder);
}

.process-tab {
  display: flex;
  flex-direction: column;
}

.process-scroll {
}

.process-json {
  margin: 0;
  font-family: Consolas, 'SFMono-Regular', Menlo, Monaco, monospace;
  font-size: 14px;
  background: #1e1e1e;
  color: #f2f2f2;
  padding: 12px;
  border-radius: 6px;
}

.hosts-pane {
  display: flex;
  gap: 16px;
  height: 100%;
}

.hosts-tree-panel {
  width: 280px;
  padding-right: 12px;
  border-right: 1px solid var(--el-border-color-light);
  display: flex;
  flex-direction: column;
}

.tree-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.tree-scroll {
  flex: 1;
  min-height: 0;
}

.tree-node {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 6px 4px;
}

.tree-node__label {
  display: flex;
  align-items: center;
  gap: 6px;
}

.tree-node__meta {
  font-size: 14px;
  color: var(--result-text-secondary);
}

.dropdown-check {
  margin-left: 8px;
}

.hosts-detail-panel {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.host-detail-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 12px;
}

.host-detail-title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.host-detail-title h4 {
  margin: 0;
}

.delegate-badge {
  display: inline-flex;
  align-items: center;
  padding: 0 6px;
  font-size: 14px;
  border-radius: 4px;
  background: var(--result-surface-soft);
  color: var(--result-neutral-strong);
}

.host-detail-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
  font-size: 13px;
  color: var(--result-text-secondary);
}

.host-task-search {
  width: 220px;
}

.host-status-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.host-status-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--el-border-color-light);
  color: var(--result-neutral-strong);
  font-size: 14px;
  cursor: pointer;
}

.host-status-chip.active {
  background: var(--result-primary-bg);
  border-color: var(--result-primary-border);
  color: var(--result-primary-text);
}

.chip-count {
  font-weight: 600;
}

.host-task-list {
  flex: 1;
  min-height: 0;
}

.host-task-card {
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  padding: 12px;
  margin-bottom: 12px;
  background: var(--el-bg-color);
}

.host-task-card__header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
  gap: 16px;
}

.host-task-card__title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.host-task-card__title .task-name {
  word-break: break-all;
  overflow-wrap: break-word;
}

.host-task-card__output {
  margin: 0;
  font-size: 14px;
  background: #1e1e1e;
  color: #f2f2f2;
  padding: 10px;
  border-radius: 4px;
  white-space: pre-wrap;
  word-break: break-all;
  overflow-wrap: break-word;
}

.hosts-detail-panel :deep(.el-empty) {
  margin: auto;
}

.list-view {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.list-view .ops-filter-bar {
  margin-bottom: 0;
}

.list-view :deep(.el-form) {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 12px;
}

.list-view :deep(.el-form-item) {
  margin-right: 0;
  margin-bottom: 0;
}

.list-view :deep(.el-form-item__label) {
  font-size: 14px;
  padding-right: 8px;
}

.result-table :deep(.el-table__body-wrapper) {
}

.raw-output {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.raw-toolbar {
  display: flex;
  justify-content: flex-end;
}

.raw-scroll {
}

.raw-code-container {
  font-family: Consolas, 'SFMono-Regular', Menlo, Monaco, monospace;
  font-size: 14px;
  line-height: 1.6;
}

.raw-code-line {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-all;
}

.output-tab {
  height: 100%;
}

.rest-tab {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.rest-meta {
  display: flex;
  gap: 24px;
}

.rest-meta__item {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.rest-meta__label {
  font-size: 14px;
  color: var(--result-text-secondary);
}

.rest-error {
  margin: 0;
  padding: 12px;
  border-radius: 6px;
  background: var(--result-danger-bg);
  color: var(--result-danger-text);
  border: 1px solid var(--result-danger-border);
}

.rest-payload {
  background: #1e1e1e;
  border-radius: 6px;
}

.rest-payload pre {
  margin: 0;
  color: #f2f2f2;
}

.mr-1 {
  margin-right: 4px;
}
</style>

<style>
.execute-result-dialog-wrapper {
  display: flex;
  flex-direction: column;
  height: min(90vh, calc(100vh - 48px));
}

.execute-result-dialog-wrapper .el-dialog__body {
  flex: 1;
  min-height: 0;
  max-height: none !important;
  overflow-y: hidden !important;
}
</style>
