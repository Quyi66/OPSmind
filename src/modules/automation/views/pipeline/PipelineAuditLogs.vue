<template>
  <section class="pipeline-audit-logs">
    <div class="pipeline-audit-logs__bar">
      <div v-if="!pipelineId" class="pipeline-audit-logs__filters">
        <el-input
          v-model.trim="filters.keyword"
          size="small"
          clearable
          style="width: 190px"
          :placeholder="t('pipeline.audit.search')"
          @keyup.enter="onSearch"
          @clear="onSearch"
        >
          <template #prefix><i class="fas fa-search" aria-hidden="true" /></template>
        </el-input>
        <el-select
          v-model="filters.action"
          size="small"
          clearable
          style="width: 140px"
          :placeholder="t('pipeline.audit.allActions')"
          @change="onSearch"
        >
          <el-option
            v-for="item in ACTION_OPTIONS"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>
        <el-input
          v-model.trim="filters.operator"
          size="small"
          clearable
          style="width: 140px"
          :placeholder="t('pipeline.audit.operatorPlaceholder')"
          @keyup.enter="onSearch"
          @clear="onSearch"
        />
        <el-button type="primary" size="small" :loading="loading" @click="onSearch">
          {{ t('pipeline.audit.searchButton') }}
        </el-button>
        <el-button size="small" @click="onReset">{{ t('pipeline.audit.reset') }}</el-button>
      </div>
      <div v-else class="pipeline-audit-logs__title">
        <strong>{{ t('pipeline.audit.title', { total }) }}</strong>
      </div>

      <el-button size="small" :loading="loading" @click="loadLogs">
        <i class="fas fa-sync-alt me-1" aria-hidden="true" />
        {{ t('pipeline.audit.refresh') }}
      </el-button>
    </div>

    <el-alert
      v-if="loadError"
      :title="loadError"
      type="error"
      show-icon
      :closable="false"
      style="margin-bottom: 10px"
    />

    <el-table
      v-loading="loading"
      :data="records"
      row-key="id"
      size="small"
      :empty-text="t('pipeline.audit.empty')"
    >
      <el-table-column :label="t('pipeline.audit.time')" width="165">
        <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
      </el-table-column>
      <el-table-column :label="t('pipeline.audit.action')" width="115">
        <template #default="{ row }">
          <el-tag :type="actionMeta(row.action).type" size="small" effect="plain">
            {{ actionMeta(row.action).label }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column v-if="!pipelineId" :label="t('pipeline.audit.pipeline')" min-width="160" show-overflow-tooltip>
        <template #default="{ row }">
          <el-button
            v-if="row.pipelineId"
            text
            type="primary"
            size="small"
            class="pipeline-audit-logs__link"
            :disabled="openingTarget"
            @click="emit('open-target', { pipelineId: row.pipelineId })"
          >
            {{ row.pipelineName || row.pipelineId }}
          </el-button>
          <span v-else>{{ row.pipelineName || '-' }}</span>
        </template>
      </el-table-column>
      <el-table-column :label="t('pipeline.audit.operator')" width="120" show-overflow-tooltip>
        <template #default="{ row }">
          <el-tag v-if="row.operator === 'CRON'" size="small" type="info" effect="plain">{{ t('pipeline.audit.cron') }}</el-tag>
          <el-tag v-else-if="row.operator === 'API'" size="small" type="info" effect="plain">{{ t('pipeline.audit.api') }}</el-tag>
          <span v-else>{{ row.operator || '-' }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="detail" :label="t('pipeline.audit.details')" min-width="240" show-overflow-tooltip>
        <template #default="{ row }">{{ row.detail || '-' }}</template>
      </el-table-column>
      <el-table-column :label="t('pipeline.audit.build')" width="110" align="right">
        <template #default="{ row }">
          <el-button
            v-if="row.buildId"
            text
            type="primary"
            size="small"
            :disabled="openingTarget"
            @click="emit('open-target', { pipelineId: row.pipelineId || pipelineId, buildId: row.buildId })"
          >
            {{ t('pipeline.audit.viewBuild') }}
          </el-button>
          <span v-else class="pipeline-audit-logs__muted">-</span>
        </template>
      </el-table-column>
    </el-table>

    <div class="pipeline-audit-logs__pager">
      <el-pagination
        v-model:current-page="page"
        v-model:page-size="size"
        :total="total"
        :page-sizes="[10, 20, 50, 100]"
        layout="total, sizes, prev, pager, next"
        size="small"
        @current-change="loadLogs"
        @size-change="onPageSizeChange"
      />
    </div>
  </section>
</template>

<script setup>
import { message, messageRef } from '@/core/i18n/feedback'
import { currentLocale, t } from '@/core/i18n'
import { computed, reactive, ref, watch } from 'vue'
import {
  extractPipelineErrorMessage,
  fetchAllPipelineLogs,
  fetchPipelineLogs,
  unwrapPipelineData
} from '@/modules/automation/api/pipeline'

const ACTION_META = {
  CREATE: { get label() { return t('pipeline.audit.create') }, type: 'success' },
  UPDATE: { get label() { return t('pipeline.audit.update') }, type: 'primary' },
  DELETE: { get label() { return t('pipeline.audit.trash') }, type: 'warning' },
  PURGE: { get label() { return t('pipeline.audit.purge') }, type: 'danger' },
  RESTORE: { get label() { return t('pipeline.audit.restore') }, type: 'success' },
  ENABLE: { get label() { return t('pipeline.audit.enable') }, type: 'success' },
  DISABLE: { get label() { return t('pipeline.audit.disable') }, type: 'info' },
  ROLLBACK: { get label() { return t('pipeline.audit.rollback') }, type: 'warning' },
  MOVE_GROUP: { get label() { return t('pipeline.audit.moveGroup') }, type: 'info' },
  START: { get label() { return t('pipeline.audit.start') }, type: 'primary' },
  CANCEL: { get label() { return t('pipeline.audit.cancel') }, type: 'warning' },
  RETRY: { get label() { return t('pipeline.audit.retry') }, type: 'primary' },
  REVIEW: { get label() { return t('pipeline.audit.review') }, type: 'warning' }
}

const ACTION_OPTIONS = computed(() => Object.entries(ACTION_META).map(([value, meta]) => ({
  value,
  label: meta.label
})))

const props = defineProps({
  pipelineId: {
    type: String,
    default: ''
  },
  openingTarget: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['open-target'])

const loading = ref(false)
const loadError = messageRef()
const records = ref([])
const total = ref(0)
const page = ref(1)
const size = ref(20)

const filters = reactive({
  keyword: '',
  action: '',
  operator: ''
})

let requestSeq = 0

function actionMeta(action) {
  const key = String(action || '').trim().toUpperCase()
  return ACTION_META[key] || { label: key || '-', type: 'info' }
}

function formatDateTime(value) {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  if (currentLocale.value === 'en-US') {
    return date.toLocaleString(currentLocale.value, { dateStyle: 'short', timeStyle: 'medium' })
  }
  const pad = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

async function loadLogs() {
  const seq = ++requestSeq
  loading.value = true
  loadError.value = ''
  try {
    const res = props.pipelineId
      ? await fetchPipelineLogs(props.pipelineId, { page: page.value, size: size.value })
      : await fetchAllPipelineLogs({
          keyword: filters.keyword,
          action: filters.action,
          operator: filters.operator,
          page: page.value,
          size: size.value
        })
    if (seq !== requestSeq) return
    const body = unwrapPipelineData(res) || {}
    records.value = Array.isArray(body.records) ? body.records : Array.isArray(body) ? body : []
    total.value = Number.isInteger(body.total) ? body.total : records.value.length
  } catch (err) {
    if (seq !== requestSeq) return
    loadError.value = extractPipelineErrorMessage(err, '') || message('pipeline.audit.loadFailed')
    records.value = []
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

function onSearch() {
  page.value = 1
  void loadLogs()
}

function onReset() {
  filters.keyword = ''
  filters.action = ''
  filters.operator = ''
  page.value = 1
  void loadLogs()
}

function onPageSizeChange() {
  page.value = 1
  void loadLogs()
}

watch(
  () => props.pipelineId,
  () => {
    page.value = 1
    records.value = []
    total.value = 0
    void loadLogs()
  },
  { immediate: true }
)

defineExpose({ reload: loadLogs })
</script>

<style scoped lang="scss">
.pipeline-audit-logs {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.pipeline-audit-logs__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.pipeline-audit-logs__filters {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.pipeline-audit-logs__title {
  font-size: 14px;
  color: var(--el-text-color-primary);
}

.pipeline-audit-logs__link {
  padding: 0;
  height: auto;
}

.pipeline-audit-logs__muted {
  color: var(--el-text-color-placeholder);
}

.pipeline-audit-logs__pager {
  display: flex;
  justify-content: flex-end;
  padding-top: 6px;
}
</style>
