<template>
  <div class="ops-page-layout" :class="{ 'is-english': currentLocale === 'en-US' }">
    <!-- 筛选区 -->
    <div class="ops-filter-bar">
      <el-form :model="filters" inline size="small">
        <el-form-item label="IP">
          <el-input
            v-model="filters.host_key"
            :placeholder="t('patches.linux.enterIp')"
            style="width: 200px"
            clearable @keyup.enter="handleSearch" @clear="handleSearch">
            <template #prefix>
              <el-icon><Search /></el-icon>
            </template>
          </el-input>
        </el-form-item>
        <el-form-item :label="t('patches.linux.vulnId')">
          <el-input v-model="filters.vul_id" :placeholder="t('patches.linux.enterVulnerabilityId')" style="width: 200px" clearable @keyup.enter="handleSearch" @clear="handleSearch">
            <template #prefix>
              <el-icon><Search /></el-icon>
            </template>
          </el-input>
        </el-form-item>
        <el-form-item>
          <!-- <el-button type="primary" :loading="loading" @click="handleSearch">
            <el-icon><Search /></el-icon>
            搜索
          </el-button> -->
          <el-button @click="handleReset">
            <el-icon><RefreshRight /></el-icon>
            {{ t('common.reset') }}
          </el-button>
        </el-form-item>
      </el-form>
    </div>

    <!-- 操作区 -->
    <div class="ops-action-bar">
      <el-button
        type="primary"
        size="small"
        :disabled="selectedIds.length === 0"
        @click="handleBatchRollback"
      >
        {{ t('patches.linux.batchRollback') }}
      </el-button>
      <el-button
        type="danger"
        size="small"
        :disabled="selectedIds.length === 0"
        @click="handleBatchDelete"
      >
        {{ t('common.delete') }}
      </el-button>
      <el-button
        size="small"
        :type="allSelected ? 'default' : 'primary'"
        @click="handleToggleSelectAll"
      >
        <i :class="`fa fa-${allSelected ? 'times' : 'check-double'} me-1`" />
        {{ allSelected ? t('patches.linux.clearAll') : t('patches.linux.selectAll') }}
      </el-button>
      <span style="flex: 1"></span>
      <el-button
        class="toolbar-icon-btn"
        circle
        size="small"
        :loading="loading"
        @click="loadData"
        :title="t('common.refresh')"
      >
        <el-icon v-show="!loading"><Refresh /></el-icon>
      </el-button>
    </div>

    <!-- 表格区域 -->
    <div class="ops-table-wrapper">
      <el-table
        ref="tableRef"
        v-loading="loading"
        :data="pagedData"
        :row-key="getRollbackRowKey"
        max-height="calc(100vh - 264px)"
        @select="handleTableSelect"
        @select-all="handleTableSelect"
        @sort-change="handleSortChange"
        :default-sort="sortState"
      >
        <el-table-column type="selection" width="40" />
        <el-table-column prop="hosts" :label="t('execution.ui.host')" min-width="120" sortable="custom">
          <template #default="{ row }">
            <div class="hosts-cell">
              <div v-for="(host, idx) in getRowHosts(row).slice(0, 2)" :key="idx">
                {{ host }}
              </div>
              <el-popover
                v-if="getRowHosts(row).length > 2"
                placement="top"
                trigger="hover"
                :width="200"
                :persistent="false"
              >
                <template #reference>
                  <span class="more-link">+{{ getRowHosts(row).length - 2 }} {{ t('automation.flow.more') }}</span>
                </template>
                <div class="hosts-popover">
                  <div v-for="(host, idx) in getRowHosts(row)" :key="idx">{{ host }}</div>
                </div>
              </el-popover>
            </div>
          </template>
        </el-table-column>
        <el-table-column
          prop="patch_id"
          :label="t('patches.linux.fixedPatchId')"
          :min-width="currentLocale === 'en-US' ? 200 : 140"
          show-overflow-tooltip
        />
        <el-table-column prop="update_id" :label="t('patches.linux.updateDimension')" width="310">
          <template #default="{ row }">
            <CveLinkList
              :cves="row.update_id"
              :url-resolver="cve => getUpdateCveUrl(cve, row)"
            />
          </template>
        </el-table-column>
        <el-table-column prop="update_pkgs" :label="t('patches.linux.updatedSoftware')" :min-width="currentLocale === 'en-US' ? 420 : 300">
          <template #default="{ row }">
            <div class="update-pkgs-cell">
              <div
                v-for="(pkg, idx) in getRowPackages(row).slice(0, 2)"
                :key="idx"
                class="pkg-update"
              >
                {{ pkg.old_pkg }}
                <span class="arrow">→</span>
                {{ pkg.new_pkg }}
              </div>
              <el-popover
                v-if="getRowPackages(row).length > 2"
                placement="top"
                trigger="hover"
                :width="400"
                :persistent="false"
              >
                <template #reference>
                  <span class="more-link">
                    +{{ getRowPackages(row).length - 2 }} {{ t('automation.flow.more') }}
                  </span>
                </template>
                <div class="pkgs-popover" :class="{ 'is-english': currentLocale === 'en-US' }">
                  <div
                    v-for="(pkg, idx) in getRowPackages(row)"
                    :key="idx"
                    class="pkg-update"
                  >
                    {{ pkg.old_pkg }}
                    <span class="arrow">→</span>
                    {{ pkg.new_pkg }}
                  </div>
                </div>
              </el-popover>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="update_time" :label="t('automation.command.updatedAt')" width="180" sortable="custom">
          <template #default="{ row }">
            {{ formatDateTime(row.update_time) }}
          </template>
        </el-table-column>
        <el-table-column :label="t('common.actions')" :width="currentLocale === 'en-US' ? 156 : 120" :class-name="currentLocale === 'en-US' ? 'rollback-actions-cell' : undefined" fixed="right">
          <template #default="{ row }">
            <el-button text type="primary" size="small" @click="handleRollback(row)">
              {{ t('patches.linux.rollback') }}
            </el-button>
            <el-button text type="danger" size="small" @click="handleDelete(row)">{{ t('common.delete') }}</el-button>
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
        :total="totalCount"
        layout="total, sizes, prev, pager, next, jumper"
        background
        @size-change="handleSizeChange"
        @current-change="handlePageChange"
      />
    </div>

    <PatchInstallWizard
      v-model:visible="rollbackWizardVisible"
      :patches-to-install="rollbackTaskPatches"
      :fixed-hosts="rollbackTargetHosts"
      :package-candidates="rollbackPackageCandidates"
      :hist-update-ids="rollbackHistUpdateIds"
      :selection-summary-items="rollbackSelectionSummary"
      operation-type="rollback"
      task-mode="rollback"
      @success="handleRollbackSuccess"
    />
  </div>
</template>

<script setup>
import { t, i18n, currentLocale } from '@/core/i18n'
import { ref, shallowRef, reactive, computed, onMounted, toRaw, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { formatDateTime } from '@/utils/date'
import { Refresh, Search, RefreshRight } from '@element-plus/icons-vue'
import { patchRollbackApi } from '../api'
import { getCveUrl } from '../composables/useFormatters'
import { useTableSelectAll } from '../composables/useTableSelectAll'
import PatchInstallWizard from '../components/patch-task/wizard/PatchInstallWizard.vue'
import CveLinkList from '../components/common/CveLinkList.vue'
// [Agent 功能暂停] import { resolveAgentCapabilityHosts, validateAgentCapability } from '../utils/agentCapability'
import {
  flattenRollbackSourceRecords,
  getRollbackRecordIds,
  getRollbackRowKey,
  mergeRollbackHistoryRecords
} from '../utils/rollbackHistory'

// 加载状态
const loading = ref(false)

// 筛选条件
const filters = reactive({
  host_key: '',
  vul_id: ''
})

// 表格数据
const tableRef = ref(null)
const allData = shallowRef([])
const selectedRows = shallowRef([])
const rowHosts = new WeakMap()
const rowPackages = new WeakMap()

// 排序状态（默认按更新时间倒序）
const sortState = reactive({ prop: 'update_time', order: 'descending' })

// 选中的ID列表
// 合并行执行操作时仍需携带其包含的全部原始记录
const selectedIds = computed(() => getRollbackRecordIds(selectedRows.value))

// 分页
const pagination = reactive({
  page: 1,
  pageSize: 20,
  total: 0
})

// 先按排序状态排序再做过滤
const sortedData = computed(() => {
  const data = allData.value
  const { prop, order } = sortState

  if (!prop || !order) return data

  const direction = order === 'ascending' ? 1 : -1

  const getValue = item => {
    if (prop === 'update_time') return new Date(item.update_time || 0).getTime()
    if (prop === 'hosts') return getRowHosts(item)[0] || ''
    if (prop === 'update_pkgs') return getRowPackages(item).length
    const val = item[prop]
    return typeof val === 'string' ? val.toLowerCase() : (val ?? '')
  }

  return data.map(row => ({ row, value: getValue(row) }))
    .sort((a, b) => {
      if (a.value === b.value) return 0
      return a.value > b.value ? direction : -direction
    })
    .map(({ row }) => row)
})

// 过滤后的数据
const filteredData = computed(() => {
  let data = sortedData.value || []

  if (filters.host_key) {
    const keyword = filters.host_key.toLowerCase().trim()
    data = data.filter(item => getRowHosts(item).some(host => host.toLowerCase().includes(keyword)))
  }

  if (filters.vul_id) {
    const keyword = filters.vul_id.toLowerCase().trim()
    data = data.filter(item => item.update_id?.toLowerCase().includes(keyword))
  }

  return data
})

// 分页后的数据
const pagedData = computed(() => {
  const start = (pagination.page - 1) * pagination.pageSize
  const end = start + pagination.pageSize
  return filteredData.value.slice(start, end)
})

// 总数（基于前端过滤）
const totalCount = computed(() => filteredData.value.length)

// 全选逻辑
const {
  allSelected,
  handleToggleAllSelection: handleToggleSelectAll,
  handleTableSelect,
  resetAllSelected
} = useTableSelectAll(tableRef, {
  tableData: pagedData,
  filteredData,
  selectedItems: selectedRows,
  matchFn: (a, b) => getRollbackRowKey(a) === getRollbackRowKey(b)
})

// 监听筛选条件变化，自动重置分页和选择状态
watch(
  () => [filters.host_key, filters.vul_id],
  () => {
    resetAllSelected()
    selectedRows.value = []
    pagination.page = 1
  }
)

const rollbackWizardVisible = ref(false)
const rollbackTaskPatches = ref([])
const rollbackTargetHosts = ref([])
const rollbackPackageCandidates = ref([])
const rollbackHistUpdateIds = ref([])
const rollbackSelectionSummary = ref([])

function parseCommaSeparatedValues(value) {
  if (Array.isArray(value)) {
    return value.map(item => String(item).trim()).filter(Boolean)
  }

  return String(value || '')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)
}

function getUpdateCveUrl(value, row) {
  // 更新维度也可能是 packages 等普通文本，仅 CVE 编号生成漏洞链接。
  if (!/^CVE-\d{4}-\d{4,}$/i.test(value)) return ''
  return getCveUrl(value, resolvePatchDistro(row))
}

function resolvePatchDistro(row) {
  if (!row) return ''
  if (row.os_distro || row.vendor) return row.os_distro || row.vendor
  const patchId = String(row.patch_id || '').toUpperCase()
  if (patchId.includes('KYSA')) return 'kylin'
  if (patchId.includes('SUSE') || patchId.includes('SLES')) return 'suse'
  return 'redhat'
}

function buildRollbackSelectionSummary(rows) {
  return rows.map((row, index) => {
    const hosts = getRowHosts(row)
    const pkgCount = getRowPackages(row).length
    const secondaryText = (translate = t) => [
      row.patch_id,
      hosts.length ? translate('patches.linux.hostCount', { count: hosts.length }) : '',
      pkgCount ? translate('patches.linux.packageCount', { count: pkgCount }) : ''
    ]
      .filter(Boolean)
      .join(' / ')

    return {
      key: row.id || `rollback-${index}`,
      primary: row.update_id || row.patch_id || '-',
      get secondary() { return secondaryText() },
      getSearchText: locale => secondaryText((key, params) => i18n.global.t(key, params, { locale }))
    }
  })
}

function buildRollbackTaskPatches(rows) {
  const patchMap = new Map()

  rows.forEach(row => {
    const patchIds = parseCommaSeparatedValues(row.patch_id)
    const patchStatusIds = parseCommaSeparatedValues(
      row.patch_status_id ?? row.patch_status_ids ?? row.patchStatusId ?? row.patchStatusIds
    )

    patchIds.forEach(patchId => {
      const current = patchMap.get(patchId) || {
        patch_id: patchId,
        patch_name: row.update_id || patchId,
        patchStatusIds: []
      }

      current.patchStatusIds = Array.from(new Set([...current.patchStatusIds, ...patchStatusIds]))
      patchMap.set(patchId, current)
    })
  })

  return Array.from(patchMap.values())
}

function buildRollbackTargetHosts(rows) {
  const hostMap = new Map()

  rows.forEach(row => {
    const hostKeys = parseHosts(row.hosts)
    const hostIds = parseCommaSeparatedValues(
      row.hosts_id || row.hostsId || row.host_id || row.hostId || row.host_ids || row.hostIds
    )
    const hostObj = row.host || row.targetHost || row.hostInfo || {}
    hostIds.forEach((hostId, index) => {
      const hostKey = hostKeys[index] || hostKeys[0] || hostId

      if (!hostId) {
        return
      }

      const mapKey = `${hostId}-${hostKey}`
      if (!hostMap.has(mapKey)) {
        // [Agent 功能暂停] const connType = row.connectionType || row.connection_type || hostObj.connectionType || hostObj.connection_type
        // [Agent 功能暂停] const agentStatus = row.agentStatus || row.agent_status || hostObj.agentStatus || hostObj.agent_status
        // [Agent 功能暂停] const capabilities = row.capabilities || hostObj.capabilities

        const targetObj = {
          hostId,
          hostKey,
          os_distro: row.os_distro || row.osDistro || hostObj.os_distro || hostObj.osDistro || '',
          os_version: row.os_version || row.osVersion || hostObj.os_version || hostObj.osVersion || ''
        }
        // [Agent 功能暂停] if (connType) targetObj.connectionType = connType
        // [Agent 功能暂停] if (agentStatus) targetObj.agentStatus = agentStatus
        // [Agent 功能暂停] if (capabilities) targetObj.capabilities = capabilities

        hostMap.set(mapKey, targetObj)
      }
    })
  })

  return Array.from(hostMap.values())
}

function buildRollbackPackageCandidates(rows) {
  return Array.from(
    new Set(
      rows.flatMap(row =>
        parseUpdatePkgs(row.update_pkgs).map(pkg => {
          const newPkg = pkg.new_pkg || pkg.newPkg || ''
          const oldPkg = pkg.old_pkg || pkg.oldPkg || ''

          if (newPkg && oldPkg) {
            return `${newPkg} -> ${oldPkg}`
          }

          return oldPkg || newPkg || ''
        })
      )
    )
  ).filter(Boolean)
}

// [Agent 功能暂停] async function enrichRollbackAgentInfo(targetHosts) {
// [Agent 功能暂停]   return resolveAgentCapabilityHosts(targetHosts)
// [Agent 功能暂停] }
async function enrichRollbackAgentInfo(targetHosts) { return targetHosts } // [Agent 功能暂停]

async function openRollbackWizard(rows) {
  if (!rows.length) {
    ElMessage.warning(t('patches.linux.selectRollbackRecords'))
    return
  }

  const sourceRows = flattenRollbackSourceRecords(rows)
  const histUpdateIds = getRollbackRecordIds(rows)
  let targetHosts = buildRollbackTargetHosts(sourceRows)
  const patches = buildRollbackTaskPatches(sourceRows)

  if (targetHosts.length === 0) {
    ElMessage.warning(t('patches.linux.rollbackHostMissing'))
    return
  }

  // [Agent 功能暂停] try {
  // [Agent 功能暂停]   // 回滚历史并不保证携带 Agent 字段，必须以 host-info 的实时结果为准。
  // [Agent 功能暂停]   targetHosts = await enrichRollbackAgentInfo(targetHosts)
  // [Agent 功能暂停] } catch (error) {
  // [Agent 功能暂停]   console.error('加载回滚目标的 Agent 状态失败:', error)
  // [Agent 功能暂停]   ElMessage.error('无法确认目标 Agent 状态，已阻止创建回滚任务')
  // [Agent 功能暂停]   return
  // [Agent 功能暂停] }
  // [Agent 功能暂停] 
  // [Agent 功能暂停] if (!validateAgentCapability(targetHosts, 'rollback', [])) {
  // [Agent 功能暂停]   return
  // [Agent 功能暂停] }

  if (histUpdateIds.length === 0) {
    ElMessage.warning(t('patches.linux.rollbackHistoryIdMissing'))
    return
  }

  if (patches.length === 0) {
    ElMessage.warning(t('patches.linux.rollbackPatchInfoMissing'))
    return
  }

  rollbackHistUpdateIds.value = histUpdateIds
  rollbackTargetHosts.value = targetHosts
  rollbackTaskPatches.value = patches
  rollbackPackageCandidates.value = buildRollbackPackageCandidates(sourceRows)
  rollbackSelectionSummary.value = buildRollbackSelectionSummary(rows)
  rollbackWizardVisible.value = true
}

// 解析主机列表
function parseHosts(hostsStr) {
  if (!hostsStr) return []
  return hostsStr
    .split(',')
    .map(h => h.replace(/^['"“”‘’\s]+|['"“”‘’\s]+$/g, '').trim())
    .filter(Boolean)
}

// 解析更新软件包
function parseUpdatePkgs(pkgsStr) {
  if (!pkgsStr) return []
  if (Array.isArray(pkgsStr)) return pkgsStr
  try {
    const parsed = JSON.parse(pkgsStr)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}



function getRowHosts(row) {
  const record = toRaw(row)
  if (!rowHosts.has(record)) rowHosts.set(record, parseHosts(record.hosts))
  return rowHosts.get(record)
}

function getRowPackages(row) {
  const record = toRaw(row)
  if (!rowPackages.has(record)) rowPackages.set(record, parseUpdatePkgs(record.update_pkgs))
  return rowPackages.get(record)
}

// 加载数据
async function loadData() {
  loading.value = true
  try {
    const params = {
      page: 1,
      size: 1000,
      host_key: '',
      vul_id: ''
    }
    const response = await patchRollbackApi.getHistUpdatePkgs(params)
    if (response?.data) {
      allData.value = mergeRollbackHistoryRecords(response.data.records || [])
    }
    resetAllSelected()
    selectedRows.value = []
  } catch (error) {
    console.error('Failed to load rollback history:', error)
    ElMessage.error(t('patches.linux.rollbackHistoryFailed'))
    allData.value = []
  } finally {
    loading.value = false
  }
}

// 事件处理
function handleSearch() {
  pagination.page = 1
}

function handleReset() {
  resetAllSelected()
  selectedRows.value = []
  filters.host_key = ''
  filters.vul_id = ''
  pagination.page = 1
}

function handlePageChange(page) {
  pagination.page = page
}

function handleSizeChange(size) {
  pagination.pageSize = size
  pagination.page = 1
}

function handleSortChange({ prop, order }) {
  // Element Plus 传入 order 为 ascending / descending / null
  if (!order) {
    sortState.prop = 'update_time'
    sortState.order = 'descending'
  } else {
    sortState.prop = prop
    sortState.order = order
  }
  pagination.page = 1
}

// 单条回滚
function handleRollback(row) {
  openRollbackWizard([row])
}

// 批量回滚
function handleBatchRollback() {
  openRollbackWizard(selectedRows.value)
}

function handleRollbackSuccess() {
  loadData()
}

// 单条删除
function handleDelete(row) {
  const recordIds = getRollbackRecordIds([row])
  const message =
    recordIds.length > 1
      ? t('patches.linux.deleteMergedRecord', { count: recordIds.length })
      : t('patches.linux.deleteUpdateConfirm')

  ElMessageBox.confirm(message, t('automation.list.confirmDelete'), {
    closeOnClickModal: false,
    closeOnPressEscape: false,
    type: 'warning'
  })
    .then(async () => {
      try {
        await patchRollbackApi.deleteHistUpdatePkgs(recordIds)
        ElMessage.success(t('automation.workbench.deleted'))
        loadData()
      } catch {
        ElMessage.error(t('automation.workbench.deleteFailed'))
      }
    })
    .catch(() => {})
}

// 批量删除
function handleBatchDelete() {
  if (selectedIds.value.length === 0) {
    ElMessage.warning(t('patches.linux.selectDeleteRecords'))
    return
  }
  const groupCount = selectedRows.value.length
  const recordCount = selectedIds.value.length
  const message =
    groupCount === recordCount
      ? t('patches.linux.deleteRecords', { count: groupCount })
      : t('patches.linux.deleteMergedRecords', { count: groupCount, total: recordCount })

  ElMessageBox.confirm(message, t('automation.list.confirmDelete'), {
    closeOnClickModal: false,
    closeOnPressEscape: false,
    type: 'warning'
  })
    .then(async () => {
      try {
        await patchRollbackApi.deleteHistUpdatePkgs(selectedIds.value)
        ElMessage.success(t('automation.workbench.deleted'))
        loadData()
      } catch {
        ElMessage.error(t('automation.workbench.deleteFailed'))
      }
    })
    .catch(() => {})
}

function refresh() {
  loadData()
}

onMounted(() => {
  loadData()
})

defineExpose({ refresh })
</script>

<style scoped lang="scss">
// 组件特定样式

.hosts-cell {
  // font-size: 13px;
  line-height: 1.5;
}

.more-link {
  color: var(--el-color-primary);
  cursor: pointer;
  font-size: 12px;

  &:hover {
    text-decoration: underline;
  }
}

.hosts-popover {
  max-height: 200px;
  overflow-y: auto;
  // font-size: 13px;
  line-height: 1.6;
}

.update-pkgs-cell {
  font-size: 12px;
  line-height: 1.5;
}

.pkg-update {
  .arrow {
    color: var(--el-text-color-secondary);
    margin: 0 4px;
  }
}

.pkgs-popover {
  max-height: 250px;
  overflow-y: auto;

  .pkg-update {
    padding: 4px 0;
    border-bottom: 1px dashed var(--el-border-color-light);
    font-size: 12px;

    &:last-child {
      border-bottom: none;
    }
  }
}

.rollback-confirm {
  padding: 8px 0;
}

.filter-group {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-right: 24px;

  &:last-child {
    margin-right: 0;
  }
}

.filter-label {
  font-size: 13px;
  color: var(--el-text-color-regular);
  white-space: nowrap;
}
.ops-page-layout.is-english {
  :deep(.el-table .cell) {
    word-break: normal;
    overflow-wrap: break-word;
  }

  :deep(.rollback-actions-cell .cell) {
    display: flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;

    .el-button {
      margin-left: 0;
    }
  }
}

.ops-page-layout.is-english .pkg-update,
.pkgs-popover.is-english .pkg-update {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 16px minmax(0, 1fr);
  align-items: start;
  column-gap: 4px;
  white-space: normal;
  word-break: normal;
  overflow-wrap: anywhere;

  .arrow {
    margin: 0;
    text-align: center;
  }
}
</style>
