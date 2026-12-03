<template>
  <div class="team-module-perm">
    <div class="ops-filter-bar">
      <el-form inline size="small" @submit.prevent>
        <el-form-item :label="t('pipeline.permissions.keyword')">
          <el-input
            v-model.trim="keyword"
            clearable
            style="width: 240px"
            :placeholder="t('pipeline.permissions.search', { module: moduleLabel })"
          >
            <template #prefix>
              <el-icon><Search /></el-icon>
            </template>
          </el-input>
        </el-form-item>
        <el-form-item>
          <el-button @click="keyword = ''">{{ t('pipeline.permissions.reset') }}</el-button>
        </el-form-item>
      </el-form>
    </div>

    <div class="ops-action-bar">
      <el-tag
        :type="loadError ? 'danger' : loading ? 'info' : hasPendingChanges ? 'warning' : 'success'"
        size="small"
      >
        <i
          class="fa"
          :class="loadError || hasPendingChanges ? 'fa-exclamation-circle' : 'fa-check-circle'"
          style="margin-right: 4px"
        />
        {{
          loading
            ? t('pipeline.permissions.loading')
            : loadError
              ? t('pipeline.permissions.loadStatusFailed')
              : hasPendingChanges
                ? t('pipeline.permissions.pending', { count: changedRowIds.length })
                : t('pipeline.permissions.synced')
        }}
      </el-tag>
      <el-button
        type="primary"
        size="small"
        :disabled="!hasPendingChanges || loading || saving"
        :loading="saving"
        @click="handleSave"
      >
        <i class="fa fa-save" style="margin-right: 4px" />
        {{ t('pipeline.permissions.save') }}
      </el-button>
      <el-button
        size="small"
        plain
        :disabled="!hasPendingChanges || loading || saving"
        @click="handleUndo"
      >
        <i class="fa fa-undo" style="margin-right: 4px" />
        {{ t('pipeline.permissions.undo') }}
      </el-button>
      <span style="flex: 1" />
      <span class="perm-legend">
        <strong>R</strong> {{ t('pipeline.permissions.readLegend') }} · <strong>W</strong> {{ t('pipeline.permissions.writeLegend') }} · <strong>X</strong> {{ t('pipeline.permissions.executeLegend') }}
      </span>
      <el-button
        class="toolbar-icon-btn"
        circle
        size="small"
        :loading="loading"
        :disabled="saving || loading"
        :title="t('pipeline.permissions.refresh')"
        @click="handleRefresh"
      >
        <el-icon v-show="!loading"><Refresh /></el-icon>
      </el-button>
    </div>

    <el-alert v-if="loadError" :title="loadError" type="error" :closable="false" show-icon>
      <el-button link type="primary" @click="loadData">{{ t('pipeline.permissions.reload') }}</el-button>
    </el-alert>

    <div class="ops-table-wrapper" v-loading="loading">
      <el-table
        :data="pagedRows"
        row-key="id"
        size="small"
        max-height="calc(100vh - 350px)"
        :row-class-name="rowClassName"
        :empty-text="t('pipeline.permissions.empty')"
      >
        <el-table-column :label="t('pipeline.permissions.name', { module: moduleLabel })" min-width="220" fixed="left" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="perm-resource-name">
              <i :class="module === 'PIPELINE' ? 'fas fa-stream' : 'fas fa-file-code'" aria-hidden="true" />
              {{ row.displayName }}
            </span>
          </template>
        </el-table-column>

        <el-table-column
          v-for="teamName in teamColumns"
          :key="teamName"
          :label="teamName"
          min-width="156"
          align="center"
        >
          <template #default="{ row }">
            <div class="perm-btn-group">
              <button
                v-for="perm in ['r', 'w', 'x']"
                :key="perm"
                type="button"
                class="perm-chip"
                :class="{ 'is-active': hasPermission(row, teamName, perm) }"
                :title="permTitle(perm)"
                :disabled="saving"
                @click="togglePermission(row, teamName, perm)"
              >
                {{ perm.toUpperCase() }}
              </button>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <div v-if="!loadError && filteredRows.length > 0" class="ops-pagination-wrapper">
      <el-pagination
        v-model:current-page="currentPage"
        v-model:page-size="pageSize"
        :page-sizes="[10, 20, 50, 100]"
        :total="filteredRows.length"
        layout="total, sizes, prev, pager, next"
        background
        @size-change="currentPage = 1"
      />
    </div>
  </div>
</template>

<script setup>
import { t } from '@/core/i18n'
import { computed, onMounted, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Refresh, Search } from '@element-plus/icons-vue'
import {
  extractPipelineErrorMessage,
  fetchPipelinePermissionTable,
  savePipelinePermissionTable,
  unwrapPipelineData
} from '@/modules/automation/api/pipeline'

const props = defineProps({
  module: {
    type: String,
    required: true,
    validator: v => ['PIPELINE', 'SCRIPT'].includes(v)
  }
})

const moduleLabel = computed(() => (props.module === 'PIPELINE' ? t('pipeline.permissions.pipeline') : t('pipeline.permissions.scriptOrJob')))

const loading = ref(false)
const saving = ref(false)
const loadError = ref('')
const keyword = ref('')
const currentPage = ref(1)
const pageSize = ref(20)

const rawRows = ref([])
const originalRows = ref([])
const tableRows = ref([])
const teamColumns = ref([])
const changedRowIds = ref([])

const hasPendingChanges = computed(() => changedRowIds.value.length > 0)

const filteredRows = computed(() => {
  const needle = keyword.value.toLowerCase()
  if (!needle) return tableRows.value
  return tableRows.value.filter(row => row.displayName.toLowerCase().includes(needle))
})

const pagedRows = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value
  return filteredRows.value.slice(start, start + pageSize.value)
})

watch(keyword, () => {
  currentPage.value = 1
})

watch(
  () => props.module,
  () => {
    void loadData()
  }
)

onMounted(() => {
  void loadData()
})

function cloneDeep(val) {
  return JSON.parse(JSON.stringify(val))
}

function getPermissionSignature(teamInfo = []) {
  return JSON.stringify(
    [...teamInfo]
      .filter(team => Array.isArray(team?.permission) && team.permission.length > 0)
      .map(team => ({
        teamName: team.teamName,
        permission: [...team.permission].sort()
      }))
      .sort((a, b) => String(a.teamName || '').localeCompare(String(b.teamName || '')))
  )
}

function buildTableState(rows = []) {
  const teams = new Set()
  rows.forEach(row => {
    ;(row.teamInfo || []).forEach(t => {
      if (t?.teamName) teams.add(t.teamName)
    })
  })
  teamColumns.value = Array.from(teams)

  tableRows.value = rows.map(row => {
    const viewRow = {
      id: row.id,
      displayName: String(row.name || row.title || row.groupInfo || row.id || t('pipeline.permissions.untitled'))
    }
    teamColumns.value.forEach(teamName => {
      const hit = (row.teamInfo || []).find(t => t.teamName === teamName)
      viewRow[teamName] = Array.isArray(hit?.permission) ? [...hit.permission] : []
    })
    return viewRow
  })
}

function updateRowDirtyState(rowId) {
  const curr = rawRows.value.find(r => r.id === rowId)
  const orig = originalRows.value.find(r => r.id === rowId)
  const dirty = getPermissionSignature(curr?.teamInfo) !== getPermissionSignature(orig?.teamInfo)
  const set = new Set(changedRowIds.value)
  if (dirty) set.add(rowId)
  else set.delete(rowId)
  changedRowIds.value = Array.from(set)
}

function hasPermission(row, teamName, perm) {
  const list = row[teamName]
  return Array.isArray(list) && list.includes(perm)
}

function permTitle(perm) {
  if (perm === 'r') return t('pipeline.permissions.read')
  if (perm === 'w') return t('pipeline.permissions.write')
  return t('pipeline.permissions.execute')
}

function togglePermission(row, teamName, perm) {
  if (saving.value) return
  const target = rawRows.value.find(r => r.id === row.id)
  if (!target) return
  if (!Array.isArray(target.teamInfo)) target.teamInfo = []
  let teamInfo = target.teamInfo.find(t => t.teamName === teamName)
  if (!teamInfo) {
    teamInfo = { teamName, permission: [] }
    target.teamInfo.push(teamInfo)
  }
  if (!Array.isArray(teamInfo.permission)) teamInfo.permission = []

  const active = hasPermission(row, teamName, perm)
  if (active) {
    if (perm === 'r') {
      teamInfo.permission = teamInfo.permission.filter(p => !['r', 'w', 'x'].includes(p))
    } else {
      teamInfo.permission = teamInfo.permission.filter(p => p !== perm)
    }
  } else {
    if (!teamInfo.permission.includes('r')) teamInfo.permission.push('r')
    if (perm !== 'r' && !teamInfo.permission.includes(perm)) {
      teamInfo.permission.push(perm)
    }
  }

  row[teamName] = [...teamInfo.permission]
  updateRowDirtyState(row.id)
}

function rowClassName({ row }) {
  return changedRowIds.value.includes(row.id) ? 'is-dirty-row' : ''
}

async function loadData() {
  if (loading.value || saving.value) return
  loading.value = true
  loadError.value = ''
  try {
    const res = await fetchPipelinePermissionTable(props.module)
    const body = unwrapPipelineData(res)
    const rows = Array.isArray(body) ? body : (Array.isArray(body?.records) ? body.records : [])
    originalRows.value = cloneDeep(rows)
    rawRows.value = cloneDeep(rows)
    changedRowIds.value = []
    buildTableState(rawRows.value)
  } catch (err) {
    loadError.value = extractPipelineErrorMessage(err, t('pipeline.permissions.loadFailed', { module: moduleLabel.value }))
  } finally {
    loading.value = false
  }
}

async function handleSave() {
  if (!hasPendingChanges.value || saving.value) return
  const payload = cloneDeep(rawRows.value)
  saving.value = true
  try {
    await savePipelinePermissionTable(props.module, payload)
    originalRows.value = cloneDeep(payload)
    changedRowIds.value = []
    ElMessage.success(t('pipeline.permissions.saved', { module: moduleLabel.value }))
  } catch (err) {
    ElMessage.error(extractPipelineErrorMessage(err, t('pipeline.permissions.saveFailed')))
  } finally {
    saving.value = false
  }
}

function handleUndo() {
  if (!hasPendingChanges.value || saving.value) return
  rawRows.value = cloneDeep(originalRows.value)
  changedRowIds.value = []
  buildTableState(rawRows.value)
}

async function handleRefresh() {
  if (loading.value || saving.value) return
  if (!hasPendingChanges.value) {
    void loadData()
    return
  }
  try {
    await ElMessageBox.confirm(t('pipeline.permissions.discardConfirm'), t('pipeline.permissions.refreshTitle'), {
      type: 'warning'
    })
    void loadData()
  } catch {
    /* cancelled */
  }
}

defineExpose({
  hasPendingChanges
})
</script>

<style scoped lang="scss">
.team-module-perm {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.perm-legend {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  margin-right: 8px;
}

.perm-resource-name {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;

  i {
    color: var(--el-color-primary);
  }
}

.perm-btn-group {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.perm-chip {
  width: 28px;
  height: 24px;
  border-radius: 4px;
  border: 1px solid var(--el-border-color);
  background: var(--el-bg-color);
  color: var(--el-text-color-secondary);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;

  &:hover:not(:disabled) {
    border-color: var(--el-color-primary);
    color: var(--el-color-primary);
  }

  &.is-active {
    border-color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

:deep(.is-dirty-row) {
  background-color: var(--el-color-warning-light-9) !important;
}
</style>
