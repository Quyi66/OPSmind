<template>
  <div class="ops-page-layout">
    <!-- 筛选栏 -->
    <div class="ops-filter-bar mb-2">
      <el-form inline size="small" @submit.prevent>
        <el-form-item label="方案名称">
          <el-input
            v-model="keyword"
            placeholder="按方案名称模糊搜索"
            clearable
            style="width: 240px"
            @keyup.enter="loadList"
            @clear="loadList"
          >
            <template #prefix>
              <el-icon><Search /></el-icon>
            </template>
          </el-input>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="loading" @click="loadList">
            <el-icon><Search /></el-icon>
            搜索
          </el-button>
          <el-button @click="handleReset">
            <el-icon><RefreshRight /></el-icon>
            重置
          </el-button>
        </el-form-item>
      </el-form>
    </div>

    <!-- 操作栏 -->
    <div class="ops-action-bar">
      <el-button type="primary" size="small" plain @click="handleGoToVulnList">
        <i class="fa fa-shield-alt me-1" />
        前往漏洞明细标记规避
      </el-button>
      <span class="total-summary">共 {{ mitigations.length }} 个规避方案</span>
      <span class="action-bar-spacer"></span>
      <el-button
        class="toolbar-icon-btn"
        circle
        size="small"
        :loading="loading"
        title="刷新"
        @click="loadList"
      >
        <el-icon v-show="!loading"><Refresh /></el-icon>
      </el-button>
    </div>

    <!-- 方案列表表格 -->
    <div v-loading="loading" class="ops-table-wrapper">
      <el-table :data="mitigations" row-key="id" height="100%" style="width: 100%">
        <el-table-column prop="name" label="方案名称" min-width="200" show-overflow-tooltip>
          <template #default="{ row }">
            <el-link type="primary" underline="never" @click="handleOpenDetail(row)">
              {{ row.name }}
            </el-link>
          </template>
        </el-table-column>

        <el-table-column prop="content" label="措施说明" min-width="280" show-overflow-tooltip>
          <template #default="{ row }">
            <span>{{ row.content || '-' }}</span>
          </template>
        </el-table-column>

        <el-table-column prop="hostCount" label="关联主机数" width="110" align="center">
          <template #default="{ row }">
            <el-link
              v-if="(row.hostCount ?? 0) > 0"
              type="primary"
              underline="never"
              @click="handleOpenDetail(row)"
            >
              {{ row.hostCount }}
            </el-link>
            <span v-else class="text-muted">0</span>
          </template>
        </el-table-column>

        <el-table-column prop="cveCount" label="关联 CVE 数" width="110" align="center">
          <template #default="{ row }">
            <el-link
              v-if="(row.cveCount ?? 0) > 0"
              type="primary"
              underline="never"
              @click="handleOpenDetail(row)"
            >
              {{ row.cveCount }}
            </el-link>
            <span v-else class="text-muted">0</span>
          </template>
        </el-table-column>

        <el-table-column prop="createdBy" label="创建人" width="115" show-overflow-tooltip>
          <template #default="{ row }">
            {{ row.createdBy || '-' }}
          </template>
        </el-table-column>

        <el-table-column prop="createdAt" label="创建时间" width="168">
          <template #default="{ row }">
            <span class="text-muted">
              {{ row.createdAt ? formatDateTime(row.createdAt) : '-' }}
            </span>
          </template>
        </el-table-column>

        <el-table-column prop="updatedBy" label="更新人" width="115" show-overflow-tooltip>
          <template #default="{ row }">
            {{ row.updatedBy || '-' }}
          </template>
        </el-table-column>

        <el-table-column prop="updatedAt" label="更新时间" width="168">
          <template #default="{ row }">
            <span class="text-muted">
              {{ row.updatedAt ? formatDateTime(row.updatedAt) : '-' }}
            </span>
          </template>
        </el-table-column>

        <el-table-column label="操作" width="170" fixed="right">
          <template #default="{ row }">
            <el-button text type="primary" size="small" @click="handleOpenDetail(row)">
              详情
            </el-button>
            <el-button text type="primary" size="small" @click="handleOpenEdit(row)">
              编辑
            </el-button>
            <el-button text type="danger" size="small" @click="handleDelete(row)">
              删除
            </el-button>
          </template>
        </el-table-column>

        <template #empty>
          <el-empty description="暂无规避方案，可在漏洞明细或主机漏洞列表中勾选漏洞并点击「标记规避」创建" :image-size="72">
            <el-button type="primary" size="small" @click="handleGoToVulnList">
              前往漏洞明细
            </el-button>
          </el-empty>
        </template>
      </el-table>
    </div>

    <!-- 编辑方案弹窗 -->
    <el-dialog
      v-model="editDialogVisible"
      title="编辑规避方案"
      width="540px"
      destroy-on-close
      :show-close="!saving"
      :before-close="handleEditBeforeClose"
      :close-on-click-modal="false"
      :close-on-press-escape="false"
    >
      <el-form
        ref="editFormRef"
        :model="editForm"
        :rules="editRules"
        label-width="92px"
        size="small"
        @submit.prevent
      >
        <el-form-item label="方案名称" prop="name">
          <el-input
            v-model="editForm.name"
            placeholder="请输入规避方案名称"
            maxlength="128"
            show-word-limit
            clearable
          />
        </el-form-item>
        <el-form-item label="措施说明" prop="content">
          <el-input
            v-model="editForm.content"
            type="textarea"
            :rows="5"
            placeholder="请输入规避措施说明"
            maxlength="2000"
            show-word-limit
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button size="small" :disabled="saving" @click="editDialogVisible = false">
            取消
          </el-button>
          <el-button type="primary" size="small" :loading="saving" @click="handleSubmitEdit">
            保存
          </el-button>
        </div>
      </template>
    </el-dialog>

    <!-- 方案详情抽屉 -->
    <MitigationDetailDrawer
      v-model="detailDrawerVisible"
      :mitigation-id="activeMitigationId"
      @edit="handleOpenEdit"
    />
  </div>
</template>

<script setup>
import { nextTick, onActivated, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Refresh, RefreshRight, Search } from '@element-plus/icons-vue'
import { mitigationApi } from '../api'
import { formatDateTime } from '../composables/useFormatters'
import { useMitigationRefresh } from '../composables/useMitigationRefresh'
import { extractMitigationErrorMessage, notifyMitigationChanged } from '../utils/mitigation'
import MitigationDetailDrawer from '../components/mitigation/MitigationDetailDrawer.vue'

const router = useRouter()
const route = useRoute()

const loading = ref(false)
const keyword = ref('')
const mitigations = ref([])

// 详情抽屉
const detailDrawerVisible = ref(false)
const activeMitigationId = ref(null)

// 编辑弹窗
const editDialogVisible = ref(false)
const saving = ref(false)
const editFormRef = ref(null)
const editForm = reactive({
  id: null,
  name: '',
  content: ''
})

const editRules = {
  name: [
    {
      required: true,
      validator: (_rule, value, callback) => {
        if (!String(value || '').trim()) {
          callback(new Error('请输入规避方案名称'))
          return
        }
        callback()
      },
      trigger: 'blur'
    }
  ]
}

let listLoadSeq = 0
let listLoadFailed = false

async function loadList() {
  const seq = ++listLoadSeq
  loading.value = true
  try {
    const res = await mitigationApi.list({ keyword: keyword.value })
    if (seq !== listLoadSeq) return
    mitigations.value = Array.isArray(res) ? res : []
    listLoadFailed = false
  } catch (error) {
    if (seq !== listLoadSeq) return
    console.error('Failed to load mitigation list:', error)
    ElMessage.error(extractMitigationErrorMessage(error, '获取规避方案列表失败'))
    mitigations.value = []
    listLoadFailed = true
  } finally {
    if (seq === listLoadSeq) {
      loading.value = false
    }
  }
}

function handleEditBeforeClose(done) {
  if (saving.value) return
  done()
}

function handleReset() {
  keyword.value = ''
  loadList()
}

function handleGoToVulnList() {
  router.push({
    name: 'patches-machineScan',
    query: { tab: 'vulnerability' }
  })
}

function handleOpenDetail(row) {
  if (!row?.id) return
  activeMitigationId.value = row.id
  detailDrawerVisible.value = true
}

function handleOpenEdit(row) {
  if (!row?.id) return
  editForm.id = row.id
  editForm.name = row.name || ''
  editForm.content = row.content || ''
  editDialogVisible.value = true
  nextTick(() => {
    editFormRef.value?.clearValidate()
  })
}

async function handleSubmitEdit() {
  if (!editFormRef.value || saving.value) return
  try {
    await editFormRef.value.validate()
  } catch {
    return
  }

  saving.value = true
  try {
    await mitigationApi.update(editForm.id, {
      name: editForm.name.trim(),
      content: editForm.content.trim()
    })
    notifyMitigationChanged()
    ElMessage.success('规避方案更新成功')
    editDialogVisible.value = false
  } catch (error) {
    console.error('Failed to update mitigation:', error)
    ElMessage.error(extractMitigationErrorMessage(error, '更新规避方案失败'))
  } finally {
    saving.value = false
  }
}

async function handleDelete(row) {
  if (!row?.id) return
  try {
    await ElMessageBox.confirm(
      `确定删除规避方案「${row.name}」吗？删除后，方案下所有关联记录将一并删除，关联的漏洞将恢复为未修复（若同时还关联了其他规避方案则保持已规避）。`,
      '删除规避方案',
      {
        closeOnClickModal: false,
        closeOnPressEscape: false,
        confirmButtonText: '确认删除',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )
  } catch {
    return
  }

  try {
    await mitigationApi.delete(row.id)
    notifyMitigationChanged()
    ElMessage.success('规避方案已删除')
    if (detailDrawerVisible.value && activeMitigationId.value === row.id) {
      detailDrawerVisible.value = false
      activeMitigationId.value = null
    }
  } catch (error) {
    console.error('Failed to delete mitigation:', error)
    ElMessage.error(extractMitigationErrorMessage(error, '删除规避方案失败'))
  }
}

onMounted(() => {
  const queryKeyword = Array.isArray(route.query.keyword)
    ? route.query.keyword[0]
    : route.query.keyword
  if (queryKeyword) {
    keyword.value = String(queryKeyword)
  }
  loadList()
})

useMitigationRefresh(loadList)
onActivated(() => {
  if (listLoadFailed && !loading.value) return loadList()
})
</script>

<style scoped lang="scss">
.total-summary {
  margin-left: 8px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.action-bar-spacer {
  flex: 1;
}

.text-muted {
  color: var(--el-text-color-secondary);
}

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.mb-2 {
  margin-bottom: 8px;
}

.me-1 {
  margin-right: 4px;
}
</style>
