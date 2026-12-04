<template>
  <el-drawer
    :model-value="visible"
    :title="t('pipeline.schedule.title', { name: pipeline?.name || '' })"
    size="680px"
    append-to-body
    @update:model-value="emit('update:visible', $event)"
  >
    <div class="bk-cron-drawer">
      <div class="bk-cron-toolbar">
        <span class="bk-cron-hint">
          {{ t('pipeline.schedule.conflict') }}
        </span>
        <div class="bk-cron-toolbar__ops">
          <el-button size="small" type="primary" @click="openForm()">
            <i class="fas fa-plus" style="margin-right: 4px" aria-hidden="true" />
            {{ t('pipeline.schedule.new') }}
          </el-button>
          <el-button size="small" :loading="loading" @click="loadSchedules">{{ t('pipeline.schedule.refresh') }}</el-button>
        </div>
      </div>

      <el-table
        v-loading="loading"
        :data="schedules"
        size="small"
        :empty-text="t('pipeline.schedule.empty')"
      >
        <el-table-column prop="jobDesc" :label="t('pipeline.schedule.description')" min-width="150" show-overflow-tooltip />
        <el-table-column prop="scheduleConf" :label="t('pipeline.schedule.cron')" width="140" />
        <el-table-column :label="t('pipeline.schedule.status')" width="84">
          <template #default="{ row }">
            <el-tag :type="Number(row.triggerStatus) === 1 ? 'success' : 'info'" size="small" effect="plain">
              {{ Number(row.triggerStatus) === 1 ? t('pipeline.schedule.running') : t('pipeline.schedule.stopped') }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column :label="t('pipeline.schedule.actions')" width="180" fixed="right">
          <template #default="{ row }">
            <el-button
              text
              size="small"
              :type="Number(row.triggerStatus) === 1 ? 'warning' : 'success'"
              @click="toggleStatus(row)"
            >
              {{ Number(row.triggerStatus) === 1 ? t('pipeline.schedule.stop') : t('pipeline.schedule.start') }}
            </el-button>
            <el-button text size="small" type="primary" @click="openForm(row)">{{ t('pipeline.schedule.edit') }}</el-button>
            <el-button text size="small" type="danger" @click="removeSchedule(row)">{{ t('pipeline.schedule.delete') }}</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-dialog
      v-model="formVisible"
      :title="form.id ? t('pipeline.schedule.editTrigger') : t('pipeline.schedule.addTrigger')"
      width="580px"
      append-to-body
    >
      <el-form label-width="120px" size="small" require-asterisk-position="right">
        <el-form-item :label="t('pipeline.schedule.description')" required>
          <el-input v-model.trim="form.jobDesc" :placeholder="t('pipeline.schedule.descriptionExample')" />
        </el-form-item>
        <el-form-item :label="t('pipeline.schedule.cron')" required>
          <el-input v-model.trim="form.scheduleConf" :placeholder="t('pipeline.schedule.cronExample')" maxlength="100">
            <template #append>
              <el-button :icon="Calendar" @click="cronGeneratorVisible = true">{{ t('pipeline.schedule.generator') }}</el-button>
            </template>
          </el-input>
          <div class="bk-cron-form-help">
            <el-button
              link
              type="primary"
              size="small"
              :disabled="!form.scheduleConf?.trim()"
              @click="nextTimeVisible = true"
            >
              {{ t('pipeline.schedule.preview') }}
            </el-button>
          </div>
        </el-form-item>

        <template v-if="visibleParameters.length">
          <el-divider content-position="left">{{ t('pipeline.schedule.variables') }}</el-divider>
          <CronJobParamsSection :params="visibleParameters" pipeline />
        </template>
      </el-form>
      <template #footer>
        <el-button @click="formVisible = false">{{ t('pipeline.schedule.cancel') }}</el-button>
        <el-button
          type="primary"
          :loading="saving || isAnyFileUploading"
          :disabled="isAnyFileUploading"
          @click="submitForm"
        >
          {{ isAnyFileUploading ? t('pipeline.schedule.uploading') : t('pipeline.schedule.save') }}
        </el-button>
      </template>

      <CronGeneratorDialog
        v-model="cronGeneratorVisible"
        :initial-value="form.scheduleConf"
        @confirm="handleCronConfirm"
      />
      <NextExecutionTimeDialog
        v-if="nextTimeVisible"
        v-model="nextTimeVisible"
        :schedule-conf="form.scheduleConf"
        :empty-description="t('pipeline.schedule.noUpcoming')"
      />
    </el-dialog>
  </el-drawer>
</template>

<script setup>
import { t } from '@/core/i18n'
import { computed, reactive, ref, watch } from 'vue'
import { Calendar } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import CronGeneratorDialog from '@/modules/automation/components/job/CronGeneratorDialog.vue'
import CronJobParamsSection from '@/modules/automation/components/job/components/CronJobParamsSection.vue'
import NextExecutionTimeDialog from '@/modules/automation/components/job/components/NextExecutionTimeDialog.vue'
import {
  createCronJob,
  deleteCronJob,
  fetchCronJobs,
  startCronJob,
  stopCronJob,
  updateCronJob
} from '@/modules/automation/api/jao'
import {
  extractPipelineErrorMessage,
  unwrapPipelineData
} from '@/modules/automation/api/pipeline'
import {
  createPipelineCronParams,
  parseCronJobParams,
  serializePipelineCronParams
} from '@/modules/automation/utils/pipelineCronParams'
import { isHiddenPipelineVariableType } from '@/modules/automation/utils/pipelineVariableVisibility.js'

const props = defineProps({
  visible: { type: Boolean, default: false },
  pipeline: { type: Object, default: null },
  variables: { type: Array, default: () => [] }
})

const emit = defineEmits(['update:visible'])

const loading = ref(false)
const saving = ref(false)
const schedules = ref([])
const formVisible = ref(false)
const cronGeneratorVisible = ref(false)
const nextTimeVisible = ref(false)
const parameters = ref([])
const visibleParameters = computed(() =>
  parameters.value.filter(param => !isHiddenPipelineVariableType(param.type))
)

const form = reactive({
  id: '',
  jobDesc: '',
  scheduleConf: '0 0 2 * * ?',
  triggerStatus: '1'
})

const isAnyFileUploading = computed(() => parameters.value.some(param => param.uploading))

watch(
  () => [props.visible, props.pipeline?.id],
  ([open]) => {
    if (open && props.pipeline?.id) {
      void loadSchedules()
    }
  },
  { immediate: true }
)

async function loadSchedules() {
  if (!props.pipeline?.id) return
  loading.value = true
  try {
    const res = await fetchCronJobs()
    const body = unwrapPipelineData(res)
    const rows = Array.isArray(body)
      ? body
      : (Array.isArray(body?.records) ? body.records : (Array.isArray(body?.data) ? body.data : []))
    schedules.value = rows.filter(
      row =>
        String(row?.jobType || '').toLowerCase() === 'pipeline' &&
        String(row?.jobId || '') === String(props.pipeline.id)
    )
  } catch (err) {
    ElMessage.error(extractPipelineErrorMessage(err, t('pipeline.schedule.loadFailed')))
  } finally {
    loading.value = false
  }
}

function openForm(row = null) {
  cronGeneratorVisible.value = false
  nextTimeVisible.value = false
  if (row) {
    form.id = row.id
    form.jobDesc = row.jobDesc || ''
    form.scheduleConf = row.scheduleConf || '0 0 2 * * ?'
    form.triggerStatus = String(row.triggerStatus ?? '0')
  } else {
    form.id = ''
    form.jobDesc = t('pipeline.schedule.defaultName', { name: props.pipeline?.name || t('pipeline.schedule.pipeline') })
    form.scheduleConf = '0 0 2 * * ?'
    form.triggerStatus = '1'
  }
  parameters.value = createPipelineCronParams(props.variables, parseCronJobParams(row?.jobParam))
  formVisible.value = true
}

function handleCronConfirm(cronExpression) {
  if (cronExpression) {
    form.scheduleConf = cronExpression
  }
}

async function submitForm() {
  if (saving.value) return
  if (isAnyFileUploading.value) {
    ElMessage.warning(t('pipeline.schedule.waitUpload'))
    return
  }
  if (!form.jobDesc || !form.scheduleConf) {
    ElMessage.warning(t('pipeline.schedule.required'))
    return
  }

  const { jobParam, error } = serializePipelineCronParams(parameters.value)
  if (error) {
    ElMessage.warning(error)
    return
  }

  saving.value = true
  try {
    const payload = {
      ...(form.id ? { id: form.id } : {}),
      jobType: 'pipeline',
      jobId: props.pipeline.id,
      jobDesc: form.jobDesc,
      scheduleConf: form.scheduleConf,
      triggerStatus: form.triggerStatus || '1',
      appCode: '',
      logOutput: false,
      isEncrypt: false,
      jobParam
    }
    if (form.id) await updateCronJob(payload)
    else await createCronJob(payload)
    formVisible.value = false
    ElMessage.success(form.id ? t('pipeline.schedule.updated') : t('pipeline.schedule.created'))
    await loadSchedules()
  } catch (err) {
    ElMessage.error(extractPipelineErrorMessage(err, t('pipeline.schedule.saveFailed')))
  } finally {
    saving.value = false
  }
}

async function toggleStatus(row) {
  const running = Number(row.triggerStatus) === 1
  try {
    if (running) await stopCronJob(row.id)
    else await startCronJob(row.id)
    ElMessage.success(running ? t('pipeline.schedule.scheduleStopped') : t('pipeline.schedule.scheduleStarted'))
    await loadSchedules()
  } catch (err) {
    ElMessage.error(extractPipelineErrorMessage(err, t('pipeline.schedule.changeStatusFailed')))
  }
}

async function removeSchedule(row) {
  try {
    await ElMessageBox.confirm(t('pipeline.schedule.deleteConfirm', { name: row.jobDesc || row.scheduleConf }), t('pipeline.schedule.deleteTitle'), {
      type: 'warning'
    })
    await deleteCronJob(row.id)
    ElMessage.success(t('pipeline.schedule.deleted'))
    await loadSchedules()
  } catch (err) {
    if (err !== 'cancel') {
      ElMessage.error(extractPipelineErrorMessage(err, t('pipeline.schedule.deleteFailed')))
    }
  }
}
</script>

<style scoped lang="scss">
.bk-cron-drawer {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.bk-cron-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.bk-cron-hint {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.bk-cron-toolbar__ops {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}

.bk-cron-form-help {
  margin-top: 4px;
  line-height: 1.4;
}

</style>
