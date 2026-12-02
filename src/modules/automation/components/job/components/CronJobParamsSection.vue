<template>
  <template v-for="(param, index) in params" :key="param.name || index">
    <el-form-item :label="param.label || param.name" :required="pipeline && param.required">
      <AcmDeviceSelector
        v-if="param.type === 'host'"
        v-model="param.defaultValue"
        ci-types="[auto]"
        :options="pipeline ? pipelineHostSelectorOptions : hostSelectorOptions"
      />
      <el-select
        v-else-if="pipeline && param.type === 'select'"
        v-model="param.defaultValue"
        clearable
        class="pipeline-param-select"
      >
        <el-option v-for="option in param.options" :key="option" :label="option" :value="option" />
      </el-select>
      <el-switch v-else-if="pipeline && param.type === 'boolean'" v-model="param.defaultValue" />
      <div v-else-if="pipeline && param.type === 'file'" class="pipeline-param-file">
        <label class="pipeline-param-file__pick">
          <input
            type="file"
            :aria-label="t('automation.schedule.pipelineParamChooseFile', { name: param.label })"
            :disabled="param.uploading"
            @change="uploadFile(param, $event)"
          />
          {{ t('automation.schedule.pipelineParamChooseFile', { name: param.label }) }}
        </label>
        <span v-if="param.uploading" role="status">
          {{ t('automation.schedule.pipelineParamUploading') }}
        </span>
        <span v-else-if="param.fileName || param.defaultValue">
          {{
            param.fileName ||
            t('automation.schedule.pipelineParamFileId', { id: param.defaultValue })
          }}
        </span>
      </div>
      <el-input
        v-else
        v-model="param.defaultValue"
        :type="
          pipeline && param.secret
            ? 'password'
            : pipeline && param.type === 'text'
              ? 'textarea'
              : 'text'
        "
        :placeholder="
          t('automation.schedule.paramPlaceholder', { name: param.label || param.name })
        "
      />
      <div v-if="param.description" class="param-desc">{{ param.description }}</div>
    </el-form-item>
  </template>
</template>

<script setup>
import { t } from '@/core/i18n'
import { ElMessage } from 'element-plus'
import {
  extractPipelineErrorMessage,
  unwrapPipelineData,
  uploadPipelineFile
} from '@/modules/automation/api/pipeline'
import AcmDeviceSelector from '@/modules/automation/components/job/schedule/components/AcmDeviceSelector.vue'

const props = defineProps({
  params: {
    type: Array,
    default: () => []
  },
  pipeline: {
    type: Boolean,
    default: false
  }
})

const hostSelectorOptions = {
  selectMode: 'host,group,tag,input,recently',
  selector: 'multiple',
  get label() {
    return t('automation.schedule.chooseHost')
  }
}

const pipelineHostSelectorOptions = {
  ...hostSelectorOptions,
  selectMode: 'host',
  get label() {
    return t('automation.schedule.chooseHost')
  }
}

async function uploadFile(param, event) {
  const input = event.target
  const file = input.files?.[0]
  if (!file || param.uploading) return
  input.value = ''
  param.uploading = true
  try {
    const meta = unwrapPipelineData(await uploadPipelineFile(file))
    if (!props.params.includes(param)) return
    if (!meta?.id) throw new Error(t('automation.schedule.pipelineParamUploadFailed'))
    param.defaultValue = String(meta.id)
    param.fileName = meta.name || file.name
  } catch (error) {
    if (props.params.includes(param)) {
      ElMessage.error(
        extractPipelineErrorMessage(error, t('automation.schedule.pipelineParamUploadFailed'))
      )
    }
  } finally {
    param.uploading = false
  }
}
</script>

<style scoped>
.param-desc {
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}

.pipeline-param-select {
  width: 100%;
}

.pipeline-param-file {
  display: flex;
  align-items: center;
  gap: 8px;
}

.pipeline-param-file__pick {
  position: relative;
  padding: 0 8px;
  border: 1px solid var(--el-border-color);
  border-radius: var(--el-border-radius-base);
  cursor: pointer;
}

.pipeline-param-file__pick:focus-within {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 2px;
}

.pipeline-param-file__pick input {
  position: absolute;
  inset: 0;
  width: 100%;
  opacity: 0;
  cursor: inherit;
}
</style>
