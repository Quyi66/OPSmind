<template>
  <el-dialog
    v-model="visible"
    :title="dialogTitle"
    width="840px"
    :close-on-click-modal="false"
    :close-on-press-escape="false"
    :show-close="!saving"
    :before-close="handleBeforeClose"
  >
    <el-form
      ref="formRef"
      :model="form"
      :rules="formRules"
      :disabled="readonly || saving"
      :validate-on-rule-change="false"
      label-width="120px"
      class="business-form"
      @submit.prevent
    >
      <!-- 基本信息 -->
      <div class="section-title">{{ t('asset.businessBasicSection') }}</div>
      <el-form-item :label="t('asset.businessName')" prop="business">
        <el-input
          v-model="form.business"
          :maxlength="BUSINESS_NAME_MAX_LENGTH"
          show-word-limit
          clearable
          :placeholder="t('asset.businessNamePlaceholder')"
        />
        <div v-if="derivedTagName" class="field-hint">
          {{ t('asset.businessNameTagHint', { tag: derivedTagName }) }}
        </div>
        <el-alert
          v-if="isRenamed"
          type="warning"
          :closable="false"
          show-icon
          class="rename-alert"
          :title="t('asset.businessRenameWarning')"
        />
      </el-form-item>

      <!-- 探活配置 -->
      <div class="section-title section-title--with-switch">
        <span>{{ t('asset.businessProbeSection') }}</span>
        <el-switch
          v-model="form.probeEnabled"
          :active-text="t('asset.businessProbeEnabled')"
          :inactive-text="t('asset.businessNoProbe')"
        />
      </div>

      <template v-if="form.probeEnabled">
        <el-form-item :label="t('asset.businessProbeType')" prop="probeType">
          <el-radio-group v-model="form.probeType">
            <el-radio value="http">HTTP / HTTPS</el-radio>
            <el-radio value="tcp">{{ t('asset.businessProbeTcp') }}</el-radio>
            <el-radio value="host">{{ t('asset.businessProbeHost') }}</el-radio>
          </el-radio-group>
          <div v-if="form.probeType === 'host'" class="field-hint">
            {{ t('asset.businessProbeHostHint') }}
          </div>
        </el-form-item>

        <el-form-item
          v-if="form.probeType !== 'host'"
          :label="t('asset.businessProbePort')"
          prop="probePort"
        >
          <el-input-number
            v-model="form.probePort"
            :min="1"
            :max="65535"
            :precision="0"
            :value-on-clear="null"
            controls-position="right"
            :placeholder="t('asset.businessProbePortPlaceholder')"
            style="width: 220px"
          />
          <div class="field-hint">{{ t('asset.businessProbePortHint') }}</div>
        </el-form-item>

        <template v-if="form.probeType === 'http'">
          <el-form-item :label="t('asset.businessProbePath')" prop="probePath">
            <el-input
              v-model="form.probePath"
              clearable
              :placeholder="t('asset.businessProbePathPlaceholder')"
            />
            <div class="field-hint">{{ t('asset.businessProbePathHint') }}</div>
          </el-form-item>

          <el-form-item :label="t('asset.businessProbeExpectStatus')" prop="probeExpectStatus">
            <el-input
              v-model="form.probeExpectStatus"
              clearable
              :placeholder="t('asset.businessProbeExpectStatusPlaceholder')"
              style="width: 260px"
            />
            <div class="field-hint">{{ t('asset.businessProbeExpectStatusHint') }}</div>
          </el-form-item>
        </template>

        <div class="form-grid-3">
          <el-form-item :label="t('asset.businessProbeTimeout')" prop="probeTimeout" label-width="120px">
            <el-input-number
              v-model="form.probeTimeout"
              :min="1"
              :max="60"
              :precision="0"
              :value-on-clear="null"
              controls-position="right"
              :placeholder="t('asset.businessDefaultValue', { value: 10 })"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item :label="t('asset.businessProbeRetries')" prop="probeRetries" label-width="96px">
            <el-input-number
              v-model="form.probeRetries"
              :min="0"
              :max="100"
              :precision="0"
              :value-on-clear="null"
              controls-position="right"
              :placeholder="t('asset.businessDefaultValue', { value: 2 })"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item :label="t('asset.businessProbeInterval')" prop="probeInterval" label-width="112px">
            <el-input-number
              v-model="form.probeInterval"
              :min="1"
              :max="300"
              :precision="0"
              :value-on-clear="null"
              controls-position="right"
              :placeholder="t('asset.businessDefaultValue', { value: 10 })"
              style="width: 100%"
            />
          </el-form-item>
        </div>
        <div class="field-hint field-hint--indented">
          {{ t('asset.businessProbeRetryHint', { seconds: estimatedProbeWaitSeconds }) }}
        </div>
      </template>

      <!-- 重启配置 -->
      <div class="section-title">{{ t('asset.businessRestartSection') }}</div>

      <el-form-item :label="t('asset.businessRestartType')" prop="restartType">
        <el-radio-group v-model="form.restartType">
          <el-radio value="none">{{ t('asset.businessNoRestart') }}</el-radio>
          <el-radio value="reboot">{{ t('asset.businessRestartReboot') }}</el-radio>
          <el-radio value="service">{{ t('asset.businessRestartService') }}</el-radio>
          <el-radio value="command" :disabled="!isAdmin">
            {{ t('asset.businessRestartCommand') }}
            <el-tag
              v-if="!isAdmin"
              size="small"
              type="warning"
              effect="plain"
              style="margin-left: 4px"
            >
              {{ t('asset.businessAdminOnly') }}
            </el-tag>
          </el-radio>
        </el-radio-group>
        <div v-if="!isAdmin" class="field-hint">
          {{ t('asset.businessCommandAdminOnlyHint') }}
        </div>
      </el-form-item>

      <el-form-item
        v-if="form.restartType === 'service'"
        :label="t('asset.businessRestartServiceName')"
        prop="restartService"
      >
        <el-input
          v-model="form.restartService"
          clearable
          :placeholder="t('asset.businessRestartServicePlaceholder')"
        />
        <div class="field-hint">{{ t('asset.businessRestartServiceHint') }}</div>
      </el-form-item>

      <el-form-item
        v-if="form.restartType === 'command'"
        :label="t('asset.businessRestartCommandContent')"
        prop="restartCommand"
      >
        <el-input
          v-model="form.restartCommand"
          type="textarea"
          :rows="5"
          :maxlength="COMMAND_MAX_LENGTH"
          show-word-limit
          :disabled="readonly || !isAdmin"
          class="command-textarea"
          :placeholder="t('asset.businessRestartCommandPlaceholder')"
        />
        <div class="field-hint">{{ t('asset.businessRestartCommandHint') }}</div>
      </el-form-item>

      <div v-if="form.restartType !== 'none'" class="form-grid-2">
        <el-form-item
          v-if="form.restartType === 'reboot'"
          :label="t('asset.businessRebootTimeout')"
          prop="rebootTimeout"
        >
          <el-input-number
            v-model="form.rebootTimeout"
            :min="60"
            :max="3600"
            :precision="0"
            :value-on-clear="null"
            controls-position="right"
            :placeholder="t('asset.businessDefaultValue', { value: 600 })"
            style="width: 100%"
          />
          <div class="field-hint">{{ t('asset.businessRebootTimeoutHint') }}</div>
        </el-form-item>
        <el-form-item :label="t('asset.businessBatchSize')" prop="batchSize">
          <el-input-number
            v-model="form.batchSize"
            :min="1"
            :max="100"
            :precision="0"
            :value-on-clear="null"
            controls-position="right"
            :placeholder="t('asset.businessDefaultValue', { value: 1 })"
            style="width: 100%"
          />
          <div class="field-hint">{{ t('asset.businessBatchSizeHint') }}</div>
        </el-form-item>
      </div>
    </el-form>

    <template #footer>
      <el-button :disabled="saving" @click="handleClose">
        {{ readonly ? t('common.close') : t('common.cancel') }}
      </el-button>
      <el-button v-if="!readonly" type="primary" :loading="saving" @click="handleSave">
        {{ t('common.save') }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { t } from '@/core/i18n'
import { useLocalizedValidation } from '@/core/i18n/validation'
import { businessApi } from '../../api'
import {
  BUSINESS_NAME_MAX_LENGTH,
  COMMAND_MAX_LENGTH,
  buildBusinessSavePayload,
  createBusinessNameRules,
  extractBusinessErrorMessage,
  isBusinessAdmin,
  isValidExpectStatus,
  isValidRestartServiceName
} from '../../utils/businessRules'

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false
  },
  businessData: {
    type: Object,
    default: null
  },
  readonly: {
    type: Boolean,
    default: false
  },
  tagPrefix: {
    type: String,
    default: ''
  }
})

const emit = defineEmits(['update:modelValue', 'saved'])

const visible = computed({
  get: () => props.modelValue,
  set: val => emit('update:modelValue', val)
})

const formRef = ref(null)
useLocalizedValidation(formRef)
const saving = ref(false)
let dialogVersion = 0

const isEditMode = computed(() => Boolean(props.businessData?.business))
const isAdmin = computed(() => isBusinessAdmin())

const createEmptyForm = () => ({
  business: '',
  probeEnabled: false,
  probeType: 'http',
  probePort: null,
  probePath: '',
  probeExpectStatus: '',
  probeTimeout: null,
  probeRetries: null,
  probeInterval: null,
  restartType: 'none',
  restartService: '',
  restartCommand: '',
  rebootTimeout: null,
  batchSize: null
})

const form = ref(createEmptyForm())

const dialogTitle = computed(() => {
  if (props.readonly) return t('asset.businessViewTitle')
  if (!isEditMode.value) return t('asset.businessNewTitle')
  if (props.businessData?.configured === false) return t('asset.businessConfigureTitle')
  return t('asset.businessEditTitle')
})

const derivedTagName = computed(() => {
  const name = String(form.value.business || '').trim()
  if (name === props.businessData?.business && props.businessData?.tagName) {
    return props.businessData.tagName
  }
  if (!props.tagPrefix) return ''
  return `${props.tagPrefix}${name || `<${t('asset.businessName')}>`}`
})

const isRenamed = computed(() => {
  if (!isEditMode.value) return false
  const original = String(props.businessData?.business || '').trim().toLowerCase()
  const current = String(form.value.business || '').trim().toLowerCase()
  return Boolean(current && original && original !== current)
})

const estimatedProbeWaitSeconds = computed(() => {
  const retries = form.value.probeRetries ?? 2
  const interval = form.value.probeInterval ?? 10
  return Math.max(0, Number(retries) || 0) * Math.max(1, Number(interval) || 10)
})

const formRules = computed(() => ({
  business: createBusinessNameRules(),
  probeExpectStatus: [
    {
      validator: (_rule, value, callback) => {
        if (!form.value.probeEnabled || form.value.probeType !== 'http') {
          callback()
          return
        }
        if (!isValidExpectStatus(value)) {
          callback(new Error(t('asset.businessExpectStatusInvalid')))
          return
        }
        callback()
      },
      trigger: ['blur', 'change']
    }
  ],
  restartService: [
    {
      validator: (_rule, value, callback) => {
        if (form.value.restartType !== 'service') {
          callback()
          return
        }
        if (!String(value ?? '').trim()) {
          callback(new Error(t('asset.businessRestartServiceRequired')))
          return
        }
        if (!isValidRestartServiceName(value)) {
          callback(new Error(t('asset.businessRestartServiceFormat')))
          return
        }
        callback()
      },
      trigger: ['blur', 'change']
    }
  ],
  restartCommand: [
    {
      validator: (_rule, value, callback) => {
        if (form.value.restartType !== 'command') {
          callback()
          return
        }
        if (!String(value ?? '').trim()) {
          callback(new Error(t('asset.businessRestartCommandRequired')))
          return
        }
        if (String(value).length > COMMAND_MAX_LENGTH) {
          callback(new Error(t('asset.businessRestartCommandMaxLength', { max: COMMAND_MAX_LENGTH })))
          return
        }
        callback()
      },
      trigger: ['blur', 'change']
    }
  ]
}))

const initFormFromProps = () => {
  const data = props.businessData
  if (!data) {
    form.value = createEmptyForm()
    return
  }

  // configured=false 的既有集群标签，按空表单处理但保留业务名称（保存时传 originalName）
  if (data.configured === false) {
    form.value = {
      ...createEmptyForm(),
      business: data.business || ''
    }
    return
  }

  const probe = data.probe
  const restart = data.restart || {}
  form.value = {
    business: data.business || '',
    probeEnabled: Boolean(probe && probe.type),
    probeType: probe?.type && ['http', 'tcp', 'host'].includes(probe.type) ? probe.type : 'http',
    probePort: probe?.port ?? null,
    probePath: probe?.path ?? '',
    probeExpectStatus: probe?.expectStatus ?? '',
    probeTimeout: probe?.timeout ?? null,
    probeRetries: probe?.retries ?? null,
    probeInterval: probe?.interval ?? null,
    restartType:
      restart.type && ['none', 'reboot', 'service', 'command'].includes(restart.type)
        ? restart.type
        : 'none',
    restartService: restart.service ?? '',
    restartCommand: restart.command ?? '',
    rebootTimeout: restart.rebootTimeout ?? null,
    batchSize: restart.batchSize ?? null
  }
}

watch(
  [visible, () => props.businessData],
  ([isVisible]) => {
    dialogVersion += 1
    if (isVisible) {
      initFormFromProps()
      formRef.value?.clearValidate?.()
    }
  },
  { immediate: true }
)

const handleSave = async () => {
  if (!visible.value || props.readonly || saving.value) return
  if (form.value.restartType === 'command' && !isAdmin.value) {
    ElMessage.error(t('asset.businessCommandAdminOnlyHint'))
    return
  }

  const activeDialog = dialogVersion
  const payload = buildBusinessSavePayload(form.value, props.businessData?.business)
  saving.value = true
  try {
    const valid = await formRef.value?.validate().catch(() => false)
    if (!valid || activeDialog !== dialogVersion || !visible.value || props.readonly) return

    const saved = await businessApi.saveBusiness(payload)
    ElMessage.success(t('asset.saved'))
    if (activeDialog === dialogVersion && visible.value) visible.value = false
    emit('saved', saved)
  } catch (error) {
    console.error('保存业务配置失败:', error)
    ElMessage.error(extractBusinessErrorMessage(error, t('asset.saveFailed')))
  } finally {
    saving.value = false
  }
}

const handleBeforeClose = done => {
  if (!saving.value) done()
}

const handleClose = () => {
  if (!saving.value) visible.value = false
}
</script>

<style scoped lang="scss">
.business-form {
  padding: 4px 8px 0 0;
  box-sizing: border-box;
}

.form-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.form-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.section-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  padding-bottom: 8px;
  margin: 12px 0 14px;
  border-bottom: 1px solid var(--el-border-color-lighter);

  &:first-child {
    margin-top: 0;
  }

  &--with-switch {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
}

.field-hint {
  width: 100%;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
  margin-top: 4px;

  &--indented {
    width: auto;
    margin: -6px 0 14px 120px;
  }
}

.rename-alert {
  margin-top: 8px;
}

.command-textarea :deep(textarea) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 1.5;
}
</style>
