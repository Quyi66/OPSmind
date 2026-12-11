<template>
  <el-drawer
    :model-value="modelValue"
    :title="drawerTitle"
    size="min(1040px, 90vw)"
    direction="rtl"
    append-to-body
    destroy-on-close
    :close-on-click-modal="true"
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <div v-loading="loading" class="mitigation-detail-drawer">
      <el-empty v-if="!loading && loadError" :description="loadError" :image-size="64">
        <el-button type="primary" size="small" @click="loadDetail">重新加载</el-button>
      </el-empty>

      <template v-else>
      <!-- 方案基本信息 -->
      <div class="ops-section mb-3">
        <div class="ops-section__header">
          <div class="ops-section__title">方案信息</div>
          <el-button
            v-if="hasActiveDetail"
            type="primary"
            size="small"
            plain
            :disabled="loading"
            @click="emit('edit', mitigation)"
          >
            <i class="fa fa-edit me-1" />
            编辑方案
          </el-button>
        </div>

        <el-descriptions v-if="hasActiveDetail" :column="2" border size="small">
          <el-descriptions-item label="方案名称">
            {{ mitigation.name || '-' }}
          </el-descriptions-item>
          <el-descriptions-item label="关联范围">
            {{ uniqueHostCount }} 台主机 / {{ uniqueCveCount }} 个 CVE（共 {{ items.length }} 条）
          </el-descriptions-item>
          <el-descriptions-item label="创建人">
            {{ mitigation.createdBy || '-' }}
          </el-descriptions-item>
          <el-descriptions-item label="创建时间">
            {{ mitigation.createdAt ? formatDateTime(mitigation.createdAt) : '-' }}
          </el-descriptions-item>
          <el-descriptions-item label="更新人">
            {{ mitigation.updatedBy || '-' }}
          </el-descriptions-item>
          <el-descriptions-item label="更新时间">
            {{ mitigation.updatedAt ? formatDateTime(mitigation.updatedAt) : '-' }}
          </el-descriptions-item>
          <el-descriptions-item label="措施说明" :span="2">
            <div class="mitigation-content-text">
              {{ mitigation.content || '-' }}
            </div>
          </el-descriptions-item>
        </el-descriptions>
      </div>

      <!-- 关联漏洞清单 -->
      <div class="ops-section">
        <div class="ops-section__header">
          <div class="ops-section__title">
            关联漏洞清单
            <el-tag size="small" type="info" round class="ms-2">
              {{ filteredItems.length }} / {{ items.length }} 条
            </el-tag>
          </div>
          <div class="items-toolbar">
            <el-input
              v-model="itemKeyword"
              size="small"
              clearable
              placeholder="筛选主机 IP / CVE / 状态"
              style="width: 210px"
            >
              <template #prefix>
                <el-icon><Search /></el-icon>
              </template>
            </el-input>
            <el-button
              type="danger"
              size="small"
              plain
              :disabled="!hasActiveDetail || selectedItemIds.length === 0"
              :loading="removing"
              @click="handleRemoveSelected"
            >
              <i class="fa fa-unlink me-1" />
              移除关联{{ selectedItemIds.length > 0 ? ` (${selectedItemIds.length})` : '' }}
            </el-button>
            <el-button
              class="toolbar-icon-btn"
              circle
              size="small"
              :loading="loading"
              title="刷新"
              @click="loadDetail"
            >
              <el-icon v-show="!loading"><Refresh /></el-icon>
            </el-button>
          </div>
        </div>

        <div class="ops-table-wrapper">
          <el-table
            ref="itemsTableRef"
            :data="filteredItems"
            row-key="id"
            size="small"
            style="width: 100%"
            @selection-change="handleSelectionChange"
          >
            <el-table-column type="selection" width="46" />
            <el-table-column prop="hostKey" label="主机 IP" min-width="150" show-overflow-tooltip>
              <template #default="{ row }">
                <el-link
                  v-if="row.hostKey && row.hostId"
                  type="primary"
                  underline="never"
                  @click="handleGoToHost(row)"
                >
                  {{ row.hostKey }}
                </el-link>
                <span v-else-if="row.hostKey">{{ row.hostKey }}</span>
                <el-tooltip
                  v-else
                  placement="top"
                  :content="
                    row.hostId
                      ? `主机 ID: ${row.hostId}，该漏洞已不在当前扫描结果中`
                      : '该主机漏洞已不在当前扫描结果中'
                  "
                >
                  <span class="stale-item-hint">已不在扫描结果</span>
                </el-tooltip>
              </template>
            </el-table-column>
            <el-table-column prop="vulId" label="CVE 编号" width="165">
              <template #default="{ row }">
                <CveLinkList v-if="row.vulId" :cves="[row.vulId]" :url-resolver="getCveUrl" />
                <span v-else class="text-muted">-</span>
              </template>
            </el-table-column>
            <el-table-column prop="severity" label="严重程度" width="90" align="center">
              <template #default="{ row }">
                <el-tag
                  v-if="row.severity"
                  :type="getSeverityType(row.severity)"
                  :class="['severity-tag', getSeverityClass(row.severity)]"
                  size="small"
                >
                  {{ getSeverityLabel(row.severity) }}
                </el-tag>
                <span v-else class="text-muted">-</span>
              </template>
            </el-table-column>
            <el-table-column prop="patchStatus" label="补丁状态" width="108" align="center">
              <template #default="{ row }">
                <el-tag
                  v-if="row.patchStatus"
                  :type="getMitigationPatchStatusTagType(row.patchStatus)"
                  size="small"
                >
                  {{ formatMitigationPatchStatus(row.patchStatus) }}
                </el-tag>
                <span v-else class="text-muted">-</span>
              </template>
            </el-table-column>
            <el-table-column prop="createdBy" label="关联人" width="100" show-overflow-tooltip>
              <template #default="{ row }">
                {{ row.createdBy || '-' }}
              </template>
            </el-table-column>
            <el-table-column prop="createdAt" label="关联时间" width="168">
              <template #default="{ row }">
                <span class="text-muted">
                  {{ row.createdAt ? formatDateTime(row.createdAt) : '-' }}
                </span>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="72" fixed="right" align="center">
              <template #default="{ row }">
                <el-button
                  text
                  type="danger"
                  size="small"
                  :disabled="!hasActiveDetail || removing"
                  @click="handleRemoveSingle(row)"
                >
                  移除
                </el-button>
              </template>
            </el-table-column>

            <template #empty>
              <el-empty
                :description="items.length === 0 ? '该方案暂未关联漏洞记录' : '暂无匹配的关联记录'"
                :image-size="60"
              />
            </template>
          </el-table>
        </div>
      </div>
      </template>
    </div>
  </el-drawer>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Refresh, Search } from '@element-plus/icons-vue'
import { mitigationApi } from '../../api'
import { useMitigationRefresh } from '../../composables/useMitigationRefresh'
import {
  formatDateTime,
  getCveUrl,
  getSeverityClass,
  getSeverityLabel,
  getSeverityType
} from '../../composables/useFormatters'
import {
  extractMitigationErrorMessage,
  formatMitigationPatchStatus,
  getMitigationPatchStatusTagType,
  notifyMitigationChanged
} from '../../utils/mitigation'
import CveLinkList from '../common/CveLinkList.vue'

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false
  },
  mitigationId: {
    type: [Number, String],
    default: null
  }
})

const emit = defineEmits(['update:modelValue', 'edit', 'changed'])

const router = useRouter()

const loading = ref(false)
const removing = ref(false)
const loadError = ref('')
const mitigation = ref(null)
const items = ref([])
const itemKeyword = ref('')
const selectedItems = ref([])
const itemsTableRef = ref(null)

const hasActiveDetail = computed(() =>
  Boolean(
    mitigation.value &&
      props.mitigationId !== null &&
      props.mitigationId !== undefined &&
      props.mitigationId !== '' &&
      String(mitigation.value.id) === String(props.mitigationId)
  )
)

const drawerTitle = computed(() =>
  hasActiveDetail.value && mitigation.value?.name
    ? `规避方案详情 - ${mitigation.value.name}`
    : '规避方案详情'
)

const selectedItemIds = computed(() =>
  selectedItems.value
    .map(item => item?.id)
    .filter(id => id !== null && id !== undefined && id !== '')
)

const uniqueHostCount = computed(() => {
  const hosts = new Set(
    items.value
      .map(item => String(item?.hostId || item?.hostKey || '').trim())
      .filter(Boolean)
  )
  return hosts.size
})

const uniqueCveCount = computed(() => {
  const cves = new Set(items.value.map(item => String(item?.vulId || '').trim()).filter(Boolean))
  return cves.size
})

const filteredItems = computed(() => {
  const keyword = itemKeyword.value.trim().toLowerCase()
  if (!keyword) return items.value

  return items.value.filter(item => {
    const parts = [
      item?.hostKey,
      item?.hostId,
      item?.vulId,
      item?.severity,
      getSeverityLabel(item?.severity),
      item?.patchStatus,
      formatMitigationPatchStatus(item?.patchStatus),
      item?.createdBy
    ]
    return parts.some(part => String(part ?? '').toLowerCase().includes(keyword))
  })
})

let detailLoadSeq = 0

function resetDetailState() {
  mitigation.value = null
  items.value = []
  selectedItems.value = []
  loadError.value = ''
  itemsTableRef.value?.clearSelection()
}

async function loadDetail() {
  const seq = ++detailLoadSeq
  const targetId = props.mitigationId
  if (targetId === null || targetId === undefined || targetId === '') {
    resetDetailState()
    loading.value = false
    return
  }

  if (mitigation.value && String(mitigation.value.id) !== String(targetId)) {
    resetDetailState()
  } else {
    loadError.value = ''
    selectedItems.value = []
  }

  loading.value = true
  try {
    const data = await mitigationApi.getDetail(targetId)
    if (seq !== detailLoadSeq || !props.modelValue || String(props.mitigationId) !== String(targetId)) {
      return
    }
    mitigation.value = data?.mitigation || null
    items.value = Array.isArray(data?.items) ? data.items : []
    loadError.value = ''
    itemsTableRef.value?.clearSelection()
  } catch (error) {
    if (seq !== detailLoadSeq) return
    console.error('Failed to load mitigation detail:', error)
    const errMsg = extractMitigationErrorMessage(error, '获取规避方案详情失败')
    resetDetailState()
    loadError.value = errMsg
    ElMessage.error(errMsg)
  } finally {
    if (seq === detailLoadSeq) {
      loading.value = false
    }
  }
}

function handleSelectionChange(selection) {
  selectedItems.value = selection || []
}

async function confirmAndRemoveItems(itemIds, description) {
  const targetId = props.mitigationId
  if (!hasActiveDetail.value || !targetId || !itemIds.length || removing.value) return

  try {
    await ElMessageBox.confirm(description, '移除关联确认', {
      closeOnClickModal: false,
      closeOnPressEscape: false,
      confirmButtonText: '确认移除',
      cancelButtonText: '取消',
      type: 'warning'
    })
  } catch {
    return
  }

  if (!props.modelValue || String(props.mitigationId) !== String(targetId)) return

  removing.value = true
  try {
    const removed = await mitigationApi.removeItems(targetId, itemIds)
    const removedCount = typeof removed === 'number' ? removed : Number(removed ?? itemIds.length)
    notifyMitigationChanged()
    ElMessage.success(`已移除 ${Number.isFinite(removedCount) ? removedCount : itemIds.length} 条关联`)
    emit('changed')
  } catch (error) {
    console.error('Failed to remove mitigation items:', error)
    ElMessage.error(extractMitigationErrorMessage(error, '移除关联失败'))
  } finally {
    removing.value = false
  }
}

function handleRemoveSelected() {
  if (selectedItemIds.value.length === 0) return
  confirmAndRemoveItems(
    selectedItemIds.value,
    `确认移除选中的 ${selectedItemIds.value.length} 条漏洞关联吗？被移除的漏洞将恢复为「未修复」（若同时还关联了其他规避方案则保持「已规避」）。`
  )
}

function handleRemoveSingle(row) {
  if (row?.id === null || row?.id === undefined) return
  const targetLabel = [row.hostKey || row.hostId, row.vulId].filter(Boolean).join(' / ')
  confirmAndRemoveItems(
    [row.id],
    `确认移除「${targetLabel || row.id}」的规避关联吗？被移除的漏洞将恢复为「未修复」（若同时还关联了其他规避方案则保持「已规避」）。`
  )
}

function handleGoToHost(row) {
  if (!row?.hostId) return
  emit('update:modelValue', false)
  router.push({
    name: 'patches-hostDetail',
    query: {
      host_id: row.hostId,
      host_key: row.hostKey || '',
      tab: 'vulnerabilities',
      fromLabel: '规避方案',
      fromRouteName: 'patches-mitigationManage'
    }
  })
}

watch(
  () => [props.modelValue, props.mitigationId],
  ([visible, id]) => {
    if (visible && id !== null && id !== undefined && id !== '') {
      itemKeyword.value = ''
      resetDetailState()
      loadDetail()
    } else if (!visible) {
      detailLoadSeq += 1
      loading.value = false
      resetDetailState()
    }
  },
  { immediate: true }
)

useMitigationRefresh(() => {
  if (props.modelValue) return loadDetail()
})
</script>

<style scoped lang="scss">
.mitigation-detail-drawer {
  min-height: 240px;
}

.mitigation-content-text {
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.6;
}

.items-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.stale-item-hint {
  color: var(--el-text-color-secondary);
  font-style: italic;
  cursor: help;
}

.text-muted {
  color: var(--el-text-color-secondary);
}

.mb-3 {
  margin-bottom: 12px;
}

.me-1 {
  margin-right: 4px;
}

.ms-2 {
  margin-left: 8px;
}
</style>
