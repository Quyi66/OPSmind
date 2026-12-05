import { t } from '@/core/i18n'
/**
 * 流水线前后端数据模型双向适配器
 * 对应接口文档：docs/流水线-前端接口文档(5).md
 * 负责在后端 model / state / pipeline / build / component 结构与前端画布/执行视图结构之间无损转换
 */
import {
  clone,
  containsPipelineVariableRef,
  formatBusinessProbeTarget,
  getStageReviewerNames,
  inferAtomCode,
  isBusinessProbeTask,
  makeCheckIn,
  makeConfig,
  makeId,
  makeJob,
  makeStage,
  makeTask,
  normalizeBusinessRestartValue,
  normalizeConfig,
  normalizePipeline,
  PATCH_RECONNECT_TIMEOUT_LIMIT,
  PROBE_RETRY_LIMIT,
  stageRunsAfterFailure
} from './pipelineModel.js'

const VALID_KEY_RE = /^[a-zA-Z][a-zA-Z0-9_-]*$/

/**
 * 生成合法且同级唯一的后端 key（字母开头，仅含字母/数字/_/-）
 */
export function sanitizeApiKey(raw, fallbackPrefix = 'node', usedKeys = new Set()) {
  let base = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^[^a-zA-Z]+/, '')
  if (!base || !VALID_KEY_RE.test(base)) {
    base = `${fallbackPrefix}_1`
  }
  let candidate = base
  let seq = 2
  while (usedKeys.has(candidate)) {
    candidate = `${base}_${seq}`
    seq += 1
  }
  usedKeys.add(candidate)
  return candidate
}

export function pipelineApiKey(node, scope, usedKeys) {
  const legacyKey = scope === 'task' ? node.stepId : scope === 'job' ? node.jobId : ''
  return sanitizeApiKey(node.apiKey || legacyKey || node.id, scope, usedKeys)
}

/**
 * 后端状态 → 前端状态
 */
export function mapApiStatusToUi(apiStatus) {
  const code = String(apiStatus || '').trim().toUpperCase()
  switch (code) {
    case 'PENDING':
      return 'pending'
    case 'WAITING':
      return 'dependent_waiting'
    case 'RUNNING':
      return 'running'
    case 'REVIEWING':
      return 'approval'
    case 'SUCCEEDED':
      return 'success'
    case 'FAILED':
      return 'failed'
    case 'TIMEOUT':
      return 'timeout'
    case 'SKIPPED':
      return 'skipped'
    case 'CANCELED':
      return 'canceled'
    default:
      return 'pending'
  }
}

/**
 * 前端状态 → 后端筛选状态
 */
export function mapUiStatusToApi(uiStatus) {
  const s = String(uiStatus || '').trim().toLowerCase()
  switch (s) {
    case 'queued':
    case 'pending':
      return 'PENDING'
    case 'running':
      return 'RUNNING'
    case 'approval':
    case 'waiting':
      return 'REVIEWING'
    case 'success':
      return 'SUCCEEDED'
    case 'failed':
    case 'timeout':
    case 'review_abort':
      return 'FAILED'
    case 'canceled':
    case 'terminated':
      return 'CANCELED'
    default:
      return ''
  }
}

export function mapApiTriggerToUi(triggerType) {
  const code = String(triggerType || '').trim().toUpperCase()
  if (code === 'CRON' || code === 'TIME_TRIGGER' || code === 'SCHEDULE') return 'cron'
  if (code === 'API' || code === 'REMOTE') return 'remote'
  if (code === 'WEBHOOK' || code === 'WEB_HOOK') return 'webhook'
  if (code === 'PATCH_WIZARD') return 'patchWizard'
  return 'manual'
}

export function mapUiTriggerToApi(trigger) {
  const t = String(trigger || '').trim().toLowerCase()
  if (t === 'cron') return 'CRON'
  if (t === 'remote' || t === 'api') return 'API'
  if (t === 'webhook') return 'WEBHOOK'
  return 'MANUAL'
}

function mapUiStageRunIf(stage) {
  return stageRunsAfterFailure(stage) ? 'always' : 'success'
}

function mapUiTaskRunIf(task) {
  const cond = task?.flowControl?.runCondition
  if (cond === 'PRE_TASK_FAILED_ONLY' || cond === 'failure') return 'failure'
  if (cond === 'PRE_TASK_FAILED_EVEN_CANCEL' || cond === 'PRE_TASK_FAILED_BUT_CANCEL' || cond === 'always') {
    return 'always'
  }
  return 'success'
}

function mapApiTaskRunIfToUi(runIf) {
  const v = String(runIf || 'success').trim().toLowerCase()
  if (v === 'failure') return 'PRE_TASK_FAILED_ONLY'
  if (v === 'always') return 'PRE_TASK_FAILED_BUT_CANCEL'
  return 'PRE_TASK_SUCCESS'
}

function toApiWhenExpression(conditions = [], explicitWhen = '') {
  if (String(explicitWhen || '').trim()) return String(explicitWhen).trim()
  if (!Array.isArray(conditions) || !conditions.length) return undefined
  const parts = conditions
    .filter(c => c && String(c.key || '').trim())
    .map(c => {
      const k = String(c.key).trim()
      const left = k.startsWith('${') ? k : `\${${k}}`
      const op = c.op === '!=' ? '!=' : '=='
      return `${left} ${op} ${String(c.value ?? '').trim()}`
    })
  return parts.length ? parts.join(' && ') : undefined
}

function resolveNumericOrVar(raw, { defaultValue, min = -Infinity, max = Infinity } = {}) {
  if (containsPipelineVariableRef(raw)) return String(raw).trim()
  if (raw === '' || raw === undefined || raw === null) return defaultValue
  const parsed = Number(raw)
  if (!Number.isFinite(parsed)) return defaultValue
  const floored = Math.floor(parsed)
  return Math.min(max, Math.max(min, floored))
}

function mapUiTaskToApi(task, usedTaskKeys) {
  const key = pipelineApiKey(task, 'task', usedTaskKeys)
  const fc = task.flowControl || {}
  const atomCode = task.atomCode || inferAtomCode(task)
  let plugin = 'script'
  let inputs = {}

  if (atomCode === 'wait-window') {
    plugin = 'wait'
    inputs = {}
  } else if (atomCode === 'cmd-exec') {
    plugin = 'command'
    const rawCmd = String(task.params?.command ?? task.params?.script ?? '')
    const rawType = String(task.params?.commandType || 'shell').trim().toLowerCase()
    const commandType = ['shell', 'powershell', 'cmd', 'python'].includes(rawType) ? rawType : 'shell'
    inputs = {
      command: rawCmd,
      commandType
    }
  } else if (atomCode === 'service-probe') {
    plugin = 'service-probe'
    if (isBusinessProbeTask(task)) {
      const business = String(task.params?.business ?? '').trim()
      const restart = normalizeBusinessRestartValue(task.params?.restart)
      inputs = {
        business,
        restart
      }
    } else {
      const rawProbeType = String(task.params?.probeType || task.patchType || 'http').trim().toLowerCase()
      const probeType = ['http', 'tcp', 'host'].includes(rawProbeType) ? rawProbeType : 'http'
      const target = String(task.params?.target ?? task.target ?? '').trim()
      const rawPort = task.params?.port ?? task.port
      const portValue = containsPipelineVariableRef(rawPort)
        ? String(rawPort).trim()
        : resolveNumericOrVar(rawPort, { defaultValue: undefined, min: 1, max: 65535 })
      const expectStatus = String(task.params?.expectStatus ?? '').trim()
      const timeout = resolveNumericOrVar(task.params?.timeout ?? task.timeout, { defaultValue: 10, min: 1, max: 60 })
      const retries = resolveNumericOrVar(task.params?.retries, { defaultValue: 2, min: 0, max: PROBE_RETRY_LIMIT })
      const interval = resolveNumericOrVar(task.params?.interval, { defaultValue: 10, min: 1, max: 300 })
      inputs = {
        probeType,
        target,
        ...(probeType === 'tcp' && portValue !== undefined ? { port: portValue } : {}),
        ...(probeType === 'http' && expectStatus ? { expectStatus } : {}),
        timeout,
        retries,
        interval
      }
    }
  } else if (atomCode === 'patch-upgrade-bundle') {
    plugin = 'patch-upgrade-bundle'
    const waitTimeoutSec = resolveNumericOrVar(task.params?.waitTimeoutSec, {
      defaultValue: 300,
      min: 1,
      max: PATCH_RECONNECT_TIMEOUT_LIMIT
    })
    inputs = {
      waitTimeoutSec
    }
  } else if (atomCode === 'jao-job') {
    plugin = 'job'
    const jobId = String(task.params?.toolId || task.toolId || task.target || '').trim()
    let parsedParams = task.params?.jobParams || {}
    if ((!parsedParams || !Object.keys(parsedParams).length) && typeof task.params?.args === 'string' && task.params.args.trim().startsWith('{')) {
      try {
        parsedParams = JSON.parse(task.params.args)
      } catch {
        parsedParams = {}
      }
    }
    inputs = {
      jobId,
      params: parsedParams,
      ...(task.params?.hostsParam ? { hostsParam: task.params.hostsParam } : {})
    }
  } else {
    plugin = 'script'
    const location = String(
      task.params?.scriptPath || task.params?.location || task.target || 'sjxy/sjxy-tools/pipeline-demo/echo.sh'
    ).trim()
    const configuredType = task.params?.scriptType
    const scriptType = ['playbook', 'adhoc'].includes(configuredType)
      ? configuredType
      : (/\.ya?ml$/i.test(location) ? 'playbook' : 'adhoc')
    const argline = String(
      task.params?.argline ?? task.params?.args ?? task.params?.command ?? ''
    ).trim()
    inputs = {
      location,
      scriptType,
      ...(argline ? { argline } : {})
    }
  }

  const retryCount = fc.retryOnFail
    ? Math.min(5, Math.max(0, Number(fc.retryCount ?? 1) || 0))
    : 0
  const retryIntervalSeconds = Math.min(
    86400,
    Math.max(0, Number(fc.retryIntervalSec ?? fc.retryIntervalSeconds ?? 60) || 0)
  )
  const delaySeconds = Math.min(
    86400,
    Math.max(
      0,
      Number(
        plugin === 'wait'
          ? (fc.waitBeforeSec || task.params?.delaySeconds || 30)
          : (fc.waitBeforeSec ?? fc.delaySeconds ?? 0)
      ) || 0
    )
  )

  const defaultTimeoutMinutes = plugin === 'patch-upgrade-bundle' ? 60 : 30
  const apiTask = {
    key,
    name: String(task.name || t('pipeline.defaults.untitledStep')).trim(),
    plugin,
    inputs,
    runIf: mapUiTaskRunIf(task),
    timeoutMinutes: Math.max(0, Number(fc.timeoutMinutes ?? defaultTimeoutMinutes) || 0),
    retry: retryCount,
    retryIntervalSeconds,
    delaySeconds,
    continueOnError: Boolean(fc.continueOnError)
  }

  const whenExpr = toApiWhenExpression(fc.conditions, task.when)
  if (whenExpr) apiTask.when = whenExpr

  return apiTask
}

function extractHostEntry(entry) {
  if (!entry) return ''
  if (typeof entry === 'string') return entry.trim()
  if (typeof entry === 'object') {
    return String(entry.key || entry.id || entry.hostId || entry.value || '').trim()
  }
  return String(entry).trim()
}

function mapUiJobToApi(job, usedJobKeys) {
  const key = pipelineApiKey(job, 'job', usedJobKeys)
  const usedTaskKeys = new Set()
  const placeholderEnvs = new Set(['未指定主机', '生产主机组', '默认主机组', '无编译环境'])
  const rawHosts = Array.isArray(job.hosts)
    ? job.hosts.map(extractHostEntry).filter(Boolean)
    : String(job.environment || '')
        .split(/[,，]/)
        .map(s => s.trim())
        .filter(s => s && !placeholderEnvs.has(s))

  const apiJob = {
    key,
    name: String(job.name || t('pipeline.defaults.untitledJob')).trim(),
    hosts: rawHosts,
    tasks: (job.tasks || []).map(t => mapUiTaskToApi(t, usedTaskKeys))
  }

  const whenExpr = toApiWhenExpression(job.flowControl?.conditions, job.when)
  if (whenExpr) apiJob.when = whenExpr

  return apiJob
}

function mapUiStageToApi(stage, usedStageKeys) {
  const key = pipelineApiKey(stage, 'stage', usedStageKeys)
  const usedJobKeys = new Set()

  const apiStage = {
    key,
    name: String(stage.name || t('pipeline.defaults.untitledStage')).trim(),
    runIf: mapUiStageRunIf(stage),
    jobs: (stage.jobs || []).map(j => mapUiJobToApi(j, usedJobKeys))
  }

  const whenExpr = toApiWhenExpression(stage.flowControl?.conditions, stage.when)
  if (whenExpr) apiStage.when = whenExpr

  const hasManualReview = stage.approval || stage.checkIn?.mode === 'manual'
  if (hasManualReview) {
    apiStage.review = {
      reviewers: getStageReviewerNames(stage),
      description: String(stage.checkIn?.description || '').trim(),
      timeoutMinutes: Math.max(1, Number(stage.checkIn?.timeoutMinutes ?? 60) || 60),
      timeoutAction: stage.checkIn?.timeoutAction === 'APPROVE' ? 'APPROVE' : 'REJECT'
    }
  }

  return apiStage
}

const SECRET_MASK = '******'

function normalizeBooleanVariableValue(raw) {
  if (typeof raw === 'boolean') return raw
  return String(raw ?? '').trim().toLowerCase() === 'true'
}

function isMaskedSecretVariableValue(variable, rawVal) {
  return Boolean(variable?.secret) && rawVal === SECRET_MASK
}

/**
 * 前端 UI config → 后端编排 model
 */
export function toApiModel(uiConfig = {}) {
  const usedStageKeys = new Set()
  const rawVars = Array.isArray(uiConfig.variables) ? uiConfig.variables : []
  const usedVarKeys = new Set()

  const variables = rawVars
    .filter(v => v && String(v.key || '').trim())
    .map(v => {
      const key = sanitizeApiKey(v.key, 'var', usedVarKeys)
      const normalizedType = String(v.type || 'string').trim().toLowerCase()
      const type = ['string', 'text', 'select', 'boolean', 'hosts', 'file'].includes(normalizedType)
        ? normalizedType
        : 'string'
      const rawVal = v.defaultValue !== undefined && v.defaultValue !== null
        ? v.defaultValue
        : (v.value !== undefined && v.value !== null ? v.value : '')
      const value = isMaskedSecretVariableValue(v, rawVal)
        ? SECRET_MASK
        : type === 'boolean'
          ? normalizeBooleanVariableValue(rawVal)
          : rawVal
      const editable = v.isParam !== undefined
        ? Boolean(v.isParam)
        : (v.editable !== false && !v.readonly)
      const item = {
        key,
        label: String(v.label || v.description || key).trim(),
        type,
        value,
        required: Boolean(v.required),
        editable
      }
      if (v.secret) item.secret = true
      if (type === 'select') {
        item.options = Array.isArray(v.options)
          ? v.options.map(o => String(o).trim()).filter(Boolean)
          : String(v.optionsText || '')
              .split(/[,，\n]/)
              .map(o => o.trim())
              .filter(Boolean)
      }
      return item
    })

  const stages = (Array.isArray(uiConfig.stages) ? uiConfig.stages : []).map(stage =>
    mapUiStageToApi(stage, usedStageKeys)
  )

  return { variables, stages }
}

/**
 * 后端 Task → 前端 UI Task
 */
export function fromApiTask(apiTask = {}, idx = 0, jobPath = '') {
  const plugin = String(apiTask.plugin || 'script').trim().toLowerCase()
  const inputs = apiTask.inputs && typeof apiTask.inputs === 'object' ? apiTask.inputs : {}
  let atomCode = 'gfs-script'
  let target = ''
  const params = {}

  if (plugin === 'wait') {
    atomCode = 'wait-window'
    target = t('pipeline.defaults.waitTarget', { seconds: Number(apiTask.delaySeconds || 0) })
    params.delaySeconds = Number(apiTask.delaySeconds || 0)
  } else if (plugin === 'command') {
    atomCode = 'cmd-exec'
    const cmdText = String(inputs.command ?? '')
    const rawType = String(inputs.commandType || 'shell').trim().toLowerCase()
    const commandType = ['shell', 'powershell', 'cmd', 'python'].includes(rawType) ? rawType : 'shell'
    const firstLine = cmdText.split(/\r?\n/).find(line => line.trim())?.trim() || ''
    target = firstLine.slice(0, 80)
    params.command = cmdText
    params.commandType = commandType
  } else if (plugin === 'service-probe') {
    atomCode = 'service-probe'
    const rawBusiness = String(inputs.business ?? '').trim()
    if (rawBusiness) {
      params.probeScope = 'business'
      params.business = rawBusiness
      params.restart = normalizeBusinessRestartValue(inputs.restart)
      target = formatBusinessProbeTarget(params)
    } else {
      const rawProbeType = String(inputs.probeType || 'http').trim().toLowerCase()
      const probeType = ['http', 'tcp', 'host'].includes(rawProbeType) ? rawProbeType : 'http'
      const probeTarget = String(inputs.target ?? '').trim()
      target = probeTarget
      params.probeScope = 'single'
      params.probeType = probeType
      params.target = probeTarget
      params.port = resolveNumericOrVar(inputs.port, { defaultValue: 443, min: 1, max: 65535 })
      params.expectStatus = String(inputs.expectStatus ?? '').trim()
      params.timeout = resolveNumericOrVar(inputs.timeout, { defaultValue: 10, min: 1, max: 60 })
      params.retries = resolveNumericOrVar(inputs.retries, { defaultValue: 2, min: 0 })
      params.interval = resolveNumericOrVar(inputs.interval, { defaultValue: 10, min: 1, max: 300 })
    }
  } else if (plugin === 'patch-upgrade-bundle') {
    atomCode = 'patch-upgrade-bundle'
    target = 'yum -y update + reboot'
    params.waitTimeoutSec = resolveNumericOrVar(inputs.waitTimeoutSec, { defaultValue: 300, min: 1 })
  } else if (plugin === 'job') {
    atomCode = 'jao-job'
    target = String(inputs.jobId || '')
    params.toolId = String(inputs.jobId || '')
    params.jobParams = inputs.params || {}
    if (inputs.hostsParam) params.hostsParam = inputs.hostsParam
  } else {
    atomCode = 'gfs-script'
    target = String(inputs.location || '')
    params.scriptPath = String(inputs.location || '')
    params.location = String(inputs.location || '')
    params.scriptType = inputs.scriptType || (/\.ya?ml$/i.test(params.scriptPath) ? 'playbook' : 'adhoc')
    params.argline = inputs.argline || ''
    params.args = inputs.argline || ''
  }

  const retryNum = Math.min(5, Math.max(0, Number(apiTask.retry ?? 0) || 0))
  const key = String(apiTask.key || `task_${idx + 1}`)
  const defaultTimeoutMinutes = plugin === 'patch-upgrade-bundle' ? 60 : 30

  return makeTask(atomCode, apiTask.name || key, target, {
    id: jobPath ? `${jobPath}/${key}` : key,
    apiKey: key,
    stepId: key,
    plugin,
    when: apiTask.when || '',
    params,
    flowControl: {
      enabled: true,
      continueOnError: Boolean(apiTask.continueOnError),
      retryOnFail: retryNum > 0,
      retryCount: retryNum > 0 ? retryNum : 1,
      retryIntervalSec: Number(apiTask.retryIntervalSeconds ?? 60),
      waitBeforeSec: Number(apiTask.delaySeconds ?? 0),
      timeoutMinutes: Number(apiTask.timeoutMinutes ?? defaultTimeoutMinutes),
      runCondition: mapApiTaskRunIfToUi(apiTask.runIf),
      conditions: []
    }
  })
}

/**
 * 后端 Job → 前端 UI Job
 */
export function fromApiJob(apiJob = {}, idx = 0, stagePath = '') {
  const key = String(apiJob.key || `job_${idx + 1}`)
  const id = stagePath ? `${stagePath}/${key}` : key
  const hosts = Array.isArray(apiJob.hosts) ? apiJob.hosts : []
  const environment = hosts.length ? hosts.join(', ') : '未指定主机'
  const tasks = Array.isArray(apiJob.tasks) && apiJob.tasks.length
    ? apiJob.tasks.map((t, i) => fromApiTask(t, i, id))
    : [makeTask('gfs-script', t('pipeline.defaults.sampleScript'), 'sjxy/sjxy-tools/pipeline-demo/echo.sh')]

  return makeJob(apiJob.name || key, tasks, environment, {
    id,
    apiKey: key,
    jobId: key,
    hosts,
    when: apiJob.when || ''
  })
}

/**
 * 后端 Stage → 前端 UI Stage
 */
export function fromApiStage(apiStage = {}, idx = 0) {
  const key = String(apiStage.key || `stage_${idx + 1}`)
  const hasReview = Boolean(apiStage.review && Array.isArray(apiStage.review.reviewers) && apiStage.review.reviewers.length)
  const checkIn = hasReview
    ? makeCheckIn(true, {
        mode: 'manual',
        reviewers: [...apiStage.review.reviewers],
        steps: [
          {
            id: makeId('rev'),
            name: t('pipeline.defaults.stageApproval'),
            reviewers: [...apiStage.review.reviewers]
          }
        ],
        description: apiStage.review.description || '',
        timeoutMinutes: Number(apiStage.review.timeoutMinutes ?? 1440),
        timeoutAction: apiStage.review.timeoutAction === 'APPROVE' ? 'APPROVE' : 'REJECT'
      })
    : makeCheckIn(false)

  const jobs = Array.isArray(apiStage.jobs) && apiStage.jobs.length
    ? apiStage.jobs.map((j, i) => fromApiJob(j, i, key))
    : [makeJob()]

  const isAlways = String(apiStage.runIf || '').trim().toLowerCase() === 'always'
  return makeStage(apiStage.name || key, jobs, hasReview, {
    id: key,
    apiKey: key,
    when: apiStage.when || '',
    checkIn,
    flowControl: {
      enabled: true,
      runCondition: isAlways ? 'ALWAYS' : 'AFTER_SUCCESS',
      conditions: []
    }
  })
}

/**
 * 后端编排 model → 前端 UI config
 */
export function fromApiModel(apiModel = {}) {
  const stages = (Array.isArray(apiModel?.stages) ? apiModel.stages : []).map((s, i) =>
    fromApiStage(s, i)
  )
  const variables = (Array.isArray(apiModel?.variables) ? apiModel.variables : []).map(v => {
    const type = v.type || 'string'
    const rawVal = v.value !== undefined && v.value !== null ? v.value : ''
    const val = isMaskedSecretVariableValue(v, rawVal)
      ? SECRET_MASK
      : String(type).trim().toLowerCase() === 'boolean'
        ? normalizeBooleanVariableValue(rawVal)
        : rawVal
    const editable = v.editable !== false
    return {
      key: String(v.key || ''),
      label: String(v.label || v.key || ''),
      type,
      options: Array.isArray(v.options) ? v.options : [],
      value: val,
      defaultValue: val,
      required: Boolean(v.required),
      editable,
      isParam: editable,
      readonly: !editable,
      readOnly: !editable,
      secret: Boolean(v.secret),
      asParam: editable,
      description: String(v.label || '')
    }
  })

  return normalizeConfig(makeConfig(stages, { variables }))
}

/**
 * 后端流水线列表项 → 前端 UI Pipeline
 */
export function fromApiPipelineSummary(row = {}) {
  const id = String(row.id ?? '')
  const versionNum = Number(row.version ?? row.latestVersion ?? 1) || 1
  const model = row.model ? fromApiModel(row.model) : null
  const updatedAt = typeof row.updatedAt === 'number'
    ? row.updatedAt
    : (Date.parse(row.updatedAt || row.createdAt || '') || Date.now())
  const deletedAt = row.deletedAt
    ? (typeof row.deletedAt === 'number' ? row.deletedAt : Date.parse(row.deletedAt) || Date.now())
    : (row.deleted ? Date.now() : 0)

  const base = normalizePipeline({
    id,
    name: row.name || t('pipeline.defaults.untitledPipeline'),
    description: row.description || '',
    owner: row.updatedBy || row.createdBy || row.owner || '',
    groupName: row.groupName || '',
    tags: Array.isArray(row.tags) ? row.tags : [],
    starred: Boolean(row.favorited),
    enabled: row.enabled !== false,
    scene: 'general',
    icon: 'fa-stream',
    updatedAt,
    deletedAt,
    versions: model
      ? [{ number: versionNum, savedAt: updatedAt, config: model }]
      : []
  })

  base.isRemote = true
  base.remoteVersion = versionNum
  base.lastBuild = row.lastBuild ? fromApiBuildSummary(row.lastBuild, base) : null
  return base
}

/**
 * 后端流水线详情 + 版本列表 → 前端 UI Pipeline
 */
export function fromApiPipelineDetail(detail = {}, versionsList = []) {
  const pipe = fromApiPipelineSummary(detail)
  const mainConfig = fromApiModel(detail.model || {})
  const currentVersion = Number(detail.version ?? 1) || 1

  if (Array.isArray(versionsList) && versionsList.length) {
    const mapped = versionsList
      .map(v => {
        const num = Number(v.version ?? v.number ?? 1)
        const savedAt = typeof v.createdAt === 'number'
          ? v.createdAt
          : (Date.parse(v.createdAt || v.savedAt || '') || Date.now())
        return {
          number: num,
          savedAt,
          remark: v.remark || '',
          createdBy: v.createdBy || '',
          config: num === currentVersion
            ? mainConfig
            : (v.model ? fromApiModel(v.model) : null)
        }
      })
      .sort((a, b) => a.number - b.number)

    if (!mapped.some(v => v.number === currentVersion)) {
      mapped.push({ number: currentVersion, savedAt: pipe.updatedAt, config: mainConfig })
    }
    pipe.versions = mapped
  } else {
    pipe.versions = [{ number: currentVersion, savedAt: pipe.updatedAt, config: mainConfig }]
  }

  return pipe
}

/**
 * 后端构建历史摘要 → 前端 UI Run 摘要
 */
export function fromApiBuildSummary(record = {}, pipeline = {}) {
  const status = mapApiStatusToUi(record.status)
  const startedAt = Number(record.startTime || 0) || Date.parse(record.startTime || '') || 0
  const endedAt = Number(record.endTime || 0) || Date.parse(record.endTime || '') || 0
  return {
    id: String(record.id ?? record.buildId ?? ''),
    pipelineId: String(record.pipelineId ?? pipeline.id ?? ''),
    pipelineName: record.pipelineName || pipeline.name || '',
    number: Number(record.buildNo ?? record.number ?? 1),
    buildAlias: `#${record.buildNo ?? record.number ?? 1}`,
    version: Number(record.version ?? pipeline.remoteVersion ?? 1),
    status,
    apiStatus: record.status || '',
    trigger: mapApiTriggerToUi(record.triggerType),
    triggerUser: record.triggerUser || 'admin',
    remark: record.remark || '',
    params: {
      note: record.remark || '',
      environment: record.environment || ''
    },
    createdAt: startedAt || Date.now(),
    startedAt,
    endedAt,
    snapshot: { stages: [] },
    stages: [],
    attempts: [{ at: startedAt || Date.now() }],
    isRemote: true
  }
}

/**
 * 后端构建详情（model + state）→ 前端 UI Run（供 PipelineRunDetail 与 PipelineCanvas 渲染）
 */
export function fromApiBuildDetail(build = {}, fallbackPipeline = {}) {
  const summary = fromApiBuildSummary(build, fallbackPipeline)
  const uiConfig = fromApiModel(build.model || {})
  const stateStages = Array.isArray(build.state?.stages) ? build.state.stages : []

  const stages = uiConfig.stages.map((uiStage, sIdx) => {
    const st = stateStages[sIdx] || stateStages.find(x => x.key === uiStage.apiKey) || {}
    const stageStatus = mapApiStatusToUi(st.status)
    const stateJobs = Array.isArray(st.jobs) ? st.jobs : []

    const jobs = uiStage.jobs.map((uiJob, jIdx) => {
      const jt = stateJobs[jIdx] || stateJobs.find(x => x.key === uiJob.apiKey) || {}
      const jobStatus = mapApiStatusToUi(jt.status)
      const stateTasks = Array.isArray(jt.tasks) ? jt.tasks : []

      const tasks = uiJob.tasks.map((uiTask, tIdx) => {
        const tt = stateTasks[tIdx] || stateTasks.find(x => x.key === uiTask.apiKey) || {}
        const taskStatus = mapApiStatusToUi(tt.status)
        const outputs = tt.outputs && typeof tt.outputs === 'object' ? tt.outputs : {}
        const runIds = Array.isArray(tt.runIds) ? tt.runIds : []
        const logs = []
        if (tt.error) {
          const errorText = typeof tt.error === 'string' ? tt.error : JSON.stringify(tt.error)
          logs.push(`[ERROR] ${errorText}`)
        }
        Object.keys(outputs).forEach(k => {
          logs.push(`[OUTPUT] ${k}=${outputs[k]}`)
        })
        return {
          ...uiTask,
          status: taskStatus,
          apiStatus: tt.status || 'PENDING',
          startedAt: Number(tt.startTime || 0),
          endedAt: Number(tt.endTime || 0),
          deadline: Number(tt.deadline || 0),
          waitUntil: Number(tt.waitUntil || 0),
          attempt: Number(tt.attempt || 0),
          error: tt.error || '',
          outputs,
          runIds,
          logs
        }
      })

      return {
        ...uiJob,
        status: jobStatus,
        apiStatus: jt.status || 'PENDING',
        startedAt: Number(jt.startTime || 0),
        endedAt: Number(jt.endTime || 0),
        tasks
      }
    })

    const review = st.review || null
    return {
      ...uiStage,
      status: stageStatus,
      apiStatus: st.status || 'PENDING',
      startedAt: Number(st.startTime || 0),
      endedAt: Number(st.endTime || 0),
      approvalState: review
        ? {
            reviewers: Array.isArray(review.reviewers) ? review.reviewers : [],
            description: review.description || '',
            action: review.action || '',
            operator: review.operator || '',
            comment: review.comment || '',
            time: Number(review.time || 0),
            deadline: Number(review.deadline || 0)
          }
        : null,
      jobs
    }
  })

  const taskStatuses = {}
  const taskDurations = {}
  const stepOutputs = {}
  const states = {}
  const stageStates = {}
  const jobStates = {}
  const gates = {}
  stages.forEach(s => {
    stageStates[s.id] = s.status
    if (s.approvalState?.action === 'APPROVE') {
      gates[s.id] = true
    }
    ;(s.jobs || []).forEach(j => {
      jobStates[j.id] = j.status
      ;(j.tasks || []).forEach(t => {
        taskStatuses[t.id] = t.status
        states[t.id] = {
          status: t.status,
          startedAt: t.startedAt || 0,
          endedAt: t.endedAt || 0,
          waitUntil: t.waitUntil || 0,
          attempt: t.attempt || 0,
          error: t.error || '',
          outputs: t.outputs || {},
          logs: Array.isArray(t.logs) ? t.logs : []
        }
        if (t.startedAt && t.endedAt) {
          taskDurations[t.id] = Math.max(0, t.endedAt - t.startedAt)
        }
        if (t.outputs && Object.keys(t.outputs).length) {
          stepOutputs[`${j.apiKey || j.id}.${t.apiKey || t.id}`] = t.outputs
        }
      })
    })
  })

  return {
    ...summary,
    vars: build.vars && typeof build.vars === 'object' ? build.vars : {},
    runtimeVars: build.vars && typeof build.vars === 'object' ? build.vars : {},
    stepOutputs,
    config: uiConfig,
    snapshot: { ...uiConfig, stages },
    stages,
    states,
    stageStates,
    jobStates,
    gates,
    taskStatuses,
    taskDurations,
    isRemote: true
  }
}

/**
 * 前端「保存为组件」数据 → 后端 POST /components body
 */
export function toApiComponentPayload(uiPlugin = {}) {
  const type = ['stage', 'job', 'task'].includes(uiPlugin.scope)
    ? uiPlugin.scope
    : (['stage', 'job', 'task'].includes(uiPlugin.type) ? uiPlugin.type : 'task')

  let content = {}
  const used = new Set()
  if (type === 'stage') {
    content = mapUiStageToApi(uiPlugin.template || uiPlugin.content || {}, used)
  } else if (type === 'job') {
    content = mapUiJobToApi(uiPlugin.template || uiPlugin.content || {}, used)
  } else {
    content = mapUiTaskToApi(uiPlugin.template || uiPlugin.content || {}, used)
  }

  return {
    name: String(uiPlugin.name || '').trim(),
    type,
    description: String(uiPlugin.description || '').trim(),
    content
  }
}

/**
 * 后端组件摘要 / 详情 → 前端 customPlugin 对象
 */
export function fromApiComponent(row = {}) {
  const scope = ['stage', 'job', 'task'].includes(row.type) ? row.type : 'task'
  let template = null
  let comboTasks = null
  if (row.content && typeof row.content === 'object') {
    if (scope === 'stage') {
      template = fromApiStage(row.content)
      comboTasks = (template.jobs || []).flatMap(j => j.tasks || [])
    } else if (scope === 'job') {
      template = fromApiJob(row.content)
      comboTasks = template.tasks || []
    } else {
      template = fromApiTask(row.content)
    }
  }
  const id = String(row.id ?? makeId('cmp'))
  const isTaskTemplate = scope === 'task' && template
  return {
    id,
    remoteId: String(row.id ?? ''),
    atomCode: `custom:${id}`,
    baseAtomCode: isTaskTemplate
      ? (template.atomCode || 'gfs-script')
      : (comboTasks?.[0]?.atomCode || 'gfs-script'),
    category: 'custom',
    isCustom: true,
    isBundle: Array.isArray(comboTasks) && comboTasks.length > 1,
    get bundlePreview() {
      return Array.isArray(comboTasks) ? t('pipeline.defaults.componentBundle', { count: comboTasks.length }) : ''
    },
    name: row.name || t('pipeline.defaults.untitledComponent'),
    description: row.description || '',
    version: 'custom',
    scope,
    icon: 'fa-puzzle-piece',
    color: '#6366f1',
    legacyType: isTaskTemplate ? (template.type || 'script') : 'command',
    get defaultTarget() {
      if (isTaskTemplate) return template.target || ''
      return Array.isArray(comboTasks) ? t('pipeline.defaults.componentSteps', { count: comboTasks.length }) : ''
    },
    defaultParams: isTaskTemplate ? clone(template.params || {}) : {},
    flowControl: isTaskTemplate ? clone(template.flowControl || {}) : {},
    comboTasks: Array.isArray(comboTasks) ? clone(comboTasks) : undefined,
    template,
    contentLoaded: Boolean(template),
    isRemote: true,
    createdAt: Number(row.createdAt || 0) || Date.parse(row.createdAt || '') || 0
  }
}

export function pipelineNodePath(...nodes) {
  const levels = ['stage', 'job', 'task']
  return nodes.map((node, index) => pipelineApiKey(node, levels[index])).join('/')
}

function pipelineSkipTree(config) {
  return (config.stages || []).map(stage => ({
    path: pipelineNodePath(stage),
    children: (stage.jobs || []).map(job => ({
      path: pipelineNodePath(stage, job),
      children: (job.tasks || []).map(task => ({
        path: pipelineNodePath(stage, job, task),
        fixed: Boolean(task.fixed),
        children: []
      }))
    }))
  }))
}

function collectSkippedPaths(nodes, isSkipped) {
  return nodes.flatMap(node => {
    if (!isSkipped(node.path)) return collectSkippedPaths(node.children, isSkipped)
    return skipEntireNode(node)
  })
}

function skipEntireNode(node) {
  if (node.fixed) return []
  if (!node.children.length) return [node.path]
  const children = node.children.flatMap(skipEntireNode)
  const entireSubtree = children.length === node.children.length &&
    node.children.every((child, index) => child.path === children[index])
  return entireSubtree ? [node.path] : children
}

export function isPipelineNodeSkipped(skippedPaths, path) {
  return skippedPaths.some(scope => scope === path || path.startsWith(`${scope}/`))
}

export function toSkipPaths(config = {}, skippedPaths = []) {
  const selected = new Set(skippedPaths)
  return collectSkippedPaths(pipelineSkipTree(config), path => selected.has(path))
}

export function setPipelineSkipPath(config, skippedPaths, targetPath, skip) {
  if (skip) return toSkipPaths(config, [...skippedPaths, targetPath])

  const selected = new Set(skippedPaths)
  function restore(node) {
    if (targetPath === node.path) {
      for (const path of selected) {
        if (path === node.path || path.startsWith(`${node.path}/`)) selected.delete(path)
      }
    } else if (targetPath.startsWith(`${node.path}/`)) {
      // Retain sibling exclusions when re-enabling part of an explicitly skipped scope.
      if (selected.delete(node.path)) {
        for (const path of node.children.flatMap(skipEntireNode)) selected.add(path)
      }
      node.children.forEach(restore)
    }
  }
  const tree = pipelineSkipTree(config)
  tree.forEach(restore)
  return collectSkippedPaths(tree, path => selected.has(path))
}

/**
 * 克隆组件内容并重新生成唯一 key，防止插入编排时同层 key 冲突
 */
export function cloneComponentWithFreshKeys(template, scope) {
  const copy = clone(template)
  const outputReferences = new Map()
  const refreshTask = task => {
    task.id = makeId('step')
    task.apiKey = task.id
    task.stepId = task.id
  }
  const refreshJob = (job, oldJobKey) => {
    job.id = makeId('job')
    job.apiKey = job.id
    job.jobId = job.id
    const usedTaskKeys = new Set()
    for (const task of job.tasks || []) {
      const oldTaskKey = pipelineApiKey(task, 'task', usedTaskKeys)
      refreshTask(task)
      outputReferences.set(`${oldJobKey}.${oldTaskKey}`, `${job.apiKey}.${task.apiKey}`)
    }
  }

  if (scope === 'stage') {
    copy.id = makeId('stage')
    copy.apiKey = copy.id
    const usedJobKeys = new Set()
    for (const job of copy.jobs || []) refreshJob(job, pipelineApiKey(job, 'job', usedJobKeys))
  } else if (scope === 'job') {
    refreshJob(copy, pipelineApiKey(copy, 'job'))
  } else {
    refreshTask(copy)
  }

  return outputReferences.size ? remapOutputReferences(copy, outputReferences) : copy
}

function remapOutputReferences(value, outputReferences) {
  if (typeof value === 'string') {
    return value.replace(/\$\{([^{}]+)\}/g, (token, reference) => {
      const split = reference.lastIndexOf('.')
      const prefix = outputReferences.get(reference.slice(0, split))
      return prefix ? `\${${prefix}${reference.slice(split)}}` : token
    })
  }
  if (Array.isArray(value)) return value.map(item => remapOutputReferences(item, outputReferences))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [
      key,
      remapOutputReferences(item, outputReferences)
    ]))
  }
  return value
}
