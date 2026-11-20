import { apiService } from '@/core/api'
import { patchInstallApi } from '../api'
import { createPatchTaskError } from '../utils/patchTaskFeedback'
import { implementationPlan, requestConfirmationPhrase } from '../utils/changeControl'
import { t } from '@/core/i18n'

const WIN_PATCH_API_PREFIX = '/secops/api/secops/win-patch'
const WIN_PATCH_ACTION_API_PREFIX = '/secops/api/secops/win/patch'

function normalizeIdList(ids) {
  if (Array.isArray(ids)) {
    return Array.from(new Set(ids.map(id => String(id || '').trim()).filter(Boolean)))
  }

  if (Array.isArray(ids?.winPatchStatusIds)) {
    return normalizeIdList(ids.winPatchStatusIds)
  }

  if (Array.isArray(ids?.patchStatusIds)) {
    return normalizeIdList(ids.patchStatusIds)
  }

  if (Array.isArray(ids?.histUpdateIds)) {
    return normalizeIdList(ids.histUpdateIds)
  }

  return []
}

function normalizeTaskType(value) {
  return String(value || '')
    .trim()
    .toUpperCase()
}

function resolveTaskType(task = null, options = {}) {
  return normalizeTaskType(options.taskType || task?.taskType || task?.task_type)
}

function resolveTaskStep(task = null, options = {}) {
  const explicitStep = normalizeTaskType(options.stepKey || task?.currentStep || task?.current_step)
  if (explicitStep && explicitStep !== 'EXECUTE') {
    return explicitStep
  }

  return resolveTaskType(task, options) === 'ROLLBACK' ? 'ROLLBACK' : 'INSTALL'
}

function extractResponseData(result) {
  if (result?.status !== 'fulfilled') {
    return null
  }

  return result.value?.data ?? result.value ?? null
}

async function executeWindowsRestart(taskId, options, taskType) {
  const isInstall = taskType === 'INSTALL'
  let confirmText = String(options.confirmText || '确认重启').trim() || '确认重启'
  if (!isInstall) {
    const { data } = await patchInstallApi.getRestartOptions(taskId)
    if (options.isCurrent?.() === false) return
    if (data?.confirmText) {
      confirmText = await requestConfirmationPhrase({
        confirmText: data.confirmText, message: data.restartReason
      }, t('patches.linux.confirmRestart'))
    }
  }
  if (options.isCurrent?.() === false) return
  await patchInstallApi.confirmRestart(taskId, true, confirmText)
  if (options.isCurrent?.() === false) return
  return patchInstallApi.executeRestart(taskId, {
    isCurrent: options.isCurrent,
    ...(isInstall && { osType: 'windows' })
  })
}

export const winPatchApi = {
  getWsusConfigs() {
    return apiService.get(`${WIN_PATCH_API_PREFIX}/wsus-config`)
  },

  saveWsusConfig(payload = {}) {
    return apiService.post(`${WIN_PATCH_API_PREFIX}/wsus-config`, payload)
  },

  deleteWsusConfig(id) {
    return apiService.delete(`${WIN_PATCH_API_PREFIX}/wsus-config/${encodeURIComponent(id)}`)
  },

  // 触发扫描：目标机用 WUA 引擎对接内网 WSUS 扫描（客户端无需外网），body 为 hostId 数组，
  // 结果经 /win/callback/scan 异步落库，立即返回 { _status: 'ok', runId }
  createScanTask(hostIds = []) {
    const body = Array.isArray(hostIds) ? hostIds : (hostIds?.hostIds ?? [])
    return apiService.post(`${WIN_PATCH_API_PREFIX}/tasks/scan`, body)
  },

  // Windows 安装在向导内按步骤执行，使用 osType=windows 创建任务。
  createInstallTask(payload = {}, options) {
    const restartRequired = payload.reboot === true
    return patchInstallApi.createTask({
      osType: 'windows',
      hostIds: normalizeIdList(payload.hostIds),
      patchStatusIds: normalizeIdList(payload.patchStatusIds),
      restartRequired,
      restartAction: restartRequired ? 'system' : 'none'
    }, options)
  },

  // 回滚：复用 Linux 流程化向导 POST /api/vap/v2/patch/task/create-rollback
  createRollbackTask(payload = {}, options) {
    return patchInstallApi.createRollbackTask({
      osType: 'windows',
      hostIds: normalizeIdList(payload.hostIds),
      histUpdateIds: normalizeIdList(payload.histUpdateIds),
      ...implementationPlan(payload)
    }, options)
  },

  // 删除回滚历史记录（仅删前端记录，不影响目标机）
  deleteRollbackHistory(histIds = []) {
    return apiService.delete(`${WIN_PATCH_ACTION_API_PREFIX}/rollback/history/windows`, {
      data: histIds
    })
  },

  uploadTaskScript(taskId, scriptType, file) {
    return patchInstallApi.uploadScript(taskId, scriptType, file)
  },

  updateTaskScript(taskId, scriptType, content = '') {
    return patchInstallApi.updateScript(taskId, scriptType, content)
  },

  getRestartOptions(taskId) {
    return patchInstallApi.getRestartOptions(taskId)
  },

  executeTaskStep(taskId, task = null, options = {}) {
    const stepKey = resolveTaskStep(task, options)
    const taskType = resolveTaskType(task, options)

    if (stepKey === 'PRE_CHECK') {
      return patchInstallApi.executePreCheck(taskId)
    }

    if (stepKey === 'INSTALL') {
      return patchInstallApi.executeInstallTask(taskId, { osType: 'windows' })
    }

    if (stepKey === 'ROLLBACK') {
      return patchInstallApi.executeRollbackTask(taskId, { isCurrent: options.isCurrent })
    }

    if (stepKey === 'RESTART') {
      return executeWindowsRestart(taskId, options, taskType)
    }

    if (stepKey === 'VALIDATE') {
      return patchInstallApi.executeValidate(taskId)
    }

    throw createPatchTaskError('patches.windows.unsupportedStep', { step: stepKey || taskType || 'UNKNOWN' })
  },

  skipTaskStep(taskId, task = null, options = {}) {
    const stepKey = resolveTaskStep(task, options)

    if (stepKey === 'PRE_CHECK') {
      return patchInstallApi.skipPreCheck(taskId)
    }

    if (stepKey === 'RESTART') {
      return patchInstallApi.confirmRestart(taskId, false)
    }

    if (stepKey === 'VALIDATE') {
      return patchInstallApi.skipValidate(taskId)
    }

    throw createPatchTaskError('patches.windows.unsupportedSkip', { step: stepKey || 'UNKNOWN' })
  },

  getHosts(params = {}) {
    const queryParams = new URLSearchParams({
      page: params.page ?? 0,
      size: params.size ?? 20
    })

    const optionalFilters = {
      os: params.os,
      osVersion: params.osVersion,
      keyword: params.keyword
    }

    Object.entries(optionalFilters).forEach(([key, value]) => {
      const normalizedValue = String(value ?? '').trim()
      if (normalizedValue) {
        queryParams.set(key, normalizedValue)
      }
    })

    if (Array.isArray(params.tags)) {
      params.tags.forEach(tag => {
        const normalizedTag = String(tag ?? '').trim()
        if (normalizedTag) {
          queryParams.append('tags', normalizedTag)
        }
      })
    }

    return apiService.get(`${WIN_PATCH_API_PREFIX}/hosts?${queryParams.toString()}`)
  },

  getHostPatches(hostId, params = {}) {
    const queryParams = {
      page: params.page ?? 0,
      size: params.size ?? 50
    }

    if (params.severity) {
      queryParams.severity = params.severity
    }
    if (params.patchStatus) {
      queryParams.patchStatus = params.patchStatus
    }
    if (params.keyword) {
      queryParams.keyword = params.keyword
    }

    return apiService.get(`${WIN_PATCH_API_PREFIX}/hosts/${encodeURIComponent(hostId)}/patches`, {
      params: queryParams
    })
  },

  getTasks(params = {}) {
    const queryParams = {
      page: params.page ?? 0,
      size: params.size ?? 20
    }

    if (params.taskType) {
      queryParams.taskType = params.taskType
    }

    return apiService.get(`${WIN_PATCH_API_PREFIX}/tasks`, {
      params: queryParams
    })
  },

  getTaskDetail(taskId) {
    return Promise.allSettled([
      patchInstallApi.getTask(taskId),
      patchInstallApi.getAuditDetail(taskId)
    ]).then(results => {
      const [taskResult, auditResult] = results

      if (results.every(result => result.status === 'rejected')) {
        throw taskResult.reason || auditResult.reason
      }

      const taskData = extractResponseData(taskResult)
      const auditData = extractResponseData(auditResult)
      const { status, currentStep, errorMessage } = taskData || {}

      const mergedTask = {
        ...(taskData && typeof taskData === 'object' ? taskData : {}),
        ...(auditData?.task && typeof auditData.task === 'object' ? auditData.task : {}),
        ...(status && { status }),
        ...(currentStep && { currentStep }),
        ...(errorMessage !== undefined && { errorMessage })
      }

      const steps = Array.isArray(auditData?.steps)
        ? auditData.steps
        : Array.isArray(taskData?.steps)
          ? taskData.steps
          : []
      const logs = Array.isArray(auditData?.logs)
        ? auditData.logs
        : Array.isArray(taskData?.logs)
          ? taskData.logs
          : []
      const hosts = Array.isArray(taskData?.hosts)
        ? taskData.hosts
        : Array.isArray(auditData?.hosts)
          ? auditData.hosts
          : []

      return {
        data: {
          task: Object.keys(mergedTask).length ? mergedTask : null,
          steps,
          logs,
          hosts
        }
      }
    })
  },

  getInstallLogs(params = {}) {
    const queryParams = {
      page: params.page ?? 0,
      size: params.size ?? 20
    }

    if (params.hostId) {
      queryParams.hostId = params.hostId
    }

    return apiService.get(`${WIN_PATCH_API_PREFIX}/install-logs`, {
      params: queryParams
    })
  },

  exportHosts(hostIds = []) {
    return apiService.post(
      `${WIN_PATCH_API_PREFIX}/export/hosts`,
      {
        hostIds
      },
      {
        responseType: 'blob'
      }
    )
  },

  exportReport(payload = {}) {
    return apiService.post(`${WIN_PATCH_API_PREFIX}/export`, payload, {
      responseType: 'blob'
    })
  }
}

export default winPatchApi
