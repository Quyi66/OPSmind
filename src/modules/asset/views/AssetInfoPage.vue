<template>
  <div class="ops-page-layout" :class="{ 'is-english': currentLocale === 'en-US' }">
    <!-- 资产类型标签页 (使用 el-tabs 提升视觉与易用性) -->
    <div class="type-tabs-wrapper">
      <el-tabs v-model="currentType" class="modern-tabs" @tab-change="handleTypeChange">
        <el-tab-pane
          v-for="item in assetTypes"
          :key="item.code"
          :label="item.title"
          :name="item.code"
        />
      </el-tabs>
    </div>

    <!-- 主体区域：顶部筛选与列表内容 -->
    <div class="main-body-layout">
      <div class="content-view-area" style="padding: 16px 10px">
        <!-- 筛选区域 -->
        <div class="ops-filter-bar">
          <el-form :inline="true" size="small" @submit.prevent="handleSearch">
            <el-form-item :label="t('asset.onlineStatus')">
              <el-select v-model="filters.status" :style="{ width: currentLocale === 'en-US' ? '150px' : '85px' }" @change="handleSearch">
                <el-option :label="t('common.all')" value="all" />
                <el-option :label="t('asset.online')" value="1" />
                <el-option :label="t('asset.takeOffline')" value="0" />
              </el-select>
            </el-form-item>
            <el-form-item :label="t('asset.group')">
              <el-tree-select
                v-model="selectedGroups"
                :data="groupTreeData"
                :props="treeProps"
                node-key="path"
                :default-expanded-keys="['/']"
                :placeholder="t('asset.allGroups')"
                multiple
                show-checkbox
                check-strictly
                collapse-tags
                collapse-tags-tooltip
                clearable
                filterable
                style="width: 160px"
                @change="handleGroupChange"
              />
            </el-form-item>

            <!-- [Agent 功能暂停]
            <el-form-item label="连接方式">
              <el-select v-model="filters.connectionType" style="width: 105px" @change="handleSearch">
                <el-option label="全部" value="all" />
                <el-option label="Agent" value="koreops_agent" />
                <el-option label="SSH" value="ssh" />
              </el-select>
            </el-form-item>

            <el-form-item label="Agent 状态">
              <el-select v-model="filters.agentStatus" style="width: 105px" @change="handleSearch">
                <el-option label="全部" value="all" />
                <el-option label="在线" value="online" />
                <el-option label="离线" value="offline" />
                <el-option label="未知" value="unknown" />
              </el-select>
            </el-form-item>
            -->

            <el-form-item :label="t('asset.tag')">
              <el-select
                v-model="selectedTags"
                :placeholder="t('asset.allTags')"
                multiple
                collapse-tags
                collapse-tags-tooltip
                clearable
                filterable
                style="width: 140px"
                @change="handleTagChange"
              >
                <el-option v-for="item in tagOptions" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>

            <el-form-item :label="t('asset.lastConnectivity')">
              <el-select v-model="filters.connLatestStatus" :style="{ width: currentLocale === 'en-US' ? '180px' : '95px' }" @change="handleSearch">
                <el-option :label="t('asset.allOptions')" value="all" />
                <el-option :label="t('asset.connectivitySuccess')" value="1" />
                <el-option :label="t('asset.connectivityFailure')" value="0" />
                <el-option :label="t('asset.notTested')" value="null" />
              </el-select>
            </el-form-item>

            <!-- <el-form-item label="系统版本">
              <el-select
                v-model="filters.osVersion"
                placeholder="所有"
                multiple
                collapse-tags
                collapse-tags-tooltip
                clearable
                style="width: 120px" @change="handleSearch">
                <el-option
                  v-for="item in osVersionOptions"
                  :key="item.value"
                  :label="item.value"
                  :value="item.value"
                />
              </el-select>
            </el-form-item> -->

            <el-form-item :label="t('asset.keyword')">
              <el-input
                v-model="searchText"
                :placeholder="t('asset.keywordDevice')"
                clearable
                :style="{ width: currentLocale === 'en-US' ? '280px' : '160px' }"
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

        <!-- 操作按钮区域 -->
        <div class="ops-action-bar">
          <div class="action-left">
            <el-button type="primary" size="small" @click="handleAutoEntry">
              <i class="fa fa-plus" style="margin-right: 4px"></i>
              {{ t('asset.autoEntryDevices') }}
            </el-button>
            <!-- [Agent 功能暂停]
            <el-button type="success" size="small" @click="agentEnrollmentVisible = true">
              <i class="fa fa-plug" style="margin-right: 4px"></i>
              Agent 接入
            </el-button>
            -->
            <el-button size="small" @click="importDialogVisible = true">
              <i class="fa fa-file-import" style="margin-right: 4px"></i>
              {{ t('asset.importDevices') }}
            </el-button>
            <el-button
              size="small"
              :loading="exporting"
              :disabled="!currentType"
              @click="handleExportAll"
            >
              <i class="fa fa-file-export" style="margin-right: 4px"></i>
              导出设备
            </el-button>
            <el-button
              type="danger"
              plain
              size="small"
              @click="deleteImportDialogVisible = true"
            >
              <i class="fa fa-trash-alt" style="margin-right: 4px"></i>
              {{ t('asset.deleteDevicesByFile') }}
            </el-button>
          </div>
          <span style="flex: 1"></span>
          <el-button
            class="toolbar-icon-btn"
            circle
            size="small"
            :loading="loading"
            @click="handleRefresh"
            :title="t('common.refresh')"
          >
            <el-icon v-show="!loading"><Refresh /></el-icon>
          </el-button>
        </div>

        <!-- 选择引导 / 批量操作栏 -->
        <transition name="slide-fade" mode="out-in">
          <div v-if="hasSelection" key="selection-actions" class="selection-action-bar-top">
            <div class="selection-action-bar-top__summary">
              <el-tooltip :content="t('asset.clearSelection')" placement="top" :show-after="300">
                <button
                  type="button"
                  class="selection-summary-icon"
                  :aria-label="t('asset.clearSelection')"
                  @click="resetSelectionState"
                >
                  <i class="fa fa-check selection-icon-checked"></i>
                  <i class="fa fa-times selection-icon-clear"></i>
                </button>
              </el-tooltip>
              <span>
                {{ t('asset.selectedDeviceCount', { count: selectedCount }) }}
                <span v-if="allSelected" class="selection-scope">{{ t('asset.allResultsScope') }}</span>
                <span v-else class="selection-scope">{{ t('asset.retainedScope') }}</span>
              </span>
            </div>
            <div class="selection-action-bar-top__actions">
              <el-button size="small" :disabled="selectionBusy" @click="handleReviewSelection">
                {{ t('asset.reviewSelection') }}
              </el-button>
              <el-button size="small" :disabled="selectionBusy" @click="handleAddTag">
                <i class="fa fa-tag" style="margin-right: 4px"></i>
                {{ t('asset.addTag') }}
              </el-button>
              <el-button
                v-if="canManageAssetBusiness"
                size="small"
                :disabled="selectionBusy"
                :loading="selectAllLoading"
                @click="handleAssignBusiness"
              >
                <i class="fa fa-briefcase" style="margin-right: 4px"></i>
                {{ t('asset.assignBusiness') }}
              </el-button>
              <el-button
                size="small"
                :disabled="selectionBusy"
                :loading="selectAllLoading"
                @click="handleAddGroup"
              >
                <i class="fa fa-folder" style="margin-right: 4px"></i>
                {{ t('asset.addGroup') }}
              </el-button>
              <el-button
                size="small"
                :disabled="selectionBusy || exporting"
                :loading="exporting"
                @click="handleExportSelected"
              >
                <i class="fa fa-file-export" style="margin-right: 4px"></i>
                导出所选设备
              </el-button>
              <el-dropdown
                trigger="click"
                :disabled="selectionBusy"
                @command="handleBatchActionCommand"
              >
                <el-button size="small" :disabled="selectionBusy">
                  {{ t('asset.moreActions') }}
                  <el-icon class="dropdown-arrow"><ArrowDown /></el-icon>
                </el-button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="edit" :icon="Edit">{{ t('asset.batchEdit') }}</el-dropdown-item>
                    <el-dropdown-item command="online" :icon="Top">{{ t('asset.bringOnline') }}</el-dropdown-item>
                    <el-dropdown-item command="offline" :icon="Bottom">{{ t('asset.takeOffline') }}</el-dropdown-item>
                    <el-dropdown-item
                      command="delete"
                      :icon="Delete"
                      divided
                      class="batch-delete-menu-item"
                    >
                      {{ t('asset.deleteSelectedDevices') }}
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
              <el-button text size="small" @click="resetSelectionState">
                {{ t('asset.clearSelection') }}
              </el-button>
            </div>
          </div>
          <div v-else key="selection-hint" class="selection-hint-bar">
            <div class="selection-hint-bar__content">
              <span class="selection-hint-icon">
                <i class="fa fa-mouse-pointer"></i>
              </span>
              <div>
                <div class="selection-hint-title">{{ t('asset.selectionHint') }}</div>
                <div class="selection-hint-description">
                  {{ t('asset.batchActionsHint') }}
                </div>
              </div>
            </div>
            <el-button
              size="small"
              :disabled="total === 0 || loading"
              :loading="selectAllLoading"
              @click="handleToggleSelectAll"
            >
              <i class="fa fa-check-double" style="margin-right: 4px"></i>
              {{ total > 0 ? t('asset.selectAllCount', { count: total }) : t('asset.selectAll') }}
            </el-button>
          </div>
        </transition>

        <!-- 数据表格 -->
        <div class="ops-table-wrapper card-table">
          <el-table
            ref="tableRef"
            v-loading="loading"
            :data="tableData"
            height="100%"
            @select="handleTableSelect"
            @select-all="handleTableSelect"
            row-class-name="modern-table-row"
          >
            <el-table-column
              type="selection"
              width="40"
              fixed="left"
              :selectable="isRowSelectable"
            />

            <!-- 1. 设备标识复合列 -->
            <el-table-column :label="t('asset.deviceIdentity')" min-width="220" fixed="left">
              <template #default="{ row }">
                <div class="composite-identity-cell">
                  <el-tag
                    :type="row.status === 1 ? 'success' : 'info'"
                    size="small"
                    round
                    class="status-pill-tag"
                  >
                    <span
                      class="status-dot-pulse"
                      :class="{ 'is-online': row.status === 1 }"
                    ></span>
                    {{ row.status === 1 ? t('asset.online') : t('asset.offlineDetail') }}
                  </el-tag>
                  <div class="identity-text">
                    <el-link
                      type="primary"
                      underline="never"
                      class="hostname-link"
                      @click="handleView(row)"
                    >
                      {{ row.IP || t('asset.ipNotCollected') }}
                    </el-link>
                    <span class="ip-subtext">{{ getRowHostname(row) || '-' }}</span>
                  </div>
                </div>
              </template>
            </el-table-column>

            <!-- [Agent 功能暂停]
            <el-table-column label="接入通道" min-width="130">
              <template #default="{ row }">
                <el-tag
                  size="small"
                  :type="_getConnectionTypeTag(row)"
                >
                  {{ _getConnectionTypeLabel(row) }}
                </el-tag>
                <div v-if="row.clientId || row.client_id" class="text-xs text-muted font-mono" :title="row.clientId || row.client_id">
                  {{ (row.clientId || row.client_id).length > 10 ? (row.clientId || row.client_id).slice(0, 10) + '...' : (row.clientId || row.client_id) }}
                </div>
              </template>
            </el-table-column>

            <el-table-column label="Agent 状态与能力" min-width="160">
              <template #default="{ row }">
                <template v-if="['koreops_agent', 'agent', 'oplus_agent'].includes(row.connectionType || row.connection_type)">
                  <el-tag
                    size="small"
                    :type="_getAgentStatusTag(row)"
                  >
                    {{ _getAgentStatusLabel(row) }}
                  </el-tag>
                  <span v-if="row.agentVersion" class="text-xs text-muted ms-1">v{{ row.agentVersion }}</span>
                  <div v-if="row.capabilities" class="text-xs text-secondary mt-1">
                    {{ Array.isArray(row.capabilities) ? row.capabilities.join(',') : row.capabilities }}
                  </div>
                  <div v-if="row.lastSeenAt" class="text-xs text-muted mt-1">
                    最后在线：{{ formatDateTime(row.lastSeenAt) }}
                  </div>
                </template>
                <span v-else class="text-muted">-</span>
              </template>
            </el-table-column>
            -->

            <!-- 4. 重启建议 -->
            <el-table-column :label="t('asset.rebootAdvice')" :width="currentLocale === 'en-US' ? 188 : 110" align="left">
              <template #default="{ row }">
                <el-tag
                  v-if="row.needReboot == 1"
                  type="danger"
                  size="small"
                  effect="light"
                  class="reboot-tag"
                >
                  <i class="fa fa-exclamation-triangle" style="margin-right: 2px"></i>
                  {{ t('asset.rebootPending') }}
                </el-tag>
                <el-tag
                  v-else-if="row.needReboot == 0"
                  type="info"
                  size="small"
                  effect="plain"
                  class="reboot-tag-none"
                >
                  {{ t('asset.noRebootNeeded') }}
                </el-tag>
                <span v-else class="placeholder-dash">-</span>
              </template>
            </el-table-column>

            <!-- 系统环境 -->
            <el-table-column :label="t('asset.systemEnvironment')" :min-width="currentLocale === 'en-US' ? 240 : 160" show-overflow-tooltip>
              <template #default="{ row }">
                <div class="os-env-cell">
                  <i :class="[getOsIcon(row.os_distro), 'os-brand-icon']"></i>
                  <div class="os-text-wrapper">
                    <span class="os-distro-name">{{ row.os_distro || '-' }}</span>
                    <span class="os-version-sub">{{ row.os_version || '-' }}</span>
                  </div>
                </div>
              </template>
            </el-table-column>

            <!-- 连通巡检 -->
            <el-table-column :label="t('asset.connectivityInspection')" min-width="190" align="left">
              <template #default="{ row }">
                <div class="health-cell">
                  <el-tooltip :content="t('asset.diagnoseConnectivity')" placement="top" :enterable="false">
                    <el-tag
                      :type="
                        row.CONN_LATEST_STATUS === '1'
                          ? 'success'
                          : row.CONN_LATEST_STATUS === '0'
                            ? 'danger'
                            : 'warning'
                      "
                      size="small"
                      effect="light"
                      class="health-status-tag clickable-tag"
                      :class="{ 'is-loading': checkingConnIds.includes(row.id) }"
                      @click.stop="!checkingConnIds.includes(row.id) && handleCheckSingleConn(row)"
                    >
                      <i v-if="checkingConnIds.includes(row.id)" class="fa fa-spinner fa-spin"></i>
                      <i
                        v-else
                        :class="
                          row.CONN_LATEST_STATUS === '1'
                            ? 'fa fa-check-circle'
                            : row.CONN_LATEST_STATUS === '0'
                              ? 'fa fa-times-circle'
                              : 'fa fa-question-circle'
                        "
                      ></i>
                      <span style="margin-left: 4px">
                        {{
                          checkingConnIds.includes(row.id)
                            ? t('asset.diagnosing')
                            : row.CONN_LATEST_STATUS === '1'
                              ? t('asset.normal')
                              : row.CONN_LATEST_STATUS === '0'
                                ? t('asset.disconnected')
                                : t('common.unknown')
                        }}
                      </span>
                    </el-tag>
                  </el-tooltip>

                  <div class="conn-rate-progress">
                    <el-progress
                      :percentage="getProgressRate(row.CONN_RATE)"
                      :status="
                        getProgressRate(row.CONN_RATE) >= 80
                          ? 'success'
                          : getProgressRate(row.CONN_RATE) >= 50
                            ? 'warning'
                            : 'exception'
                      "
                      :stroke-width="5"
                      :show-text="false"
                      style="width: 80px"
                    />
                  </div>
                </div>
              </template>
            </el-table-column>

            <!-- 责任人 -->
            <el-table-column :label="t('asset.responsiblePerson')" width="120" show-overflow-tooltip>
              <template #default="{ row }">
                <div v-if="row.负责人" class="owner-cell">
                  <el-avatar
                    :size="22"
                    :style="{ backgroundColor: getAvatarColor(row.负责人) }"
                    class="owner-avatar"
                  >
                    {{ getInitials(row.负责人) }}
                  </el-avatar>
                  <span class="owner-name">{{ row.负责人 }}</span>
                </div>
                <span v-else class="placeholder-dash">-</span>
              </template>
            </el-table-column>

            <!-- 最后同步 -->
            <el-table-column :label="t('asset.lastSyncShort')" width="180">
              <template #default="{ row }">
                <span>{{ formatDateTime(row.updated_at) }}</span>
              </template>
            </el-table-column>

            <!-- 8. 操作 -->
            <el-table-column :label="t('common.actions')" width="120" fixed="right">
              <template #default="{ row }">
                <el-button text type="primary" size="small" @click="handleEditRow(row)">
                  {{ t('common.edit') }}
                </el-button>
                <el-button text type="primary" size="small" @click="handleHistory(row)">
                  {{ t('asset.history') }}
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>

        <!-- 分页 -->
        <div class="ops-pagination-wrapper">
          <el-pagination
            v-model:current-page="currentPage"
            v-model:page-size="pageSize"
            :page-sizes="[10, 50, 100]"
            :total="total"
            layout="total, sizes, prev, pager, next, jumper"
            background
            @size-change="handlePageSizeChange"
            @current-change="handlePageChange"
          />
        </div>
      </div>
    </div>

    <el-drawer
      v-model="selectionReviewVisible"
      :title="t('asset.selectedDevices')"
      size="520px"
      :close-on-click-modal="true"
    >
      <div v-loading="selectionReviewLoading">
        <el-alert
          v-if="selectionReviewError"
          :title="selectionReviewError"
          type="error"
          :closable="false"
        >
          <el-button link type="primary" @click="handleReviewSelection">{{ t('common.retry') }}</el-button>
        </el-alert>
        <template v-else>
          <p>{{ t('asset.selectedDeviceCount', { count: selectedCount }) }}</p>
          <el-table :data="selectionReviewPage" row-key="id">
            <el-table-column :label="t('asset.device')" min-width="180">
              <template #default="{ row }">
                <div>{{ getAssetDisplayName(row) }}</div>
                <span class="selection-scope">{{ row.IP || t('asset.ipNotCollected') }}</span>
              </template>
            </el-table-column>
            <el-table-column :label="t('common.actions')" width="120">
              <template #default="{ row }">
                <el-button link type="primary" @click="removeSelectedAsset(row)">{{ t('common.remove') }}</el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-pagination
            v-model:current-page="selectionReviewPageNumber"
            :page-size="10"
            :total="selectionReviewRows.length"
            layout="total, prev, pager, next"
          />
        </template>
      </div>
    </el-drawer>

    <!-- 所有弹窗和抽屉组件 -->
    <AssetDetailDialog
      v-model="detailDialogVisible"
      :asset-id="currentAssetId"
      @view-history="historyDialogVisible = true"
    />

    <AssetEditDialog
      v-model="editDialogVisible"
      :asset-id="currentAssetId"
      @saved="handleEditSaved"
    />

    <AssetHistoryDialog
      v-model="historyDialogVisible"
      :asset-id="currentAssetId"
      :asset-ip="currentAssetIp"
    />

    <AutoEntryDialog
      v-model="autoEntryDialogVisible"
      :asset-type="currentType"
      @saved="handleAutoEntrySaved"
    />

    <ImportAssetDialog
      v-model="importDialogVisible"
      :tenant-id="currentTenantId"
      @saved="handleAssetDataSaved"
    />


    <DeleteAssetImportDialog v-model="deleteImportDialogVisible" @saved="handleAssetDataSaved" />

    <BatchEditDialog
      v-model="batchEditDialogVisible"
      :ci-ids="selectedRows.map(row => row.id)"
      :asset-type="currentType"
      @saved="handleBatchEditSaved"
    />

    <AddTagDialog
      v-model="addTagDialogVisible"
      :ci-ids="selectedRows.map(row => row.id)"
      :asset-type="currentType"
      @saved="handleAddTagSaved"
    />

    <AssignBusinessDialog
      v-model="assignBusinessDialogVisible"
      :ci-ids="businessTargetIds"
      @saved="handleAssignBusinessSaved"
    />

    <AddGroupDialog
      v-model="addGroupDialogVisible"
      :ci-ids="groupTargetIds"
      :asset-type="groupTargetType"
      @saved="handleAddGroupSaved"
    />

    <!-- [Agent 功能暂停]
    <AgentEnrollmentDialog v-model="agentEnrollmentVisible" @success="handleAgentEnrollmentSuccess" />
    -->

  </div>
</template>

<script setup>
import { t, currentLocale } from '@/core/i18n'
import { message, messageRef } from '@/core/i18n/feedback'

import { ref, computed, nextTick, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
// [Agent 功能暂停] import AgentEnrollmentDialog from '../components/asset-info/AgentEnrollmentDialog.vue'
import {
  Edit,
  Delete,
  Top,
  Bottom,
  Refresh,
  Search,
  RefreshRight,
  ArrowDown,
  Clock as _Clock
} from '@element-plus/icons-vue'
import { assetApi, dataManageApi } from '../api'
import { apiService } from '@/core/api'
import { pollJobStatus } from '@/composables/useJobPolling'
import AssetDetailDialog from '../components/asset-info/AssetDetailDialog.vue'
import AssetEditDialog from '../components/asset-info/AssetEditDialog.vue'
import AssetHistoryDialog from '../components/asset-info/AssetHistoryDialog.vue'
import AutoEntryDialog from '../components/asset-info/AutoEntryDialog.vue'
import ImportAssetDialog from '../components/asset-info/ImportAssetDialog.vue'
import DeleteAssetImportDialog from '../components/asset-info/DeleteAssetImportDialog.vue'
import BatchEditDialog from '../components/asset-info/BatchEditDialog.vue'
import AddTagDialog from '../components/asset-info/AddTagDialog.vue'
import AddGroupDialog from '../components/asset-info/AddGroupDialog.vue'
import AssignBusinessDialog from '../components/asset-info/AssignBusinessDialog.vue'
import { canWriteBusiness } from '../utils/businessRules'
import { formatDateTime } from '../utils/helpers'
import { getAssetDisplayName } from '@/utils/workspacePresentation'

// 路由
const route = useRoute()

// 设备详情弹窗
const detailDialogVisible = ref(false)
const editDialogVisible = ref(false)
const historyDialogVisible = ref(false)
const autoEntryDialogVisible = ref(false)
const importDialogVisible = ref(false)
const deleteImportDialogVisible = ref(false)
const batchEditDialogVisible = ref(false)
const addTagDialogVisible = ref(false)
const addGroupDialogVisible = ref(false)
const assignBusinessDialogVisible = ref(false)
const businessTargetIds = ref([])
const canManageAssetBusiness = computed(() => canWriteBusiness())
const groupTargetIds = ref([])
const groupTargetType = ref('')
const currentAssetId = ref('')
const currentAssetIp = ref('')
const currentTenantId = ref('')

// [Agent 功能暂停] const agentEnrollmentVisible = ref(false)

// 设备类型列表
const assetTypes = ref([])
const currentType = ref('')

// 主机选择器数据
const groupTreeData = ref([])
const tagList = ref([])
const selectedGroups = ref([])
const selectedTags = ref([])

// 标签展示完整列表，不按标签名称区分业务类型
const tagOptions = computed(() => {
  const names = (tagList.value || [])
    .map(item => (typeof item === 'string' ? item : item?.name))
    .filter(Boolean)
  return [...new Set(names)]
})

// 树形组件配置
const treeProps = {
  label: data => data.path === '/' ? t('asset.rootGroup') : data.name,
  children: 'children'
}

// 将路径数组转换为树形结构
const buildGroupTreeFromPaths = paths => {
  if (!paths || paths.length === 0) return []

  const root = { path: '/', name: '根分组', children: [] }
  const nodeMap = new Map()
  nodeMap.set('/', root)

  const sortedPaths = [...paths].filter(p => p && p !== '/').sort((a, b) => a.length - b.length)

  sortedPaths.forEach(path => {
    const segments = path.split('/').filter(s => s)
    let currentPath = ''
    let parent = root

    segments.forEach(segment => {
      currentPath = `${currentPath}/${segment}`
      if (!nodeMap.has(currentPath)) {
        const node = {
          path: currentPath,
          name: segment,
          children: []
        }
        nodeMap.set(currentPath, node)
        parent.children.push(node)
      }
      parent = nodeMap.get(currentPath)
    })
  })

  return [root]
}

function createDefaultFilters() {
  return {
    hostKeys: '@@',
    status: 'all',
    connectionType: 'all',
    agentStatus: 'all',
    connLatestStatus: 'all',
    osVersion: []
  }
}

// 筛选条件
const filters = ref(createDefaultFilters())

// 系统版本选项
const osVersionOptions = ref([])

// 搜索
const searchText = ref('')

// 表格数据
const tableRef = ref()
const tableData = ref([])
const loading = ref(false)
const selectedRows = ref([])
const allSelected = ref(false)
const excludedRowIds = ref([])
const selectAllLoading = ref(false)
const selectionBusy = computed(() => loading.value || selectAllLoading.value)
const selectionReviewVisible = ref(false)
const selectionReviewLoading = ref(false)
const selectionReviewError = messageRef('')
const selectionReviewResolvedRows = ref([])
const selectionReviewPageNumber = ref(1)
let selectionRevision = 0
let assetListRequestId = 0
let selectionReviewRequestId = 0
let activeListQuery = null

// 分页
const pageSize = ref(10)
const currentPage = ref(1)
const total = ref(0)
const checkingConnIds = ref([])

// 计算属性
const selectedCount = computed(() => {
  if (!allSelected.value) {
    return selectedRows.value.length
  }

  return Math.max(total.value - excludedRowIds.value.length, 0)
})
const hasSelection = computed(() => selectedCount.value > 0)

const selectionReviewRows = computed(() => {
  if (!allSelected.value) return selectedRows.value
  const excludedIds = new Set(excludedRowIds.value)
  return selectionReviewResolvedRows.value.filter(row => !excludedIds.has(getAssetRowId(row)))
})
const selectionReviewPage = computed(() => {
  const start = (selectionReviewPageNumber.value - 1) * 10
  return selectionReviewRows.value.slice(start, start + 10)
})

const isRowSelectable = row => !selectionBusy.value && Boolean(getAssetRowId(row))

const getRowHostname = row => {
  const text = String(row?.hostname ?? row?.HOSTNAME ?? '').trim()
  return text && !/^(n\/a|null|undefined|unknown|-)$/i.test(text) ? text : ''
}

const getAssetRowId = row => row?.id || row?.host_id || row?.hostId || null

const isAgentConnection = connectionType => ['koreops_agent', 'agent', 'oplus_agent'].includes(connectionType)

const getConnectionType = record => {
  const connectionType = record.connectionType || record.connection_type
  if (isAgentConnection(connectionType)) return 'koreops_agent'
  if (connectionType === 'ssh') return 'ssh'
  return 'unknown'
}

const _getConnectionTypeLabel = record => {
  const connectionType = getConnectionType(record)
  if (connectionType === 'koreops_agent') return 'Agent'
  if (connectionType === 'ssh') return 'SSH'
  return '未知'
}

const _getConnectionTypeTag = record => {
  const connectionType = getConnectionType(record)
  if (connectionType === 'koreops_agent') return 'success'
  if (connectionType === 'ssh') return 'info'
  return 'warning'
}

const getAgentStatus = record => record.agentStatus || record.agent_status || 'unknown'
const _getAgentStatusLabel = record => ({ online: '在线', offline: '离线', unknown: '未知' })[getAgentStatus(record)] || '未知'
const _getAgentStatusTag = record => ({ online: 'success', offline: 'danger', unknown: 'warning' })[getAgentStatus(record)] || 'warning'

const hasAgentLocalFilter = () => false

const matchesAgentFilters = record => {
  const connectionType = getConnectionType(record)
  if (filters.value.connectionType !== 'all' && connectionType !== filters.value.connectionType) {
    return false
  }
  if (filters.value.agentStatus === 'all') return true
  return connectionType === 'koreops_agent' && getAgentStatus(record) === filters.value.agentStatus
}

// [Agent 功能暂停] 保持调用点兼容，但不再请求或修改资产的 Agent 信息。
const enrichAssetAgentInfo = async records => records

const buildAssetListParams = () => ({
  hostKeys: filters.value.hostKeys,
  assetType: currentType.value,
  permission: 'r',
  status: filters.value.status,
  CONN_LATEST_STATUS:
    filters.value.connLatestStatus === 'all' ? '' : filters.value.connLatestStatus,
  system_name: ' ',
  os_version: filters.value.osVersion.length > 0 ? filters.value.osVersion.join(',') : ' '
})

const resetSelectionState = () => {
  selectionRevision += 1
  selectionReviewRequestId += 1
  selectionReviewVisible.value = false
  selectionReviewResolvedRows.value = []
  selectionReviewLoading.value = false
  allSelected.value = false
  excludedRowIds.value = []
  selectedRows.value = []
  tableRef.value?.clearSelection()
}

const restorePageSelection = () => {
  if (!tableRef.value) return

  tableRef.value.clearSelection()
  if (allSelected.value) {
    tableData.value.forEach(row => {
      if (!excludedRowIds.value.includes(getAssetRowId(row))) {
        tableRef.value.toggleRowSelection(row, true)
      }
    })
    return
  }

  const selectedIds = new Set(selectedRows.value.map(getAssetRowId).filter(Boolean))
  if (selectedIds.size === 0) return

  tableData.value.forEach(row => {
    if (selectedIds.has(getAssetRowId(row))) {
      tableRef.value.toggleRowSelection(row, true)
    }
  })
}

const createListQuery = () => ({ params: buildAssetListParams(), filter: searchText.value })

const fetchAllMatchedAssets = async (query = activeListQuery || createListQuery()) => {
  const requestParams = query.params
  const batchSize = Math.max(pageSize.value, 200)
  let page = 1
  // total.value 在 Agent 本地筛选时是筛选后的数量，不能用于原始资产列表分页。
  let totalCount = 0
  const allRows = []

  while (true) {
    const response = await assetApi.getAssetList(requestParams, {
      size: batchSize,
      page,
      filter: query.filter
    })
    const pageRows = Array.isArray(response.records) ? response.records : []

    allRows.push(...pageRows)

    if (!totalCount) {
      totalCount = Number(response.total || 0)
    }

    if (pageRows.length === 0 || pageRows.length < batchSize || allRows.length >= totalCount) {
      break
    }

    page += 1
  }

  if (!hasAgentLocalFilter()) return allRows
  await enrichAssetAgentInfo(allRows)
  return allRows.filter(matchesAgentFilters)
}

const handleTableSelect = selection => {
  if (selectionBusy.value) return
  selectionRevision += 1
  if (!allSelected.value) {
    const pageIds = new Set(tableData.value.map(getAssetRowId))
    const nextRows = new Map(
      selectedRows.value
        .filter(row => !pageIds.has(getAssetRowId(row)))
        .map(row => [getAssetRowId(row), row])
    )
    selection.forEach(row => {
      const id = getAssetRowId(row)
      if (id) nextRows.set(id, row)
    })
    selectedRows.value = Array.from(nextRows.values())
    return
  }

  const currentPageIds = tableData.value.map(getAssetRowId).filter(Boolean)
  const currentSelectedIds = new Set(selection.map(getAssetRowId).filter(Boolean))
  const nextExcludedIds = new Set(excludedRowIds.value)

  currentPageIds.forEach(id => {
    nextExcludedIds.delete(id)
  })

  currentPageIds.forEach(id => {
    if (!currentSelectedIds.has(id)) {
      nextExcludedIds.add(id)
    }
  })

  excludedRowIds.value = Array.from(nextExcludedIds)
  selectedRows.value = selection

  if (total.value > 0 && excludedRowIds.value.length >= total.value) {
    resetSelectionState()
  }
}

const handleToggleSelectAll = async () => {
  if (selectionBusy.value) return
  if (allSelected.value) {
    resetSelectionState()
    return
  }

  if (total.value === 0) {
    return
  }

  allSelected.value = true
  selectionRevision += 1
  excludedRowIds.value = []
  selectedRows.value = [...tableData.value]
  await nextTick()
  restorePageSelection()
}

const resolveSelectedRowsForAction = async warningMessage => {
  if (selectionBusy.value) return null
  if (!allSelected.value && selectedRows.value.length === 0) {
    ElMessage.warning(warningMessage)
    return null
  }

  if (!allSelected.value) {
    return [...selectedRows.value]
  }

  selectAllLoading.value = true
  const revision = selectionRevision
  try {
    const excludedIdSet = new Set(excludedRowIds.value)
    const allRows = await fetchAllMatchedAssets()
    if (revision !== selectionRevision) return null
    const finalRows = allRows.filter(row => !excludedIdSet.has(getAssetRowId(row)))
    selectedRows.value = finalRows
    return finalRows
  } catch (error) {
    if (revision !== selectionRevision) return null
    console.error('加载全量设备选择失败:', error)
    ElMessage.error(t('asset.loadAllFailed'))
    return null
  } finally {
    selectAllLoading.value = false
  }
}

const handleReviewSelection = async () => {
  if (selectionBusy.value || !hasSelection.value) return
  selectionReviewVisible.value = true
  selectionReviewPageNumber.value = 1
  selectionReviewError.value = ''
  if (!allSelected.value) return
  const requestId = ++selectionReviewRequestId
  const revision = selectionRevision
  selectionReviewLoading.value = true
  selectionReviewResolvedRows.value = []
  try {
    const rows = await fetchAllMatchedAssets()
    if (
      requestId !== selectionReviewRequestId ||
      revision !== selectionRevision ||
      !selectionReviewVisible.value
    )
      return
    selectionReviewResolvedRows.value = rows
  } catch (error) {
    if (
      requestId !== selectionReviewRequestId ||
      revision !== selectionRevision ||
      !selectionReviewVisible.value
    )
      return
    console.error('加载已选设备失败:', error)
    selectionReviewError.value = message('asset.selectionLoadFailed')
  } finally {
    if (requestId === selectionReviewRequestId) selectionReviewLoading.value = false
  }
}

const removeSelectedAsset = async row => {
  if (selectionReviewLoading.value) return
  const id = getAssetRowId(row)
  selectionRevision += 1
  selectedRows.value = selectedRows.value.filter(item => getAssetRowId(item) !== id)
  if (allSelected.value && !excludedRowIds.value.includes(id)) excludedRowIds.value.push(id)
  if (!selectedCount.value) resetSelectionState()
  selectionReviewPageNumber.value = Math.min(
    selectionReviewPageNumber.value,
    Math.max(1, Math.ceil(selectionReviewRows.value.length / 10))
  )
  await nextTick()
  restorePageSelection()
}

watch(selectionReviewVisible, visible => {
  if (!visible) {
    selectionReviewRequestId += 1
    selectionReviewLoading.value = false
  }
})

onBeforeUnmount(() => {
  assetListRequestId += 1
  selectionRevision += 1
  selectionReviewRequestId += 1
})

// 获取连通率样式
const _getConnRateClass = rate => {
  if (!rate) return 'text-secondary'
  if (rate >= 50) return 'text-primary'
  return 'text-warning'
}


// 解决 ElProgress 异常连通率转换并进行类型安全防御
const getProgressRate = rate => {
  if (rate === null || rate === undefined || rate === '' || rate === 'null') {
    return 0
  }
  const parsed = parseInt(rate, 10)
  return isNaN(parsed) ? 0 : Math.max(0, Math.min(100, parsed))
}

// 行操作
const handleView = row => {
  currentAssetId.value = row.id
  currentAssetIp.value = row.IP || ''
  detailDialogVisible.value = true
}

const handleEditRow = row => {
  currentAssetId.value = row.id
  editDialogVisible.value = true
}

const handleEditSaved = () => {
  loadAssetList()
  loadTagList()
}

const handleHistory = row => {
  currentAssetId.value = row.id
  currentAssetIp.value = row.IP || ''
  historyDialogVisible.value = true
}

// 加载分组树
const loadGroupTree = async () => {
  if (!currentType.value) return
  try {
    const res = await assetApi.getGroupList(currentType.value)
    // 接口返回的是路径字符串数组，如 ["/", "/21", "/dev"]
    const paths = res.records || []
    groupTreeData.value = buildGroupTreeFromPaths(paths)
  } catch (error) {
    console.error('加载分组列表失败:', error)
    groupTreeData.value = []
  }
}

// 加载标签列表
const loadTagList = async () => {
  if (!currentType.value) return
  try {
    const res = await assetApi.getTagList(currentType.value)
    // 接口返回的是标签数组，格式如 [{name: "xxx", ...}]
    tagList.value = res.records || []
  } catch (error) {
    console.error('加载标签列表失败:', error)
    tagList.value = []
  }
}

// 标签查询去重，分组与标签筛选保持互斥
const applyHostSelection = () => {
  const tags = [...new Set(selectedTags.value)]
  if (selectedGroups.value.length > 0) {
    filters.value.hostKeys = selectedGroups.value.join(',')
  } else if (tags.length > 0) {
    filters.value.hostKeys = `,${tags.map(name => `#${name}`).join(',')}`
  } else {
    filters.value.hostKeys = '@@'
  }
  currentPage.value = 1
  loadAssetList({ preserveSelection: true })
}

// TreeSelect 返回完整的已选路径，父子节点独立选择
const handleGroupChange = values => {
  selectedGroups.value = values || []
  selectedTags.value = []
  applyHostSelection()
}

// 标签支持多选和清空
const handleTagChange = values => {
  selectedGroups.value = []
  selectedTags.value = values || []
  applyHostSelection()
}

// 加载设备类型列表
const loadAssetTypes = async () => {
  try {
    const res = await assetApi.getAssetTypes()
    if (res.records && res.records.length > 0) {
      assetTypes.value = res.records
      const typeFromQuery = route.query.type
      if (typeFromQuery && res.records.some(r => r.code === typeFromQuery)) {
        currentType.value = typeFromQuery
      } else if (!currentType.value) {
        currentType.value = res.records[0].code
      }
    }
  } catch (error) {
    console.error('加载设备类型失败:', error)
    ElMessage.error(t('asset.typesLoadFailed'))
  }
}

// 加载系统版本选项
const loadOsVersionOptions = async () => {
  if (!currentType.value) return
  try {
    const res = await assetApi.getAttrValues(currentType.value, 'os_version')
    osVersionOptions.value = res.records || []
  } catch (error) {
    console.error('加载系统版本选项失败:', error)
  }
}

// 加载设备列表
const loadAssetList = async ({ preserveSelection = false } = {}) => {
  if (!currentType.value) return
  const query = createListQuery()
  const scopeChanged = activeListQuery && JSON.stringify(activeListQuery) !== JSON.stringify(query)
  const typeChanged = activeListQuery && activeListQuery.params.assetType !== query.params.assetType
  const requestId = ++assetListRequestId
  if (scopeChanged) {
    selectionRevision += 1
    selectionReviewVisible.value = false
    selectionReviewRequestId += 1
    selectionReviewLoading.value = false
  }
  if (typeChanged && hasSelection.value) {
    ElMessage.info(t('asset.typeSelectionCleared'))
  }
  if (!preserveSelection || typeChanged) {
    resetSelectionState()
  }
  loading.value = true
  let resolvingPreviousSelection = false
  try {
    if (preserveSelection && scopeChanged && !typeChanged && allSelected.value) {
      // 原全选仅代表旧查询；切换筛选前先固定真实目标，不能把全选套到新结果。
      resolvingPreviousSelection = true
      const revision = selectionRevision
      const excludedIds = new Set(excludedRowIds.value)
      const previousRows = await fetchAllMatchedAssets(activeListQuery)
      if (requestId !== assetListRequestId) return
      if (revision === selectionRevision && allSelected.value) {
        selectedRows.value = Array.from(
          new Map(
            previousRows
              .filter(row => !excludedIds.has(getAssetRowId(row)))
              .map(row => [getAssetRowId(row), row])
          ).values()
        )
        allSelected.value = false
        excludedRowIds.value = []
      }
      resolvingPreviousSelection = false
    }
    activeListQuery = query
    let normalizedRecords
    let nextTotal
    if (hasAgentLocalFilter()) {
      // 原资产列表接口不认识 connectionType，必须先富化后在前端筛选，再自行分页。
      const matchedRecords = await fetchAllMatchedAssets(query)
      nextTotal = matchedRecords.length
      const start = (currentPage.value - 1) * pageSize.value
      normalizedRecords = matchedRecords.slice(start, start + pageSize.value)
    } else {
      const res = await assetApi.getAssetList(query.params, {
        size: pageSize.value,
        page: currentPage.value,
        filter: query.filter
      })
      normalizedRecords = res.records || []
      nextTotal = res.total || 0
    }

    if (requestId !== assetListRequestId) return
    total.value = nextTotal
    tableData.value = normalizedRecords
    if (preserveSelection && !typeChanged) {
      const currentRows = new Map(normalizedRecords.map(row => [getAssetRowId(row), row]))
      selectedRows.value = selectedRows.value.map(row => currentRows.get(getAssetRowId(row)) || row)
      await nextTick()
      if (requestId === assetListRequestId) restorePageSelection()
    }
  } catch (error) {
    if (requestId !== assetListRequestId) return
    if (resolvingPreviousSelection) {
      console.error('保留原筛选已选设备失败:', error)
      ElMessage.error(t('asset.retainSelectionFailed'))
      return
    }
    tableData.value = []
    console.error('加载设备列表失败:', error)
    ElMessage.error(t('asset.deviceListLoadFailed'))
  } finally {
    if (requestId === assetListRequestId) loading.value = false
  }
}

// 设备类型切换
const handleTypeChange = code => {
  currentType.value = code
}

// 监听类型变化
watch(currentType, () => {
  currentPage.value = 1
  selectedGroups.value = []
  selectedTags.value = []
  filters.value.hostKeys = '@@'
  loadOsVersionOptions()
  loadGroupTree()
  loadTagList()
  loadAssetList({ preserveSelection: true })
})

// 搜索
const handleSearch = () => {
  currentPage.value = 1
  loadAssetList({ preserveSelection: true })
}



// 重置
const handleReset = () => {
  filters.value = createDefaultFilters()
  searchText.value = ''
  selectedGroups.value = []
  selectedTags.value = []
  currentPage.value = 1
  loadAssetList({ preserveSelection: true })
}

// 刷新
const handleRefresh = () => {
  loadAssetList({ preserveSelection: true })
}

// [Agent 功能暂停] const handleAgentEnrollmentSuccess = async boundHostId => {
// [Agent 功能暂停]   await loadAssetList()
// [Agent 功能暂停]   if (boundHostId) {
// [Agent 功能暂停]     currentAssetId.value = String(boundHostId)
// [Agent 功能暂停]     detailDialogVisible.value = true
// [Agent 功能暂停]   }
// [Agent 功能暂停] }

const loadCurrentTenantId = async () => {
  try {
    currentTenantId.value = await dataManageApi.getCurrentTenantId()
  } catch (error) {
    console.error('加载租户ID失败:', error)
  }
}

const handleAssetDataSaved = () => {
  loadOsVersionOptions()
  loadGroupTree()
  loadTagList()
  loadAssetList()
}

// 分页大小变化
const handlePageSizeChange = () => {
  currentPage.value = 1
  loadAssetList({ preserveSelection: true })
}

const handlePageChange = page => {
  currentPage.value = page
  loadAssetList({ preserveSelection: true })
}

const handleEdit = async () => {
  const rows = await resolveSelectedRowsForAction(t('asset.selectEditDevices'))
  if (!rows?.length) return
  batchEditDialogVisible.value = true
}

const handleBatchEditSaved = () => {
  loadAssetList()
}

const handleAddTag = async () => {
  const rows = await resolveSelectedRowsForAction(t('asset.selectTagDevices'))
  if (!rows?.length) return
  addTagDialogVisible.value = true
}

const handleAddTagSaved = () => {
  loadAssetList()
  loadTagList()
}

const handleAssignBusiness = async () => {
  const rows = await resolveSelectedRowsForAction(t('asset.selectAssetsBusiness'))
  if (!rows?.length) return
  businessTargetIds.value = rows.map(row => row.id).filter(Boolean)
  assignBusinessDialogVisible.value = true
}

const handleAssignBusinessSaved = () => {
  loadAssetList()
  loadTagList()
}

const handleAddGroup = async () => {
  const rows = await resolveSelectedRowsForAction(t('asset.selectGroupDevices'))
  if (!rows?.length) return
  groupTargetIds.value = rows.map(row => row.id)
  groupTargetType.value = currentType.value
  addGroupDialogVisible.value = true
}

const handleAddGroupSaved = () => {
  loadAssetList()
  loadGroupTree()
}

const handleOnline = async () => {
  const rows = await resolveSelectedRowsForAction(t('asset.selectOnlineDevices'))
  if (!rows?.length) return
  ElMessageBox.confirm(t('asset.onlineConfirmMessage'), t('asset.onlineConfirm'), {
    closeOnClickModal: false,
    closeOnPressEscape: false,
    type: 'warning'
  })
    .then(async () => {
      try {
        const ids = rows.map(row => row.id).join(',')
        await apiService.post(`/workflow/api/workflow/jobs/QqUnBG/run?cacheBuster=${Date.now()}`, {
          params: {
            status: 1,
            id: ids
          }
        })
        ElMessage.success(t('asset.onlineSuccess'))
        loadAssetList()
      } catch (error) {
        console.error('上线失败:', error)
        ElMessage.error(t('asset.onlineFailedReason', { message: error.response?.data?.message || error.message }))
      }
    })
    .catch(() => {})
}

function removeCheckingId(id) {
  const idx = checkingConnIds.value.indexOf(id)
  if (idx > -1) {
    checkingConnIds.value.splice(idx, 1)
  }
}

const handleCheckSingleConn = async row => {
  const ip = row.IP || row.ip
  try {
    await ElMessageBox.confirm(t('asset.checkHostConnectivity', { ip }), t('asset.prompt'), {
      closeOnClickModal: false,
      closeOnPressEscape: false,
      confirmButtonText: t('asset.ok'),
      cancelButtonText: t('common.cancel'),
      type: 'warning'
    })
  } catch {
    return
  }

  checkingConnIds.value.push(row.id)

  try {
    const host = {
      key: row.id || row.key,
      value: row.IP || row.ip,
      assetType: currentType.value || row.ciType || 'linux'
    }

    const cacheBuster = Date.now()
    const { data } = await apiService.post(
      `/workflow/api/workflow/jobs/M1x855/run?cacheBuster=${cacheBuster}`,
      {
        params: { hosts: [host] }
      }
    )

    const result = Array.isArray(data) ? data[0] : data

    if (result?.status === 'WAITING' || result?.status === 'RUNNING') {
      ElMessage.success(t('asset.connectivitySubmitted'))
      pollJobStatus(result.runId, {
        interval: 5000,
        successMessage: () => t('asset.connectivityDone'),
        errorMessage: () => t('asset.connectivityFailed'),
        onSuccess: () => {
          removeCheckingId(row.id)
          loadAssetList()
        },
        onError: () => {
          removeCheckingId(row.id)
        },
        onComplete: () => {
          removeCheckingId(row.id)
        }
      })
    } else if (result?.status === 'COMPLETED' || result?.status === 'SUCCESS') {
      ElMessage.success(t('asset.connectivityDone'))
      removeCheckingId(row.id)
      loadAssetList()
    } else if (result?.status === 'FAILED' || result?.status === 'ERROR') {
      removeCheckingId(row.id)
      ElMessage.error(result?.error || t('asset.connectivityFailed'))
    } else {
      ElMessage.success(t('asset.connectivityStarted'))
      removeCheckingId(row.id)
    }
  } catch (error) {
    removeCheckingId(row.id)
    console.error('检查连通性失败', error)
    ElMessage.error(t('asset.checkConnectivityError'))
  }
}

const handleOffline = async () => {
  const rows = await resolveSelectedRowsForAction(t('asset.selectOfflineDevices'))
  if (!rows?.length) return
  ElMessageBox.confirm(t('asset.offlineConfirmMessage'), t('asset.offlineConfirm'), {
    closeOnClickModal: false,
    closeOnPressEscape: false,
    type: 'warning'
  })
    .then(async () => {
      try {
        const ids = rows.map(row => row.id).join(',')
        await apiService.post(`/workflow/api/workflow/jobs/QqUnBG/run?cacheBuster=${Date.now()}`, {
          params: {
            status: 0,
            id: ids
          }
        })
        ElMessage.success(t('asset.offlineSuccess'))
        loadAssetList()
      } catch (error) {
        console.error('下线失败:', error)
        ElMessage.error(t('asset.offlineFailedReason', { message: error.response?.data?.message || error.message }))
      }
    })
    .catch(() => {})
}

const handleDelete = async () => {
  const rows = await resolveSelectedRowsForAction(t('asset.selectDeleteDevices'))
  if (!rows?.length) return
  ElMessageBox.confirm(t('asset.deleteDevicesConfirm'), t('asset.deleteConfirm'), {
    closeOnClickModal: false,
    closeOnPressEscape: false,
    type: 'warning'
  })
    .then(async () => {
      try {
        const ids = rows.map(row => row.id).join(',')
        await apiService.post(`/workflow/api/workflow/jobs/CdPKGF/run?cacheBuster=${Date.now()}`, {
          params: {
            id: ids
          }
        })
        ElMessage.success(t('asset.deleted'))
        loadAssetList()
      } catch (error) {
        console.error('删除失败:', error)
        ElMessage.error(t('asset.deleteFailedReason', { message: error.response?.data?.message || error.message }))
      }
    })
    .catch(() => {})
}

const handleAutoEntry = () => {
  autoEntryDialogVisible.value = true
}

const handleAutoEntrySaved = () => {
  loadAssetList()
}

// 获取 OS 对应的 FontAwesome 图标
const getOsIcon = distro => {
  if (!distro) return 'fa fa-linux'
  const d = distro.toLowerCase()
  if (d.includes('centos')) return 'fab fa-centos'
  if (d.includes('ubuntu')) return 'fab fa-ubuntu'
  if (d.includes('redhat') || d.includes('red hat')) return 'fab fa-redhat'
  if (d.includes('kylin') || d.includes('麒麟')) return 'fa fa-dragon'
  if (d.includes('oracle')) return 'fa fa-database'
  if (d.includes('windows')) return 'fab fa-windows'
  if (d.includes('debian')) return 'fab fa-debian'
  if (d.includes('suse')) return 'fab fa-suse'
  if (d.includes('fedora')) return 'fab fa-fedora'
  return 'fa fa-linux'
}

// 获取责任人彩色头像背景颜色
const getAvatarColor = name => {
  if (!name) return '#909399'
  let hash = 0
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash)
  }
  const colors = ['#409EFF', '#67C23A', '#E6A23C', '#F56C6C', '#9b59b6', '#34495e', '#1abc9c']
  return colors[Math.abs(hash) % colors.length]
}

// 获取责任人首字母
const getInitials = name => {
  if (!name) return '?'
  return name.trim().charAt(0).toUpperCase()
}

const exporting = ref(false)

const runExport = async payload => {
  exporting.value = true
  try {
    await assetApi.exportAssets(payload)
    ElMessage.success('导出成功')
  } catch (error) {
    ElMessage.error(error.message || '导出失败')
  } finally {
    exporting.value = false
  }
}

// 导出当前资产类型下的全部设备（不传 ids）
const handleExportAll = () => {
  if (exporting.value || !currentType.value) return
  return runExport({ ciType: currentType.value })
}

// 导出已选设备
const handleExportSelected = async () => {
  if (exporting.value) return
  const rows = await resolveSelectedRowsForAction('请先选择要导出的设备')
  if (!rows) return
  const ids = rows.map(getAssetRowId).filter(Boolean)
  if (ids.length === 0) {
    ElMessage.warning('请先选择要导出的设备')
    return
  }
  return runExport({ ciType: currentType.value, ids })
}

const handleBatchActionCommand = command => {
  const actionMap = {
    edit: handleEdit,
    online: handleOnline,
    offline: handleOffline,
    delete: handleDelete
  }

  actionMap[command]?.()
}



// 初始化
onMounted(() => {
  if (route.query.ip) {
    searchText.value = route.query.ip
  }
  loadAssetTypes()
  loadCurrentTenantId()
})

// 监听路由参数变化进行联动搜索
watch([() => route.path, () => route.query.ip], ([path, ip]) => {
  if (path.replace(/\/$/, '') !== '/acm/info') return
  if (ip) {
    searchText.value = ip
    currentPage.value = 1
    loadAssetList()
  }
})
</script>
<style scoped lang="scss">
// 页面级操作栏
.action-left {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.dropdown-arrow {
  margin-left: 6px;
  font-size: 12px;
}

:global(.el-dropdown-menu__item.batch-delete-menu-item) {
  color: var(--el-color-danger) !important;
}

:global(.el-dropdown-menu__item.batch-delete-menu-item:not(.is-disabled):focus) {
  color: var(--el-color-danger) !important;
  background-color: transparent !important;
}

:global(.el-dropdown-menu__item.batch-delete-menu-item:not(.is-disabled):hover) {
  color: var(--el-color-danger) !important;
  background-color: var(--el-color-danger-light-9) !important;
}

// 选择引导与批量操作栏
.selection-action-bar-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  min-height: 54px;
  box-sizing: border-box;
  background: var(--el-color-primary-light-9);
  border: 1px solid var(--el-color-primary-light-8);
  border-radius: 8px;
  box-shadow: 0 2px 6px rgba(64, 158, 255, 0.05);
  flex-shrink: 0;

  &__summary {
    color: var(--el-text-color-primary);
    font-size: 13px;
    display: flex;
    align-items: center;
    min-width: 210px;

    strong {
      color: var(--el-color-primary);
      font-weight: 600;
      margin: 0 4px;
    }
  }

  .selection-summary-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    padding: 0;
    margin-right: 8px;
    color: #ffffff;
    background: var(--el-color-primary);
    border: 0;
    border-radius: 50%;
    font-size: 11px;
    flex-shrink: 0;
    cursor: pointer;
    transition:
      background-color 0.2s ease,
      box-shadow 0.2s ease,
      transform 0.2s ease;

    .selection-icon-clear {
      display: none;
    }

    &:hover {
      background: var(--el-color-danger);
      box-shadow: 0 0 0 3px var(--el-color-danger-light-8);
      transform: scale(1.06);

      .selection-icon-checked {
        display: none;
      }

      .selection-icon-clear {
        display: inline-block;
      }
    }

    &:focus-visible {
      outline: 2px solid var(--el-color-primary-light-3);
      outline-offset: 2px;
    }
  }

  .selection-scope {
    color: var(--el-text-color-secondary);
  }

  &__actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;

    :deep(.el-button + .el-button) {
      margin-left: 0;
    }
  }
}

.selection-hint-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 54px;
  padding: 8px 16px;
  box-sizing: border-box;
  color: var(--el-text-color-regular);
  background: var(--el-fill-color-extra-light);
  border: 1px dashed var(--el-border-color);
  border-radius: 8px;
  flex-shrink: 0;

  &__content {
    display: flex;
    align-items: center;
    min-width: 0;
  }
}

.selection-hint-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin-right: 10px;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  border-radius: 6px;
  flex-shrink: 0;
}

.selection-hint-title {
  color: var(--el-text-color-primary);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.4;
}

.selection-hint-description {
  margin-top: 1px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.4;
}

// Table cell visual styles
.composite-identity-cell {
  display: flex;
  align-items: center;
  gap: 10px;

  .status-pill-tag {
    height: 22px;
    padding: 0 8px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    border: none;
  }

  .status-dot-pulse {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background-color: var(--el-color-info);
    display: inline-block;

    &.is-online {
      background-color: var(--el-color-success);
      box-shadow: 0 0 6px var(--el-color-success-light-5);
    }
  }

  .identity-text {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    line-height: 1.4;

    .hostname-link {
      font-size: 13px;
      font-weight: 600;
      color: var(--el-color-primary);
    }

    .ip-subtext {
      font-size: 11px;
      color: var(--el-text-color-secondary);
    }
  }
}

.os-env-cell {
  display: flex;
  align-items: center;
  gap: 8px;

  .os-brand-icon {
    font-size: 16px;
    color: var(--el-text-color-regular);
    width: 16px;
    text-align: center;
  }

  .os-text-wrapper {
    display: flex;
    flex-direction: column;
    line-height: 1.3;

    .os-distro-name {
      font-size: 13px;
      font-weight: 500;
    }

    .os-version-sub {
      font-size: 11px;
      color: var(--el-text-color-secondary);
    }
  }
}

.reboot-tag {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-weight: 500;
}

.health-cell {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  position: relative;

  .health-status-tag {
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;

    &.clickable-tag {
      cursor: pointer;
      transition: all 0.2s ease;

      &:hover:not(.is-loading) {
        filter: brightness(0.95);
        transform: translateY(-1px);
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.05);
      }

      &.is-loading {
        cursor: not-allowed;
        pointer-events: none;
      }
    }
  }

  .conn-rate-progress {
    flex-shrink: 0;

    :deep(.el-progress-bar__outer) {
      background-color: var(--el-border-color-lighter);
    }
  }
}

.owner-cell {
  display: flex;
  align-items: center;
  gap: 8px;

  .owner-avatar {
    font-size: 10px;
    font-weight: bold;
    color: #ffffff;
  }

  .owner-name {
    font-size: 13px;
  }
}

// Fade animation for selection bar
.slide-fade-enter-active {
  transition: all 0.3s ease-out;
}
.slide-fade-leave-active {
  transition: all 0.2s cubic-bezier(1, 0.5, 0.8, 1);
}
.slide-fade-enter-from,
.slide-fade-leave-to {
  transform: translateY(-10px);
  opacity: 0;
}
.ops-page-layout.is-english {
  .os-env-cell {
    min-width: 0;

    .os-brand-icon {
      flex-shrink: 0;
    }

    .os-text-wrapper {
      min-width: 0;
    }
  }

  .reboot-tag,
  .reboot-tag-none {
    max-width: 100%;
    min-height: 20px;
    height: auto;
    white-space: normal;

    :deep(.el-tag__content) {
      white-space: normal;
      overflow-wrap: break-word;
    }
  }

  .os-distro-name {
    white-space: normal;
    word-break: normal;
    overflow-wrap: break-word;
    overflow: visible;
    text-overflow: clip;
  }
}
</style>
