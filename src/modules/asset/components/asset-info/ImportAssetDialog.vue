<template>
  <el-dialog
    v-model="visible"
    title="导入资产"
    width="600px"
    :close-on-click-modal="false"
    @closed="handleClosed"
    :close-on-press-escape="false"
  >
    <div class="import-content">
      <!-- 第一步：下载模板 -->
      <div class="import-step">
        <div class="import-step-label">第一步：下载导入模板</div>
        <el-button
          @click="handleDownloadTemplate"
          :disabled="!tenantId"
          :loading="downloadingTemplate"
        >
          <i class="fa fa-download" style="margin-right: 4px"></i>
          下载资产信息导入模板
        </el-button>
      </div>

      <!-- 第二步：上传文件 -->
      <div class="import-step">
        <div class="import-step-label">第二步：按模板填写数据后上传</div>
        <el-upload
          ref="uploadRef"
          :auto-upload="false"
          :limit="1"
          accept=".xlsx,.xls"
          :on-change="handleFileChange"
          :on-remove="handleFileRemove"
        >
          <el-button type="primary">
            <i class="fa fa-upload" style="margin-right: 4px"></i>
            选择文件
          </el-button>
          <template #tip>
            <div class="el-upload__tip">
              只能上传 xlsx/xls 文件。“端口”列（ANSIBLE_PORT）命中对应的 Ansible
              连接模板时会自动绑定；未命中时保留原绑定。未指定模板且分组未匹配的 Linux
              主机会使用默认连接模板，Excel 无需填写密码。导入完成后可统一下发公钥。
            </div>
          </template>
        </el-upload>
      </div>
    </div>

    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button
        type="primary"
        :loading="uploading"
        :disabled="!selectedFile"
        @click="handleUpload"
      >
        上传
      </el-button>
    </template>
  </el-dialog>

  <ExecuteResultDialog
    v-if="resultDialogVisible"
    v-model:visible="resultDialogVisible"
    :run-id="currentRunId"
    job-title="资产导入"
    @settled="handleExecuteResultSettled"
    @close="handleExecuteResultClose"
  >
    <template #actions>
      <div v-if="completedImportRunId" class="import-credential-actions">
        <span>对本次导入的所有主机：</span>
        <el-button type="primary" size="small" @click="openCredentialOperation('push_key')">
          下发公钥
        </el-button>
        <el-button size="small" @click="openCredentialOperation('change_passwd')">
          批量修改密码
        </el-button>
      </div>
    </template>
  </ExecuteResultDialog>
  <CredentialOperationDialog
    v-model="credentialDialogVisible"
    :operation="credentialOperation"
    :import-run-id="completedImportRunId"
    @settled="emit('saved')"
  />
</template>

<script setup>
import { ref, computed } from 'vue'
import { ElMessage } from 'element-plus'
import { apiService } from '@/core/api'
import { assetApi } from '../../api'
import ExecuteResultDialog from '@/modules/automation/components/job/JobListView/ExecuteResultDialog.vue'
import CredentialOperationDialog from './CredentialOperationDialog.vue'
import { isSuccessfulRunStatus } from '@/utils/taskStatus'

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false
  },
  tenantId: {
    type: String,
    default: ''
  }
})

const emit = defineEmits(['update:modelValue', 'saved'])

const visible = computed({
  get: () => props.modelValue,
  set: val => emit('update:modelValue', val)
})

const uploadRef = ref()
const selectedFile = ref(null)
const uploading = ref(false)
const downloadingTemplate = ref(false)
const resultDialogVisible = ref(false)
const currentRunId = ref('')
const savedRunId = ref('')
const completedImportRunId = ref('')
const credentialDialogVisible = ref(false)
const credentialOperation = ref('push_key')

function openCredentialOperation(operation) {
  credentialOperation.value = operation
  credentialDialogVisible.value = true
}

function createImportRunId() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID()
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, char => {
    const random = (Math.random() * 16) | 0
    const value = char === 'x' ? random : (random & 0x3) | 0x8
    return value.toString(16)
  })
}

// 文件选择变化
const handleFileChange = file => {
  selectedFile.value = file.raw
}

// 文件移除
const handleFileRemove = () => {
  selectedFile.value = null
}

// 下载导入模板
const handleDownloadTemplate = async () => {
  if (downloadingTemplate.value) return
  if (!props.tenantId) {
    ElMessage.warning('当前租户信息缺失，无法下载导入模板')
    return
  }

  downloadingTemplate.value = true
  try {
    await assetApi.downloadImportTemplate(props.tenantId)
  } catch (error) {
    console.error('下载导入模板失败:', error)
    ElMessage.error('下载导入模板失败，请稍后重试')
  } finally {
    downloadingTemplate.value = false
  }
}

// 上传
const handleUpload = async () => {
  if (uploading.value) return
  if (!selectedFile.value) {
    ElMessage.warning('请先选择文件')
    return
  }

  if (!props.tenantId) {
    ElMessage.warning('当前租户信息缺失，无法上传导入文件')
    return
  }

  uploading.value = true
  try {
    const formData = new FormData()
    formData.append('file', selectedFile.value)
    const runId = createImportRunId()

    const response = await apiService.post('/cmdb/api/cmdb/ci/import2', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
        'X-Run-Id': runId,
        'Tenant-Id': props.tenantId
      }
    })

    currentRunId.value =
      response?.headers?.get?.('X-Run-Id') ||
      response?.headers?.['x-run-id'] ||
      response?.headers?.['X-Run-Id'] ||
      runId
    completedImportRunId.value = ''
    savedRunId.value = ''
    uploading.value = false
    visible.value = false
    resultDialogVisible.value = true
    ElMessage.success(`导入任务已提交，正在打开运行结果，运行 ID: ${runId}`)
  } catch (error) {
    console.error('导入失败:', error)
    ElMessage.error(
      `导入失败: ${error.response?.data?.error || error.response?.data?.message || error.message}`
    )
  } finally {
    uploading.value = false
  }
}

function handleExecuteResultSettled(payload) {
  emitSavedForSuccessfulRun(payload)
}

function handleExecuteResultClose(payload) {
  emitSavedForSuccessfulRun(payload)
}

function emitSavedForSuccessfulRun(payload) {
  const runId = String(payload?.runId || currentRunId.value || '')
  // settled 与 close 会在同一个成功任务上连续触发，按运行 ID 确保父列表只刷新一次。
  if (!isSuccessfulRunStatus(payload?.status) || !runId || savedRunId.value === runId) return
  savedRunId.value = runId
  completedImportRunId.value = runId
  emit('saved')
}

// 弹窗关闭时重置
const handleClosed = () => {
  uploadRef.value?.clearFiles()
  selectedFile.value = null
  uploading.value = false
}
</script>

<style scoped lang="scss">
.import-credential-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}

.import-content {
  padding: 0 20px;
}

.import-step {
  margin-bottom: 24px;

  .import-step-label {
    font-size: 13px;
    color: var(--el-text-color-secondary);
    margin-bottom: 10px;
  }
}
</style>
