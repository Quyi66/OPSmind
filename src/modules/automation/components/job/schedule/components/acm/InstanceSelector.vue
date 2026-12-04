<template>
  <div class="instance-selector" :class="{ 'is-english': isEnglish }">
    <!-- 筛选工具栏 -->
    <div class="filter-toolbar">
      <strong class="filter-label">{{ t('selection.filter') }}</strong>
      <!-- 分组树形选择器 -->
      <el-popover placement="bottom-start" :width="300" trigger="click" :teleported="false">
        <template #reference>
          <el-button class="group-select-btn">
            <i class="fa fa-sitemap me-1" />
            {{ selectedGroupName || t('selection.selectGroup') }}
            <i class="fa fa-caret-down ms-2" />
          </el-button>
        </template>
        <div class="group-tree-dropdown">
          <div class="tree-item all-item" @click="selectGroup('@@', '所有')">
            <i class="fa fa-globe me-1" />
            {{ t('selection.all') }}
          </div>
          <el-tree
            ref="groupTreeRef"
            :data="groupTreeData"
            :props="{ label: 'name', children: 'children' }"
            node-key="path"
            default-expand-all
            :expand-on-click-node="false"
            @node-click="handleGroupNodeClick"
          >
            <template #default="{ node }">
              <span class="tree-node-content">
                <i class="fa fa-folder text-warning me-1" />
                {{ node.label }}
              </span>
            </template>
          </el-tree>
        </div>
      </el-popover>
      <!-- 标签选择器 -->
      <el-select
        v-model="tagFilter"
        :placeholder="t('selection.allTags')"
        clearable
        size="small"
        :loading="tagLoading"
        :teleported="false"
        @change="handleTagFilter"
      >
        <el-option :label="t('selection.allTags')" value="@@" />
        <el-option
          v-for="tag in tagList"
          :key="tag.name"
          :label="`${tag.name} (${tag.hostCount || 0})`"
          :value="tag.name"
        />
      </el-select>

      <!-- 文本筛选 -->
      <el-input
        v-model="searchQuery"
        :placeholder="t('selection.searchHosts')"
        clearable
        size="small"
        style="width: 280px"
        @input="handleSearch"
        @clear="handleSearch"
      >
        <template #prefix>
          <i class="fa fa-search text-muted" />
        </template>
      </el-input>

      <!-- 一键全选 / 一键取消 (单选模式下隐藏) -->
      <el-button
        v-if="!isSingleSelector"
        class="select-all-btn"
        :type="allSelected ? 'default' : 'primary'"
        plain
        size="small"
        :loading="selectAllLoading"
        @click="handleToggleSelectAll"
      >
        <i :class="`fa fa-${allSelected ? 'times' : 'check-double'} me-1`" />
        {{ allSelected ? t('selection.deselectAll') : t('selection.selectAll') }}
      </el-button>
    </div>

    <!-- 主机列表表格 -->
    <div class="table-wrapper">
      <el-table
        :key="ciType"
        ref="tableRef"
        :data="tableData"
        v-loading="loading"
        height="100%"
        style="width: 100%"
        row-key="id"
        @selection-change="handleSelectionChange"
      >
        <el-table-column type="selection" width="55" reserve-selection />
        <el-table-column
          prop="IP"
          :label="t('selection.ipAddress')"
          min-width="120"
          show-overflow-tooltip
        />
        <el-table-column
          prop="hostname"
          :label="t('hostUser.hostname')"
          min-width="120"
          show-overflow-tooltip
        />
        <el-table-column
          prop="os_distro"
          :label="t('selection.operatingSystem')"
          :min-width="isEnglish ? 140 : 120"
          show-overflow-tooltip
        />
        <el-table-column
          prop="os_version"
          :label="t('selection.osVersion')"
          width="120"
          show-overflow-tooltip
        />
        <el-table-column :label="t('selection.connectivity')" width="120" align="left">
          <template #default="{ row }">
            <el-tag
              :type="
                [1, '1'].includes(row.CONN_LATEST_STATUS)
                  ? 'success'
                  : [0, '0'].includes(row.CONN_LATEST_STATUS)
                    ? 'danger'
                    : 'info'
              "
              size="small"
            >
              {{
                [1, '1'].includes(row.CONN_LATEST_STATUS)
                  ? t('selection.connected')
                  : [0, '0'].includes(row.CONN_LATEST_STATUS)
                    ? t('selection.disconnected')
                    : t('hostUser.unknown')
              }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column
          prop="CONN_RATE"
          :label="t('selection.connectionRate')"
          :width="isEnglish ? 138 : 100"
          align="left"
        >
          <template #default="{ row }">
            {{ row.CONN_RATE ? `${row.CONN_RATE}%` : '-' }}
          </template>
        </el-table-column>
      </el-table>
    </div>

    <!-- 分页 -->
    <div class="pagination-wrapper">
      <el-pagination
        v-model:current-page="pagination.page"
        v-model:page-size="pagination.pageSize"
        :total="pagination.total"
        popper-class="acm-pagination-popper"
        :page-sizes="[10, 20, 50, 100]"
        layout="total, sizes, prev, pager, next, jumper"
        @size-change="handlePageSizeChange"
        @current-change="handlePageChange"
      />
    </div>
  </div>
</template>

<script setup>
import { currentLocale, t } from '@/core/i18n'

import { ref, watch, nextTick, computed, onBeforeUnmount } from 'vue'
import { ElMessage } from 'element-plus'
import * as jaoApi from '@/modules/automation/api/jao'

const props = defineProps({
  ciType: { type: String, required: true },
  modelValue: { type: Array, default: () => [] },
  options: { type: Object, default: () => ({}) }
})

const emit = defineEmits(['update:modelValue'])

const isEnglish = computed(() => currentLocale.value === 'en-US')
const tableRef = ref(null)
const groupTreeRef = ref(null)
const loading = ref(false)
const tableData = ref([])
const groupFilter = ref('@@')
const selectedGroupName = ref('')
const tagFilter = ref('@@')
const groupList = ref([])
const groupTreeData = ref([])
const tagList = ref([])
const groupLoading = ref(false)
const tagLoading = ref(false)
const selectAllLoading = ref(false)
const allSelected = ref(false)
const pagination = ref({
  page: 1,
  pageSize: 10,
  total: 0
})

const isSingleSelector = computed(() => props.options.selector === 'single')

// 防止循环更新的标志
let isInternalUpdate = false

const searchQuery = ref('')
let searchTimeout = null
let latestPageRequest = 0
let latestSelectAllRequest = 0

function resetSelectAll() {
  latestSelectAllRequest++
  selectAllLoading.value = false
  allSelected.value = false
}

function handleSearch() {
  resetSelectAll()
  if (searchTimeout) {
    clearTimeout(searchTimeout)
  }
  searchTimeout = setTimeout(() => {
    pagination.value.page = 1
    fetchData()
  }, 300)
}

onBeforeUnmount(() => {
  latestPageRequest++
  latestSelectAllRequest++
  if (searchTimeout) {
    clearTimeout(searchTimeout)
  }
})

watch(
  () => props.ciType,
  ciType => {
    resetSelectAll()
    searchQuery.value = ''
    tableData.value = []
    if (searchTimeout) {
      clearTimeout(searchTimeout)
    }
    if (ciType) {
      fetchData()
      fetchGroupList()
      fetchTagList()
    } else {
      loading.value = false
    }
  },
  { immediate: true }
)

// 监听外部 modelValue 变化，同步选中状态到表格
// 只在外部改变时才同步（比如从父组件删除一个已选主机）
watch(
  () => props.modelValue,
  async newVal => {
    // 如果是内部更新触发的，跳过
    if (isInternalUpdate) {
      return
    }

    if (!newVal || newVal.length === 0) {
      allSelected.value = false
    }

    await nextTick()
    syncSelectionFromModelValue()
  },
  { deep: true }
)

// 获取分组列表
async function fetchGroupList() {
  if (!props.ciType) {
    console.warn('fetchGroupList: ciType 为空')
    return
  }
  groupLoading.value = true
  try {
    const response = await jaoApi.queryAcmGroups(props.ciType)
    const data = response?.data || response || []
    // 将分组路径转换为可用的选项
    if (Array.isArray(data)) {
      groupList.value = data.map(path => {
        return {
          path,
          get name() {
            const name =
              path === '/'
                ? t('selection.rootDirectory')
                : path.split('/').filter(Boolean).pop() || path
            return `${name} (${path})`
          }
        }
      })
      // 构建树形结构
      groupTreeData.value = buildGroupTree(data)
    } else {
      groupList.value = []
      groupTreeData.value = []
    }
  } catch (error) {
    console.error('Failed to fetch group list:', error)
    groupList.value = []
    groupTreeData.value = []
  } finally {
    groupLoading.value = false
  }
}

// 从平铺的路径列表构建树形结构
function buildGroupTree(paths) {
  const root = { name: '~', path: '/', children: [] }

  // 过滤掉根路径，排序确保父路径在前
  const sortedPaths = paths.filter(p => p && p !== '/').sort((a, b) => a.length - b.length)

  sortedPaths.forEach(path => {
    const parts = path.split('/').filter(Boolean)
    let current = root
    let currentPath = ''

    parts.forEach(part => {
      currentPath += `/${part}`

      let child = current.children.find(c => c.name === part)
      if (!child) {
        child = {
          name: part,
          path: currentPath,
          children: []
        }
        current.children.push(child)
      }
      current = child
    })
  })

  return [root]
}

// 选择分组
function selectGroup(path, name) {
  groupFilter.value = path
  selectedGroupName.value = path === '@@' ? '' : name
  handleGroupFilter()
}

// 处理分组树节点点击
function handleGroupNodeClick(node) {
  selectGroup(node.path, node.name)
}

// 获取标签列表
async function fetchTagList() {
  if (!props.ciType) {
    console.warn('fetchTagList: ciType 为空')
    return
  }
  tagLoading.value = true
  try {
    const response = await jaoApi.queryAcmTags(props.ciType)
    const data = response?.data || response || []
    if (Array.isArray(data)) {
      tagList.value = data.map(tag => ({
        name: tag.name || tag.tagName || tag,
        hostCount: tag.hostCount || tag.count || 0
      }))
    } else {
      tagList.value = []
    }
  } catch (error) {
    console.error('Failed to fetch tag list:', error)
    tagList.value = []
  } finally {
    tagLoading.value = false
  }
}

async function fetchData() {
  const ciType = props.ciType
  if (!ciType) return
  const requestId = ++latestPageRequest
  const isCurrentRequest = () => requestId === latestPageRequest && ciType === props.ciType

  loading.value = true
  try {
    // 构建 tags 参数 - 需要是 JSON 格式的数组或 "@@"
    let tagsParam = '@@'
    if (tagFilter.value && tagFilter.value !== '@@') {
      tagsParam = JSON.stringify([{ key: tagFilter.value, value: tagFilter.value }])
    }

    const response = await jaoApi.queryAcmInstances({
      ciType,
      page: pagination.value.page,
      pageSize: pagination.value.pageSize,
      groups: groupFilter.value || '@@',
      tags: tagsParam,
      filter: searchQuery.value.trim()
    })
    if (!isCurrentRequest()) return

    // 处理响应数据
    const data = response?.data || response
    const records = Array.isArray(data?.records) ? data.records : Array.isArray(data) ? data : []

    // 保持原始字段名，确保每条记录有唯一id
    tableData.value = records.map((item, index) => ({
      ...item,
      id: item.id || item.ci_id || item.IP || item.ip || `row-${index}`
    }))

    pagination.value.total = data?.total || tableData.value.length

    // 数据加载后恢复选中状态
    await nextTick()
    if (isCurrentRequest()) restoreSelection(ciType)
  } catch (error) {
    if (!isCurrentRequest()) return
    console.error('Failed to fetch ACM instances:', error)
    tableData.value = []
    pagination.value.total = 0
  } finally {
    if (isCurrentRequest()) loading.value = false
  }
}

function handlePageSizeChange(val) {
  pagination.value.pageSize = val
  pagination.value.page = 1
  allSelected.value = false
  fetchData()
}

function handlePageChange(val) {
  pagination.value.page = val
  fetchData()
}

function hasSameHostId(item, row) {
  const key = String(item?.key ?? '').trim()
  return Boolean(key) && key === String(row?.id ?? '').trim()
}

function isHostMatchRow(item, row) {
  if (!item || !row) return false
  if (hasSameHostId(item, row)) return true
  const itemKey = item.key != null ? String(item.key).trim() : ''
  const rowIp = row.IP != null ? String(row.IP).trim() : ''
  if (!rowIp) return false
  const itemVal = item.value != null ? String(item.value).trim() : ''
  const isIpOnlyItem = !itemKey || (itemKey === rowIp && (!itemVal || itemVal === itemKey))
  return isIpOnlyItem && (itemKey === rowIp || itemVal === rowIp)
}

// 恢复选中状态
function restoreSelection(ciType) {
  if (!tableRef.value || !props.modelValue?.length) return

  isInternalUpdate = true
  const sourceModel = props.modelValue
  let enriched = false
  const nextModel = sourceModel.map(item => (item && typeof item === 'object' ? { ...item } : item))

  tableData.value.forEach(row => {
    const matchedIndex = sourceModel.findIndex(item => isHostMatchRow(item, row))
    if (matchedIndex !== -1) {
      tableRef.value.toggleRowSelection(row, true)
      const matched = nextModel[matchedIndex]
      if (hasSameHostId(matched, row)) {
        const nextValue =
          row.IP && (!matched.value || String(matched.value) === String(matched.key))
            ? row.IP
            : matched.value
        const nextAssetType = matched.assetType || matched.ciType || ciType
        if (nextValue !== matched.value || nextAssetType !== (matched.assetType || '')) {
          nextModel[matchedIndex] = {
            ...matched,
            value: nextValue,
            assetType: nextAssetType
          }
          enriched = true
        }
      }
    }
  })

  if (enriched) {
    emit('update:modelValue', nextModel)
  }

  // 延迟重置标志，确保 selection-change 事件已处理
  nextTick(() => {
    isInternalUpdate = false
  })
}

// 从 modelValue 同步选中状态到表格
function syncSelectionFromModelValue() {
  if (!tableRef.value || !tableData.value.length) return

  isInternalUpdate = true
  tableRef.value.clearSelection()

  if (props.modelValue?.length) {
    tableData.value.forEach(row => {
      const isSelected = props.modelValue.some(item => isHostMatchRow(item, row))
      if (isSelected) {
        tableRef.value.toggleRowSelection(row, true)
      }
    })
  }

  nextTick(() => {
    isInternalUpdate = false
  })
}

function handleSelectionChange(selection) {
  // 如果是内部同步触发的，跳过
  if (isInternalUpdate) {
    return
  }

  // 用户手动操作时退出全选模式
  resetSelectAll()

  let effectiveSelection = Array.isArray(selection) ? [...selection] : []

  if (isSingleSelector.value && effectiveSelection.length > 1) {
    ElMessage.warning({
      get message() {
        return t('selection.singleModeHint')
      },
      customClass: 'high-z-index-message'
    })
    // el-table 的 selection 数组按表格行顺序排列，而非用户点击顺序。
    // 以当前 v-model 中已选主机为基准，保留本次新加入的那一行，避免用户
    // 从靠后的主机切换到靠前主机时又被错误地保留为旧选择。
    const previousSelectedHost = props.modelValue?.[0]
    const latestRow =
      effectiveSelection.find(row => !isHostMatchRow(previousSelectedHost, row)) ||
      effectiveSelection[effectiveSelection.length - 1]
    effectiveSelection = latestRow ? [latestRow] : []

    isInternalUpdate = true
    tableRef.value?.clearSelection()
    if (latestRow) {
      tableRef.value?.toggleRowSelection(latestRow, true)
    }
    nextTick(() => {
      isInternalUpdate = false
    })
  }

  // 将选中的行转换为标准格式
  const selectedHosts = effectiveSelection.map(row => ({
    key: row.id,
    value: row.IP,
    assetType: props.ciType
  }))

  // 合并：保留不在当前页的已选项 + 当前页的选择
  const otherPageSelections = (props.modelValue || []).filter(
    item => !tableData.value.some(row => isHostMatchRow(item, row))
  )

  // 使用 Map 去重合并，彻底防止 Element Plus 的 reserve-selection 与手动跨页合并产生重复数据
  const mergedMap = new Map()
  otherPageSelections.forEach(item => {
    if (item && item.key) {
      mergedMap.set(item.key, item)
    }
  })
  selectedHosts.forEach(item => {
    if (item && item.key) {
      mergedMap.set(item.key, item)
    }
  })

  const mergedSelection = isSingleSelector.value
    ? selectedHosts.slice(0, 1)
    : Array.from(mergedMap.values())

  isInternalUpdate = true
  emit('update:modelValue', mergedSelection)
  nextTick(() => {
    isInternalUpdate = false
  })
}

function handleGroupFilter() {
  resetSelectAll()
  pagination.value.page = 1
  fetchData()
}

function handleTagFilter() {
  resetSelectAll()
  pagination.value.page = 1
  fetchData()
}

// 一键全选 / 一键取消 切换
async function handleToggleSelectAll() {
  const ciType = props.ciType
  if (!ciType || selectAllLoading.value || isSingleSelector.value) return

  // 取消全选
  if (allSelected.value) {
    allSelected.value = false
    isInternalUpdate = true
    emit('update:modelValue', [])
    if (tableRef.value) {
      tableRef.value.clearSelection()
    }
    nextTick(() => {
      isInternalUpdate = false
    })
    return
  }

  // 全选：请求全量数据并全部选中
  const requestId = ++latestSelectAllRequest
  const isCurrentRequest = () => requestId === latestSelectAllRequest && ciType === props.ciType
  selectAllLoading.value = true
  try {
    let tagsParam = '@@'
    if (tagFilter.value && tagFilter.value !== '@@') {
      tagsParam = JSON.stringify([{ key: tagFilter.value, value: tagFilter.value }])
    }

    const response = await jaoApi.queryAcmInstances({
      ciType,
      page: 1,
      pageSize: pagination.value.total || 10000,
      groups: groupFilter.value || '@@',
      tags: tagsParam,
      filter: searchQuery.value.trim()
    })
    if (!isCurrentRequest()) return

    const data = response?.data || response
    const records = Array.isArray(data?.records) ? data.records : Array.isArray(data) ? data : []

    if (!records.length) {
      ElMessage.info({
        get message() {
          return t('selection.noDevices')
        },
        customClass: 'high-z-index-message'
      })
      return
    }

    // 将所有记录转换为统一格式 { key, value, assetType }
    const allHosts = records.map((item, index) => ({
      key: item.id || item.ci_id || item.IP || item.ip || `row-${index}`,
      value: item.IP,
      assetType: ciType
    }))

    allSelected.value = true

    // 更新 modelValue
    isInternalUpdate = true
    emit('update:modelValue', allHosts)

    // 勾选当前页所有行
    await nextTick()
    if (isCurrentRequest() && tableRef.value) {
      tableRef.value.clearSelection()
      tableData.value.forEach(row => {
        tableRef.value.toggleRowSelection(row, true)
      })
    }

    await nextTick()
    isInternalUpdate = false
  } catch (error) {
    if (!isCurrentRequest()) return
    console.error('Failed to select all devices:', error)
    ElMessage.error(t('selection.selectAllFailed'))
  } finally {
    if (isCurrentRequest()) selectAllLoading.value = false
  }
}
</script>

<style scoped>
.instance-selector {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.instance-selector .table-wrapper {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.instance-selector.is-english :deep(th.el-table__cell .cell) {
  white-space: nowrap;
}

.instance-selector .filter-toolbar {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 12px;
  flex-wrap: nowrap;
  background-color: var(--el-fill-color-light);
  padding: 12px 16px;
  margin-bottom: 16px;
  border-radius: 6px;
  flex-shrink: 0;
}

.instance-selector .filter-toolbar .filter-label {
  font-weight: 600;
  color: var(--el-text-color-regular);
  white-space: nowrap;
}

.instance-selector .filter-toolbar :deep(.el-select) {
  width: 200px;
}

.instance-selector .filter-toolbar .select-all-btn {
  margin-left: auto;
}

.instance-selector .filter-toolbar .group-select-btn {
  min-width: 150px;
  justify-content: flex-start;
}

.group-tree-dropdown {
  max-height: 350px;
  overflow-y: auto;
}

.group-tree-dropdown .all-item {
  padding: 8px 12px;
  cursor: pointer;
  border-bottom: 1px solid var(--el-border-color-light);
  font-weight: 500;
}

.group-tree-dropdown .all-item:hover {
  background-color: var(--el-bg-color-page);
}

.group-tree-dropdown .tree-node-content {
  display: flex;
  align-items: center;
}

.group-tree-dropdown :deep(.el-tree-node__content) {
  height: 32px;
}

.group-tree-dropdown :deep(.el-tree-node__content:hover) {
  background-color: var(--el-bg-color-page);
}

.instance-selector .pagination-wrapper {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
  padding-top: 8px;
  border-top: 1px solid var(--el-border-color-lighter);
  flex-shrink: 0;
}

.instance-selector :deep(.el-pagination) {
  flex-wrap: wrap;
  justify-content: flex-end;
}

/* 确保表格checkbox可以正常点击 */
.instance-selector :deep(.el-table) {
  --el-table-border-color: var(--el-border-color-lighter);
}

.instance-selector :deep(.el-table .el-table__header-wrapper) {
  position: relative;
  z-index: 1;
}

.instance-selector :deep(.el-table .el-checkbox) {
  display: inline-flex;
  align-items: center;
}

.instance-selector :deep(.el-table .el-checkbox__input) {
  cursor: pointer;
}

.instance-selector :deep(.el-table .el-checkbox__inner) {
  width: 14px;
  height: 14px;
  cursor: pointer;
}

.instance-selector :deep(.el-table .cell) {
  padding: 0 8px;
}

.instance-selector :deep(.el-table td.el-table__cell .cell) {
  display: flex;
  align-items: center;
}
</style>

<style>
.el-message.high-z-index-message {
  z-index: 10000 !important;
}
</style>
