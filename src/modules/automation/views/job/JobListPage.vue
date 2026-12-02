<template>
  <div class="ops-page-layout" :class="{ 'is-english': currentLocale === 'en-US' }">
    <!-- 筛选栏 -->
    <div class="ops-filter-bar">
      <el-form :model="filters" inline size="small">
        <el-form-item :label="t('automation.job.type')">
          <el-select
            v-model="filters.jobType"
            style="width: 150px"
            :placeholder="t('automation.workbench.allTypes')"
            @change="handleSearch"
          >
            <el-option :label="t('automation.workbench.allTypes')" value="all" />
            <el-option
              v-for="option in jobTypeOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item :label="t('automation.workbench.keyword')">
          <el-input
            v-model="filters.keyword"
            :placeholder="t('automation.list.toolSearch')"
            clearable
            style="width: 230px"
            @keyup.enter="handleSearch"
            @clear="handleSearch"
          >
            <template #prefix>
              <el-icon>
                <Search />
              </el-icon>
            </template>
          </el-input>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="loading" @click="handleSearch">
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
    <div class="ops-action-bar">
      <el-dropdown @command="handleCreateJob">
        <el-button type="primary" size="small">
          <el-icon>
            <Plus />
          </el-icon>
          {{ t('automation.job.newTool') }}
          <el-icon class="el-icon--right">
            <ArrowDown />
          </el-icon>
        </el-button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item
              v-for="option in createJobOptions"
              :key="option.value"
              :command="option.value"
            >
              <i :class="['fa', option.icon, 'dropdown-icon']"></i>
              {{ option.label }}
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
      <el-button
        size="small"
        :disabled="!selectedIds.length"
        :loading="deletingJobs"
        @click="handleDeleteJobs"
        type="danger"
      >
        <el-icon>
          <Delete />
        </el-icon>
        {{ t('common.delete') }}
      </el-button>
      <span style="flex: 1"></span>
      <el-button
        class="toolbar-icon-btn"
        circle
        size="small"
        :loading="loading"
        @click="reloadJobs"
        :title="t('common.refresh')"
      >
        <el-icon v-show="!loading">
          <Refresh />
        </el-icon>
      </el-button>
    </div>



    <el-alert
      v-if="error"
      :title="error"
      type="error"
      :closable="false"
      style="margin-bottom: 12px"
    />

    <!-- 表格区域 -->
    <div class="ops-table-wrapper">
      <el-table
        v-loading="loading"
        :data="displayedJobs"
        @selection-change="handleSelectionChange"
        @sort-change="handleSortChange"
        max-height="calc(100vh - 274px)"
        :default-sort="{ prop: 'updatedAt', order: 'descending' }"
      >
        <el-table-column type="selection" width="48" />
        <el-table-column prop="title" :label="t('automation.workbench.tool')" min-width="160" show-overflow-tooltip>
          <template #default="{ row }">
            <!-- <span class="job-title__text" style="color: #0077EE; cursor: pointer;" @click="handleEditJob(row)">
                {{ getAutomationToolTitle(row) }}
              </span> -->
            <el-button text type="primary" @click="handleEditJob(row)">
              {{ getAutomationToolTitle(row) }}
            </el-button>
            <PipelineRefBadge :references="getJobReferences(row.id)" />
          </template>
        </el-table-column>
        <el-table-column prop="description" :label="t('automation.job.description')" min-width="150" show-overflow-tooltip>
          <template #default="{ row }">
            {{ getAutomationToolDescription(row) || '-' }}
          </template>
        </el-table-column>
        <el-table-column :label="t('automation.job.type')" :width="currentLocale === 'en-US' ? 170 : 140">
          <template #default="{ row }">
            <el-tag
              v-if="row.type"
              size="small"
              :type="typeTagType(row.type)"
              effect="plain"
              class="job-type-tag"
            >
              <i :class="['fa', typeIcon(row.type)]" />
              <span>{{ typeLabel(row.type) }}</span>
            </el-tag>
            <span v-else>-</span>
          </template>
        </el-table-column>
        <el-table-column prop="updatedBy" :label="t('automation.list.updatedBy')" :width="currentLocale === 'en-US' ? 140 : 100" />
        <el-table-column prop="updatedAt" :label="t('automation.list.modifiedAt')" :width="currentLocale === 'en-US' ? 240 : 180" :class-name="currentLocale === 'en-US' ? 'job-date-cell' : undefined" sortable="custom">
          <template #default="{ row }">
            {{ formatDate(row.updatedAt) }}
          </template>
        </el-table-column>
        <el-table-column prop="lastRunTime" :label="t('automation.list.lastRun')" :width="currentLocale === 'en-US' ? 240 : 180" :class-name="currentLocale === 'en-US' ? 'job-date-cell' : undefined" sortable="custom">
          <template #default="{ row }">
            {{ formatDate(row.lastRunTime) }}
          </template>
        </el-table-column>
        <el-table-column :label="t('common.actions')" fixed="right" :width="currentLocale === 'en-US' ? 320 : 230" :class-name="currentLocale === 'en-US' ? 'job-actions-cell' : undefined">
          <template #default="{ row }">
            <el-button text type="primary" size="small" @click="handleViewJob(row)">{{ t('automation.workbench.execute') }}</el-button>
            <el-button text type="primary" size="small" @click="handleCopy(row)">{{ t('automation.workbench.copy') }}</el-button>
            <el-button text type="primary" size="small" @click="handleViewHistory(row)">
              {{ t('automation.workbench.history') }}
            </el-button>
            <el-button
              v-if="row.id && ['script', 'rest'].includes(row.type)"
              text
              type="primary"
              size="small"
              :disabled="!!(row.needApprove || row.isApproving)"
              :title="
                row.needApprove || row.isApproving
                  ? t('automation.list.approvalFirst')
                  : t('automation.list.scheduleFromTool')
              "
              @click="handleCreateSchedule(row)"
            >
              {{ t('automation.list.createSchedule') }}
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <!-- 分页器区域 -->
    <div class="ops-pagination-wrapper">
      <el-pagination
        v-model:current-page="currentPage"
        v-model:page-size="pageSize"
        :total="filteredJobsCount"
        :page-sizes="[10, 20, 50, 100]"
        layout="total, sizes, prev, pager, next, jumper"
        background
      />
    </div>

    <ExecuteJobDialog
      v-if="executeDialogVisible"
      v-model:visible="executeDialogVisible"
      :job-id="executeJobMeta?.id || ''"
      :job-type="executeJobMeta?.type || ''"
      :fallback-config-json="executeJobMeta?.configJson || ''"
      @success="executeJobMeta.onSuccess"
    />
    <ExecuteResultDialog
      v-if="resultDialogVisible"
      v-model:visible="resultDialogVisible"
      :run-id="resultMeta.runId"
      :job-id="resultMeta.jobId"
      :job-title="resultMeta.jobTitle"
    />
    <ExecuteHistoryDialog
      v-if="historyDialogVisible"
      v-model:visible="historyDialogVisible"
      :job-id="historyJobMeta?.id || ''"
      :job-title="historyJobMeta?.title || ''"
    />
    <CreateJobDialog
      v-if="jobDialogVisible"
      v-model="jobDialogVisible"
      :job-type="createJobType"
      :job-id="editJobId"
      :applet-code="currentApp.name"
      :applets-list="appOptions"
      @success="handleCreateSuccess"
    />
    <CronJobFormDialog
      v-if="scheduleDialogVisible"
      v-model="scheduleDialogVisible"
      :initial-job="scheduleJob"
    />
    <JobApproveDialog
      v-if="approveDialogVisible"
      v-model:visible="approveDialogVisible"
      :job-id="approveJobMeta?.id || ''"
      :job-title="approveJobMeta?.title || ''"
      :applet-code="approveJobMeta?.appletCode || ''"
      :params="approveJobMeta?.params || {}"
      @success="handleApproveSuccess"
    />
  </div>
</template>

<script setup>
import { t, currentLocale } from '@/core/i18n'

import { computed, onMounted, ref, watch, reactive } from 'vue'
import { storeToRefs } from 'pinia'
import { useAutomationJobStore, JOB_TYPE_OPTIONS } from '@/modules/automation/stores/useJobStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { extractPipelineErrorMessage } from '@/modules/automation/api/pipeline'
import { Plus, Delete, Refresh, Search, ArrowDown, RefreshRight } from '@element-plus/icons-vue'
import {
  getAutomationExecutionPresentation,
  getAutomationToolDescription,
  getAutomationToolTitle
} from '@/modules/automation/utils/resourcePresentation'
import * as jaoApi from '@/modules/automation/api/jao'
import ExecuteJobDialog from '../../components/job/JobListView/ExecuteJobDialog.vue'
import ExecuteResultDialog from '../../components/job/JobListView/ExecuteResultDialog.vue'
import ExecuteHistoryDialog from '../../components/job/JobListView/ExecuteHistoryDialog.vue'
import CreateJobDialog from '../../components/job/JobListView/CreateJobDialog.vue'
import JobApproveDialog from '../../components/job/JobListView/JobApproveDialog.vue'
import CronJobFormDialog from '../../components/job/components/CronJobFormDialog.vue'
import PipelineRefBadge from '../../components/shared/PipelineRefBadge.vue'
import { usePipelineReferences } from '../../composables/usePipelineReferences.js'

const { loadReferences: loadPipelineReferences, getJobReferences } = usePipelineReferences()

const store = useAutomationJobStore()
const { error, filteredJobs, jobs } = storeToRefs(store)

const currentPage = ref(1)
const pageSize = ref(10)
const selectedRows = ref([])
const moveTarget = ref('')
const currentSort = ref({ prop: 'updatedAt', order: 'descending' })

const appOptions = ref([])
const loading = ref(false)
const paginatedJobs = ref([])
const currentApp = ref({ name: '', get title() { return t('automation.applets.all') } })
const originalJobs = ref([])

// 统一筛选条件
const filters = reactive({
  jobType: 'all',
  keyword: ''
})

const executeDialogVisible = ref(false)
const executeJobMeta = ref(null)
let executeSession = 0
const resultDialogVisible = ref(false)
const resultMeta = ref({ runId: '', jobId: '', jobTitle: '' })
const historyDialogVisible = ref(false)
const historyJobMeta = ref(null)
const scheduleDialogVisible = ref(false)
const scheduleJob = ref(null)
const createDialogVisible = ref(false)
const createJobType = ref('')
const editJobId = ref('')

// 审批弹窗相关
const approveDialogVisible = ref(false)
const approveJobMeta = ref(null)

// 统一的弹窗可见性（新建或编辑都使用同一个弹窗）
const jobDialogVisible = ref(false)

/** 过滤列表 - 支持关键词和类型筛选 */
function filterList() {
  let filtered = originalJobs.value

  // 按类型筛选
  if (filters.jobType && filters.jobType !== 'all') {
    filtered = filtered.filter(job => job.type === filters.jobType)
  }

  // 按关键词搜索原始值和列表中显示的翻译值
  if (filters.keyword && filters.keyword.trim()) {
    const kw = filters.keyword.trim().toLowerCase()
    filtered = filtered.filter(job => {
      const searchableValues = [
        job.title,
        getAutomationToolTitle(job),
        job.description,
        getAutomationToolDescription(job),
        job.updatedBy
      ]
      return searchableValues.some(value =>
        typeof value === 'string' && value.toLowerCase().includes(kw)
      )
    })
  }

  paginatedJobs.value = filtered
  sortJobs()
}

/** 搜索处理 */
function handleSearch() {
  currentPage.value = 1
  filterList()
}

/** 重置处理 */
function handleReset() {
  filters.jobType = 'all'
  filters.keyword = ''
  currentPage.value = 1
  pageSize.value = 10
  filterList()
}

/** 排序 */
function sortJobs() {
  const { prop, order } = currentSort.value
  if (!prop || !order) return

  paginatedJobs.value.sort((a, b) => {
    let valA = a[prop]
    let valB = b[prop]

    // 处理日期
    if (prop === 'updatedAt' || prop === 'lastRunTime') {
      valA = valA ? new Date(valA).getTime() : 0
      valB = valB ? new Date(valB).getTime() : 0
    }

    if (valA === valB) return 0

    const result = valA > valB ? 1 : -1
    return order === 'ascending' ? result : -result
  })
}

function handleSortChange({ prop, order }) {
  currentSort.value = { prop, order }
  sortJobs()
}

const deletingJobs = ref(false)

async function handleDeleteJobs() {
  const jobIds = [...selectedIds.value]
  if (deletingJobs.value || !jobIds.length) return

  deletingJobs.value = true
  try {
    await ElMessageBox.confirm(t('automation.list.deleteToolsConfirm', { count: jobIds.length }), t('automation.workbench.confirmDelete'), {
      closeOnClickModal: false,
      closeOnPressEscape: false,
      type: 'warning',
      confirmButtonText: t('common.delete'),
      cancelButtonText: t('common.cancel')
    })
    await jaoApi.deleteJobs(JSON.stringify(jobIds))
    ElMessage.success(t('automation.workbench.deleted'))
    await getAppTableList(currentApp.value.name)
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') {
      ElMessage.error(extractPipelineErrorMessage(error, t('automation.workbench.deleteFailed')))
    }
  } finally {
    deletingJobs.value = false
  }
}

/** 执行作业 */
async function handleViewJob(row) {
  if (!row?.id) {
    ElMessage.warning(t('automation.list.missingTool'))
    return
  }

  try {
    // 检查是否需要审批
    const needApprove = row?.needApprove || false
    if (needApprove) {
      const checkResult = await jaoApi.checkNeedApprove(row.id)
      if (checkResult?.data?.isApproving) {
        ElMessage.info(t('automation.list.alreadyRequested'))
        return
      }
    }
    const isApproving = row?.isApproving || false

    if (needApprove && !isApproving) {
      // 需要审批，打开审批申请弹窗
      approveJobMeta.value = {
        id: row.id,
        title: row.title || '',
        appletCode: row.appletCode || '',
        params: {} // 默认无参数，如需要可从 row 中获取
      }
      approveDialogVisible.value = true
    } else if (isApproving) {
      // 审批中，提示用户
      ElMessage.info(t('automation.list.alreadyRequested'))
    } else {
      // 不需要审批，直接执行
      const session = ++executeSession
      const job = { id: row.id, title: row.title || '' }
      executeJobMeta.value = {
        id: row.id,
        type: row.type ?? '',
        configJson: row.configJson ?? '',
        onSuccess: payload => handleExecuteJobSuccess(payload, session, job)
      }
      executeDialogVisible.value = true
    }
  } catch (error) {
    ElMessage.error(error?.message || t('automation.list.approvalCheckFailed'))
  }
}

function handleExecuteJobSuccess(payload = {}, session, job) {
  if (!executeDialogVisible.value || session !== executeSession) return
  if (payload.jobId && payload.jobId !== job.id) return
  executeDialogVisible.value = false
  if (!payload.runId) {
    ElMessage.info(t('automation.list.noRunId'))
    return
  }
  resultMeta.value = {
    runId: payload.runId,
    jobId: payload.jobId || job.id || '',
    get jobTitle() { return getAutomationExecutionPresentation(payload, job).jobTitle }
  }
  resultDialogVisible.value = true
}

watch(executeDialogVisible, visible => {
  if (!visible) {
    executeJobMeta.value = null
  }
})

watch(historyDialogVisible, visible => {
  if (!visible) {
    historyJobMeta.value = null
  }
})

const jobTypeOptions = computed(() =>
  JOB_TYPE_OPTIONS.filter(option => option.value !== '').map(option => ({
    label: option.label,
    value: option.value,
    icon: option.icon
  }))
)

const createJobOptions = computed(() =>
  JOB_TYPE_OPTIONS.filter(option => option.value !== '').map(option => ({
    label: option.label,
    value: option.value,
    icon: option.icon
  }))
)

const selectedIds = computed(() => selectedRows.value.map(row => row.id).filter(Boolean))

const appletOptions = computed(() => {
  const unique = new Set()
  jobs.value.forEach(job => {
    if (job?.appletCode) {
      unique.add(String(job.appletCode))
    }
  })
  return Array.from(unique).sort((a, b) => a.localeCompare(b))
})

const appletCounts = computed(() => {
  const counts = { ALL: jobs.value.length, __UNASSIGNED__: 0 }
  jobs.value.forEach(job => {
    const key = job?.appletCode ? String(job.appletCode) : '__UNASSIGNED__'
    counts[key] = (counts[key] || 0) + 1
  })
  counts.ALL = jobs.value.length
  return counts
})

const moveTargetOptions = computed(() =>
  appletOptions.value
    .filter(code => code !== store.filters.appletCode)
    .map(code => ({
      label: code,
      value: code
    }))
)

const canMove = computed(() => selectedIds.value.length > 0 && !!moveTarget.value)

// 过滤后的数据总数
const filteredJobsCount = computed(() => paginatedJobs.value.length)

const currentAppTitle = computed(() => currentApp.value?.title || t('automation.applets.all'))

const recentlyUpdatedCount = computed(
  () => originalJobs.value.filter(job => isRecentWithinDays(job.updatedAt, 7)).length
)

const approvalRequiredCount = computed(
  () => originalJobs.value.filter(job => !!job.needApprove).length
)

const quickTypeOptions = computed(() => {
  const allOption = {
    label: t('common.all'),
    value: 'all',
    icon: 'fa-layer-group',
    count: originalJobs.value.length
  }

  const typedOptions = jobTypeOptions.value.map(option => ({
    label: option.label,
    value: option.value,
    icon: option.icon,
    count: originalJobs.value.filter(job => job.type === option.value).length
  }))

  return [allOption, ...typedOptions]
})

const overviewCards = computed(() => [
  {
    label: t('automation.list.scopedTools'),
    value: originalJobs.value.length
  },
  {
    label: t('automation.list.filteredResults'),
    value: filteredJobsCount.value
  },
  {
    label: t('automation.list.updatedLast7Days'),
    value: recentlyUpdatedCount.value
  },
  {
    label: t('automation.list.approvalRequiredTools'),
    value: approvalRequiredCount.value
  }
])

const hasActiveFilters = computed(() => filters.jobType !== 'all' || !!filters.keyword.trim())

// 当前页显示的数据
const displayedJobs = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value
  const end = start + pageSize.value
  return paginatedJobs.value.slice(start, end)
})

watch(selectedIds, ids => {
  if (!ids.length) {
    moveTarget.value = ''
  }
})

function getAppTableList(appletCode) {
  loading.value = true
  paginatedJobs.value = []
  jaoApi
    .appTableList({ appletCode })
    .then(response => {
      originalJobs.value = response.data
      // 应用当前筛选条件
      filterList()
      loading.value = false
    })
    .catch(error => {
      loading.value = false
      // console.error('Failed to fetch app list:', error);
    })
}

/** 切换作业列表 */
function selectApplet(app) {
  getAppTableList(app.name)
  currentApp.value = app
}

function handleSelectionChange(rows) {
  selectedRows.value = rows
}

async function handleMoveJobs() {
  if (!selectedIds.value.length) {
    ElMessage.warning(t('automation.list.selectMoveTools'))
    return
  }

  if (!moveTarget.value) {
    ElMessage.warning(t('automation.list.selectTargetApp'))
    return
  }

  if (!moveTargetOptions.value.length) {
    ElMessage.warning(t('automation.list.noTargetApp'))
    return
  }

  const target = moveTargetOptions.value.find(item => item.value === moveTarget.value)
  const targetLabel = target?.label ?? moveTarget.value

  try {
    await ElMessageBox.confirm(
      t('automation.list.moveToolsConfirm', { count: selectedIds.value.length, target: targetLabel }),
      t('automation.list.moveTools'),
      {
        closeOnClickModal: false,
        closeOnPressEscape: false,
        type: 'warning',
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel')
      }
    )
  } catch {
    return
  }

  try {
    await store.moveSelected(selectedIds.value, moveTarget.value)
    ElMessage.success(t('automation.list.moved'))
    selectedRows.value = []
    // 刷新当前列表
    getAppTableList(currentApp.value.name)
  } catch (error_) {
    const message = error_ instanceof Error ? error_.message : t('automation.list.moveFailed')
    ElMessage.error(message)
  } finally {
    moveTarget.value = ''
  }
}

async function handleCopy(row) {
  if (!row?.id) return

  try {
    await ElMessageBox.confirm(t('automation.list.copyToolConfirm', { name: row.title }), t('automation.list.copyConfirmTitle'), {
      closeOnClickModal: false,
      closeOnPressEscape: false,
      confirmButtonText: t('automation.file.confirm'),
      cancelButtonText: t('common.cancel'),
      type: 'info'
    })

    await store.duplicateJob(row.id)
    ElMessage.success(t('automation.workbench.copied'))
    // 刷新当前列表
    getAppTableList(currentApp.value.name)
  } catch (error) {
    if (error !== 'cancel') {
      ElMessage.error(error?.message || t('automation.file.copyFailed'))
    }
  }
}

function handleViewHistory(row) {
  if (!row?.id) {
    ElMessage.warning(t('automation.list.missingTool'))
    return
  }
  historyJobMeta.value = {
    id: row.id,
    title: row.title || ''
  }
  historyDialogVisible.value = true
}

function handleCreateSchedule(row) {
  if (!row?.id || !['script', 'rest'].includes(row.type)) return
  if (row.needApprove || row.isApproving) {
    ElMessage.info(t('automation.list.useOriginalApproval'))
    return
  }
  scheduleJob.value = { id: row.id, type: row.type }
  scheduleDialogVisible.value = true
}

function handleCreateJob(type) {
  editJobId.value = '' // 清空编辑ID，表示新建模式
  createJobType.value = type || ''
  jobDialogVisible.value = true
}

/**
 * 编辑作业
 */
function handleEditJob(row) {
  if (!row?.id) {
    ElMessage.warning(t('automation.list.missingTool'))
    return
  }
  editJobId.value = row.id
  createJobType.value = '' // 编辑模式不需要预设类型
  jobDialogVisible.value = true
}

/**
 * 创建/编辑作业成功后刷新列表
 */
function handleCreateSuccess() {
  jobDialogVisible.value = false
  getAppTableList(currentApp.value.name)
}

/**
 * 审批申请成功后的回调
 */
function handleApproveSuccess() {
  approveDialogVisible.value = false
  ElMessage.success(t('automation.list.approvalSubmitted'))
}

function reloadJobs() {
  if (currentApp.value && currentApp.value.name !== undefined) {
    getAppTableList(currentApp.value.name)
  }
}

function applyJobTypeFilter(value) {
  if (filters.jobType === value) {
    return
  }

  filters.jobType = value
  handleSearch()
}

function isRecentWithinDays(value, days) {
  if (!value) return false

  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) {
    return false
  }

  const diff = Date.now() - date.getTime()
  return diff >= 0 && diff <= days * 24 * 60 * 60 * 1000
}

function formatDate(value) {
  if (!value) return '-'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) {
    return String(value)
  }
  return new Intl.DateTimeFormat(currentLocale.value, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  }).format(date)
}

function typeLabel(type) {
  const item = JOB_TYPE_OPTIONS.find(option => option.value === type)
  return item?.label ?? t('automation.list.unknownType')
}

function typeIcon(type) {
  const item = JOB_TYPE_OPTIONS.find(option => option.value === type)
  return item?.icon ?? 'fa-question-circle'
}

/**
 * 根据作业类型返回标签颜色
 */
function typeTagType(type) {
  const colorMap = {
    script: 'success', // 脚本作业 - 绿色
    command: 'warning', // 命令作业 - 橙色
    rest: '' // REST 作业 - 蓝色（默认）
  }
  return colorMap[type] || 'info'
}

/**
 * 翻译应用标题，处理 #{key} 格式
 */
function translateAppTitle(title) {
  if (!title) return ''

  if (title.startsWith('#{') && title.endsWith('}')) {
    const key = title.slice(2, -1)
    const translations = {
      'cac.index.square': t('automation.applets.cac'),
      'acm.title': t('automation.applets.acm'),
      'app_pms.title': t('automation.applets.pms'),
      'app_sudo.title': t('automation.applets.sudo'),
      'app_vap.title': t('automation.applets.vap'),
      'app_spm.title': t('automation.applets.spm'),
      'app_uim.name': t('automation.applets.uim')
    }
    return translations[key] || title
  }

  return title
}

function getAppList() {
  jaoApi
    .appList()
    .then(response => {
      const apps = response.data || []

      // 处理应用列表，翻译标题
      const translatedApps = apps.map(app => ({
        ...app,
        get title() { return translateAppTitle(app.title) }
      }))

      // 添加"所有应用"和"未分类"选项在最前面
      appOptions.value = [
        { name: '', show: true, get title() { return t('automation.applets.all') } },
        { name: '$NULL$', show: true, get title() { return t('automation.applets.unsorted') } }
      ].concat(translatedApps)

      // 默认选中第一个（所有应用）
      if (appOptions.value.length > 0) {
        selectApplet(appOptions.value[0])
      }
    })
    .catch(error => {
      console.error('Failed to fetch app list:', error)
    })
}

onMounted(() => {
  getAppList()
  void loadPipelineReferences()
})
</script>

<style scoped lang="scss">
@use '@/styles/common.scss' as *;

.job-overview-panel {
  --job-overview-panel-bg: var(--el-fill-color-lighter);
  --job-overview-panel-border: var(--el-border-color-lighter);
  --job-overview-card-bg: var(--el-bg-color);
  --job-overview-card-border: var(--el-border-color-lighter);
  --job-type-chip-bg: var(--el-bg-color);
  --job-type-chip-border: var(--el-border-color);
  --job-type-chip-hover-border: var(--el-color-primary-light-5);
  --job-type-chip-hover-color: var(--el-color-primary);
  --job-type-chip-active-bg: var(--el-color-primary-light-9);
  --job-type-chip-active-border: var(--el-color-primary-light-5);
  --job-type-chip-count-bg: rgba(64, 158, 255, 0.12);
  margin-bottom: 12px;
  padding: 14px 16px;
  border: 1px solid var(--job-overview-panel-border);
  border-radius: 12px;
  background: var(--job-overview-panel-bg);
}

.job-overview-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 12px;
}

.job-overview-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px;
  border-radius: 10px;
  background: var(--job-overview-card-bg);
  border: 1px solid var(--job-overview-card-border);
}

.job-overview-card__label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.job-overview-card__value {
  font-size: 24px;
  line-height: 1;
  color: var(--el-text-color-primary);
}

.job-type-strip {
  margin-top: 14px;
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.job-type-strip__label {
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-secondary);
}

.job-type-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 0 12px;
  border: 1px solid var(--job-type-chip-border);
  border-radius: 999px;
  background: var(--job-type-chip-bg);
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: all 0.15s ease;
}

.job-type-chip:hover {
  border-color: var(--job-type-chip-hover-border);
  color: var(--job-type-chip-hover-color);
}

.job-type-chip.is-active {
  border-color: var(--job-type-chip-active-border);
  background: var(--job-type-chip-active-bg);
  color: var(--job-type-chip-hover-color);
}

.job-type-chip__count {
  min-width: 18px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--job-type-chip-count-bg);
  font-size: 12px;
  line-height: 18px;
  text-align: center;
}

.job-context-strip {
  margin-top: 12px;
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.job-context-strip__reset {
  padding: 0;
}

@media (max-width: 768px) {
  .job-overview-panel {
    padding: 12px;
  }

  .job-context-strip {
    gap: 10px;
  }
}
.ops-page-layout.is-english {
  .ops-filter-bar :deep(.el-input) {
    width: 320px !important;
    max-width: 100%;
  }

  .ops-action-bar :deep(.el-button > span),
  .job-type-tag :deep(.el-tag__content) {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  :deep(.job-date-cell .cell) {
    white-space: nowrap;
  }

  :deep(.job-actions-cell .cell) {
    display: flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;

    .el-button {
      margin-left: 0;
    }
  }
}
</style>

<style lang="scss">
html.dark .job-overview-panel {
  --job-overview-panel-bg: linear-gradient(180deg, rgba(20, 28, 40, 0.94), rgba(16, 23, 34, 0.9));
  --job-overview-panel-border: rgba(71, 85, 105, 0.48);
  --job-overview-card-bg: rgba(15, 23, 42, 0.8);
  --job-overview-card-border: rgba(71, 85, 105, 0.42);
  --job-type-chip-bg: rgba(15, 23, 42, 0.84);
  --job-type-chip-border: rgba(71, 85, 105, 0.52);
  --job-type-chip-hover-border: rgba(96, 165, 250, 0.42);
  --job-type-chip-hover-color: #dbeafe;
  --job-type-chip-active-bg: rgba(59, 130, 246, 0.18);
  --job-type-chip-active-border: rgba(96, 165, 250, 0.4);
  --job-type-chip-count-bg: rgba(96, 165, 250, 0.18);
}
</style>
