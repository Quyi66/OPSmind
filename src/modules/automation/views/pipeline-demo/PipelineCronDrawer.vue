<template>
  <el-drawer
    :model-value="visible"
    :title="`定时触发管理 · ${pipeline?.name || ''}`"
    size="680px"
    append-to-body
    @update:model-value="emit('update:visible', $event)"
  >
    <div class="bk-cron-drawer">
      <div class="bk-cron-toolbar">
        <span class="bk-cron-hint">
          定时触发遇到并发冲突时自动跳过本次执行。
        </span>
        <div class="bk-cron-toolbar__ops">
          <el-button size="small" type="primary" @click="openForm()">
            <i class="fas fa-plus" style="margin-right: 4px" aria-hidden="true" />
            新建定时
          </el-button>
          <el-button size="small" :loading="loading" @click="loadSchedules">刷新</el-button>
        </div>
      </div>

      <el-table
        v-loading="loading"
        :data="schedules"
        size="small"
        empty-text="当前流水线暂未配置定时触发"
      >
        <el-table-column prop="jobDesc" label="任务说明" min-width="150" show-overflow-tooltip />
        <el-table-column prop="scheduleConf" label="Cron 表达式" width="140" />
        <el-table-column label="状态" width="84">
          <template #default="{ row }">
            <el-tag :type="Number(row.triggerStatus) === 1 ? 'success' : 'info'" size="small" effect="plain">
              {{ Number(row.triggerStatus) === 1 ? '运行中' : '已停止' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="180" fixed="right">
          <template #default="{ row }">
            <el-button
              text
              size="small"
              :type="Number(row.triggerStatus) === 1 ? 'warning' : 'success'"
              @click="toggleStatus(row)"
            >
              {{ Number(row.triggerStatus) === 1 ? '停止' : '启动' }}
            </el-button>
            <el-button text size="small" type="primary" @click="openForm(row)">编辑</el-button>
            <el-button text size="small" type="danger" @click="removeSchedule(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-dialog
      v-model="formVisible"
      :title="form.id ? '编辑定时触发' : '新建定时触发'"
      width="580px"
      append-to-body
    >
      <el-form label-width="120px" size="small" require-asterisk-position="right">
        <el-form-item label="任务说明" required>
          <el-input v-model.trim="form.jobDesc" placeholder="如：每日凌晨自动执行" />
        </el-form-item>
        <el-form-item label="Cron 表达式" required>
          <el-input v-model.trim="form.scheduleConf" placeholder="如：0 0 2 * * ?" maxlength="100">
            <template #append>
              <el-button :icon="Calendar" @click="cronGeneratorVisible = true">生成器</el-button>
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
              预览下次执行时间
            </el-button>
          </div>
        </el-form-item>

        <template v-if="parameters.length">
          <el-divider content-position="left">流水线变量参数</el-divider>
          <CronJobParamsSection :params="parameters" pipeline />
        </template>
      </el-form>
      <template #footer>
        <el-button @click="formVisible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="saving || isAnyFileUploading"
          :disabled="isAnyFileUploading"
          @click="submitForm"
        >
          {{ isAnyFileUploading ? '文件上传中...' : '保存' }}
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
        empty-description="暂无预计触发时间"
      />
    </el-dialog>
  </el-drawer>
</template>

<script setup>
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
    ElMessage.error(extractPipelineErrorMessage(err, '获取定时任务列表失败'))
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
    form.jobDesc = `${props.pipeline?.name || '流水线'} 定时执行`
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
    ElMessage.warning('文件正在上传中，请稍候再保存')
    return
  }
  if (!form.jobDesc || !form.scheduleConf) {
    ElMessage.warning('请填写任务说明和 Cron 表达式')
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
    ElMessage.success(form.id ? '定时任务已更新' : '定时任务已创建')
    await loadSchedules()
  } catch (err) {
    ElMessage.error(extractPipelineErrorMessage(err, '保存定时任务失败'))
  } finally {
    saving.value = false
  }
}

async function toggleStatus(row) {
  const running = Number(row.triggerStatus) === 1
  try {
    if (running) await stopCronJob(row.id)
    else await startCronJob(row.id)
    ElMessage.success(running ? '定时任务已停止' : '定时任务已启动')
    await loadSchedules()
  } catch (err) {
    ElMessage.error(extractPipelineErrorMessage(err, '更新定时任务状态失败'))
  }
}

async function removeSchedule(row) {
  try {
    await ElMessageBox.confirm(`确认删除定时任务「${row.jobDesc || row.scheduleConf}」？`, '删除定时任务', {
      type: 'warning'
    })
    await deleteCronJob(row.id)
    ElMessage.success('定时任务已删除')
    await loadSchedules()
  } catch (err) {
    if (err !== 'cancel') {
      ElMessage.error(extractPipelineErrorMessage(err, '删除定时任务失败'))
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
