<template>
  <div class="yum-collect-result">
    <el-alert
      v-if="result.message"
      :title="result.message"
      :type="alertType"
      :closable="false"
      show-icon
      class="yum-collect-alert"
    />
    <el-table
      :data="result.repos"
      border
      size="small"
      :max-height="maxHeight || undefined"
      :row-class-name="getRowClassName"
      class="yum-collect-table"
    >
      <el-table-column label="名称" min-width="160" show-overflow-tooltip>
        <template #default="{ row }">
          {{ row.name || '-' }}
        </template>
      </el-table-column>
      <el-table-column label="地址" min-width="260" show-overflow-tooltip>
        <template #default="{ row }">
          {{ row.repoUrl || '-' }}
        </template>
      </el-table-column>
      <el-table-column label="状态" width="90" align="center">
        <template #default="{ row }">
          <el-tag size="small" :type="getStatusTagType(row.status)">
            {{ getStatusLabel(row.status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="包数" width="100" align="right">
        <template #default="{ row }">
          {{ row.packageCount ?? '-' }}
        </template>
      </el-table-column>
      <el-table-column label="失败原因" min-width="260" show-overflow-tooltip>
        <template #default="{ row }">
          {{ row.error || '-' }}
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  // buildYumCollectResult 的结果：{ total, success, failed, message, repos }
  result: { type: Object, required: true },
  // 运行记录整体状态（COMPLETED / FAILED / RUNNING）
  runStatus: { type: String, default: '' },
  maxHeight: { type: [String, Number], default: '' }
})

const STATUS_LABELS = { SUCCESS: '成功', FAILED: '失败', TIMEOUT: '超时' }
const STATUS_TAG_TYPES = { SUCCESS: 'success', FAILED: 'danger', TIMEOUT: 'warning' }

function normalizeStatus(status) {
  return String(status || '').trim().toUpperCase()
}

const hasFailure = computed(() => {
  const { total = 0, success = 0, failed = 0, repos = [] } = props.result || {}
  return (
    failed > 0 ||
    success < total ||
    normalizeStatus(props.runStatus) === 'FAILED' ||
    repos.some(row => normalizeStatus(row?.status) !== 'SUCCESS')
  )
})

const alertType = computed(() => (hasFailure.value ? 'error' : 'success'))

function getRowClassName({ row }) {
  return normalizeStatus(row?.status) !== 'SUCCESS' ? 'yum-collect-row--failed' : ''
}

function getStatusLabel(status) {
  return STATUS_LABELS[normalizeStatus(status)] || status || '-'
}

function getStatusTagType(status) {
  return STATUS_TAG_TYPES[normalizeStatus(status)] || 'info'
}
</script>

<style scoped>
.yum-collect-result {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 12px;
}

.yum-collect-alert :deep(.el-alert__title) {
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.5;
}

.yum-collect-table {
  width: 100%;
}

.yum-collect-table :deep(.yum-collect-row--failed) {
  --el-table-tr-bg-color: var(--el-color-danger-light-9);
  color: var(--el-color-danger);
}
</style>
