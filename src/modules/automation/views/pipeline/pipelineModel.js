import { currentLocale, t } from '@/core/i18n'
import {
  ATOM_MAP,
  BK_STATUS_META,
  JOB_ENVIRONMENTS,
  STAGE_JOB_RUN_CONDITIONS,
  TASK_RUN_CONDITIONS
} from './pipelineConstants.js'

export const STATUSES = {
  get queued() { return t('pipeline.status.queued') },
  get preparing() { return t('pipeline.status.preparing') },
  get dependent_waiting() { return t('pipeline.status.dependency') },
  get pending() { return t('pipeline.status.pending') },
  get idle() { return t('pipeline.status.idle') },
  get running() { return t('pipeline.status.running') },
  get approval() { return t('pipeline.status.approval') },
  get waiting() { return t('pipeline.status.approval') },
  get paused() { return t('pipeline.status.paused') },
  get stage_success() { return t('pipeline.status.stageSuccess') },
  get success() { return t('pipeline.status.successShort') },
  get failed() { return t('pipeline.status.failedShort') },
  get review_abort() { return t('pipeline.status.reviewAbort') },
  get canceled() { return t('pipeline.status.canceled') },
  get terminated() { return t('pipeline.status.terminated') },
  get timeout() { return t('pipeline.status.timeout') },
  get skipped() { return t('pipeline.status.skipped') }
}

export const statusMeta = status => BK_STATUS_META[status] || BK_STATUS_META.pending
export const statusTagType = status => statusMeta(status).tagType
export const statusIcon = status => statusMeta(status).icon
export const stepCount = stage =>
  (stage?.jobs || []).reduce((count, job) => count + (job.tasks?.length || 0), 0)

export const TRIGGERS = {
  manual: { get label() { return t('pipeline.trigger.manual') }, icon: 'fa-hand-pointer', startType: 'MANUAL' },
  cron: { get label() { return t('pipeline.trigger.cron') }, icon: 'fa-clock', startType: 'TIME_TRIGGER' },
  webhook: { get label() { return t('pipeline.trigger.webhook') }, icon: 'fa-code-branch', startType: 'WEB_HOOK' },
  remote: { get label() { return t('pipeline.trigger.remote') }, icon: 'fa-link', startType: 'REMOTE' },
  patchWizard: { get label() { return t('pipeline.trigger.patchWizard') }, icon: 'fa-shield-alt', startType: 'PATCH_WIZARD' }
}

export const TOOLS = {
  script: { get label() { return t('pipeline.tool.script') }, icon: 'fa-file-code', target: '/ops/check-host.sh' },
  command: { get label() { return t('pipeline.tool.command') }, icon: 'fa-terminal', target: '主机状态检查' },
  rest: { get label() { return t('pipeline.tool.rest') }, icon: 'fa-plug', target: '服务健康检查接口' },
  artifact: { get label() { return t('pipeline.tool.artifact') }, icon: 'fa-archive', target: 'execution-report.txt' }
}

export const ACTIVE_STATUSES = ['queued', 'preparing', 'dependent_waiting', 'running', 'approval', 'waiting']

export function isInFlightStatus(status) {
  return ACTIVE_STATUSES.includes(String(status || ''))
}

/**
 * 计算 Stage / Job / Task / Build 耗时（毫秒）：
 * - 有 endedAt 时一律返回 endedAt - startedAt
 * - 无 endedAt 时仅在途状态使用 now - startedAt，避免终态（失败/超时/取消）继续计时增长
 */
export function resolveElapsedMs({ startedAt, endedAt, status } = {}, now = Date.now()) {
  const start = Number(startedAt || 0)
  if (!start) return null
  const end = Number(endedAt || 0)
  if (end > 0) return Math.max(0, end - start)
  if (isInFlightStatus(status)) return Math.max(0, Number(now || Date.now()) - start)
  return null
}

const VARIABLE_REF_RE = /\$\{[^{}]+\}/

export const PROBE_RETRY_LIMIT = 100
export const PATCH_RECONNECT_TIMEOUT_LIMIT = 86400

export function containsPipelineVariableRef(value) {
  return typeof value === 'string' && VARIABLE_REF_RE.test(value)
}

export function formatTaskErrorMessage(rawError) {
  if (rawError === null || rawError === undefined || rawError === '') return ''
  let parsed = null
  if (typeof rawError === 'object' && !Array.isArray(rawError)) {
    parsed = rawError
  } else if (typeof rawError === 'string') {
    const trimmed = rawError.trim()
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const candidate = JSON.parse(trimmed)
        if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
          parsed = candidate
        }
      } catch {
        parsed = null
      }
    }
  }
  if (!parsed) return String(rawError)

  const parts = []
  let matchedKnown = false
  if (parsed.UnreachableHosts != null) {
    matchedKnown = true
    parts.push(t('pipelineRun.detail.errorUnreachableHosts', { count: parsed.UnreachableHosts }))
  }
  if (parsed.FailedTask != null) {
    matchedKnown = true
    parts.push(t('pipelineRun.detail.errorFailedTask', { count: parsed.FailedTask }))
  }
  if (!matchedKnown) return typeof rawError === 'string' ? rawError : JSON.stringify(rawError)
  Object.entries(parsed).forEach(([key, value]) => {
    if (key !== 'UnreachableHosts' && key !== 'FailedTask') {
      parts.push(`${key}: ${value}`)
    }
  })
  return parts.join(t('pipelineRun.detail.errorSeparator'))
}

export const clone = value => JSON.parse(JSON.stringify(value))

let idCounter = 0
export const makeId = (prefix = '') => {
  idCounter += 1
  const base = `${Date.now().toString(36)}-${idCounter.toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  return prefix ? `${prefix}_${base}` : base
}

export const latestVersion = pipeline =>
  pipeline?.versions?.[pipeline.versions.length - 1] || null

export const formatTime = value =>
  value
    ? new Date(value).toLocaleString(currentLocale.value, {
        timeZone: 'Asia/Shanghai',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      })
    : '—'

export const formatFullTime = value =>
  value
    ? new Date(value).toLocaleString(currentLocale.value, {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      })
    : '—'

export const formatDuration = milliseconds => {
  const seconds = Math.max(0, Math.floor((milliseconds || 0) / 1000))
  return seconds > 59
    ? t('pipeline.time.minutesSeconds', { minutes: Math.floor(seconds / 60), seconds: seconds % 60 })
    : t('pipeline.time.seconds', { seconds })
}

export const formatClockDuration = milliseconds => {
  const totalSeconds = Math.max(0, Math.floor((milliseconds || 0) / 1000))
  const mins = String(Math.floor(totalSeconds / 60)).padStart(2, '0')
  const secs = String(totalSeconds % 60).padStart(2, '0')
  return `${mins}:${secs}`
}

/**
 * 解析蓝盾自定义构建号格式
 */
export function formatBuildAlias(pattern, buildNo = 1, timestamp = Date.now()) {
  const template = String(pattern || '').trim()
  if (!template) return `#${buildNo}`
  const date = new Date(timestamp)
  const pad = n => String(n).padStart(2, '0')
  const startOfYear = new Date(date.getFullYear(), 0, 0)
  const dayOfYear = Math.floor((date - startOfYear) / 86_400_000)
  const tokens = {
    YEAR: String(date.getFullYear()),
    MONTH_OF_YEAR: pad(date.getMonth() + 1),
    DAY_OF_MONTH: pad(date.getDate()),
    DAY_OF_YEAR: String(dayOfYear).padStart(3, '0'),
    HOUR_OF_DAY: pad(date.getHours()),
    MINUTE: pad(date.getMinutes()),
    SECOND: pad(date.getSeconds()),
    BUILD_NO_OF_DAY: String(buildNo),
    BUILD_NO: String(buildNo)
  }
  return template.replace(/\$\{\{\s*([A-Z0-9_]+)\s*\}\}/g, (_, key) => tokens[key] ?? `#${buildNo}`)
}

export function inferAtomCode(task = {}) {
  if (task.atomCode && ATOM_MAP[task.atomCode]) return task.atomCode
  if (task.fixed) {
    if (String(task.id || '').endsWith('-restart') || task.name === 'reboot') return 'system-reboot'
    if (String(task.name || '').includes('回滚')) return 'patch-rollback'
    return 'patch-install'
  }
  if (task.patchType && ['http', 'tcp', 'host'].includes(task.patchType)) return 'service-probe'
  if (task.type === 'artifact') return 'artifact-report'
  if (task.type === 'rest') return 'rest-webhook'
  if (task.type === 'script') return 'gfs-script'
  return task.toolId ? 'jao-job' : 'cmd-exec'
}

export function isBusinessProbeTask(task) {
  if (!task) return false
  const atomCode = task.atomCode || inferAtomCode(task)
  if (atomCode !== 'service-probe') return false
  if (task.params?.probeScope === 'business') return true
  if (task.params?.probeScope === 'single') return false
  return Boolean(String(task.params?.business ?? '').trim())
}

export function normalizeBusinessRestartValue(raw) {
  if (containsPipelineVariableRef(raw)) return String(raw).trim()
  return raw === true || String(raw ?? '').trim().toLowerCase() === 'true'
}

export function getLiteralRestartBusiness(task) {
  if (task?.flowControl?.enabled === false || !isBusinessProbeTask(task)) return ''
  if (normalizeBusinessRestartValue(task.params?.restart) !== true) return ''
  const name = String(task.params?.business ?? '').trim()
  return containsPipelineVariableRef(name) ? '' : name
}

export function findProbeBusiness(businesses, name) {
  const key = name.trim().toLowerCase()
  return key ? businesses.find(item => String(item.business || '').trim().toLowerCase() === key) : undefined
}

export function businessHasNoRestart(business) {
  return business?.restart === null || business?.restart?.type === 'none'
}

export function formatBusinessProbeTarget(params = {}) {
  const business = String(params?.business ?? '').trim()
  if (!business) return ''
  const rawRestart = params?.restart
  if (containsPipelineVariableRef(rawRestart)) {
    return `${business} (${t('pipeline.defaults.businessProbeRestartVar', { value: String(rawRestart).trim() })})`
  }
  const withRestart = normalizeBusinessRestartValue(rawRestart)
  return withRestart
    ? `${business} (${t('pipeline.defaults.businessProbeWithRestart')})`
    : business
}

export function makeTask(typeOrAtom = 'cmd-exec', name, target, extra = {}) {
  const atom = ATOM_MAP[typeOrAtom]
  const legacyType = atom ? atom.legacyType : TOOLS[typeOrAtom] ? typeOrAtom : 'command'
  const atomCode = atom
    ? atom.atomCode
    : typeOrAtom === 'artifact'
      ? 'artifact-report'
      : typeOrAtom === 'rest'
        ? 'rest-webhook'
        : typeOrAtom === 'script'
          ? 'gfs-script'
          : 'cmd-exec'
  const resolvedAtom = ATOM_MAP[atomCode]
  const resolvedName = name || (atom ? atom.name : TOOLS[legacyType].label)
  const isBusinessProbe =
    atomCode === 'service-probe' &&
    (extra.params?.probeScope === 'business' ||
      (extra.params?.probeScope !== 'single' && Boolean(String(extra.params?.business ?? '').trim())))
  const resolvedTarget = isBusinessProbe
    ? (target || formatBusinessProbeTarget(extra.params))
    : (target || (atom ? atom.defaultTarget : TOOLS[legacyType].target))
  const baseParams = isBusinessProbe
    ? {
        probeScope: 'business',
        business: String(extra.params?.business ?? '').trim(),
        restart: normalizeBusinessRestartValue(extra.params?.restart)
      }
    : (resolvedAtom ? clone(resolvedAtom.defaultParams) : {})
  if (atomCode === 'service-probe' && !isBusinessProbe) {
    if (extra.patchType) baseParams.probeType = extra.patchType
    if (resolvedTarget && extra.params?.target === undefined) baseParams.target = resolvedTarget
  }
  return {
    id: makeId('step'),
    stepId: `step_${Math.random().toString(36).slice(2, 6)}`,
    type: legacyType,
    atomCode,
    version: resolvedAtom?.version || '1.latest',
    namespace: '',
    name: resolvedName,
    target: resolvedTarget,
    params: isBusinessProbe ? baseParams : { ...baseParams, ...(extra.params || {}) },
    postAction: extra.postAction ?? '',
    flowControl: {
      enabled: true,
      continueOnError: false,
      retryOnFail: false,
      retryCount: 1,
      retryIntervalSec: 3,
      waitBeforeSec: atomCode === 'service-probe' ? 60 : 0,
      retryWaitMode: 'retry-interval', // 'retry-interval' | 'reuse-wait' | 'combined'
      timeoutMinutes: 60,
      runCondition: 'PRE_TASK_SUCCESS',
      conditions: [],
      ...(extra.flowControl || {})
    },
    ...extra
  }
}

export function normalizeTask(raw = {}) {
  const atomCode = inferAtomCode(raw)
  const atom = ATOM_MAP[atomCode] || ATOM_MAP['cmd-exec']
  const legacyType = TOOLS[raw.type] ? raw.type : atom.legacyType
  const businessProbe = atomCode === 'service-probe' && isBusinessProbeTask(raw)
  const defaultParams = businessProbe ? {} : clone(atom.defaultParams || {})
  if (atomCode === 'service-probe' && !businessProbe) {
    defaultParams.probeType = raw.params?.probeType || raw.patchType || 'http'
    defaultParams.target = raw.params?.target ?? raw.target ?? defaultParams.target
    if (raw.port != null && raw.params?.port == null) defaultParams.port = raw.port
    if (raw.timeout != null && raw.params?.timeout == null) defaultParams.timeout = raw.timeout
  }
  if (atomCode === 'jao-job' && raw.toolId) {
    defaultParams.toolId = raw.toolId
    defaultParams.toolName = raw.target || ''
  }
  const params = businessProbe
    ? {
        probeScope: 'business',
        business: String(raw.params?.business ?? '').trim(),
        restart: normalizeBusinessRestartValue(raw.params?.restart)
      }
    : { ...defaultParams, ...raw.params }
  if (atomCode === 'cmd-exec') {
    params.command = raw.params?.command ?? raw.params?.script ?? defaultParams.command
  }
  const rawIdStr = String(raw.id || '')
  const fallbackStepId = rawIdStr.endsWith('-restart')
    ? 'step_reboot'
    : rawIdStr.endsWith('-patch')
      ? 'step_patch'
      : `step_${(rawIdStr || makeId()).replace(/[^a-zA-Z0-9]/g, '').slice(-6).toLowerCase()}`
  return {
    ...raw,
    id: raw.id || makeId('step'),
    stepId: raw.stepId || fallbackStepId,
    type: legacyType,
    atomCode,
    version: raw.version || atom.version || '1.latest',
    namespace: raw.namespace || '',
    name: raw.name || atom.name,
    target: businessProbe ? (formatBusinessProbeTarget(params) || raw.target || '') : (raw.target || atom.defaultTarget),
    params,
    postAction: raw.postAction ?? '',
    flowControl: {
      enabled: raw.flowControl?.enabled !== false,
      continueOnError: Boolean(raw.flowControl?.continueOnError),
      retryOnFail: Boolean(raw.flowControl?.retryOnFail),
      retryCount: Math.min(5, Math.max(1, Number(raw.flowControl?.retryCount ?? 1) || 1)),
      retryIntervalSec: Number(raw.flowControl?.retryIntervalSec ?? 3),
      waitBeforeSec: Number(raw.flowControl?.waitBeforeSec ?? 0),
      retryWaitMode: raw.flowControl?.retryWaitMode || 'retry-interval',
      timeoutMinutes: Number(raw.flowControl?.timeoutMinutes ?? 60),
      runCondition: raw.flowControl?.runCondition || 'PRE_TASK_SUCCESS',
      conditions: Array.isArray(raw.flowControl?.conditions) ? raw.flowControl.conditions : []
    }
  }
}

export const PLACEHOLDER_JOB_ENVIRONMENTS = new Set([
  '未指定主机',
  '生产主机组',
  '默认主机组',
  '无编译环境'
])

export const BACKEND_SUPPORTED_ATOMS = new Set([
  'jao-job',
  'gfs-script',
  'cmd-exec',
  'wait-window',
  'service-probe',
  'patch-upgrade-bundle'
])

export function makeJob(
  name = t('pipeline.defaults.job'),
  tasks = [makeTask('wait-window', t('pipeline.defaults.wait'), '', { flowControl: { waitBeforeSec: 5 } })],
  environment = '未指定主机',
  extra = {}
) {
  const envType = extra.envType || (environment === '无编译环境' ? 'agentless' : 'acm-linux')
  return {
    id: makeId('job'),
    jobId: extra.jobId || `job_${Math.random().toString(36).slice(2, 5)}`,
    name,
    envType,
    environment,
    ...(Array.isArray(extra.hosts) ? { hosts: extra.hosts } : {}),
    dockerImage: extra.dockerImage || 'bkci/ci:rhel8-ops',
    lockPreviousJobId: extra.lockPreviousJobId || '',
    showResourceAlias: Boolean(extra.showResourceAlias),
    matrix: {
      enabled: false,
      strategyYaml: 'env: [gray, prod]',
      includeYaml: '',
      excludeYaml: '',
      fastKill: true,
      maxConcurrency: 5,
      ...(extra.matrix || {})
    },
    mutex: {
      enabled: false,
      name: '',
      enableQueue: true,
      timeoutMinutes: 900,
      queueLength: 5,
      ...(extra.mutex || {})
    },
    flowControl: {
      enabled: true,
      timeoutMinutes: 900,
      runCondition: 'AFTER_DO',
      dependsOnJobIds: [],
      conditions: [],
      ...(extra.flowControl || {})
    },
    tasks: tasks.map(normalizeTask),
    ...extra
  }
}

export function normalizeJob(raw = {}) {
  const envType = raw.envType || (raw.environment === '无编译环境' ? 'agentless' : 'acm-linux')
  return {
    ...raw,
    id: raw.id || makeId('job'),
    jobId: raw.jobId || `job_${String(raw.id || makeId()).slice(-4)}`,
    name: raw.name || t('pipeline.defaults.untitledJob'),
    envType: JOB_ENVIRONMENTS[envType] ? envType : 'acm-linux',
    environment: raw.environment || '未指定主机',
    dockerImage: raw.dockerImage || 'bkci/ci:rhel8-ops',
    lockPreviousJobId: raw.lockPreviousJobId || '',
    showResourceAlias: Boolean(raw.showResourceAlias),
    matrix: {
      enabled: Boolean(raw.matrix?.enabled),
      strategyYaml: raw.matrix?.strategyYaml || 'region: [cn-east, cn-north]',
      includeYaml: raw.matrix?.includeYaml || '',
      excludeYaml: raw.matrix?.excludeYaml || '',
      fastKill: raw.matrix?.fastKill !== false,
      maxConcurrency: Number(raw.matrix?.maxConcurrency || 5)
    },
    mutex: {
      enabled: Boolean(raw.mutex?.enabled),
      name: raw.mutex?.name || '',
      enableQueue: raw.mutex?.enableQueue !== false,
      timeoutMinutes: Number(raw.mutex?.timeoutMinutes || 900),
      queueLength: Number(raw.mutex?.queueLength || 5)
    },
    flowControl: {
      enabled: raw.flowControl?.enabled !== false,
      timeoutMinutes: Number(raw.flowControl?.timeoutMinutes || 900),
      runCondition: raw.flowControl?.runCondition || 'AFTER_DO',
      dependsOnJobIds: Array.isArray(raw.flowControl?.dependsOnJobIds) ? raw.flowControl.dependsOnJobIds : [],
      conditions: Array.isArray(raw.flowControl?.conditions) ? raw.flowControl.conditions : []
    },
    tasks: (Array.isArray(raw.tasks) && raw.tasks.length ? raw.tasks : [makeTask()]).map(normalizeTask)
  }
}

export function makeCheckIn(approval = false, extra = {}) {
  return {
    mode: approval ? 'manual' : 'auto',
    reviewers: ['admin', 'ops-lead'],
    steps: [
      {
        id: makeId('rev'),
        name: t('pipeline.defaults.approveChange'),
        reviewers: ['admin', 'ops-lead']
      }
    ],
    description: t('pipeline.defaults.approvalDescription'),
    timeoutHours: 24,
    timeoutMinutes: 60,
    timeoutAction: 'REJECT', // 'REJECT' | 'APPROVE'
    reviewParams: [],
    ...(extra || {})
  }
}

export function getStageReviewerNames(stage = {}) {
  const checkIn = stage?.checkIn || {}
  const names = Array.isArray(checkIn.reviewers)
    ? checkIn.reviewers
    : (checkIn.steps || []).flatMap(step => step.reviewers || [])
  return Array.from(new Set(names.map(name => String(name || '').trim()).filter(Boolean)))
}

export function stageRunsAfterFailure(stage) {
  return Boolean(stage?.isFinally || stage?.isFinal ||
    ['ALWAYS', 'always', 'AFTER_FAILED_DO'].includes(stage?.flowControl?.runCondition))
}

export function makeStage(name = t('pipeline.defaults.newStage'), jobs = [makeJob()], approval = false, extra = {}) {
  const checkIn = extra.checkIn
    ? { ...makeCheckIn(approval), ...extra.checkIn }
    : makeCheckIn(Boolean(approval))
  return {
    id: makeId('stage'),
    name,
    tags: Array.isArray(extra.tags) ? extra.tags : [],
    fastKill: Boolean(extra.fastKill),
    isFinally: Boolean(extra.isFinally),
    approval: checkIn.mode === 'manual',
    checkIn,
    flowControl: {
      enabled: true,
      runCondition: 'AFTER_DO',
      conditions: [],
      ...(extra.flowControl || {})
    },
    jobs: jobs.map(normalizeJob),
    ...extra
  }
}

export function normalizeStage(raw = {}) {
  const manual = raw.checkIn ? raw.checkIn.mode === 'manual' : Boolean(raw.approval)
  const baseCheckIn = makeCheckIn(manual)
  const checkIn = raw.checkIn
    ? {
        ...baseCheckIn,
        ...raw.checkIn,
        reviewers: raw.checkIn.reviewers ?? (
          raw.checkIn.steps?.length ? getStageReviewerNames(raw) : baseCheckIn.reviewers
        ),
        mode: raw.checkIn.mode || (raw.approval ? 'manual' : 'auto'),
        steps:
          Array.isArray(raw.checkIn.steps) && raw.checkIn.steps.length
            ? raw.checkIn.steps
            : baseCheckIn.steps,
        reviewParams: Array.isArray(raw.checkIn.reviewParams) ? raw.checkIn.reviewParams : []
      }
    : baseCheckIn

  return {
    ...raw,
    id: raw.id || makeId('stage'),
    name: raw.name || t('pipeline.defaults.untitledStage'),
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    fastKill: Boolean(raw.fastKill),
    isFinally: Boolean(raw.isFinally),
    approval: checkIn.mode === 'manual',
    checkIn,
    flowControl: {
      enabled: raw.flowControl?.enabled !== false,
      runCondition: raw.flowControl?.runCondition || 'AFTER_DO',
      conditions: Array.isArray(raw.flowControl?.conditions) ? raw.flowControl.conditions : []
    },
    jobs: (Array.isArray(raw.jobs) && raw.jobs.length ? raw.jobs : [makeJob()]).map(normalizeJob)
  }
}

export function makeDefaultTriggers(overrides = {}) {
  return {
    manual: { enabled: true, ...(overrides.manual || {}) },
    cron: {
      enabled: false,
      ruleType: 'basic',
      weekDays: ['1', '3', '5'],
      time: '02:00',
      expression: '0 2 * * *',
      skipIfNoChange: false,
      ...(overrides.cron || {})
    },
    webhook: {
      enabled: false,
      repo: 'ops-automation/playbooks',
      eventType: 'PUSH',
      branch: 'main',
      excludeBranch: '',
      includePaths: '',
      includeUsers: '',
      commitMessage: '',
      ...(overrides.webhook || {})
    },
    remote: {
      enabled: false,
      token: '',
      ...(overrides.remote || {})
    },
    patchWizard: {
      enabled: true,
      ...(overrides.patchWizard || {})
    }
  }
}

export function makeDefaultSettings(overrides = {}) {
  return {
    buildNoFormat: 'BUILD-${{YEAR}}${{MONTH_OF_YEAR}}${{DAY_OF_MONTH}}-${{BUILD_NO_OF_DAY}}',
    concurrencyMode: 'serial_group',
    concurrencyGroup: '${{ci.pipeline_id}}',
    cancelRunningOnNew: false,
    maxQueueSize: 10,
    maxQueueMinutes: 5,
    disabled: false,
    ...(overrides || {})
  }
}

export function makeDefaultNotices(overrides = {}) {
  return {
    onSuccess: { enabled: false, channels: ['wecom'], receivers: '运维值班组', content: '流水线 ${{ BK_CI_PIPELINE_NAME }} #${{ BK_CI_BUILD_NUM }} 执行成功' },
    onFail: { enabled: true, channels: ['wecom', 'email'], receivers: '运维值班组,变更负责人', content: '流水线 ${{ BK_CI_PIPELINE_NAME }} #${{ BK_CI_BUILD_NUM }} 执行失败，请立即排查' },
    onReview: { enabled: true, channels: ['wecom'], receivers: '变更审批人', content: '流水线 ${{ BK_CI_PIPELINE_NAME }} #${{ BK_CI_BUILD_NUM }} 等待您的人工审核' },
    ...(overrides || {})
  }
}

export function makeConfig(stages = [makeStage(t('pipeline.defaults.opsJob'))], extra = {}) {
  return {
    stages: stages.map(normalizeStage),
    triggers: makeDefaultTriggers(extra.triggers),
    variables: Array.isArray(extra.variables) ? clone(extra.variables) : [],
    notices: makeDefaultNotices(extra.notices),
    settings: makeDefaultSettings(extra.settings),
    ...(extra.patchMode ? { patchMode: extra.patchMode } : {})
  }
}

export function normalizeConfig(raw = {}) {
  const base = makeConfig([], {
    triggers: raw.triggers,
    variables: raw.variables,
    notices: raw.notices,
    settings: raw.settings,
    patchMode: raw.patchMode
  })
  base.stages = Array.isArray(raw.stages)
    ? raw.stages.map(normalizeStage)
    : [makeStage(t('pipeline.defaults.opsJob'))]
  return base
}

export function normalizePipeline(raw = {}) {
  const versions = (Array.isArray(raw.versions) ? raw.versions : []).map(ver => ({
    ...ver,
    config: normalizeConfig(ver.config || {})
  }))
  const latest = versions[versions.length - 1]
  const patchMode = latest?.config?.patchMode
  const scene = raw.scene || (patchMode === 'rollback' ? 'patch-rollback' : patchMode === 'install' ? 'patch-install' : 'general')
  return {
    ...raw,
    scene,
    starred: Boolean(raw.starred),
    deletedAt: Number(raw.deletedAt || 0),
    updatedAt: Number(raw.updatedAt || latest?.savedAt || Date.now()),
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    versions
  }
}

function extractHostEntryText(entry) {
  if (!entry) return ''
  if (typeof entry === 'string') return entry.trim()
  if (typeof entry === 'object') {
    return String(entry.key || entry.id || entry.hostId || entry.value || '').trim()
  }
  return String(entry).trim()
}

export function getEffectiveJobHosts(job) {
  if (!job) return []
  if (Array.isArray(job.hosts)) {
    return job.hosts.map(extractHostEntryText).filter(Boolean)
  }
  return String(job.environment || '')
    .split(/[,，]/)
    .map(s => s.trim())
    .filter(s => s && !PLACEHOLDER_JOB_ENVIRONMENTS.has(s))
}

export function jobRequiresHosts(job) {
  const tasks = Array.isArray(job?.tasks) ? job.tasks : []
  const enabledTasks = tasks.filter(t => t && t.flowControl?.enabled !== false)
  if (enabledTasks.some(t => t.atomCode === 'gfs-script')) {
    return { required: true, reason: t('pipeline.validation.hostsForScript') }
  }
  if (enabledTasks.some(t => t.atomCode === 'cmd-exec')) {
    return { required: true, reason: t('pipeline.validation.hostsForCommand') }
  }
  if (enabledTasks.some(t => t.atomCode === 'service-probe' && !isBusinessProbeTask(t))) {
    return { required: true, reason: t('pipeline.validation.hostsForProbe') }
  }
  if (enabledTasks.some(t => t.atomCode === 'patch-upgrade-bundle')) {
    return { required: true, reason: t('pipeline.validation.hostsForPatchUpgrade') }
  }
  if (enabledTasks.some(t => t.atomCode === 'jao-job' && String(t.params?.hostsParam || '').trim())) {
    return { required: true, reason: t('pipeline.validation.hostsForJao') }
  }
  return { required: false, reason: '' }
}

export function getGfsScriptPath(task) {
  return String(task?.params?.scriptPath || task?.params?.location || task?.target || '').trim()
}

export function getGfsScriptFileName(path) {
  return path.split('/').pop() || path
}

export function getTaskValidationIssues(task, businesses = []) {
  if (!task) return [t('pipeline.validation.invalidStep')]
  const issues = []
  if (!String(task.name || '').trim()) {
    issues.push(t('pipeline.validation.stepName'))
  }
  if (task.flowControl?.enabled === false) {
    return issues
  }
  const atomCode = task.atomCode || ''
  if (atomCode === 'jao-job') {
    const jobId = String(task.params?.toolId || task.toolId || '').trim()
    if (!jobId) issues.push(t('pipeline.validation.selectJao'))
  } else if (atomCode === 'gfs-script') {
    if (!getGfsScriptPath(task)) issues.push(t('pipeline.validation.selectScript'))
  } else if (atomCode === 'cmd-exec') {
    const command = String(task.params?.command ?? task.params?.script ?? '').trim()
    if (!command) issues.push(t('pipeline.validation.enterCommand'))
  } else if (atomCode === 'wait-window') {
    const delay = Number(task.flowControl?.waitBeforeSec ?? task.params?.delaySeconds ?? 0)
    if (!Number.isFinite(delay) || delay < 0 || delay > 86400) {
      issues.push(t('pipeline.validation.waitSeconds'))
    }
  } else if (atomCode === 'service-probe') {
    if (isBusinessProbeTask(task)) {
      const business = String(task.params?.business ?? '').trim()
      if (!business) {
        issues.push(t('pipeline.validation.selectProbeBusiness'))
      } else if (businessHasNoRestart(findProbeBusiness(businesses, getLiteralRestartBusiness(task)))) {
        issues.push(t('pipelineEditor.probeBusinessRestartUnavailable', { business }))
      }
    } else {
      const probeType = String(task.params?.probeType || task.patchType || 'http').trim().toLowerCase()
      const target = String(task.params?.target ?? task.target ?? '').trim()
      if (!target) {
        issues.push(t('pipeline.validation.enterProbeTarget'))
      }
      if (probeType === 'tcp') {
        const rawPort = task.params?.port ?? task.port
        if (!containsPipelineVariableRef(rawPort)) {
          const port = Number(rawPort)
          if (rawPort === '' || rawPort === null || rawPort === undefined || !Number.isInteger(port) || port < 1 || port > 65535) {
            issues.push(t('pipeline.validation.probePort'))
          }
        }
      }
      const rawTimeout = task.params?.timeout ?? task.timeout
      if (rawTimeout !== '' && rawTimeout !== null && rawTimeout !== undefined && !containsPipelineVariableRef(rawTimeout)) {
        const timeout = Number(rawTimeout)
        if (!Number.isFinite(timeout) || timeout < 1 || timeout > 60) {
          issues.push(t('pipeline.validation.probeTimeout'))
        }
      }
      const rawRetries = task.params?.retries
      if (rawRetries !== '' && rawRetries !== null && rawRetries !== undefined && !containsPipelineVariableRef(rawRetries)) {
        const retries = Number(rawRetries)
        if (!Number.isInteger(retries) || retries < 0 || retries > PROBE_RETRY_LIMIT) {
          issues.push(t('pipeline.validation.probeRetries', { max: PROBE_RETRY_LIMIT }))
        }
      }
      const rawInterval = task.params?.interval
      if (rawInterval !== '' && rawInterval !== null && rawInterval !== undefined && !containsPipelineVariableRef(rawInterval)) {
        const interval = Number(rawInterval)
        if (!Number.isFinite(interval) || interval < 1 || interval > 300) {
          issues.push(t('pipeline.validation.probeInterval'))
        }
      }
    }
  } else if (atomCode === 'patch-upgrade-bundle') {
    const rawWait = task.params?.waitTimeoutSec
    if (rawWait !== '' && rawWait !== null && rawWait !== undefined && !containsPipelineVariableRef(rawWait)) {
      const waitTimeoutSec = Number(rawWait)
      if (!Number.isInteger(waitTimeoutSec) || waitTimeoutSec < 1 || waitTimeoutSec > PATCH_RECONNECT_TIMEOUT_LIMIT) {
        issues.push(t('pipeline.validation.patchWaitTimeout', { max: PATCH_RECONNECT_TIMEOUT_LIMIT }))
      }
    }
  } else if (!BACKEND_SUPPORTED_ATOMS.has(atomCode)) {
    issues.push(t('pipeline.validation.unsupportedPlugin'))
  }
  if (task.flowControl?.retryOnFail) {
    const cnt = Number(task.flowControl.retryCount)
    if (!Number.isInteger(cnt) || cnt < 1 || cnt > 5) {
      issues.push(t('pipeline.validation.retryCount'))
    }
  }
  return issues
}

export function getJobValidationIssues(job) {
  if (!job) return [t('pipeline.validation.invalidJob')]
  const issues = []
  if (!String(job.name || '').trim()) {
    issues.push(t('pipeline.validation.jobName'))
  }
  if (!Array.isArray(job.tasks) || !job.tasks.length) {
    issues.push(t('pipeline.validation.oneStep'))
  }
  if (job.flowControl?.enabled !== false) {
    const hostReq = jobRequiresHosts(job)
    if (hostReq.required && getEffectiveJobHosts(job).length === 0) {
      issues.push(hostReq.reason)
    }
  }
  if (job.mutex?.enabled && !String(job.mutex?.name || '').trim()) {
    issues.push(t('pipeline.validation.mutexName'))
  }
  return issues
}

export const PIPELINE_VARIABLE_KEY_RE = /^[A-Za-z][A-Za-z0-9_-]*$/

function normalizeVariableOptionsList(variable) {
  if (Array.isArray(variable?.options)) {
    return variable.options.map(item => String(item ?? '').trim()).filter(Boolean)
  }
  return String(variable?.optionsText || '')
    .split(/[,，\n]/)
    .map(item => item.trim())
    .filter(Boolean)
}

export function getVariableValidationIssues(variables = []) {
  const list = Array.isArray(variables) ? variables : []
  const issues = []
  const seenKeys = new Map()

  list.forEach((variable, index) => {
    const rowNo = index + 1
    const key = String(variable?.key || '').trim()
    if (!key) {
      issues.push({
        index,
        key: '',
        message: t('pipeline.validation.variableKeyRequired', { index: rowNo })
      })
      return
    }
    if (!PIPELINE_VARIABLE_KEY_RE.test(key)) {
      issues.push({
        index,
        key,
        message: t('pipeline.validation.variableKeyInvalid', { key })
      })
    } else if (seenKeys.has(key)) {
      issues.push({
        index,
        key,
        message: t('pipeline.validation.variableKeyDuplicate', { key })
      })
    } else {
      seenKeys.set(key, index)
    }

    const type = String(variable?.type || 'string').trim().toLowerCase()
    if (type === 'select' || type === 'enum') {
      const options = normalizeVariableOptionsList(variable)
      if (!options.length) {
        issues.push({
          index,
          key,
          message: t('pipeline.validation.variableOptionsRequired', { key })
        })
      } else {
        const rawDefault = variable?.defaultValue ?? variable?.value ?? ''
        const defaultText = String(rawDefault ?? '').trim()
        const isMaskedSecret = Boolean(variable?.secret) && defaultText === '******'
        if (defaultText && !isMaskedSecret && !options.includes(defaultText)) {
          issues.push({
            index,
            key,
            message: t('pipeline.validation.variableDefaultInvalid', { key, value: defaultText })
          })
        }
      }
    }
  })

  return issues
}

export function validateConfig(config, businesses = []) {
  const variableIssues = getVariableValidationIssues(config?.variables)
  if (variableIssues.length) return variableIssues[0].message
  if (!config?.stages?.length) return t('pipeline.validation.oneStage')
  let finallyCount = 0
  for (const stage of config.stages) {
    if (stage.isFinally) finallyCount += 1
    if (!stage.name?.trim() || !stage.jobs?.length) return t('pipeline.validation.stageRequirements')
    if ((stage.checkIn?.mode === 'manual' || stage.approval) && !getStageReviewerNames(stage).length) {
      return t('pipeline.validation.stageReviewer', { stage: stage.name })
    }
    for (const job of stage.jobs) {
      const jobIssues = getJobValidationIssues(job)
      if (jobIssues.length) {
        return t('pipeline.validation.jobIssue', { stage: stage.name, job: job.name || t('pipeline.defaults.untitledJob'), issue: jobIssues[0] })
      }
      for (const task of job.tasks) {
        const taskIssues = getTaskValidationIssues(task, businesses)
        if (taskIssues.length) {
          return t('pipeline.validation.stepIssue', { stage: stage.name, job: job.name, step: task.name || t('pipeline.defaults.untitledStep'), issue: taskIssues[0] })
        }
      }
    }
  }
  if (finallyCount > 1) return t('pipeline.validation.singleFinalStage')
  const finalIndex = config.stages.findIndex(stage => stage.isFinally)
  if (finalIndex >= 0 && finalIndex !== config.stages.length - 1) {
    return t('pipeline.validation.finalStageLast')
  }
  const { cron, webhook } = config.triggers || {}
  if (cron?.enabled && cron?.ruleType !== 'basic' && !/^\S+(\s+\S+){4,6}$/.test(String(cron.expression || '').trim())) {
    return t('pipeline.validation.cronFields')
  }
  if (webhook?.enabled && !String(webhook.branch || '').trim()) return t('pipeline.validation.webhookBranch')
  return ''
}

function buildInitialParamMap(config, params = {}) {
  const result = {}
  for (const item of config.variables || []) {
    result[item.key] = item.defaultValue ?? ''
  }
  if (params.customParams && typeof params.customParams === 'object') {
    Object.assign(result, params.customParams)
  }
  return result
}

function pickRandomFailureTaskId(snapshot, skippedStepIds = []) {
  const skipped = new Set(skippedStepIds || [])
  const enabledStages = (snapshot?.stages || []).filter(s => s.flowControl?.enabled !== false)
  const regularStages = enabledStages.filter(s => !s.isFinally)
  const scopeStages = regularStages.length ? regularStages : enabledStages
  const candidates = scopeStages.flatMap(stage =>
    (stage.jobs || [])
      .filter(job => job.flowControl?.enabled !== false)
      .flatMap(job =>
        (job.tasks || []).filter(task => task.flowControl?.enabled !== false && !skipped.has(task.id))
      )
  )
  if (!candidates.length) return ''
  return candidates[Math.floor(Math.random() * candidates.length)].id
}

export function newRun(pipeline, number, trigger, params = {}, now = Date.now()) {
  const version = latestVersion(pipeline)
  const snapshot = clone(normalizeConfig(version.config))
  const buildAlias = formatBuildAlias(snapshot.settings?.buildNoFormat, number, now)
  const skippedStepIds = Array.isArray(params.skippedStepIds) ? [...params.skippedStepIds] : []
  const isRandomFail = params.scenario === 'random-failure' || Boolean(params.randomFailure)
  const failTaskId = isRandomFail ? pickRandomFailureTaskId(snapshot, skippedStepIds) : ''
  return {
    id: makeId('run'),
    pipelineId: pipeline.id,
    pipelineName: pipeline.name,
    scene: pipeline.scene || 'general',
    number,
    buildAlias,
    version: version.number,
    snapshot,
    trigger,
    triggerUser: params.triggerUser || pipeline.owner || 'admin',
    remark: params.note || '',
    params: clone(params),
    runtimeVars: buildInitialParamMap(snapshot, params),
    stepOutputs: {},
    artifacts: [],
    status: 'queued',
    createdAt: now,
    startedAt: 0,
    endedAt: 0,
    stageIndex: 0,
    attempts: [{ type: t('pipelineModelLog.attemptInitial'), at: now, user: params.triggerUser || pipeline.owner || 'admin' }],
    gates: {},
    gateRecords: {},
    gateRequestedAt: {},
    states: {},
    jobStates: {},
    stageStates: {},
    notes: [],
    skippedStepIds,
    injectFailure: params.scenario === 'failure' || isRandomFail,
    failTaskId
  }
}

function evaluateConditions(conditions = [], vars = {}) {
  if (!conditions.length) return true
  return conditions.every(cond => {
    const key = String(cond.key || '').trim()
    if (!key) return true
    const actual = String(vars[key] ?? '')
    return actual === String(cond.value ?? '')
  })
}

function shouldRunTask(run, job, task) {
  if (task.flowControl?.enabled === false) return { run: false, reason: t('pipelineModelLog.pluginDisabled') }
  if (run.skippedStepIds?.includes(task.id)) return { run: false, reason: t('pipelineModelLog.skippedInPreview') }
  const cond = task.flowControl?.runCondition || 'PRE_TASK_SUCCESS'
  const previousTasks = job.tasks.slice(0, job.tasks.indexOf(task))
  const hasBlockingPrevFail = previousTasks.some(
    t => run.states[t.id]?.status === 'failed' && !t.flowControl?.continueOnError
  )
  const hasAnyPrevFail = previousTasks.some(t => run.states[t.id]?.status === 'failed')
  if (cond === 'PRE_TASK_SUCCESS' && hasBlockingPrevFail) {
    return { run: false, reason: t('pipelineModelLog.previousStepFailed') }
  }
  if (cond === 'PRE_TASK_FAILED_ONLY' && !hasAnyPrevFail) {
    return { run: false, reason: t('pipelineModelLog.runsOnlyAfterFailure') }
  }
  if (cond === 'CUSTOM_VARIABLE_MATCH' && !evaluateConditions(task.flowControl?.conditions, run.runtimeVars)) {
    return { run: false, reason: t('pipelineModelLog.variableConditionUnmet') }
  }
  if (cond === 'CUSTOM_VARIABLE_MATCH_NOT_RUN' && evaluateConditions(task.flowControl?.conditions, run.runtimeVars)) {
    return { run: false, reason: t('pipelineModelLog.excludedByVariable') }
  }
  return { run: true, reason: '' }
}

export function computeRetryWaitSec(flowControl = {}) {
  return Math.max(0, Number(flowControl.retryIntervalSec ?? 3))
}

export function interpolatePipelineText(input, run) {
  const raw = String(input ?? '')
  if (!raw || !raw.includes('${')) return raw

  // 1. 后端接口文档标准语法：${key}、${pkg.name}、${jobKey.taskKey.KEY}
  let output = raw.replace(/\$\{([A-Za-z0-9_.-]+)\}/g, (match, expr) => {
    const trimmed = String(expr || '').trim()
    if (run?.runtimeVars?.[trimmed] !== undefined) return String(run.runtimeVars[trimmed])
    // 支持 file 变量 ${pkg.name}
    if (trimmed.endsWith('.name')) {
      const baseKey = trimmed.slice(0, -5)
      if (run?.runtimeVars?.[`${baseKey}.name`] !== undefined) {
        return String(run.runtimeVars[`${baseKey}.name`])
      }
    }
    // 支持 ${jobKey.taskKey.KEY} 或 ${taskKey.KEY}
    const parts = trimmed.split('.')
    if (parts.length === 3) {
      const [, taskKey, field] = parts
      const bucket = run?.stepOutputs?.[taskKey]
      if (bucket && bucket[field] !== undefined) return String(bucket[field])
    } else if (parts.length === 2) {
      const [taskKey, field] = parts
      const bucket = run?.stepOutputs?.[taskKey]
      if (bucket && bucket[field] !== undefined) return String(bucket[field])
    }
    // 支持简写 ${KEY} 从任意已产出步骤输出中查找
    if (run?.stepOutputs?.__flat__?.[trimmed] !== undefined) {
      return String(run.stepOutputs.__flat__[trimmed])
    }
    return match
  })

  // 2. 向后兼容旧版 ${{ ... }} 写法
  if (output.includes('${{')) {
    output = output.replace(/\$\{\{\s*([^}]+?)\s*\}\}/g, (match, expr) => {
      const trimmed = String(expr || '').trim()
      if (trimmed.startsWith('variables.')) {
        const key = trimmed.slice('variables.'.length)
        return run?.runtimeVars?.[key] !== undefined ? String(run.runtimeVars[key]) : match
      }
      if (trimmed.startsWith('steps.')) {
        const parts = trimmed.slice('steps.'.length).split('.')
        const stepKey = parts[0]
        const field = parts[1] || 'result'
        const bucket = stepKey === 'prev' ? run?.stepOutputs?.__prev__ : run?.stepOutputs?.[stepKey]
        if (bucket && bucket[field] !== undefined) return String(bucket[field])
        return match
      }
      if (run?.runtimeVars?.[trimmed] !== undefined) return String(run.runtimeVars[trimmed])
      return match
    })
  }
  return output
}

function parseCommandDirectives(run, task, job) {
  const script = String(task.params?.script || task.params?.fileContent || '')
  const outputKey = String(task.params?.outputKey || '').trim() || 'result'
  const stepKey = task.stepId || task.id
  const jobKey = job?.jobId || job?.id || 'job'
  if (!run.stepOutputs[stepKey]) run.stepOutputs[stepKey] = {}
  if (!run.stepOutputs.__flat__) run.stepOutputs.__flat__ = {}
  let producedValue = ''

  if (script) {
    const varRegex = /::set-variable\s+name=([A-Za-z0-9_.-]+)::([^\r\n]*)/g
    let match
    while ((match = varRegex.exec(script)) !== null) {
      run.runtimeVars[match[1]] = match[2].trim()
    }
    const outRegex = /::set-output\s+name=([A-Za-z0-9_.-]+)::([^\r\n]*)/g
    while ((match = outRegex.exec(script)) !== null) {
      const val = interpolatePipelineText(match[2].trim(), run)
      run.stepOutputs[stepKey][match[1]] = val
      run.stepOutputs.__flat__[match[1]] = val
      if (!producedValue) producedValue = val
    }
    const remarkMatch = script.match(/::set-remark\s+([^\r\n]+)/)
    if (remarkMatch) run.remark = remarkMatch[1].trim()
  }

  if (task.params?.outputValue) {
    producedValue = interpolatePipelineText(task.params.outputValue, run)
  } else if (!producedValue) {
    producedValue = `${task.name || stepKey}:ok`
  }

  if (run.stepOutputs[stepKey][outputKey] === undefined) {
    run.stepOutputs[stepKey][outputKey] = producedValue
    run.stepOutputs.__flat__[outputKey] = producedValue
  }
  run.stepOutputs.__prev__ = {
    jobKey,
    stepId: stepKey,
    stepName: task.name || stepKey,
    result: run.stepOutputs[stepKey][outputKey],
    ...run.stepOutputs[stepKey]
  }
  if (run.states?.[task.id]) {
    run.states[task.id].producedOutput = {
      jobKey,
      stepId: stepKey,
      key: outputKey,
      value: run.stepOutputs[stepKey][outputKey]
    }
  }
}

function recordArtifactIfApplicable(run, task, now) {
  if (task.atomCode !== 'artifact-report' && task.type !== 'artifact') return
  const reportName = task.params?.reportName || task.target || 'execution-report.md'
  const passedCount = runTasks(run).filter(t => run.states[t.id]?.status === 'success').length
  const failedCount = runTasks(run).filter(t => run.states[t.id]?.status === 'failed').length
  const hostsText = run.params?.environment || t('pipelineModelLog.defaultHosts')
  const selections = run.params?.selections || []
  const content = [
    t('pipelineModelLog.reportTitle', { name: run.pipelineName, build: run.buildAlias || `#${run.number}` }),
    t('pipelineModelLog.reportTrigger', { trigger: TRIGGERS[run.trigger]?.label || run.trigger, user: run.triggerUser || 'admin' }),
    t('pipelineModelLog.reportVersion', { version: run.version }),
    t('pipelineModelLog.reportHosts', { hosts: hostsText }),
    selections.length ? t('pipelineModelLog.reportScope', { selections: selections.join(t('common.listSeparator')) }) : '',
    t('pipelineModelLog.reportSummary', { passed: passedCount, failed: failedCount }),
    t('pipelineModelLog.reportGeneratedAt', { time: formatFullTime(now) })
  ]
    .filter(Boolean)
    .join('\n')

  if (!Array.isArray(run.artifacts)) run.artifacts = []
  if (!run.artifacts.some(a => a.taskId === task.id)) {
    run.artifacts.push({
      id: makeId('art'),
      taskId: task.id,
      kind: 'report',
      name: reportName,
      size: `${Math.max(1.2, (content.length / 256)).toFixed(1)} KB`,
      createdAt: now,
      summary: {
        passedCount,
        failedCount,
        hostsText,
        selectionsCount: selections.length,
        complianceScore: failedCount ? 72 : 98
      },
      content
    })
  }
}

function finishRun(run, status, now) {
  run.status = status
  run.endedAt = now
  for (const state of Object.values(run.states)) {
    if (state.status === 'running') {
      state.status = status === 'canceled' || status === 'review_abort' ? 'canceled' : 'skipped'
      state.endedAt = now
    }
  }
}

function enterNextStageOrFinish(run, now) {
  const nextIndex = run.stageIndex + 1
  if (nextIndex >= run.snapshot.stages.length) {
    const anyStageFailed = Object.values(run.stageStates || {}).includes('failed')
    finishRun(run, anyStageFailed ? 'failed' : 'success', now)
    return
  }
  run.stageIndex = nextIndex
}

export function getApprovalTimeoutMs(stage) {
  const checkIn = stage?.checkIn || {}
  if (checkIn.timeoutMinutes != null && Number(checkIn.timeoutMinutes) > 0) {
    return Number(checkIn.timeoutMinutes) * 60_000
  }
  if (checkIn.timeoutHours != null && Number(checkIn.timeoutHours) > 0) {
    return Number(checkIn.timeoutHours) * 3_600_000
  }
  return 30 * 60_000
}

export function advanceRun(run, now) {
  if (run.status === 'queued') {
    if (now - run.attempts[run.attempts.length - 1].at < 700) return
    run.status = 'running'
    if (!run.startedAt) run.startedAt = now
  }

  // 检查人工审核是否超时（按接口文档：REJECT 默认判构建 FAILED，APPROVE 自动通过）
  if (run.status === 'approval') {
    const approvalStage = run.snapshot.stages[run.stageIndex]
    if (!approvalStage) return
    if (!run.gateRequestedAt) run.gateRequestedAt = {}
    const requestedAt = run.gateRequestedAt[approvalStage.id] || run.startedAt || run.createdAt || now
    const timeoutMs = getApprovalTimeoutMs(approvalStage)
    if (timeoutMs > 0 && now - requestedAt >= timeoutMs) {
      const action = String(approvalStage.checkIn?.timeoutAction || 'REJECT').toUpperCase()
      if (action === 'APPROVE' || action === 'AUTO_APPROVE') {
        approveRun(
          run,
          { approved: true, reviewer: 'system', comment: t('pipelineModelLog.autoApprovedOnTimeout') },
          now
        )
      } else {
        const mins = Math.round(timeoutMs / 60_000)
        run.stageStates[approvalStage.id] = 'failed'
        run.notes.push(t('pipelineModelLog.approvalTimeoutRejected', { name: approvalStage.name, minutes: mins }))
        finishRun(run, 'failed', now)
        return
      }
    } else {
      return
    }
  }

  if (run.status !== 'running') return

  const stage = run.snapshot.stages[run.stageIndex]
  if (!stage) {
    const anyFailed = Object.values(run.stageStates || {}).includes('failed')
    finishRun(run, anyFailed ? 'failed' : 'success', now)
    return
  }

  const prevFailed = Object.values(run.stageStates || {}).includes('failed')
  if (prevFailed && !stageRunsAfterFailure(stage)) {
    run.stageStates[stage.id] = 'skipped'
    for (const job of stage.jobs) {
      for (const task of job.tasks) {
        run.states[task.id] = { status: 'skipped', startedAt: now, endedAt: now, skipReason: t('pipelineModelLog.previousStageFailed') }
      }
    }
    enterNextStageOrFinish(run, now)
    return
  }

  if (stage.flowControl?.enabled === false) {
    run.stageStates[stage.id] = 'skipped'
    for (const job of stage.jobs) {
      for (const task of job.tasks) {
        run.states[task.id] = { status: 'skipped', startedAt: now, endedAt: now, skipReason: t('pipelineModelLog.stageDisabled') }
      }
    }
    enterNextStageOrFinish(run, now)
    return
  }

  const isManualCheckIn = stage.checkIn?.mode === 'manual' || stage.approval
  if (isManualCheckIn && !run.gates[stage.id]) {
    run.status = 'approval'
    run.stageStates[stage.id] = 'approval'
    if (!run.gateRequestedAt) run.gateRequestedAt = {}
    run.gateRequestedAt[stage.id] = now
    const mins = Math.round(getApprovalTimeoutMs(stage) / 60_000)
    run.notes.push(t('pipelineModelLog.approvalRequested', { name: stage.name, minutes: mins }))
    return
  }

  run.stageStates[stage.id] = 'running'

  for (const job of stage.jobs) {
    if (job.flowControl?.enabled === false) {
      for (const task of job.tasks) {
        if (!run.states[task.id]) {
          run.states[task.id] = { status: 'skipped', startedAt: now, endedAt: now, skipReason: t('pipelineModelLog.jobDisabled') }
        }
      }
      continue
    }

    const deps = job.flowControl?.dependsOnJobIds || []
    if (deps.length) {
      const failedDep = deps.some(depId => {
        const depJob = stage.jobs.find(j => j.id === depId || j.jobId === depId)
        if (!depJob) return false
        const st = jobStatus(run, depJob)
        return st === 'failed' || st === 'canceled'
      })
      if (failedDep) {
        run.jobStates[job.id] = ''
        for (const task of job.tasks) {
          if (!run.states[task.id]) {
            run.states[task.id] = {
              status: 'skipped',
              startedAt: now,
              endedAt: now,
              skipReason: t('pipelineModelLog.precedingParallelJobFailed')
            }
          }
        }
        continue
      }
      const pendingDep = deps.some(depId => {
        const depJob = stage.jobs.find(j => j.id === depId || j.jobId === depId)
        if (!depJob) return false
        const st = jobStatus(run, depJob)
        return st !== 'success' && st !== 'skipped'
      })
      if (pendingDep) {
        run.jobStates[job.id] = 'dependent_waiting'
        continue
      }
    }
    run.jobStates[job.id] = ''

    const current = job.tasks.find(task => {
      const st = run.states[task.id]?.status
      return !st || st === 'running' || st === 'preparing'
    })
    if (!current) continue

    const decision = shouldRunTask(run, job, current)
    if (!decision.run) {
      run.states[current.id] = {
        status: 'skipped',
        startedAt: now,
        endedAt: now,
        skipReason: decision.reason
      }
      continue
    }

    const state = run.states[current.id]
    if (!state) {
      const waitBeforeSec = Math.max(0, Number(current.flowControl?.waitBeforeSec || 0))
      const rawInput = current.params?.inputParam || current.params?.args || ''
      const resolvedInput = rawInput ? interpolatePipelineText(rawInput, run) : ''
      const resolvedTarget = interpolatePipelineText(current.target, run)
      if (waitBeforeSec > 0) {
        run.states[current.id] = {
          status: 'preparing',
          startedAt: now,
          execStartedAt: 0,
          endedAt: 0,
          waitUntil: now + waitBeforeSec * 1000,
          waitReason: t('pipelineModelLog.waitBeforeExecution', { seconds: waitBeforeSec }),
          attempt: 1,
          resolvedInput,
          resolvedTarget
        }
        run.notes.push(t('pipelineModelLog.stepWaiting', { name: current.name, seconds: waitBeforeSec }))
      } else {
        run.states[current.id] = {
          status: 'running',
          startedAt: now,
          execStartedAt: now,
          endedAt: 0,
          attempt: 1,
          resolvedInput,
          resolvedTarget
        }
      }
      continue
    }

    if (state.status === 'preparing') {
      if (now < (state.waitUntil || 0)) continue
      state.status = 'running'
      state.execStartedAt = now
      state.waitUntil = 0
      continue
    }

    if (now - (state.execStartedAt || state.startedAt) < 850) continue

    const failureStage = Math.min(1, run.snapshot.stages.length - 1)
    const shouldFailOnce = run.failTaskId
      ? run.injectFailure && current.id === run.failTaskId
      : run.injectFailure && run.stageIndex === failureStage && job === stage.jobs[0] && current === job.tasks[0]

    if (shouldFailOnce && current.flowControl?.retryOnFail && (state.attempt || 1) <= (current.flowControl.retryCount || 1)) {
      const retryWaitSec = computeRetryWaitSec(current.flowControl)
      state.attempt = (state.attempt || 1) + 1
      state.lastRetryWaitSec = retryWaitSec
      run.injectFailure = false
      if (retryWaitSec > 0) {
        state.status = 'preparing'
        state.waitUntil = now + retryWaitSec * 1000
        state.waitReason = t('pipelineModelLog.waitBeforeRetry', { attempt: state.attempt, seconds: retryWaitSec })
        run.notes.push(t('pipelineModelLog.stepRetryScheduled', { name: current.name, seconds: retryWaitSec, attempt: state.attempt }))
      } else {
        state.startedAt = now
        state.execStartedAt = now
        run.notes.push(t('pipelineModelLog.stepRetryImmediate', { name: current.name, attempt: state.attempt }))
      }
      continue
    }

    state.status = shouldFailOnce ? 'failed' : 'success'
    state.endedAt = now
    if (shouldFailOnce) {
      state.error = t('pipelineModelLog.executionTimedOut')
      state.errorCode = 'ERR_NODE_TIMEOUT_2101'
      if (current.flowControl?.continueOnError) {
        run.notes.push(t('pipelineModelLog.stepFailedButContinue', { name: current.name }))
      } else {
        run.notes.push(t('pipelineModelLog.stepFailedAndBlocked', { name: current.name }))
        const currentIdx = job.tasks.indexOf(current)
        for (let i = currentIdx + 1; i < job.tasks.length; i += 1) {
          const downstream = job.tasks[i]
          if (run.states[downstream.id]) continue
          const cond = downstream.flowControl?.runCondition || 'PRE_TASK_SUCCESS'
          if (cond === 'PRE_TASK_SUCCESS') {
            run.states[downstream.id] = {
              status: 'skipped',
              startedAt: now,
              endedAt: now,
              skipReason: t('pipelineModelLog.previousStepFailed')
            }
          }
        }
      }
    } else {
      parseCommandDirectives(run, current, job)
      recordArtifactIfApplicable(run, current, now)
    }
  }

  const jobStatuses = stage.jobs.map(job => jobStatus(run, job))
  const hasFailed = jobStatuses.includes('failed')

  if (hasFailed && stage.fastKill) {
    for (const job of stage.jobs) {
      for (const task of job.tasks) {
        if (run.states[task.id]?.status === 'running') {
          run.states[task.id].status = 'canceled'
          run.states[task.id].endedAt = now
        } else if (!run.states[task.id]) {
          run.states[task.id] = {
            status: 'skipped',
            startedAt: now,
            endedAt: now,
            skipReason: t('pipelineModelLog.fastKillJob')
          }
        }
      }
    }
    run.stageStates[stage.id] = 'failed'
    run.notes.push(t('pipelineModelLog.fastKillStage', { name: stage.name }))
    const hasFollowUp = run.snapshot.stages.slice(run.stageIndex + 1).some(stageRunsAfterFailure)
    if (hasFollowUp) enterNextStageOrFinish(run, now)
    else finishRun(run, 'failed', now)
    return
  }

  if (jobStatuses.every(status => ['success', 'failed', 'skipped', 'canceled'].includes(status))) {
    if (hasFailed) {
      run.stageStates[stage.id] = 'failed'
      const hasFollowUp = run.snapshot.stages.slice(run.stageIndex + 1).some(stageRunsAfterFailure)
      if (hasFollowUp) {
        run.notes.push(t('pipelineModelLog.stageFailedButContinue', { name: stage.name }))
        enterNextStageOrFinish(run, now)
      } else {
        finishRun(run, 'failed', now)
      }
    } else {
      run.stageStates[stage.id] = 'success'
      enterNextStageOrFinish(run, now)
    }
  }
}

export function taskStatus(run, task) {
  return (
    run?.states?.[task?.id]?.status ||
    task?.status ||
    (ACTIVE_STATUSES.includes(run?.status) ? 'pending' : 'skipped')
  )
}

export function jobStatus(run, job) {
  if (run?.jobStates?.[job?.id]) {
    return run.jobStates[job.id]
  }
  const statuses = (job?.tasks || []).map(task => taskStatus(run, task))
  const hasBlockingFailure = (job?.tasks || []).some((task, idx) => statuses[idx] === 'failed' && !task.flowControl?.continueOnError)
  if (hasBlockingFailure) return 'failed'
  if (statuses.includes('running') || statuses.includes('preparing')) return 'running'
  if (statuses.includes('canceled')) return 'canceled'
  if (statuses.every(status => status === 'success' || status === 'skipped' || (status === 'failed'))) {
    if (statuses.every(status => status === 'skipped')) return 'skipped'
    return 'success'
  }
  return statuses.some(s => s === 'success' || s === 'skipped') && run?.status === 'running' ? 'running' : 'pending'
}

export function stageStatus(run, index) {
  const stage = run?.snapshot?.stages?.[index] || run?.stages?.[index]
  if (!stage) return 'pending'
  const recorded = run?.stageStates?.[stage.id] || stage.status
  if (recorded) return recorded
  if (index < run.stageIndex) return 'success'
  if (index > run.stageIndex) return ACTIVE_STATUSES.includes(run.status) ? 'pending' : 'skipped'
  if (run.status === 'queued') return 'pending'
  return run.status
}

export function approveRun(run, payload, now = Date.now()) {
  if (run.status !== 'approval') return
  const opts = typeof payload === 'boolean' ? { approved: payload } : (payload || {})
  const stage = run.snapshot.stages[run.stageIndex]
  const approved = Boolean(opts.approved)
  const reviewer = opts.reviewer || 'admin'
  const comment = opts.comment || (approved ? t('pipelineModelLog.approvalGranted') : t('pipelineModelLog.approvalRejected'))

  if (opts.reviewParams && typeof opts.reviewParams === 'object') {
    Object.assign(run.runtimeVars, opts.reviewParams)
  }

  run.gateRecords = run.gateRecords || {}
  run.gateRecords[stage.id] = { approved, reviewer, comment, at: now }
  run.notes.push(t(approved ? 'pipelineModelLog.stageApproved' : 'pipelineModelLog.stageRejected', { name: stage.name, reviewer, comment }))

  if (!approved) {
    run.stageStates[stage.id] = 'review_abort'
    finishRun(run, 'canceled', now)
  } else {
    run.gates[stage.id] = true
    run.stageStates[stage.id] = 'running'
    run.status = 'running'
  }
}

export function cancelRun(run, now = Date.now()) {
  if (!ACTIVE_STATUSES.includes(run.status)) return
  run.notes.push(t('pipelineModelLog.buildCanceled'))
  const stage = run.snapshot.stages[run.stageIndex]
  if (stage) run.stageStates[stage.id] = 'canceled'
  finishRun(run, 'canceled', now)
}

export function restartRun(run, fromFailureOrOpts, now = Date.now(), user = 'admin', options = {}) {
  const fromFailure =
    typeof fromFailureOrOpts === 'object' && fromFailureOrOpts !== null
      ? Boolean(fromFailureOrOpts.fromFailure)
      : Boolean(fromFailureOrOpts)
  const randomFailure =
    typeof fromFailureOrOpts === 'object' && fromFailureOrOpts !== null
      ? Boolean(fromFailureOrOpts.randomFailure)
      : Boolean(options?.randomFailure)
  if (ACTIVE_STATUSES.includes(run.status) || (fromFailure && run.status !== 'failed')) return
  for (const task of getRunErrors(run)) {
    run.notes.push(t('pipelineModelLog.runError', { attempt: run.attempts.length, name: task.name, error: run.states[task.id].error }))
  }
  run.attempts.push({ type: fromFailure ? t('pipelineModelLog.retryAfterFailure') : t('pipelineModelLog.rebuild'), at: now, user })
  run.status = 'queued'
  run.endedAt = 0
  if (!fromFailure && randomFailure) {
    run.injectFailure = true
    run.failTaskId = pickRandomFailureTaskId(run.snapshot, run.skippedStepIds)
  } else {
    run.injectFailure = false
    run.failTaskId = ''
  }
  if (fromFailure) {
    let firstFailedStageIdx = -1
    run.snapshot.stages.forEach((stage, idx) => {
      if (firstFailedStageIdx < 0 && ['failed', 'canceled'].includes(run.stageStates?.[stage.id])) {
        firstFailedStageIdx = idx
      }
      stage.jobs.forEach(job => {
        job.tasks.forEach(task => {
          const st = run.states[task.id]
          if (st && st.status !== 'success' && st.status !== 'skipped') {
            delete run.states[task.id]
          }
        })
      })
    })
    run.stageIndex = firstFailedStageIdx >= 0 ? firstFailedStageIdx : 0
    for (let i = run.stageIndex; i < run.snapshot.stages.length; i += 1) {
      delete run.stageStates[run.snapshot.stages[i].id]
    }
  } else {
    run.startedAt = 0
    run.stageIndex = 0
    run.states = {}
    run.jobStates = {}
    run.stageStates = {}
    run.gates = {}
    run.gateRecords = {}
    run.gateRequestedAt = {}
    run.stepOutputs = {}
    run.artifacts = []
  }
}

export function retryFailedTask(run, taskId, now = Date.now(), user = 'admin') {
  if (!run || !taskId || ACTIVE_STATUSES.includes(run.status)) return
  let targetStageIdx = -1
  run.snapshot.stages.forEach((stage, sIdx) => {
    stage.jobs.forEach(job => {
      const idx = job.tasks.findIndex(t => t.id === taskId)
      if (idx >= 0) {
        targetStageIdx = sIdx
        for (let i = idx; i < job.tasks.length; i += 1) {
          delete run.states[job.tasks[i].id]
        }
      }
    })
  })
  if (targetStageIdx < 0) {
    restartRun(run, true, now, user)
    return
  }
  run.attempts.push({ type: t('pipelineModelLog.retryFailedStep'), at: now, user })
  run.status = 'queued'
  run.endedAt = 0
  run.injectFailure = false
  run.failTaskId = ''
  run.stageIndex = targetStageIdx
  for (let i = targetStageIdx; i < run.snapshot.stages.length; i += 1) {
    const stg = run.snapshot.stages[i]
    delete run.stageStates[stg.id]
    if (i > targetStageIdx) {
      stg.jobs.forEach(job => job.tasks.forEach(t => delete run.states[t.id]))
    }
  }
}

export function runTasks(run) {
  return (run?.snapshot?.stages || []).flatMap(stage =>
    (stage.jobs || []).flatMap(job => job.tasks || [])
  )
}

export function getRunErrors(run) {
  return runTasks(run).filter(task => run.states[task.id]?.error)
}

export function taskLog(run, task) {
  const state = run.states[task.id]
  if (!state) return [t('pipelineModelLog.waitForDependencies')]
  if (state.status === 'skipped') {
    return [
      t('pipelineModelLog.stepSkipped', { time: formatFullTime(state.startedAt), name: task.name }),
      t('pipelineModelLog.skipReason', { reason: state.skipReason || t('pipelineModelLog.skipByFlowControl') })
    ]
  }
  const job = run.snapshot.stages
    .flatMap(stage => stage.jobs)
    .find(item => item.tasks.some(step => step.id === task.id))
  const environment = JOB_ENVIRONMENTS[job?.envType]?.label || t('pipelineModelLog.targetHosts')
  const target = state.resolvedTarget || task.target
  const lines = [
    t('pipelineModelLog.pluginStarted', {
      time: formatFullTime(state.startedAt), atom: task.atomCode || task.type, name: task.name
    }),
    t('pipelineModelLog.environment', {
      environment, target: job?.environment || run.params?.environment || t('pipelineModelLog.defaultHosts')
    }),
    t('pipelineModelLog.metadata', {
      id: task.stepId || task.id, version: task.version || '1.latest', trigger: TRIGGERS[run.trigger]?.startType || 'MANUAL'
    }),
    t('pipelineModelLog.targetReference', { target })
  ]
  if (state.resolvedInput) {
    lines.push(t('pipelineModelLog.resolvedInput', { input: state.resolvedInput }))
  }
  if (state.status === 'preparing' && state.waitReason) {
    lines.push(`[WAIT] ${state.waitReason}...`)
  }
  if (run.params?.selections?.length && ['patch-install', 'patch-rollback', 'patch-precheck', 'patch-validate'].includes(task.atomCode)) {
    const selections = run.params.selections
    const shown = selections.slice(0, 6).join(t('common.listSeparator'))
    const remainder = selections.length > 6 ? t('pipelineModelLog.patchScopeRemainder', { count: selections.length }) : ''
    lines.push(t('pipelineModelLog.patchScope', { scope: `${shown}${remainder}` }))
  }
  if (task.atomCode === 'script-upload') {
    lines.push(t('pipelineModelLog.upload', { file: task.params?.fileName || task.target, interpreter: task.params?.interpreter || 'bash' }))
    if (task.params?.fileContent) {
      String(task.params.fileContent).split('\n').slice(0, 6).forEach(l => lines.push(`  $ ${interpolatePipelineText(l, run)}`))
    }
  }
  if (task.atomCode === 'cmd-exec' && task.params?.script) {
    lines.push(t('pipelineModelLog.command'))
    task.params.script.split('\n').slice(0, 6).forEach(l => lines.push(`  $ ${interpolatePipelineText(l, run)}`))
  }
  if (task.atomCode === 'service-probe') {
    if (isBusinessProbeTask(task)) {
      lines.push(t('pipelineModelLog.businessProbe', {
        business: interpolatePipelineText(task.params?.business || target, run),
        restart: String(task.params?.restart ?? false)
      }))
    } else {
      lines.push(t('pipelineModelLog.probe', {
        mode: (task.params?.probeType || 'http').toUpperCase(), seconds: task.params?.timeout || 10, target
      }))
    }
  }
  if (state.attempt > 1) {
    const wait = state.lastRetryWaitSec ? t('pipelineModelLog.retryWait', { seconds: state.lastRetryWaitSec }) : ''
    lines.push(t(state.status === 'success' ? 'pipelineModelLog.retrySucceeded' : 'pipelineModelLog.retrying', {
      attempt: state.attempt, wait
    }))
  }
  if (state.producedOutput && state.status === 'success') {
    const { jobKey, stepId, key, value } = state.producedOutput
    lines.push(t('pipelineModelLog.output', { reference: `\${${jobKey}.${stepId}.${key}}`, value }))
  }
  if (state.error) {
    lines.push(t('pipelineModelLog.error', { code: state.errorCode || 'ERR_EXEC_FAIL', error: state.error }))
    lines.push(t('pipelineModelLog.exitFailure'))
  } else if (state.status === 'success') {
    if (task.postAction) {
      lines.push(t('pipelineModelLog.postAction', { action: task.postAction }))
    }
    lines.push(
      run.executor?.startsWith('patch-')
        ? t('pipelineModelLog.successValid')
        : t('pipelineModelLog.success')
    )
  } else if (state.status === 'canceled') {
    lines.push(t('pipelineModelLog.canceled'))
  } else if (state.status === 'running') {
    lines.push(t('pipelineModelLog.running'))
  }
  return lines
}

export function matchesGroup(pipeline, group) {
  if (!group) return true
  if (group.kind === 'static') return (group.members || []).includes(pipeline.id)
  const query = String(group.rule || '').trim().toLowerCase()
  if (!query) return true
  return [pipeline.name, pipeline.owner, ...(pipeline.tags || [])].some(value =>
    String(value || '').toLowerCase().includes(query)
  )
}

export { TASK_RUN_CONDITIONS, STAGE_JOB_RUN_CONDITIONS }
