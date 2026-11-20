
import { createPatchTaskError } from '@/modules/patches/utils/patchTaskFeedback'

import { message as localMessage, messageRef } from '@/core/i18n/feedback'
import { t } from '@/core/i18n'
import { createWinPatchError, getWinPatchErrorFeedback, getWinPatchRunTitle } from '../feedback'
import { computed, onUnmounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { winPatchApi } from '../api'
import { WIN_PATCH_INSTALL_PIPELINE_STEPS, WIN_PATCH_INSTALL_WIZARD_STEPS } from '../constants'
import { useWinPatchPolling } from './useWinPatchPolling'
import {
  getSeverityLabel,
  getTaskStatusValue,
  normalizeUpper,
  pickValue,
  resolveHostId,
  resolvePatchStatusId,
  unwrapResponse
} from '../utils'

function getStepSuccessStatuses(stepKey) {
  switch (normalizeUpper(stepKey)) {
    case 'PRE_CHECK':
      return ['PRE_CHECK_DONE']
    case 'INSTALL':
      return ['INSTALL_DONE']
    case 'RESTART':
      return ['RESTART_DONE']
    case 'VALIDATE':
      return ['COMPLETED', 'SUCCESS', 'PASS']
    default:
      return []
  }
}

function getStepFailedStatuses(stepKey) {
  switch (normalizeUpper(stepKey)) {
    case 'PRE_CHECK':
      return ['PRE_CHECK_FAILED']
    case 'INSTALL':
      return ['INSTALL_FAILED']
    case 'RESTART':
      return ['RESTART_FAILED']
    case 'VALIDATE':
      return ['VALIDATE_FAILED']
    default:
      return []
  }
}

function getStepRunningStatuses(stepKey) {
  switch (normalizeUpper(stepKey)) {
    case 'PRE_CHECK':
      return ['PRE_CHECKING']
    case 'INSTALL':
      return ['INSTALLING']
    case 'RESTART':
      return ['RESTARTING', 'RESTART_RUNNING']
    case 'VALIDATE':
      return ['VALIDATING']
    default:
      return []
  }
}

function createInstallOptions() {
  return {
    reboot: false,
    rescanAfter: false
  }
}

function createScriptConfig() {
  return {
    mode: 'edit',
    content: '',
    file: null,
    fileName: ''
  }
}

function createSkippedSteps() {
  return {
    'pre-check': false,
    validate: false,
    restart: false
  }
}

function normalizeScriptConfig(value = {}) {
  return {
    mode: value?.mode === 'upload' ? 'upload' : 'edit',
    content: String(value?.content || ''),
    file: value?.file || null,
    fileName: String(value?.fileName || '')
  }
}

function hasConfiguredScript(scriptConfig = {}) {
  if (scriptConfig.mode === 'upload') {
    return Boolean(scriptConfig.file)
  }

  return Boolean(String(scriptConfig.content || '').trim())
}

function resolveUploadedScriptFile(scriptConfig = {}) {
  if (scriptConfig.mode !== 'upload') {
    return null
  }

  return scriptConfig.file || null
}

function getAuditStepKey(step) {
  return normalizeUpper(step?.step)
}

function filterAuditSteps(steps = [], stepKey) {
  const normalizedKeys = (Array.isArray(stepKey) ? stepKey : [stepKey])
    .map(key => normalizeUpper(key))
    .filter(Boolean)

  return steps.filter(step => normalizedKeys.includes(getAuditStepKey(step)))
}

function resolveAggregatedAuditStep(steps = [], stepKey) {
  const matchingSteps = filterAuditSteps(steps, stepKey)
  if (!matchingSteps.length) {
    return null
  }

  const statuses = matchingSteps.map(step => normalizeUpper(step?.status))
  let aggregatedStatus = 'PENDING'

  if (statuses.some(status => ['FAILED', 'ERROR'].includes(status))) {
    aggregatedStatus = 'FAILED'
  } else if (statuses.every(status => status === 'SKIPPED')) {
    aggregatedStatus = 'SKIPPED'
  } else if (statuses.every(status => ['SUCCESS', 'COMPLETED', 'SKIPPED'].includes(status))) {
    aggregatedStatus = 'SUCCESS'
  } else if (
    statuses.some(status => ['RUNNING', 'IN_PROGRESS'].includes(status)) ||
    (statuses.some(status => ['SUCCESS', 'COMPLETED'].includes(status)) &&
      statuses.some(status => ['PENDING', 'WAITING', 'CREATED'].includes(status)))
  ) {
    aggregatedStatus = 'RUNNING'
  } else if (statuses.every(status => ['PENDING', 'WAITING', 'CREATED'].includes(status))) {
    aggregatedStatus = 'PENDING'
  } else {
    aggregatedStatus = statuses[0] || 'PENDING'
  }

  const runId = matchingSteps.find(step => String(step?.runId || '').trim())?.runId || ''
  const remark = matchingSteps.find(step => String(step?.remark || '').trim())?.remark || ''

  return {
    ...matchingSteps[0],
    status: aggregatedStatus,
    runId,
    remark
  }
}

function findAuditStep(steps = [], stepKey) {
  return resolveAggregatedAuditStep(steps, stepKey)
}

function resolveExecuteStepKeys(task = null) {
  const taskType = normalizeUpper(pickValue(task, ['taskType', 'task_type'], ''))
  return taskType === 'ROLLBACK' ? ['ROLLBACK', 'EXECUTE'] : ['INSTALL', 'EXECUTE']
}

function resolvePipelineStepKeys(stepKey, task = null) {
  const normalizedStepKey = normalizeUpper(stepKey)
  if (['INSTALL', 'ROLLBACK', 'EXECUTE'].includes(normalizedStepKey)) {
    return resolveExecuteStepKeys(task)
  }

  return [normalizedStepKey]
}

function resolvePipelineCurrentStep(task = null) {
  const currentStep = normalizeUpper(
    pickValue(task, ['currentStep', 'current_step'], '') ||
      deriveCurrentStep(task, task?.steps || [])
  )
  if (currentStep === 'EXECUTE') {
    return resolveExecuteStepKeys(task)[0]
  }

  return currentStep
}

function hasStartedInstall(task, status) {
  return ['INSTALLING', 'INSTALL_DONE', 'INSTALL_FAILED'].includes(status) ||
    (['RUNNING', 'IN_PROGRESS'].includes(status) && resolvePipelineCurrentStep(task) === 'INSTALL')
}

function findLatestScriptContent(logs = [], scriptType) {
  const normalizedType = String(scriptType || '')
    .trim()
    .toLowerCase()

  for (let index = logs.length - 1; index >= 0; index -= 1) {
    const record = logs[index]
    if (
      getAuditStepKey(record) === 'SCRIPT' &&
      String(record?.scriptType || '')
        .trim()
        .toLowerCase() === normalizedType &&
      String(record?.scriptContent || '').trim()
    ) {
      return record.scriptContent
    }
  }

  return ''
}

function deriveCurrentStep(task, auditSteps = []) {
  const explicitStep = String(pickValue(task, ['currentStep', 'current_step'], '')).trim()
  if (explicitStep) {
    return explicitStep
  }

  const activeStep = auditSteps.find(step => {
    const status = normalizeUpper(step?.status)
    return ['PENDING', 'RUNNING', 'WAITING', 'CREATED'].includes(status)
  })

  if (activeStep) {
    return getAuditStepKey(activeStep)
  }

  if (
    auditSteps.length &&
    auditSteps.every(step => ['SUCCESS', 'SKIPPED'].includes(normalizeUpper(step?.status)))
  ) {
    return 'COMPLETED'
  }

  return ''
}

function mergeTaskDetail(
  baseTask = null,
  auditTask = null,
  auditSteps = [],
  auditLogs = [],
  hosts = []
) {
  const mergedTask = {
    ...(baseTask && typeof baseTask === 'object' ? baseTask : {}),
    ...(auditTask && typeof auditTask === 'object' ? auditTask : {})
  }

  if (!Object.keys(mergedTask).length && !auditSteps.length && !auditLogs.length) {
    return null
  }

  const preCheckStep = findAuditStep(auditSteps, 'PRE_CHECK')
  const installStep = findAuditStep(auditSteps, resolveExecuteStepKeys(mergedTask))
  const restartStep = findAuditStep(auditSteps, 'RESTART')
  const validateStep = findAuditStep(auditSteps, 'VALIDATE')
  const currentStep = deriveCurrentStep(mergedTask, auditSteps)
  const preCheckScript = findLatestScriptContent(auditLogs, 'pre-check')
  const validateScript = findLatestScriptContent(auditLogs, 'validate')

  if (currentStep) {
    mergedTask.currentStep = currentStep
  }

  if (!pickValue(mergedTask, ['preCheckRunId', 'pre_check_run_id'], '') && preCheckStep?.runId) {
    mergedTask.preCheckRunId = preCheckStep.runId
  }

  if (!pickValue(mergedTask, ['executeRunId', 'execute_run_id'], '') && installStep?.runId) {
    mergedTask.executeRunId = installStep.runId
  }

  if (!pickValue(mergedTask, ['restartRunId', 'restart_run_id'], '') && restartStep?.runId) {
    mergedTask.restartRunId = restartStep.runId
  }

  if (!pickValue(mergedTask, ['validateRunId', 'validate_run_id'], '') && validateStep?.runId) {
    mergedTask.validateRunId = validateStep.runId
  }

  if (!pickValue(mergedTask, ['preCheckScript', 'pre_check_script'], '') && preCheckScript) {
    mergedTask.preCheckScript = preCheckScript
  }

  if (!pickValue(mergedTask, ['validateScript', 'validate_script'], '') && validateScript) {
    mergedTask.validateScript = validateScript
  }

  mergedTask.steps = auditSteps
  mergedTask.logs = auditLogs
  mergedTask.hosts = hosts

  return mergedTask
}

function mapPipelineUiStatus(status) {
  const normalizedStatus = normalizeUpper(status)

  if (['SUCCESS', 'COMPLETED'].includes(normalizedStatus)) return 'success'
  if (normalizedStatus === 'SKIPPED') return 'skipped'
  if (['FAILED', 'ERROR'].includes(normalizedStatus)) return 'failed'
  if (['RUNNING', 'IN_PROGRESS'].includes(normalizedStatus)) return 'running'
  if (['PENDING', 'WAITING', 'CREATED'].includes(normalizedStatus)) return 'pending'
  return 'idle'
}

const PIPELINE_STEP_ORDER = {
  PRE_CHECK: 0,
  INSTALL: 1,
  EXECUTE: 1,
  ROLLBACK: 1,
  RESTART: 2,
  VALIDATE: 3
}

function resolvePipelineStepUiStatus({
  stepKey,
  auditStatus,
  task,
  pipelineStatus,
  isSkipped
}) {
  if (isSkipped || auditStatus === 'SKIPPED') {
    return 'skipped'
  }

  const normalizedStepKey = normalizeUpper(stepKey)
  const rawTaskStatus = normalizeUpper(
    pickValue(task, ['taskStatus', 'task_status', 'status'], '')
  )
  const taskStatus = getTaskStatusValue(task)
  const currentStep = normalizeUpper(resolvePipelineCurrentStep(task))
  const stepOrder = PIPELINE_STEP_ORDER[normalizedStepKey] ?? -1
  const currentStepOrder = PIPELINE_STEP_ORDER[currentStep] ?? -1
  const runningStatuses = getStepRunningStatuses(normalizedStepKey)
  const successStatuses = getStepSuccessStatuses(normalizedStepKey)
  const failedStatuses = getStepFailedStatuses(normalizedStepKey)

  const isCurrentStep = currentStep === normalizedStepKey
  const isTaskGlobalFailed =
    ['FAILED', 'ERROR'].includes(taskStatus) ||
    ['FAILED', 'ERROR'].includes(rawTaskStatus) ||
    pipelineStatus === 'failed'

  // 1. 优先判定失败状态：步骤专属失败、聚合审计失败，或当前正在执行的步骤发生全局失败
  if (
    auditStatus === 'FAILED' ||
    failedStatuses.includes(rawTaskStatus) ||
    failedStatuses.includes(taskStatus) ||
    (isCurrentStep && isTaskGlobalFailed)
  ) {
    return 'failed'
  }

  // 2. 判定尚未开始的后置步骤：防止全局 running 穿透至尚未到达的步骤
  if (currentStepOrder !== -1 && stepOrder > currentStepOrder) {
    return 'pending'
  }

  // 3. 判定运行中状态：主任务处于该步骤运行中，或当前处于该步骤且处于全局运行中，或聚合审计仍在运行中
  if (
    runningStatuses.includes(rawTaskStatus) ||
    runningStatuses.includes(taskStatus) ||
    auditStatus === 'RUNNING' ||
    (isCurrentStep &&
      (['RUNNING', 'IN_PROGRESS'].includes(taskStatus) || pipelineStatus === 'running'))
  ) {
    return 'running'
  }

  // 4. 判定完成成功状态（以主任务接口状态为主）
  // (1) 主任务明确返回了该步骤的成功状态（如 RESTART_DONE, INSTALL_DONE, PRE_CHECK_DONE, COMPLETED）
  // (2) 主任务已推进到后续步骤（currentStepOrder > stepOrder），说明前置步骤必然已完成
  const isStepDoneByMainTask =
    successStatuses.includes(rawTaskStatus) ||
    successStatuses.includes(taskStatus) ||
    (currentStepOrder > stepOrder && currentStepOrder !== -1)

  if (isStepDoneByMainTask) {
    return 'success'
  }

  // (3) 所有主机的审计均已成功，但若主任务仍停留在本步骤的未完成态，则绝不能提前显示成功
  if (auditStatus === 'SUCCESS') {
    if (isCurrentStep && !successStatuses.includes(rawTaskStatus)) {
      if (
        pipelineStatus === 'running' ||
        ['RUNNING', 'IN_PROGRESS', 'PENDING', 'CREATED'].includes(taskStatus)
      ) {
        return 'running'
      }
    }
    return 'success'
  }

  // 5. 兜底映射
  return mapPipelineUiStatus(auditStatus)
}

export function useWinPatchInstallWizard({
  hostSummary,
  selectedRows,
  onSubmitted,
  onSuccess
} = {}) {
  const activeStep = ref(0)
  const installOptions = ref(createInstallOptions())
  const preScriptConfig = ref(createScriptConfig())
  const validateScriptConfig = ref(createScriptConfig())
  const skippedSteps = ref(createSkippedSteps())
  const executionSubmitting = ref(false)
  const runtimeLoading = ref(false)
  const createdTask = ref(null)
  const scriptsSynced = ref(false)
  const taskDetail = ref(null)
  const taskHosts = ref([])
  const taskAuditSteps = ref([])
  const taskAuditLogs = ref([])
  const taskErrorMessage = messageRef('')
  const pipelineStatus = ref('idle')
  const queryPaused = ref(false)
  const preCheckFailed = computed(() =>
    ['failed', 'paused'].includes(pipelineStatus.value) && !queryPaused.value &&
    getTaskStatusValue(taskDetail.value) === 'PRE_CHECK_FAILED'
  )
  const showRunResultDialog = ref(false)
  const currentRunId = ref('')
  const currentRunTitle = messageRef('')

  const { start, stop } = useWinPatchPolling(3000)
  let sessionId = 0
  let cancelWait = null
  let nextStep = 0
  let resumePolling = false
  let taskHostIds = []

  const wizardSteps = WIN_PATCH_INSTALL_WIZARD_STEPS
  const lastStepIndex = wizardSteps.length - 1
  const currentStepKey = computed(() => wizardSteps[activeStep.value]?.key || 'summary')
  const currentStepSkippable = computed(() => {
    return ['pre-check', 'validate', 'restart'].includes(currentStepKey.value)
  })
  const currentStepSkipped = computed(() => {
    return Boolean(skippedSteps.value[currentStepKey.value])
  })
  const currentTaskId = computed(() => {
    return String(
      pickValue(taskDetail.value, ['id'], '') || pickValue(createdTask.value, ['id'], '')
    ).trim()
  })
  const dialogBusy = computed(() => {
    return executionSubmitting.value || pipelineStatus.value === 'running'
  })
  const selectedPatchStatusIds = computed(() => {
    const rows = Array.isArray(selectedRows?.value) ? selectedRows.value : []
    return Array.from(new Set(rows.map(row => resolvePatchStatusId(row)).filter(Boolean)))
  })
  const selectedHostIds = computed(() => {
    const rows = Array.isArray(selectedRows?.value) ? selectedRows.value : []
    const rowHostIds = rows
      .map(row => String(pickValue(row, ['hostId', 'host_id'], '')).trim())
      .filter(Boolean)
    const fallbackHostId = resolveHostId(hostSummary?.value || hostSummary)

    return Array.from(new Set([...rowHostIds, fallbackHostId].filter(Boolean)))
  })
  const selectedPatchItems = computed(() => {
    const rows = Array.isArray(selectedRows?.value) ? selectedRows.value : []
    return rows.map(row => ({
      id: resolvePatchStatusId(row),
      kbNumber: pickValue(row, ['kbNumber', 'kb_number'], '-'),
      title: pickValue(row, ['title'], '-'),
      sizeBytes: pickValue(row, ['sizeBytes', 'size_bytes'], 0),
      severity: pickValue(row, ['severity'], ''),
      severityLabel: getSeverityLabel(pickValue(row, ['severity'], '')),
      cveIds: pickValue(row, ['cveIds', 'cve_ids'], '')
    }))
  })
  const stepKeyToSkipKeyMap = {
    PRE_CHECK: 'pre-check',
    INSTALL: 'execute',
    RESTART: 'restart',
    VALIDATE: 'validate'
  }

  const pipelineItems = computed(() => {
    return WIN_PATCH_INSTALL_PIPELINE_STEPS.map(step => {
      const auditStep = findAuditStep(
        taskAuditSteps.value,
        resolvePipelineStepKeys(step.key, taskDetail.value)
      )
      const auditStatus = normalizeUpper(auditStep?.status)
      const skipKey = stepKeyToSkipKeyMap[normalizeUpper(step.key)]
      const isSkipped = skipKey ? Boolean(skippedSteps.value[skipKey]) : false

      const uiStatus = resolvePipelineStepUiStatus({
        stepKey: step.key,
        auditStatus,
        task: taskDetail.value,
        pipelineStatus: pipelineStatus.value,
        isSkipped
      })

      return {
        key: step.key,
        label: step.label,
        runId: String(auditStep?.runId || '').trim(),
        remark: String(auditStep?.remark || '').trim(),
        status: auditStatus || 'PENDING',
        uiStatus
      }
    })
  })
  const pipelineItemMap = computed(() => {
    return pipelineItems.value.reduce((result, item) => {
      result[item.key] = item
      return result
    }, {})
  })
  const availableRunItems = computed(() => {
    const candidates = [
      {
        key: 'main',
        get label() { return t('patches.windows.mainExecution') },
        runId: String(pickValue(taskDetail.value, ['runId', 'run_id'], '')).trim()
      },
      {
        key: 'PRE_CHECK',
        get label() { return t('patches.linux.precheck') },
        runId: String(pickValue(taskDetail.value, ['preCheckRunId', 'pre_check_run_id'], '')).trim()
      },
      {
        key: 'INSTALL',
        get label() { return t('patches.windows.executeInstall') },
        runId: String(pickValue(taskDetail.value, ['executeRunId', 'execute_run_id'], '')).trim()
      },
      {
        key: 'RESTART',
        get label() { return t('patches.linux.executeRestart') },
        runId: String(pickValue(taskDetail.value, ['restartRunId', 'restart_run_id'], '')).trim()
      },
      {
        key: 'VALIDATE',
        get label() { return t('patches.windows.executeValidation') },
        runId: String(pickValue(taskDetail.value, ['validateRunId', 'validate_run_id'], '')).trim()
      }
    ]

    const seen = new Set()
    return candidates.filter(item => {
      if (!item.runId || seen.has(item.runId)) {
        return false
      }

      seen.add(item.runId)
      return true
    })
  })
  const wizardStepStates = computed(() => {
    return wizardSteps.map((step, index) => {
      if (step.key === 'execute') {
        if (pipelineStatus.value === 'failed') return 'failed'
        if (pipelineStatus.value === 'success') return 'success'
      }

      if (index < activeStep.value) return 'success'
      if (index === activeStep.value) return 'active'
      return 'idle'
    })
  })
  const canGoBack = computed(() => {
    return activeStep.value > 0 && !dialogBusy.value && !currentTaskId.value
  })
  const canGoNext = computed(() => {
    return activeStep.value < lastStepIndex && !dialogBusy.value && !currentTaskId.value
  })

  async function loadTaskRuntime(options = {}) {
    if (!currentTaskId.value) {
      return null
    }

    const session = sessionId
    runtimeLoading.value = !options.silent

    try {
      const detailResponse = await winPatchApi.getTaskDetail(currentTaskId.value)
      if (session !== sessionId) return null
      const detailData = unwrapResponse(detailResponse)
      const baseTask = detailData?.task === undefined ? detailData : detailData.task
      const nextAuditSteps = Array.isArray(detailData?.steps) ? detailData.steps : []
      const nextAuditLogs = Array.isArray(detailData?.logs) ? detailData.logs : []

      taskHosts.value = Array.isArray(detailData?.hosts) ? detailData.hosts : []
      taskAuditSteps.value = nextAuditSteps
      taskAuditLogs.value = nextAuditLogs

      const mergedTask = mergeTaskDetail(
        baseTask,
        null,
        nextAuditSteps,
        nextAuditLogs,
        taskHosts.value
      )
      if (!mergedTask) throw createPatchTaskError('patches.windows.installDetailLoadFailed')

      taskDetail.value = mergedTask
      if (mergedTask) {
        createdTask.value = {
          ...(createdTask.value || {}),
          ...mergedTask
        }
      }
      taskErrorMessage.value = String(
        pickValue(mergedTask, ['errorMessage', 'error_message'], '')
      ).trim()

      return mergedTask
    } catch (error) {
      if (session === sessionId && !options.silent) {
        ElMessage.error(t('patches.windows.installDetailLoadFailed'))
      }
      throw error
    } finally {
      if (session === sessionId) runtimeLoading.value = false
    }
  }

  function applyTaskSnapshot(taskSnapshot = null) {
    if (!taskSnapshot || typeof taskSnapshot !== 'object') {
      return
    }

    const nextTask = {
      ...(taskDetail.value || createdTask.value || {}),
      ...taskSnapshot
    }

    taskDetail.value = nextTask
    createdTask.value = {
      ...(createdTask.value || {}),
      ...taskSnapshot
    }
    taskErrorMessage.value = String(
      pickValue(nextTask, ['errorMessage', 'error_message'], '')
    ).trim()
  }

  async function ensureTaskCreated(isCurrent) {
    if (currentTaskId.value) {
      return currentTaskId.value
    }

    if (!selectedPatchStatusIds.value.length) {
      throw createPatchTaskError('patches.windows.noInstallableSelection')
    }

    const hostIds = selectedHostIds.value
    if (!hostIds.length) {
      throw createPatchTaskError('patches.windows.missingInstallHost')
    }

    const response = await winPatchApi.createInstallTask(
      {
        hostIds,
        patchStatusIds: selectedPatchStatusIds.value,
        reboot: !skippedSteps.value.restart && installOptions.value.reboot
      },
      { isCurrent }
    )
    if (!isCurrent()) return
    const task = unwrapResponse(response)
    const taskId = String(pickValue(task, ['id'], '')).trim()

    if (!taskId) {
      throw createPatchTaskError('patches.windows.createInstallFailed')
    }

    createdTask.value = task
    taskHostIds = hostIds
    taskErrorMessage.value = ''

    if (typeof onSubmitted === 'function') {
      onSubmitted(task)
    }

    return taskId
  }

  async function syncScriptConfig(scriptType, scriptConfig, label) {
    if (!currentTaskId.value) {
      return
    }

    try {
      if (scriptConfig.mode === 'upload') {
        const file = resolveUploadedScriptFile(scriptConfig)
        if (!file) {
          return
        }

        await winPatchApi.uploadTaskScript(currentTaskId.value, scriptType, file)
        return
      }

      await winPatchApi.updateTaskScript(
        currentTaskId.value,
        scriptType,
        String(scriptConfig.content || '')
      )
    } catch (error) {
      throw createWinPatchError(error, scriptConfig.mode === 'upload' ? 'patches.windows.stepUploadFailed' : 'patches.windows.stepSaveFailed', () => ({ p0: label() }))
    }
  }

  function getAuditStepStatus(stepKey) {
    return normalizeUpper(
      findAuditStep(taskAuditSteps.value, resolvePipelineStepKeys(stepKey, taskDetail.value))
        ?.status
    )
  }

  function stopRuntimePolling() {
    stop()
  }

  function waitForStepCompletion(stepKey, actionLabel) {
    const normalizedStepKey = normalizeUpper(stepKey)
    const session = sessionId

    return new Promise((resolve, reject) => {
      let settled = false
      let queryFailures = 0
      const successStatuses = getStepSuccessStatuses(stepKey)
      const failedStatuses = getStepFailedStatuses(stepKey)

      const finalize = (success, error = null) => {
        if (settled) {
          return
        }

        settled = true
        cancelWait = null
        stopRuntimePolling()

        if (success) {
          resolve(true)
          return
        }

        reject(error || createWinPatchError(null, 'patches.windows.operationFailed', () => ({ p0: actionLabel() })))
      }
      cancelWait = () => finalize(true)

      const evaluate = () => {
        const stepStatus = getAuditStepStatus(stepKey)
        const rawTaskStatus = normalizeUpper(
          pickValue(taskDetail.value, ['taskStatus', 'task_status', 'status'], '')
        )
        const taskStatus = getTaskStatusValue(taskDetail.value)
        const currentStep = normalizeUpper(resolvePipelineCurrentStep(taskDetail.value))
        if (stepKey === 'PRE_CHECK' && hasStartedInstall(taskDetail.value, rawTaskStatus)) {
          finalize(true)
          return
        }
        const runningStatuses = getStepRunningStatuses(stepKey)
        const isMainTaskRunningCurrentStep =
          currentStep === normalizedStepKey &&
          (['RUNNING', 'IN_PROGRESS'].includes(taskStatus) ||
            ['RUNNING', 'IN_PROGRESS'].includes(rawTaskStatus))

        // 如果主任务状态表明当前步骤仍处于运行态，或聚合审计状态仍处于运行态，继续轮询等待
        if (
          runningStatuses.includes(rawTaskStatus) ||
          runningStatuses.includes(taskStatus) ||
          stepStatus === 'RUNNING' ||
          isMainTaskRunningCurrentStep
        ) {
          return
        }

        // 执行或跳过重启都须等待主任务进入 RESTART_DONE，审计状态不能替代校验前置条件
        if (normalizedStepKey === 'RESTART') {
          if (rawTaskStatus === 'RESTART_DONE') {
            finalize(true)
            return
          }

          if (
            ['FAILED', 'ERROR'].includes(rawTaskStatus) ||
            ['FAILED', 'ERROR'].includes(taskStatus) ||
            failedStatuses.includes(rawTaskStatus) ||
            failedStatuses.includes(taskStatus) ||
            ['FAILED', 'ERROR'].includes(stepStatus)
          ) {
            finalize(false, createWinPatchError(taskErrorMessage.value ? new Error(taskErrorMessage.value) : null, 'patches.windows.operationFailed', () => ({ p0: actionLabel() })))
            return
          }

          // 中间状态（RESTARTING, RESTART_RUNNING, INSTALL_DONE 等）继续轮询
          return
        }

        if (['SUCCESS', 'SKIPPED'].includes(stepStatus)) {
          finalize(true)
          return
        }

        if (successStatuses.includes(taskStatus) || successStatuses.includes(rawTaskStatus)) {
          finalize(true)
          return
        }
        if (
          ['FAILED', 'ERROR'].includes(stepStatus) ||
          ['FAILED', 'ERROR'].includes(taskStatus) ||
          ['FAILED', 'ERROR'].includes(rawTaskStatus) ||
          failedStatuses.includes(taskStatus) ||
          failedStatuses.includes(rawTaskStatus)
        ) {
          finalize(false, createWinPatchError(taskErrorMessage.value ? new Error(taskErrorMessage.value) : null, 'patches.windows.operationFailed', () => ({ p0: actionLabel() })))
          return
        }
      }

      start(
        async () => {
          try {
            await loadTaskRuntime({ silent: true })
            if (session !== sessionId) return
            queryFailures = 0
            evaluate()
          } catch {
            if (session !== sessionId || settled) return
            queryFailures += 1
            if (queryFailures >= 3) {
              const error = createPatchTaskError('patches.windows.threeQueriesFailed')
              error.queryInterrupted = true
              finalize(false, error)
            }
          }
        },
        { immediate: true }
      )
    })
  }

  async function triggerTaskStep(stepKey, action, { isCurrent, retryPreCheck = false }) {
    const currentStatus = getAuditStepStatus(stepKey)
    const rawTaskStatus = normalizeUpper(
      pickValue(taskDetail.value, ['taskStatus', 'task_status', 'status'], '')
    )
    if (getStepSuccessStatuses(stepKey).includes(rawTaskStatus) ||
      (stepKey === 'PRE_CHECK' && hasStartedInstall(taskDetail.value, rawTaskStatus))) {
      return
    }

    const stepLabel = () =>
      WIN_PATCH_INSTALL_PIPELINE_STEPS.find(item => item.key === stepKey)?.label || stepKey
    if (
      ['RUNNING', 'IN_PROGRESS'].includes(currentStatus) ||
      getStepRunningStatuses(stepKey).includes(rawTaskStatus) ||
      (['RUNNING', 'IN_PROGRESS'].includes(rawTaskStatus) && resolvePipelineCurrentStep(taskDetail.value) === stepKey)
    ) {
      await waitForStepCompletion(stepKey, stepLabel)
      return
    }

    if (!retryPreCheck &&
      (getStepFailedStatuses(stepKey).includes(rawTaskStatus) || ['FAILED', 'ERROR'].includes(currentStatus))) {
      throw createWinPatchError(
        taskErrorMessage.value ? new Error(taskErrorMessage.value) : null,
        'patches.windows.operationFailed',
        () => ({ p0: stepLabel() })
      )
    }
    if (stepKey !== 'RESTART' && ['SUCCESS', 'SKIPPED'].includes(currentStatus)) return

    if (!currentTaskId.value) {
      throw createPatchTaskError('patches.windows.installNotCreated')
    }

    const actionLabel = () => action === 'skip' ? t('patches.windows.skipNamedStep', { p0: stepLabel() }) : stepLabel()

    try {
      const response =
        action === 'skip'
          ? await winPatchApi.skipTaskStep(currentTaskId.value, taskDetail.value, {
              stepKey,
              taskType: 'INSTALL'
            })
          : await winPatchApi.executeTaskStep(currentTaskId.value, taskDetail.value, {
              stepKey,
              taskType: 'INSTALL',
              confirmText: '确认重启',
              isCurrent
            })
      if (!isCurrent()) return
      applyTaskSnapshot(unwrapResponse(response))

      if (action === 'skip' && stepKey !== 'RESTART') {
        if (retryPreCheck) skippedSteps.value['pre-check'] = true
        taskAuditSteps.value = taskAuditSteps.value.map(step => {
          if (normalizeUpper(step?.step) !== stepKey) {
            return step
          }

          return {
            ...step,
            status: 'SKIPPED'
          }
        })
      }
      await waitForStepCompletion(stepKey, actionLabel)
    } catch (error) {
      if (error.queryInterrupted) throw error
      throw createWinPatchError(error, 'patches.windows.operationFailed', () => ({ p0: actionLabel() }))
    }
  }

  function checkUnexpectedApproval(task) {
    if (getTaskStatusValue(task) === 'PENDING_APPROVAL') {
      pipelineStatus.value = 'failed'
      throw createPatchTaskError('patches.windows.installApprovalUnexpected')
    }
  }

  async function startExecution(preCheckAction) {
    const retryPreCheck = preCheckFailed.value && ['execute', 'skip'].includes(preCheckAction)
    if (dialogBusy.value || pipelineStatus.value === 'success' ||
      (pipelineStatus.value === 'failed' && !retryPreCheck)) {
      return
    }

    const session = sessionId
    const isCurrent = () => session === sessionId
    executionSubmitting.value = true
    queryPaused.value = false
    taskErrorMessage.value = ''
    activeStep.value = lastStepIndex

    try {
      await ensureTaskCreated(isCurrent)
      if (!isCurrent()) return
      checkUnexpectedApproval(createdTask.value)
      if (!scriptsSynced.value) {
        if (!skippedSteps.value['pre-check']) {
          await syncScriptConfig('pre-check', preScriptConfig.value, () => t('patches.windows.preCheckScript'))
          if (!isCurrent()) return
        }
        if (!skippedSteps.value.validate) {
          await syncScriptConfig('validate', validateScriptConfig.value, () => t('patches.linux.validationScript'))
          if (!isCurrent()) return
        }
        scriptsSynced.value = true
      }

      if (!resumePolling) {
        const task = await loadTaskRuntime({ silent: true })
        if (!isCurrent()) return
        checkUnexpectedApproval(task)
      }

      pipelineStatus.value = 'running'
      const skipPreCheck = skippedSteps.value['pre-check'] || !hasConfiguredScript(preScriptConfig.value)
      const steps = [
        ['PRE_CHECK', retryPreCheck ? preCheckAction : skipPreCheck ? 'skip' : 'execute'],
        ['INSTALL', 'execute'],
        ['RESTART', skippedSteps.value.restart || !installOptions.value.reboot ? 'skip' : 'execute'],
        ['VALIDATE', skippedSteps.value.validate || !hasConfiguredScript(validateScriptConfig.value) ? 'skip' : 'execute']
      ]
      for (; nextStep < steps.length; nextStep += 1) {
        const [stepKey, action] = steps[nextStep]
        if (resumePolling) {
          const step = WIN_PATCH_INSTALL_PIPELINE_STEPS.find(item => item.key === stepKey)
          await waitForStepCompletion(stepKey, () => step.label)
        } else {
          await triggerTaskStep(stepKey, action, {
            isCurrent,
            retryPreCheck: retryPreCheck && stepKey === 'PRE_CHECK'
          })
        }
        if (!isCurrent()) return
        resumePolling = false
      }

      if (installOptions.value.rescanAfter) {
        try {
          await winPatchApi.createScanTask(taskHostIds)
        } catch {
          if (isCurrent()) ElMessage.warning(t('patches.windows.installRescanFailed'))
        }
        if (!isCurrent()) return
      }

      pipelineStatus.value = 'success'
      ElMessage.success(t('patches.windows.installCompleted'))

      if (typeof onSuccess === 'function') {
        onSuccess(taskDetail.value || createdTask.value || null)
      }
    } catch (error) {
      if (!isCurrent()) return
      if (error.queryInterrupted) {
        resumePolling = true
        queryPaused.value = true
        pipelineStatus.value = 'paused'
      } else if (pipelineStatus.value === 'running') {
        pipelineStatus.value = error?.response?.status === 400 ? 'paused' : 'failed'
      }
      taskErrorMessage.value = getWinPatchErrorFeedback(error, localMessage('patches.windows.installFailed'))
      ElMessage.error(taskErrorMessage.value)
    } finally {
      if (isCurrent()) {
        executionSubmitting.value = false
        stopRuntimePolling()
      }
    }
  }

  function updateInstallOptions(value = {}) {
    installOptions.value = {
      reboot: Boolean(value?.reboot),
      rescanAfter: Boolean(value?.rescanAfter)
    }
  }

  function updatePreScriptConfig(value = {}) {
    preScriptConfig.value = normalizeScriptConfig(value)
  }

  function updateValidateScriptConfig(value = {}) {
    validateScriptConfig.value = normalizeScriptConfig(value)
  }

  function goNext() {
    if (!canGoNext.value) {
      return
    }

    if (currentStepSkippable.value) {
      skippedSteps.value = {
        ...skippedSteps.value,
        [currentStepKey.value]: false
      }
    }

    activeStep.value += 1
  }

  function goBack() {
    if (!canGoBack.value) {
      return
    }

    activeStep.value -= 1
  }

  function skipCurrentStep() {
    if (
      !currentStepSkippable.value ||
      dialogBusy.value ||
      currentTaskId.value ||
      !canGoNext.value
    ) {
      return
    }

    skippedSteps.value = {
      ...skippedSteps.value,
      [currentStepKey.value]: true
    }
    activeStep.value += 1
  }

  function openRunResult(runId, title = '', titleKey = '') {
    if (!runId) {
      return
    }

    currentRunId.value = runId
    currentRunTitle.value = getWinPatchRunTitle(titleKey, title || localMessage('patches.windows.windowsPatchTask'))
    showRunResultDialog.value = true
  }

  function clearRunResult() {
    showRunResultDialog.value = false
    currentRunId.value = ''
    currentRunTitle.value = ''
  }

  function resetState() {
    sessionId += 1
    cancelWait?.()
    stopRuntimePolling()
    nextStep = 0
    resumePolling = false
    taskHostIds = []
    scriptsSynced.value = false
    queryPaused.value = false
    activeStep.value = 0
    installOptions.value = createInstallOptions()
    preScriptConfig.value = createScriptConfig()
    validateScriptConfig.value = createScriptConfig()
    skippedSteps.value = createSkippedSteps()
    executionSubmitting.value = false
    runtimeLoading.value = false
    createdTask.value = null
    taskDetail.value = null
    taskHosts.value = []
    taskAuditSteps.value = []
    taskAuditLogs.value = []
    taskErrorMessage.value = ''
    pipelineStatus.value = 'idle'
    clearRunResult()
  }

  onUnmounted(resetState)

  return {
    activeStep,
    availableRunItems,
    canGoBack,
    canGoNext,
    clearRunResult,
    currentRunId,
    currentRunTitle,
    currentStepKey,
    currentStepSkipped,
    currentStepSkippable,
    currentTaskId,
    dialogBusy,
    executionSubmitting,
    goBack,
    goNext,
    installOptions,
    openRunResult,
    pipelineItemMap,
    pipelineItems,
    pipelineStatus,
    preCheckFailed,
    preScriptConfig,
    queryPaused,
    resetState,
    runtimeLoading,
    selectedPatchItems,
    selectedPatchStatusIds,
    showRunResultDialog,
    skipCurrentStep,
    skippedSteps,
    startExecution,
    taskDetail,
    taskErrorMessage,
    taskHosts,
    updateInstallOptions,
    updatePreScriptConfig,
    updateValidateScriptConfig,
    validateScriptConfig,
    wizardStepStates,
    wizardSteps
  }
}

export default useWinPatchInstallWizard
