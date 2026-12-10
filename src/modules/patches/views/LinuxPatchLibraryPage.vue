<template>
  <div class="ops-page-layout ops-page-layout--page-scroll">
    <!-- 厂商统计 KPI 卡片 -->
    <!-- 厂商统计 KPI 卡片 -->
    <div v-if="!pickerMode" class="vendor-kpi-section">
      <div
        v-for="vendor in vendorStats"
        :key="vendor.vendor"
        class="vendor-kpi-card"
        :class="[getVendorClass(vendor.vendor), { 'is-active': currentVendor === vendor.vendor }]"
        @click="handleVendorClick(vendor.vendor)"
      >
        <!-- 背景装饰图标 -->
        <div class="card-bg-icon">
          <i :class="getVendorIcon(vendor.vendor)" />
        </div>

        <div class="card-content">
          <div class="card-header">
            <div class="vendor-info">
              <i :class="getVendorIcon(vendor.vendor)" class="vendor-icon-small" />
              <span class="vendor-name">{{ (vendor.vendor || 'Unknown').toUpperCase() }}</span>
            </div>
            <div v-if="currentVendor === vendor.vendor" class="active-indicator">
              <i class="fa fa-check-circle" />
            </div>
          </div>

          <div class="card-body">
            <div class="count-value">{{ vendor.count.toLocaleString() }}</div>
            <div class="count-label">{{ t('patches.catalog.totalPatches') }}</div>
          </div>

          <div class="card-footer">
            <div class="latest-date">
              <i class="fa fa-clock-o" />
              <span>{{ t('patches.catalog.updatedLabel') }} {{ vendor.latest_date }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 筛选区 -->
    <div class="ops-filter-bar">
      <el-form :inline="true" size="small">
        <el-form-item v-if="pickerMode" :label="t('patches.catalog.vendor')">
          <el-select v-model="currentVendor" style="width: 140px" clearable @change="handleSearch">
            <el-option
              v-for="vendor in vendorStats"
              :key="vendor.vendor"
              :label="(vendor.vendor || 'Unknown').toUpperCase()"
              :value="vendor.vendor"
            />
          </el-select>
        </el-form-item>
        <el-form-item :label="t('patches.catalog.severity')">
          <el-select v-model="severityFilter" multiple :placeholder="t('yumRepo.select')" style="width: auto" @change="handleSearch">
            <el-option :label="t('patches.catalog.critical')" value="Critical" />
            <el-option :label="t('patches.catalog.important')" value="Important" />
            <el-option :label="t('patches.catalog.moderate')" value="Moderate" />
            <el-option :label="t('patches.catalog.low')" value="Low" />
          </el-select>
        </el-form-item>
        <el-form-item :label="t('automation.workbench.status')">
          <el-select v-model="ignoreFilter" style="width: 100px" @change="handleSearch">
            <el-option :label="t('common.all')" value="0,1" />
            <el-option :label="t('patches.catalog.allowlist')" value="1" />
            <el-option :label="t('patches.catalog.notAllowlisted')" value="0" />
          </el-select>
        </el-form-item>
        <el-form-item :label="t('yumRepo.keyword')">
          <el-input
            v-model="filterText"
            :placeholder="t('patches.catalog.keywordPlaceholder')"
            style="width: 240px"
            clearable
          @keyup.enter="handleSearch" @clear="handleSearch" />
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
    <div v-if="!pickerMode" class="ops-action-bar">
      <el-button type="primary" size="small" @click="handleCheckPatchUpdate">
        {{ t('patches.catalog.checkUpdates') }}
      </el-button>
      <el-button type="primary" size="small" :loading="uploadLoading" @click="fileInput.click()">
        {{ t('patches.catalog.uploadLibrary') }}
      </el-button>
      <input
        type="file"
        ref="fileInput"
        accept=".json"
        multiple
        style="display: none"
        @change="handleFileUpload"
      />
      <el-button
        :disabled="selectedPatches.length === 0"
        size="small"
        @click="handleBatchAddWhitelist"
      >
        {{ t('patches.catalog.addAllowlist') }}
      </el-button>
      <el-button
        :disabled="selectedPatches.length === 0"
        type="danger"
        size="small"
        @click="handleBatchRemoveWhitelist"
      >
        {{ t('patches.catalog.removeAllowlist') }}
      </el-button>
      <span style="flex: 1"></span>
      <div class="cutoff-bar">
        <el-tooltip :content="cutoffTooltip" placement="top">
          <el-tag :type="cutoffBadge.type" effect="plain" size="small" class="cutoff-status-tag">
            <i class="fa fa-calendar-check" style="margin-right: 4px" />
            {{ cutoffBadge.label }}
          </el-tag>
        </el-tooltip>
        <el-button v-if="cutoffLoadState === 'error'" size="small" plain @click="loadCutoffDate">
          {{ t('common.retry') }}
        </el-button>
        <el-button
          v-if="isAdmin"
          size="small"
          plain
          :disabled="cutoffLoadState !== 'ready'"
          @click="openCutoffDialog"
        >
          {{ t('patches.catalog.cutoffSettingBtn') }}
        </el-button>
      </div>
      <el-button
        class="toolbar-icon-btn"
        circle
        size="small"
        :loading="loading"
        @click="handleRefresh"
        :title="t('common.refresh')"
      >
        <el-icon v-show="!loading">
          <Refresh />
        </el-icon>
      </el-button>
    </div>

    <!-- 表格区域 -->
    <div class="ops-table-wrapper">
      <el-table
        ref="tableRef"
        v-loading="loading"
        :data="tableData"
        :row-key="row => row.patch_id"
        class="natural-height-table"
        @selection-change="handleSelectionChange"
      >
        <el-table-column type="selection" :reserve-selection="true" width="50" />
        <el-table-column prop="patch_id" :label="t('patches.catalog.patchId')" width="190" show-overflow-tooltip>
          <template #default="{ row }">
            <el-link type="primary" underline="never" @click="handleViewDetail(row)">
              {{ row.patch_id }}
            </el-link>
          </template>
        </el-table-column>
        <el-table-column prop="title" :label="t('patches.catalog.summary')" min-width="180" show-overflow-tooltip />
        <el-table-column prop="severity" :label="t('patches.catalog.severity')" width="100" align="left">
          <template #default="{ row }">
            <el-tag
              effect="dark"
              class="severity-tag"
              :class="'is-' + (row.severity || '').toLowerCase()"
            >
              {{ getSeverityLabel(row.severity) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="publish_date" :label="t('patches.catalog.publishedAt')" :width="currentLocale === 'en-US' ? 152 : 120" sortable>
          <template #default="{ row }">
            {{ formatDate(row.publish_date) }}
          </template>
        </el-table-column>
        <el-table-column prop="related_vuls" :label="t('patches.catalog.associatedVulnerabilities')" min-width="200">
          <template #default="{ row }">
            <CveLinkList
              :cves="row.related_vuls"
              :url-resolver="cve => getCveUrl(cve, resolveCveLinkTarget(row))"
            />
          </template>
        </el-table-column>
        <el-table-column prop="vendor" :label="t('patches.catalog.vendor')" width="100" />
        <el-table-column prop="is_ignore" :label="t('patches.catalog.isAllowlisted')" width="110" align="left">
          <template #default="{ row }">
            <el-button
              v-if="row.is_ignore"
              text
              type="primary"
              size="small"
              @click="handleRemoveFromWhitelist(row)"
            >
              {{ t('patches.catalog.yes') }}
            </el-button>
            <el-button v-else text type="primary" size="small" @click="handleAddToWhitelist(row)">
              {{ t('patches.catalog.no') }}
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <!-- 分页区域 -->
    <div class="ops-pagination-wrapper">
      <el-pagination
        v-model:current-page="pagination.page"
        v-model:page-size="pagination.pageSize"
        :page-sizes="[10, 20, 50, 100]"
        :total="pagination.total"
        layout="total, sizes, prev, pager, next, jumper"
        background
        @size-change="handleSizeChange"
        @current-change="handlePageChange"
      />
    </div>

    <!-- 补丁详情对话框 -->
    <el-dialog
      v-model="detailDialogVisible"
      :title="t('yumRepo.patchDetails')"
      width="1000px"
      destroy-on-close
      :close-on-click-modal="true"
    >
      <PatchDetailContent
        :patch="patchDetail || {}"
        :loading="detailLoading"
        :cve-source="resolveCveLinkTarget(patchDetail)"
        markdown
      />
      <template #footer>
        <el-button @click="detailDialogVisible = false">{{ t('common.close') }}</el-button>
      </template>
    </el-dialog>

    <!-- 补丁截止日期设置对话框（仅管理员） -->
    <PatchCutoffDialog
      v-if="isAdmin"
      v-model="cutoffDialogVisible"
      :cutoff-info="cutoffLoadState === 'ready' ? cutoffInfo : null"
      @saved="handleCutoffSaved"
    />
  </div>
</template>

<script setup>
import { t, currentLocale } from '@/core/i18n'

import { ref, reactive, onMounted, computed, nextTick, h } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Refresh, Search, RefreshRight } from '@element-plus/icons-vue'
import { patchLibraryApi } from '../api'
import { runJob } from '@/modules/automation/api/command'
import { authService, useAuth } from '@/core/auth'
import { getCveUrl } from '../composables/useFormatters'
import PatchDetailContent from '../components/common/PatchDetailContent.vue'
import PatchCutoffDialog from '../components/common/PatchCutoffDialog.vue'
import CveLinkList from '../components/common/CveLinkList.vue'

const props = defineProps({
  pickerMode: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['selection-change'])

// 常量定义
const CHECK_PATCH_UPDATE_JOB_ID = '0QdW7u' // 检查补丁更新作业ID
const ADD_WHITELIST_JOB_ID = 'sosZAJ' // 添加白名单作业ID
const REMOVE_WHITELIST_JOB_ID = 'an2cRO' // 移除白名单作业ID

// 加载状态
const loading = ref(false)
const uploadLoading = ref(false)
const tableRef = ref(null)
const fileInput = ref(null)

// 厂商统计数据
const vendorStats = ref([])

// 筛选条件
const filterText = ref('')
const severityFilter = ref(['Critical', 'Important', 'Moderate', 'Low']) // 默认选中 Critical, Important, Moderate, Low
const ignoreFilter = ref('0,1') // 默认全部
const currentVendor = ref('redhat') // 默认 redhat

// 表格数据
const tableData = ref([])
const selectedPatches = ref([])

// 分页（后端）
const pagination = reactive({
  page: 1,
  pageSize: 20,
  total: 0
})

// 详情对话框
const detailDialogVisible = ref(false)
const detailLoading = ref(false)
const patchDetail = ref(null)

// 补丁截止日期设置
const { user } = useAuth()
const isAdmin = computed(
  () =>
    user.value?.login === 'admin' ||
    authService.hasRole('admin') ||
    authService.hasPermission('admin')
)
const cutoffDialogVisible = ref(false)
const cutoffInfo = ref(null)
const cutoffLoadState = ref('idle')
const cutoffBadge = computed(() => {
  if (cutoffLoadState.value === 'error') {
    return { label: t('patches.linux.loadFailed'), type: 'danger' }
  }
  if (cutoffLoadState.value !== 'ready') {
    return { label: t('common.loading'), type: 'info' }
  }
  const date = cutoffInfo.value.cutoffDate
  return date
    ? { label: t('patches.catalog.cutoffBadgeSet', { date }), type: 'warning' }
    : { label: t('patches.catalog.cutoffBadgeUnset'), type: 'info' }
})
const cutoffTooltip = computed(() => {
  if (cutoffLoadState.value !== 'ready') return t('patches.catalog.cutoffDateLabel')
  const { cutoffDate, updatedBy, updatedTime } = cutoffInfo.value
  if (!cutoffDate) return t('patches.catalog.cutoffTooltipUnset')
  const meta = [updatedBy, updatedTime && String(updatedTime).replace('T', ' ').slice(0, 19)]
    .filter(Boolean)
    .join(' · ')
  const tooltip = t('patches.catalog.cutoffTooltipSet', { date: cutoffDate })
  return meta ? `${tooltip} (${meta})` : tooltip
})

// CVE 列表对话框

// 计算补丁总数
const totalPatches = computed(() => {
  return vendorStats.value.reduce((acc, curr) => acc + (curr.count || 0), 0)
})

// 计算百分比
function calculatePercent(count) {
  if (!totalPatches.value) return 0
  return ((count / totalPatches.value) * 100).toFixed(1)
}

// 获取厂商样式类
function getVendorClass(vendor) {
  const classMap = {
    centos: 'vendor-centos',
    suse: 'vendor-suse',
    redhat: 'vendor-redhat',
    oracle: 'vendor-oracle',
    oraclelinux: 'vendor-oracle',
    ubuntu: 'vendor-ubuntu',
    kylinos: 'vendor-kylinos',
    kylin: 'vendor-kylin',
    anolis: 'vendor-anolis',
    uniontech: 'vendor-uniontech'
  }
  return classMap[vendor?.toLowerCase()] || 'vendor-default'
}

// 获取厂商图标
function getVendorIcon(vendor) {
  const v = vendor?.toLowerCase()
  if (v === 'kylinos') return 'fab fa-fedora'
  if (v === 'anolis') return 'fab fa-airbnb'
  if (v === 'uniontech') return 'fab fa-linux'
  if (v === 'kylin') return 'fab fa-linux'
  if (v === 'oracle' || v === 'oraclelinux') return 'fa fa-database'
  return `fab fa-${v}`
}

// 获取严重程度样式
// 获取严重程度显示标签
function getSeverityLabel(severity) {
  const map = {
    critical: t('patches.catalog.critical'),
    important: t('patches.catalog.important'),
    moderate: t('patches.catalog.moderate'),
    low: t('patches.catalog.low')
  }
  return map[severity?.toLowerCase()] || severity
}

// 格式化日期
function formatDate(dateStr) {
  if (!dateStr) return '-'
  try {
    const date = new Date(dateStr)
    if (isNaN(date.getTime())) return '-'
    return date.toLocaleDateString(currentLocale.value, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    })
  } catch {
    return '-'
  }
}

function resolveCveLinkTarget(patch) {
  return patch?.vendor || patch?.os_distro || currentVendor.value || ''
}

// 加载厂商统计数据
async function loadVendorStats() {
  try {
    const response = await patchLibraryApi.getVendorStats()
    // 源系统返回格式: { total: number, records: [] }
    vendorStats.value =
      response?.records || response?.data?.records || response?.data?.data?.records || []
  } catch (error) {
    console.error('Failed to load vendor stats:', error)
    vendorStats.value = []
  }
}

// 加载补丁列表数据
async function loadData() {
  loading.value = true
  try {
    const params = {
      severity: severityFilter.value.join(','),
      vendor: currentVendor.value,
      is_ignore: ignoreFilter.value,
      page: pagination.page,
      size: pagination.pageSize,
      filter: filterText.value.trim()
    }
    const response = await patchLibraryApi.getPatchList(params)
    const records =
      response?.records || response?.data?.records || response?.data?.data?.records || []
    tableData.value = records
    pagination.total =
      response?.total || response?.data?.total || response?.data?.data?.total || records.length
  } catch (error) {
    console.error('Failed to load patches:', error)
    tableData.value = []
    pagination.total = 0
  } finally {
    loading.value = false
  }
}

// 筛选
function handleFilter() {
  pagination.page = 1
  loadData()
}

// 搜索
function handleSearch() {
  pagination.page = 1
  loadData()
}

// 重置
function handleReset() {
  severityFilter.value = ['Critical', 'Important', 'Moderate', 'Low'] // 重置为默认值
  ignoreFilter.value = '0,1'
  filterText.value = ''
  pagination.page = 1
  loadData()
}

// 加载补丁截止日期设置
async function loadCutoffDate() {
  if (props.pickerMode || cutoffLoadState.value === 'loading' || cutoffDialogVisible.value) return
  cutoffLoadState.value = 'loading'
  try {
    const response = await patchLibraryApi.getCutoffDate()
    const data = response?.data?.data ?? response?.data ?? response
    const date = data?.cutoffDate
    if (date !== null && (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date))) {
      throw new Error('Invalid patch cutoff response')
    }
    cutoffInfo.value = data
    cutoffLoadState.value = 'ready'
  } catch (error) {
    cutoffInfo.value = null
    cutoffLoadState.value = 'error'
    console.error('Failed to load patch cutoff date:', error)
  }
}

function openCutoffDialog() {
  if (cutoffLoadState.value === 'ready') {
    cutoffDialogVisible.value = true
  }
}

function handleCutoffSaved(data) {
  cutoffInfo.value = {
    cutoffDate: data?.cutoffDate || null,
    updatedBy: data?.updatedBy || '',
    updatedTime: data?.updatedTime || ''
  }
}

// 刷新
function handleRefresh() {
  loadData()
  loadVendorStats()
  loadCutoffDate()
}

// 分页变化 - 后端分页需要重新加载数据
function handlePageChange(page) {
  pagination.page = page
  loadData()
}

function handleSizeChange(size) {
  pagination.pageSize = size
  pagination.page = 1
  loadData()
}

// 选择变化
function handleSelectionChange(selection) {
  selectedPatches.value = selection
  emit('selection-change', selection)
}

// 点击厂商卡片
function handleVendorClick(vendor) {
  currentVendor.value = vendor
  pagination.page = 1
  loadData()
}

// 检查补丁库更新
async function handleCheckPatchUpdate() {
  try {
    await ElMessageBox.confirm(t('patches.catalog.importConfirm'), t('common.confirm'), {
      closeOnClickModal: false,
      closeOnPressEscape: false,
      type: 'info'
    })

    await runJob(CHECK_PATCH_UPDATE_JOB_ID, { params: {} })
    ElMessage.success(t('patches.catalog.updateSubmitted'))
  } catch (error) {
    if (error !== 'cancel') {
      console.error('Check patch update failed:', error)
      ElMessage.error(t('yumRepo.operationFailed'))
    }
  }
}

// 文件上传并导入
function formatUploadFeedback(summary, detailKey, details) {
  const items = Array.isArray(details) ? details : []
  return h('div', [
    h('div', summary),
    ...(items.length ? [h('div', t(detailKey)), ...items.map(item => h('div', String(item)))] : [])
  ])
}

async function handleFileUpload(event) {
  const files = event.target.files
  if (!files || files.length === 0) return

  const MAX_SIZE = 100 * 1024 * 1024 // 100MB

  const formData = new FormData()
  for (let i = 0; i < files.length; i++) {
    if (files[i].size > MAX_SIZE) {
      ElMessage.warning(t('patches.catalog.fileTooLarge', { name: files[i].name }))
      event.target.value = ''
      return
    }
    formData.append('files', files[i])
  }

  // 每次选择完成后清空 input 的值，以便能够重复选择相同文件
  event.target.value = ''

  uploadLoading.value = true
  try {
    const res = await patchLibraryApi.uploadAndImport(formData)
    const data = res?.data || res

    if (data.status === 'RUNNING') {
      const msg = data.message || t('patches.catalog.importStarted')
      if (data.failed && data.failed.length > 0) {
        ElMessage.warning({
          message: formatUploadFeedback(msg, 'patches.catalog.failedFiles', data.failed),
          showClose: true,
          duration: 5000
        })
      } else {
        ElMessage.success(msg)
      }
    } else {
      const msg = data.message || t('patches.catalog.uploadProcessingFailed')
      ElMessage.error({
        message: formatUploadFeedback(msg, 'patches.catalog.failureReasons', data.failed),
        showClose: true,
        duration: 5000
      })
    }
  } catch (error) {
    console.error('Upload and import failed:', error)
    ElMessage.error(t('patches.catalog.uploadFailed'))
  } finally {
    uploadLoading.value = false
  }
}

// 查看详情 - 调用 VAP2_GET_PATCH_DETAIL 获取详细信息
async function handleViewDetail(row) {
  detailDialogVisible.value = true
  detailLoading.value = true
  patchDetail.value = null

  try {
    const response = await patchLibraryApi.getPatchDetail(row.patch_id)
    patchDetail.value = response?.data || response
  } catch (error) {
    console.error('Failed to load patch detail:', error)
    // 使用行数据作为备用
    patchDetail.value = {
      patch_id: row.patch_id,
      title: row.title,
      severity: row.severity,
      get description() { return row.description || t('patches.catalog.noDescriptionInfo') },
      related_vuls: row.related_vuls,
      vendor: row.vendor,
      os_distro: row.os_distro
    }
  } finally {
    detailLoading.value = false
  }
}

// 添加到白名单
async function handleAddToWhitelist(row) {
  try {
    await ElMessageBox.confirm(t('patches.catalog.addAllowlistConfirm'), t('common.confirm'), {
      closeOnClickModal: false,
      closeOnPressEscape: false,
      type: 'warning'
    })
    await runJob(ADD_WHITELIST_JOB_ID, {
      params: {
        patchIdList: [row.patch_id]
      }
    })
    ElMessage.success(t('patches.catalog.addedAllowlist'))
    loadData()
  } catch (error) {
    if (error === 'cancel') return
    console.error('Add to whitelist failed:', error)
    ElMessage.error(t('yumRepo.operationFailed'))
  }
}

// 从白名单移除
async function handleRemoveFromWhitelist(row) {
  try {
    await ElMessageBox.confirm(t('patches.catalog.removeAllowlistConfirm'), t('common.confirm'), {
      closeOnClickModal: false,
      closeOnPressEscape: false,
      type: 'warning'
    })
    await runJob(REMOVE_WHITELIST_JOB_ID, {
      params: {
        patchIdList: [row.patch_id]
      }
    })
    ElMessage.success(t('patches.catalog.removedAllowlist'))
    loadData()
  } catch (error) {
    if (error === 'cancel') return
    console.error('Remove from whitelist failed:', error)
    ElMessage.error(t('yumRepo.operationFailed'))
  }
}

// 批量添加白名单
async function handleBatchAddWhitelist() {
  if (selectedPatches.value.length === 0) return

  try {
    await ElMessageBox.confirm(t('patches.catalog.batchAddConfirm'), t('common.confirm'), {
      closeOnClickModal: false,
      closeOnPressEscape: false,
      type: 'info'
    })

    const patchIdList = selectedPatches.value.map(p => p.patch_id)
    await runJob(ADD_WHITELIST_JOB_ID, {
      params: { patchIdList }
    })
    ElMessage.success(t('patches.catalog.batchAddedAllowlist'))
    loadData()
  } catch (error) {
    if (error !== 'cancel') {
      console.error('Batch add whitelist failed:', error)
      ElMessage.error(t('yumRepo.operationFailed'))
    }
  }
}

// 批量移除白名单
async function handleBatchRemoveWhitelist() {
  if (selectedPatches.value.length === 0) return

  try {
    await ElMessageBox.confirm(t('patches.catalog.batchRemoveConfirm'), t('common.confirm'), {
      closeOnClickModal: false,
      closeOnPressEscape: false,
      type: 'warning'
    })

    const patchIdList = selectedPatches.value.map(p => p.patch_id)
    await runJob(REMOVE_WHITELIST_JOB_ID, {
      params: { patchIdList }
    })
    ElMessage.success(t('patches.catalog.batchRemovedAllowlist'))
    loadData()
  } catch (error) {
    if (error !== 'cancel') {
      console.error('Batch remove whitelist failed:', error)
      ElMessage.error(t('yumRepo.operationFailed'))
    }
  }
}

onMounted(() => {
  loadVendorStats()
  loadData()
  loadCutoffDate()
})

// 初始化选中状态（外部回调）
function initSelection(selections) {
  if (!selections || !selections.length) return
  nextTick(() => {
    selections.forEach(row => {
      tableRef.value?.toggleRowSelection(row, true)
    })
  })
}

// 暴露方法
defineExpose({
  refresh: handleRefresh,
  getSelectedPatches: () => selectedPatches.value,
  toggleRowSelection: (row, selected) => tableRef.value?.toggleRowSelection(row, selected),
  initSelection
})
</script>

<style scoped lang="scss">
// 厂商KPI卡片区域
.vendor-kpi-section {
  display: flex;
  gap: 16px;
  margin-bottom: 24px;
  overflow-x: auto;
  padding-bottom: 4px; /* Space for scrollbar if needed, though we try to fit */
  flex-wrap: nowrap;

  &::-webkit-scrollbar {
    height: 6px;
  }

  &::-webkit-scrollbar-thumb {
    background: #e4e7ed;
    border-radius: 3px;
  }

  &::-webkit-scrollbar-thumb:hover {
    background: #c0c4cc;
  }

  &::-webkit-scrollbar-track {
    background: transparent;
  }
}

.vendor-kpi-card {
  position: relative;
  overflow: hidden;
  border-radius: 12px;
  padding: 12px; /* Reduced from 16px */
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  min-width: 180px; /* Reduced min-width slightly */
  flex: 1;

  // Default State (Inactive)
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  color: var(--el-text-color-regular);

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
    border-color: var(--el-border-color);

    .card-bg-icon {
      opacity: 0.1;
      transform: rotate(0deg) scale(1.1);
    }
  }

  // Active State
  &.is-active {
    color: #fff;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    border-color: transparent;
    transform: scale(1.02);

    .card-bg-icon {
      color: #fff !important;
      opacity: 0.2;
    }

    .vendor-name,
    .count-value,
    .count-label {
      color: #fff !important;
      opacity: 1;
    }

    .latest-date {
      background: var(--el-bg-color);
      color: var(--el-text-color-primary) !important;
      opacity: 0.9;
      font-weight: 600;
      box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
    }
  }

  // 背景图标
  .card-bg-icon {
    position: absolute;
    right: -15px;
    bottom: -20px;
    font-size: 80px; /* Reduced from 100px */
    opacity: 0.05;
    transform: rotate(-15deg);
    pointer-events: none;
    z-index: 0;
    transition:
      transform 0.3s ease,
      opacity 0.3s ease;
    color: currentColor;
  }

  .card-content {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    height: 100%;
    justify-content: space-between;
  }

  .card-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 4px; /* Reduced from 12px */

    .vendor-info {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .vendor-icon-small {
      font-size: 16px; /* Reduced from 18px */
    }

    .vendor-name {
      font-size: 14px;
      font-weight: 700;
      letter-spacing: 0.5px;
      color: var(--el-text-color-primary);
    }

    .active-indicator {
      font-size: 14px;
      opacity: 0.9;
    }
  }

  .card-body {
    margin-bottom: 4px; /* Reduced from 12px */

    .count-value {
      font-size: 24px; /* Reduced from 28px */
      font-weight: 800;
      line-height: 1.2;
      margin-bottom: 0px;
      color: var(--el-text-color-primary);
    }

    .count-label {
      font-size: 12px;
      color: var(--el-text-color-secondary);
      font-weight: 500;
    }
  }

  .card-footer {
    display: flex;
    flex-direction: column;
    gap: 0;

    .latest-date {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      color: var(--el-text-color-secondary);
      background: var(--el-fill-color-light);
      padding: 4px 8px;
      border-radius: 4px;
      width: fit-content;
      transition: all 0.3s ease;
    }
  }
}

// 厂商特定对应样式
// Defines colors for text/icons in inactive state, and full gradient for active state

.vendor-suse {
  .vendor-icon-small,
  .card-bg-icon {
    color: #28a745;
  }
  &.is-active {
    background: linear-gradient(135deg, #43cea2 0%, #185a9d 100%);
    // Replacement Suse
    background: linear-gradient(135deg, #73c6b6 0%, #117a65 100%);
  }
}

.vendor-redhat {
  .vendor-icon-small,
  .card-bg-icon {
    color: #dc3545;
  }
  &.is-active {
    background: linear-gradient(135deg, #ff6b6b 0%, #c0392b 100%);
  }
}

.vendor-uniontech {
  .vendor-icon-small,
  .card-bg-icon {
    color: #2874a6;
  }
  &.is-active {
    background: linear-gradient(135deg, #5dade2 0%, #2874a6 100%);
  }
}

.vendor-kylinos {
  .vendor-icon-small,
  .card-bg-icon {
    color: #6c3483;
  }
  &.is-active {
    background: linear-gradient(135deg, #a569bd 0%, #6c3483 100%);
  }
}

.vendor-ubuntu {
  .vendor-icon-small,
  .card-bg-icon {
    color: #d35400;
  }
  &.is-active {
    background: linear-gradient(135deg, #f39c12 0%, #d35400 100%);
  }
}

.vendor-centos {
  .vendor-icon-small,
  .card-bg-icon {
    color: #5b2c6f;
  }
  &.is-active {
    background: linear-gradient(135deg, #8e44ad 0%, #5b2c6f 100%);
  }
}

.vendor-anolis {
  .vendor-icon-small,
  .card-bg-icon {
    color: #34495e;
  }
  &.is-active {
    background: linear-gradient(135deg, #95a5a6 0%, #34495e 100%);
  }
}

.vendor-oracle {
  .vendor-icon-small,
  .card-bg-icon {
    color: #0f766e;
  }
  &.is-active {
    background: linear-gradient(135deg, #2dd4bf 0%, #155e75 100%);
  }
}

.vendor-kylin {
  .vendor-icon-small,
  .card-bg-icon {
    color: #c0392b;
  }
  &.is-active {
    background: linear-gradient(135deg, #e74c3c 0%, #922b21 100%);
  }
}

.vendor-default {
  .vendor-icon-small,
  .card-bg-icon {
    color: #545b62;
  }
  &.is-active {
    background: linear-gradient(135deg, #99a3a4 0%, #626567 100%);
  }
}

.severity-critical {
  background-color: #dc3545;
  color: #fff;
}

.severity-important {
  background-color: #fd7e14;
  color: #fff;
}

.severity-moderate {
  background-color: #6c757d;
  color: #fff;
}

.severity-low {
  background-color: #6c757d;
  color: #fff;
}

// 表格样式
:deep(.el-table) {
  font-size: 13px;

  .el-table__header th {
    background-color: var(--el-fill-color-light) !important;
    color: var(--el-text-color-primary);
    font-weight: 500;
  }

  .el-table__cell {
    padding: 8px 0;
  }
}

// 复选框组样式
:deep(.el-checkbox-group) {
  display: flex;
  align-items: center;
  gap: 12px;
}

:deep(.el-checkbox) {
  margin-right: 0;
}

.cutoff-bar {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-right: 4px;
}

.cutoff-status-tag {
  font-weight: 500;
}

// 按钮样式
:deep(.el-button--primary.is-plain) {
  border-color: #0d6efd;
  color: #0d6efd;

  &:hover {
    background: #0d6efd;
    color: #fff;
  }
}
</style>
