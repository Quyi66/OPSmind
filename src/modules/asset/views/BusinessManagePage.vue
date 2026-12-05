<template>
  <div class="ops-page-layout">
    <div class="main-content-layout">
      <div class="content-view-area">
        <!-- 筛选区 -->
        <div class="ops-filter-bar">
          <el-form :inline="true" size="small" @submit.prevent>
            <el-form-item :label="t('asset.businessConfigStatus')">
              <el-select
                v-model="filters.configured"
                style="width: 130px"
                @change="handleSearch"
              >
                <el-option :label="t('common.all')" value="all" />
                <el-option :label="t('asset.businessConfigured')" value="configured" />
                <el-option :label="t('asset.businessUnconfigured')" value="unconfigured" />
              </el-select>
            </el-form-item>
            <el-form-item :label="t('asset.keyword')">
              <el-input
                v-model="filters.keyword"
                :placeholder="t('asset.businessSearchPlaceholder')"
                style="width: 240px"
                clearable
                @keyup.enter="handleSearch"
                @clear="handleSearch"
              />
            </el-form-item>
            <el-form-item class="filter-actions">
              <el-button type="primary" @click="handleSearch">
                <el-icon><Search /></el-icon>
                {{ t('common.search') }}
              </el-button>
              <el-button @click="handleReset">
                <el-icon><RefreshRight /></el-icon>
                {{ t('common.reset') }}
              </el-button>
            </el-form-item>
          </el-form>
        </div>

        <!-- 操作栏 -->
        <div class="ops-action-bar">
          <el-button
            v-if="canWrite"
            type="primary"
            size="small"
            @click="handleCreate"
          >
            <i class="fa fa-plus" style="margin-right: 4px"></i>
            {{ t('asset.businessNew') }}
          </el-button>
          <span class="action-hint">
            {{ t('asset.businessPageHint') }}
          </span>
          <span style="flex: 1"></span>
          <el-button
            class="toolbar-icon-btn"
            circle
            size="small"
            :loading="loading"
            :title="t('common.refresh')"
            @click="loadBusinesses"
          >
            <el-icon v-show="!loading"><Refresh /></el-icon>
          </el-button>
        </div>

        <!-- 表格区域 -->
        <div class="ops-table-wrapper card-table">
          <el-table
            v-loading="loading"
            :data="pagedBusinesses"
            height="100%"
            row-key="business"
            row-class-name="modern-table-row"
          >
            <el-table-column prop="business" :label="t('asset.businessName')" min-width="210">
              <template #default="{ row }">
                <div class="business-name-cell">
                  <div class="business-title-row">
                    <span class="business-title">{{ row.business }}</span>
                    <el-tag
                      size="small"
                      :type="row.configured ? 'success' : 'warning'"
                      effect="light"
                    >
                      {{ row.configured ? t('asset.businessConfigured') : t('asset.businessUnconfigured') }}
                    </el-tag>
                  </div>
                  <div class="business-tag-sub">
                    <i class="fa fa-tag" style="margin-right: 4px"></i>
                    {{ row.tagName }}
                  </div>
                </div>
              </template>
            </el-table-column>

            <el-table-column
              prop="assetCount"
              :label="t('asset.businessAssetCount')"
              width="110"
              align="left"
            >
              <template #default="{ row }">
                <el-tag size="small" type="info" round class="count-tag-badge">
                  {{ t('asset.hostCount', { count: row.assetCount ?? 0 }) }}
                </el-tag>
              </template>
            </el-table-column>

            <el-table-column :label="t('asset.businessProbeConfig')" min-width="250" show-overflow-tooltip>
              <template #default="{ row }">
                <span :class="row.probe ? 'config-summary' : 'config-muted'">
                  {{ formatProbeSummary(row.probe) }}
                </span>
              </template>
            </el-table-column>

            <el-table-column :label="t('asset.businessRestartConfig')" min-width="220" show-overflow-tooltip>
              <template #default="{ row }">
                <span :class="row.restart?.type && row.restart.type !== 'none' ? 'config-summary' : 'config-muted'">
                  {{ formatRestartSummary(row.restart) }}
                </span>
              </template>
            </el-table-column>

            <el-table-column :label="t('asset.lastModified')" width="190">
              <template #default="{ row }">
                <div v-if="row.updatedAt || row.updatedBy" class="updated-cell">
                  <div class="updated-time">{{ row.updatedAt || '-' }}</div>
                  <div v-if="row.updatedBy" class="updated-user">{{ row.updatedBy }}</div>
                </div>
                <span v-else class="config-muted">-</span>
              </template>
            </el-table-column>

            <el-table-column :label="t('common.actions')" width="140" fixed="right">
              <template #default="{ row }">
                <div class="action-cell">
                  <el-button
                    v-if="canWrite"
                    text
                    type="primary"
                    size="small"
                    @click="handleEdit(row)"
                  >
                    {{ row.configured ? t('common.edit') : t('asset.businessConfigure') }}
                  </el-button>
                  <el-button
                    v-else
                    text
                    type="primary"
                    size="small"
                    @click="handleView(row)"
                  >
                    {{ t('common.view') }}
                  </el-button>
                  <el-button
                    v-if="canWrite"
                    text
                    type="danger"
                    size="small"
                    @click="handleDelete(row)"
                  >
                    {{ t('common.delete') }}
                  </el-button>
                </div>
              </template>
            </el-table-column>
          </el-table>
        </div>

        <!-- 分页 -->
        <div class="ops-pagination-wrapper">
          <el-pagination
            v-model:current-page="pagination.page"
            v-model:page-size="pagination.size"
            :page-sizes="[10, 20, 50, 100]"
            :total="filteredBusinesses.length"
            layout="total, sizes, prev, pager, next, jumper"
            background
            @size-change="handlePageSizeChange"
          />
        </div>
      </div>
    </div>

    <BusinessEditDialog
      v-model="editDialogVisible"
      :business-data="currentBusiness"
      :readonly="dialogReadonly"
      :tag-prefix="resolvedTagPrefix"
      @saved="loadBusinesses"
    />
  </div>
</template>

<script setup>
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Refresh, RefreshRight, Search } from '@element-plus/icons-vue'
import { t } from '@/core/i18n'
import { businessApi } from '../api'
import BusinessEditDialog from '../components/business/BusinessEditDialog.vue'
import {
  canWriteBusiness,
  extractBusinessErrorMessage,
  formatProbeSummary,
  formatRestartSummary
} from '../utils/businessRules'

const loading = ref(false)
const allBusinesses = ref([])
const filters = ref({
  configured: 'all',
  keyword: ''
})
const pagination = ref({
  page: 1,
  size: 20
})

const editDialogVisible = ref(false)
const currentBusiness = ref(null)
const dialogReadonly = ref(false)
const configuredTagPrefix = ref('')
const listedTagPrefix = ref('')
let requestId = 0

const canWrite = computed(() => canWriteBusiness())
const resolvedTagPrefix = computed(() => configuredTagPrefix.value || listedTagPrefix.value)

const getListedTagPrefix = list => {
  const sample = list.find(
    ({ tagName, business }) =>
      tagName && business && tagName.toLowerCase().endsWith(business.toLowerCase())
  )
  return sample ? sample.tagName.slice(0, sample.tagName.length - sample.business.length) : ''
}

const loadTagPrefix = async activeRequest => {
  const prefix = await businessApi.getRollingTagPrefix()
  if (activeRequest === requestId) configuredTagPrefix.value = prefix
}

const filteredBusinesses = computed(() => {
  const kw = filters.value.keyword.trim().toLowerCase()
  const status = filters.value.configured

  return allBusinesses.value.filter(item => {
    if (status === 'configured' && !item.configured) return false
    if (status === 'unconfigured' && item.configured) return false
    if (!kw) return true
    return [
      item.business,
      item.tagName,
      item.probe?.type,
      item.probe?.path,
      item.restart?.type,
      item.restart?.service,
      item.updatedBy
    ]
      .filter(Boolean)
      .some(val => String(val).toLowerCase().includes(kw))
  })
})

const pagedBusinesses = computed(() => {
  const start = (pagination.value.page - 1) * pagination.value.size
  return filteredBusinesses.value.slice(start, start + pagination.value.size)
})

const loadBusinesses = async () => {
  const currentReqId = ++requestId
  loading.value = true
  configuredTagPrefix.value = ''
  listedTagPrefix.value = ''
  loadTagPrefix(currentReqId)
  try {
    const list = await businessApi.listBusinesses()
    if (currentReqId !== requestId) return
    allBusinesses.value = Array.isArray(list) ? list : []
    listedTagPrefix.value = getListedTagPrefix(allBusinesses.value)
    const maxPage = Math.max(1, Math.ceil(filteredBusinesses.value.length / pagination.value.size))
    if (pagination.value.page > maxPage) {
      pagination.value.page = maxPage
    }
  } catch (error) {
    if (currentReqId !== requestId) return
    console.error('加载业务列表失败:', error)
    ElMessage.error(extractBusinessErrorMessage(error, t('asset.businessLoadFailed')))
  } finally {
    if (currentReqId === requestId) loading.value = false
  }
}

const handleSearch = () => {
  pagination.value.page = 1
}

const handleReset = () => {
  filters.value = { configured: 'all', keyword: '' }
  pagination.value.page = 1
}

const handlePageSizeChange = () => {
  pagination.value.page = 1
}

const handleCreate = () => {
  currentBusiness.value = null
  dialogReadonly.value = false
  editDialogVisible.value = true
}

const handleEdit = row => {
  currentBusiness.value = row
  dialogReadonly.value = false
  editDialogVisible.value = true
}

const handleView = row => {
  currentBusiness.value = row
  dialogReadonly.value = true
  editDialogVisible.value = true
}

const handleDelete = row => {
  const tagName = resolvedTagPrefix.value ? `${resolvedTagPrefix.value}${row.business}` : '-'
  ElMessageBox.confirm(
    t('asset.businessDeleteConfirmMessage', {
      business: row.business,
      count: row.assetCount ?? 0,
      tagName: row.tagName || tagName
    }),
    t('asset.deleteConfirm'),
    {
      closeOnClickModal: false,
      closeOnPressEscape: false,
      type: 'warning',
      confirmButtonText: t('common.delete'),
      cancelButtonText: t('common.cancel')
    }
  )
    .then(async () => {
      try {
        const res = await businessApi.deleteBusiness(row.business)
        const detached = Number(res?.detachedAssets ?? 0)
        ElMessage.success(
          detached > 0
            ? t('asset.businessDeletedWithDetached', { business: row.business, count: detached })
            : t('asset.deleted')
        )
        loadBusinesses()
      } catch (error) {
        console.error('删除业务失败:', error)
        ElMessage.error(extractBusinessErrorMessage(error, t('asset.deleteFailed')))
      }
    })
    .catch(() => {})
}

let wasDeactivated = false

onMounted(() => {
  loadBusinesses()
})

onDeactivated(() => {
  wasDeactivated = true
})

onActivated(() => {
  if (!wasDeactivated) return
  wasDeactivated = false
  loadBusinesses()
})

onBeforeUnmount(() => {
  requestId += 1
})
</script>

<style scoped lang="scss">
.main-content-layout {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  height: 100%;
}

.action-hint {
  margin-left: 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.business-name-cell {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.business-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.business-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.business-tag-sub {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.config-summary {
  font-size: 13px;
  color: var(--el-text-color-regular);
}

.config-muted {
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}

.updated-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.updated-time {
  font-size: 12px;
  color: var(--el-text-color-regular);
}

.updated-user {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.count-tag-badge {
  font-weight: 500;
}
</style>
