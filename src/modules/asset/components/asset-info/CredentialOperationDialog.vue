<template>
  <el-dialog
    v-model="visible"
    :title="title"
    width="760px"
    :close-on-click-modal="false"
    :close-on-press-escape="!submitting"
    :show-close="!submitting"
    class="credential-operation-dialog"
  >
    <template v-if="!runId">
      <el-alert :title="scopeDescription" type="info" :closable="false" show-icon />
      <p v-if="isPushKey">
        Windows 主机会自动跳过。验证成功后平台清除主机保存的登录密码，改用公钥认证。 已绑定 Agent
        的主机仍通过 Agent 连接。重新填写主机登录密码可切回密码认证。
      </p>
      <p v-else>改密成功后平台自动同步主机凭据和默认模板密码；失败主机保留旧密码。</p>
      <el-form label-width="110px" @submit.prevent="submit">
        <el-form-item :label="isPushKey ? '登录用户' : '改密用户'">
          <el-input
            v-model="username"
            :disabled="submitting"
            :placeholder="isPushKey ? '留空使用主机配置或默认模板' : '留空使用默认模板的登录用户'"
            autocomplete="off"
          />
        </el-form-item>
        <el-form-item :label="isPushKey ? '登录密码' : '新密码'" :required="!isPushKey">
          <el-input
            v-model="password"
            :disabled="submitting"
            type="password"
            show-password
            autocomplete="new-password"
            :placeholder="isPushKey ? '已有可用凭据时可不填' : '请输入新密码'"
          />
        </el-form-item>
        <el-form-item v-if="!isPushKey" label="确认新密码" required>
          <el-input
            v-model="confirmPassword"
            :disabled="submitting"
            type="password"
            show-password
            autocomplete="new-password"
          />
        </el-form-item>
      </el-form>
    </template>
    <div v-else class="operation-result">
      <div class="operation-summary">
        <div class="operation-overview" role="status">
          <div class="operation-status" :class="`operation-status--${resultTone}`">
            <i :class="['fa', resultIcon]" aria-hidden="true" />
            <span>{{ statusLabel }}</span>
          </div>
          <div class="operation-stats">
            <span class="operation-stat">
              目标
              <strong>{{ result?.hostTotal ?? (importRunId ? '—' : hostIds.length) }}</strong>
              台
            </span>
            <span class="operation-stat operation-stat--success">
              成功
              <strong>{{ result?.successCount ?? 0 }}</strong>
              台
            </span>
            <span class="operation-stat operation-stat--danger">
              失败
              <strong>{{ result?.failCount ?? 0 }}</strong>
              台
            </span>
          </div>
        </div>
        <p class="operation-note">{{ resultDescription }}</p>
      </div>

      <el-alert v-if="queryError" :title="queryError" type="error" :closable="false" show-icon />

      <div class="operation-hosts">
        <div class="operation-hosts__heading">
          <h4>主机执行明细</h4>
        </div>
        <el-table :data="result?.hosts || []" max-height="360" class="operation-hosts__table">
          <el-table-column prop="ip" label="主机 IP" width="170">
            <template #default="{ row }">
              <span class="operation-host-ip">{{ row.ip || '未返回 IP' }}</span>
            </template>
          </el-table-column>
          <el-table-column label="执行结果" width="100">
            <template #default="{ row }">
              <el-tag
                :type="row.success === true ? 'success' : row.success === false ? 'danger' : 'info'"
                size="small"
              >
                {{ row.success === true ? '成功' : row.success === false ? '失败' : '待执行' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="结果说明" min-width="300">
            <template #default="{ row, $index }">
              <el-tooltip
                :content="displayMessage(row)"
                :disabled="!overflowMessages.has(messageKey(row, $index))"
                placement="top"
                :show-after="300"
                popper-class="credential-message-tooltip"
              >
                <div
                  v-message-overflow="messageKey(row, $index)"
                  class="host-message"
                  tabindex="0"
                  @mouseenter="updateMessageOverflow($event, row, $index)"
                  @focus="updateMessageOverflow($event, row, $index)"
                >
                  {{ displayMessage(row) }}
                </div>
              </el-tooltip>
            </template>
          </el-table-column>
          <template #empty>
            <div class="operation-empty">
              <i
                :class="[
                  'fa',
                  queryError
                    ? 'fa-exclamation-circle'
                    : isRunning
                      ? 'fa-spinner fa-spin'
                      : 'fa-inbox'
                ]"
                aria-hidden="true"
              />
              <strong>
                {{
                  queryError
                    ? '暂时无法获取主机结果'
                    : isRunning
                      ? '正在等待主机返回结果'
                      : '暂无主机执行明细'
                }}
              </strong>
              <span>
                {{
                  queryError
                    ? '可继续查询，或查看运行结果了解详情'
                    : isRunning
                      ? '结果返回后将在这里自动更新'
                      : '可查看运行结果了解详细执行情况'
                }}
              </span>
            </div>
          </template>
        </el-table>
      </div>
    </div>
    <template #footer>
      <div class="operation-footer">
        <el-button v-if="runId" type="primary" plain @click="runResultVisible = true">
          <i class="fa fa-file-alt" style="margin-right: 6px" aria-hidden="true" />
          查看运行结果
        </el-button>
        <div class="operation-footer__actions">
          <el-button v-if="queryError" :loading="querying" @click="queryResult(session)">
            继续查询
          </el-button>
          <el-button :disabled="submitting" @click="visible = false">
            {{ runId ? '关闭' : '取消' }}
          </el-button>
          <el-button v-if="!runId" type="primary" :loading="submitting" @click="submit">
            {{ title }}
          </el-button>
        </div>
      </div>
    </template>
  </el-dialog>
  <ExecuteResultDialog
    v-if="runResultVisible"
    v-model:visible="runResultVisible"
    :run-id="runId"
    :job-title="title"
  />
</template>

<script setup>
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { credentialApi } from '../../api/credential'
import ExecuteResultDialog from '@/modules/automation/components/job/JobListView/ExecuteResultDialog.vue'

const props = defineProps({
  modelValue: Boolean,
  operation: { type: String, default: 'push_key' },
  hostIds: { type: Array, default: () => [] },
  importRunId: { type: String, default: '' }
})
const emit = defineEmits(['update:modelValue', 'settled'])
const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value)
})
const isPushKey = computed(() => props.operation === 'push_key')
const title = computed(() => (isPushKey.value ? '下发公钥' : '批量修改密码'))
const scopeDescription = computed(() =>
  props.importRunId
    ? '操作范围：本次导入的所有主机'
    : `操作范围：已选择的 ${props.hostIds.length} 台主机`
)
const username = ref('')
const password = ref('')
const confirmPassword = ref('')
const submitting = ref(false)
const querying = ref(false)
const runId = ref('')
const runResultVisible = ref(false)
const result = ref(null)
const queryError = ref('')
const overflowMessages = ref(new Set())
const isRunning = computed(() => !result.value || result.value.status === 'RUNNING')
const resultTone = computed(() => {
  if (queryError.value) return 'warning'
  if (isRunning.value) return 'primary'
  if (result.value.status === 'FAILED') return 'danger'
  if (result.value.failCount > 0) return result.value.successCount > 0 ? 'warning' : 'danger'
  return 'success'
})
const statusLabel = computed(() => {
  if (queryError.value) return '查询中断'
  if (isRunning.value) return '执行中'
  if (result.value.status === 'FAILED') return '执行失败'
  if (result.value.failCount > 0) return result.value.successCount > 0 ? '部分失败' : '全部失败'
  return '已完成'
})
const resultDescription = computed(() => {
  if (queryError.value) return '后台任务可能仍在执行，请继续查询或查看运行结果。'
  if (isRunning.value) return '执行结果自动更新，关闭窗口后后台任务仍会继续。'
  if (result.value.status === 'FAILED') return '作业未产出任何结果，请查看运行结果排查原因。'
  if (result.value.failCount > 0)
    return result.value.successCount > 0
      ? '部分主机未执行成功，请查看下方原因或打开运行结果排查。'
      : '目标主机均未执行成功，请查看下方原因或打开运行结果排查。'
  return '本次操作已完成，可在下方查看各主机的执行结果。'
})
const resultIcon = computed(() => {
  if (queryError.value) return 'fa-exclamation-triangle'
  if (isRunning.value) return 'fa-spinner fa-spin'
  return resultTone.value === 'success' ? 'fa-check-circle' : 'fa-exclamation-triangle'
})

function messageKey(row, index) {
  return row.hostId || row.ip || String(index)
}

function displayMessage(row) {
  if (!row.message) {
    return row.success === true
      ? '执行成功'
      : row.success === false
        ? '未返回失败原因，可查看运行结果了解详情'
        : '等待主机返回执行结果'
  }
  return String(row.message)
}

function measureMessageOverflow(element, key) {
  if (element.scrollHeight > element.clientHeight + 1) overflowMessages.value.add(key)
  else overflowMessages.value.delete(key)
}

const messageObservers = new WeakMap()
const vMessageOverflow = {
  mounted(element, { value: key }) {
    const observer = new globalThis.ResizeObserver(() => measureMessageOverflow(element, key))
    messageObservers.set(element, observer)
    observer.observe(element)
    measureMessageOverflow(element, key)
  },
  updated(element, { value: key }) {
    measureMessageOverflow(element, key)
  },
  unmounted(element, { value: key }) {
    messageObservers.get(element)?.disconnect()
    messageObservers.delete(element)
    overflowMessages.value.delete(key)
  }
}

function updateMessageOverflow(event, row, index) {
  measureMessageOverflow(event.currentTarget, messageKey(row, index))
}
let session = 0
let timer
let controller

function stopQuery() {
  session += 1
  globalThis.clearTimeout(timer)
  controller?.abort()
  querying.value = false
}

function errorMessage(error, fallback) {
  return error?.response?.data?.message || error?.message || fallback
}

async function queryResult(token) {
  if (querying.value || token !== session || !props.modelValue) return
  globalThis.clearTimeout(timer)
  querying.value = true
  queryError.value = ''
  controller = new globalThis.AbortController()
  try {
    const data = await credentialApi.getOperation(runId.value, { signal: controller.signal })
    if (token !== session) return
    if (!data || !['RUNNING', 'COMPLETED', 'FAILED'].includes(data.status)) {
      throw new Error('执行结果格式异常，请继续查询')
    }
    result.value = data
    if (data.status === 'RUNNING') {
      timer = globalThis.setTimeout(() => queryResult(token), 4000)
    } else {
      emit('settled', data)
    }
  } catch (error) {
    if (token === session) queryError.value = errorMessage(error, '结果查询失败，请继续查询')
  } finally {
    if (token === session) querying.value = false
  }
}

async function submit() {
  if (submitting.value || runId.value) return
  if (!props.importRunId && !props.hostIds.length) return ElMessage.warning('请先选择目标主机')
  if (!isPushKey.value && !password.value) return ElMessage.warning('请输入新密码')
  if (!isPushKey.value && password.value !== confirmPassword.value)
    return ElMessage.warning('两次输入的新密码不一致')
  const token = session
  const payload = props.importRunId
    ? { importRunId: props.importRunId }
    : { hostIds: [...props.hostIds] }
  if (username.value.trim())
    payload[isPushKey.value ? 'loginUser' : 'username'] = username.value.trim()
  if (password.value) payload.password = password.value
  submitting.value = true
  try {
    const data = await (isPushKey.value
      ? credentialApi.pushKey(payload)
      : credentialApi.changePassword(payload))
    if (token !== session) return
    if (!data?.runId) throw new Error('接口未返回运行 ID，请检查任务提交结果')
    runId.value = data.runId
    password.value = ''
    confirmPassword.value = ''
    queryResult(token)
  } catch (error) {
    if (token === session) ElMessage.error(errorMessage(error, '任务提交失败'))
  } finally {
    if (token === session) submitting.value = false
  }
}

watch(
  () => props.modelValue,
  open => {
    stopQuery()
    runResultVisible.value = false
    overflowMessages.value.clear()
    password.value = ''
    confirmPassword.value = ''
    submitting.value = false
    if (open) {
      username.value = ''
      runId.value = ''
      result.value = null
      queryError.value = ''
    }
  },
  { immediate: true }
)
onBeforeUnmount(stopQuery)
onDeactivated(() => {
  stopQuery()
  runResultVisible.value = false
  password.value = ''
  confirmPassword.value = ''
  visible.value = false
})
</script>

<style scoped lang="scss">
.operation-result {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.operation-overview {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-fill-color-lighter);
  font-size: 13px;
  line-height: 20px;
}

.operation-status {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--el-color-primary);
  font-weight: 500;

  @each $tone in success, warning, danger {
    &--#{$tone} {
      color: var(--el-color-#{$tone});
    }
  }
}

.operation-note {
  margin: 6px 0 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.5;
}

.operation-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
}

.operation-stat {
  color: var(--el-text-color-secondary);
  white-space: nowrap;

  strong {
    color: var(--el-text-color-primary);
    font-size: 14px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  &--success strong {
    color: var(--el-color-success);
  }

  &--danger strong {
    color: var(--el-color-danger);
  }
}

.operation-hosts {
  &__heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 12px;

    h4 {
      margin: 0;
      color: var(--el-text-color-primary);
      font-size: 14px;
      font-weight: 600;
    }

    span {
      color: var(--el-text-color-secondary);
      font-size: 12px;
    }
  }

  &__table {
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;

    :deep(th.el-table__cell) {
      background: var(--el-fill-color-light);
      color: var(--el-text-color-regular);
    }

    :deep(td.el-table__cell) {
      padding: 14px 0;
      vertical-align: top;
    }
  }
}

.operation-host-ip {
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-primary);
}

.host-message {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  max-height: 4.8em;
  overflow: hidden;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.6;
}

:global(.credential-message-tooltip) {
  max-width: min(520px, calc(100vw - 64px));
  max-height: 280px;
  overflow-y: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.6;
}

.operation-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 32px 16px;
  line-height: 1.5;

  i {
    margin-bottom: 4px;
    color: var(--el-text-color-placeholder);
    font-size: 24px;
  }

  strong {
    color: var(--el-text-color-regular);
    font-size: 14px;
    font-weight: 500;
  }

  span {
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }
}

.operation-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;

  &__actions {
    margin-left: auto;
  }
}
</style>
