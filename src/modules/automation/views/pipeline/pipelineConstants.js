import { t } from '@/core/i18n'

/**
 * 蓝盾 (BK-CI DevOps 3.0) 对齐的流水线核心常量、全量状态机、插件商店目录与变量规范
 */

export const BK_COLORS = {
  brand: 'var(--el-color-primary, #409eff)',
  brandLight: 'var(--el-color-primary-light-9, #ecf5ff)',
  brandActiveBg: 'var(--el-color-primary-light-8, #d9ecff)',
  headerDark: 'var(--el-fill-color-light, #f5f7fa)',
  collapseHeader: 'var(--el-fill-color-lighter, #fafafa)',
  canvasBg: 'var(--el-fill-color-lighter, #fafafa)',
  success: 'var(--el-color-success, #67c23a)',
  successLight: 'var(--el-color-success-light-9, #f0f9eb)',
  danger: 'var(--el-color-danger, #f56c6c)',
  dangerLight: 'var(--el-color-danger-light-9, #fef0f0)',
  warning: 'var(--el-color-warning, #e6a23c)',
  warningLight: 'var(--el-color-warning-light-9, #fdf6ec)',
  muted: 'var(--el-text-color-placeholder, #a8abb2)'
}

/**
 * Pipeline / Stage / Job / Task 四层全量状态映射
 */
export const BK_STATUS_META = {
  queued: {
    code: 'QUEUE',
    get label() { return t('pipeline.status.queued') },
    icon: 'fa-clock',
    color: 'var(--el-color-warning, #e6a23c)',
    bg: 'var(--el-color-warning-light-9, #fdf6ec)',
    tagType: 'warning',
    active: true
  },
  QUEUE: {
    code: 'QUEUE',
    get label() { return t('pipeline.status.queued') },
    icon: 'fa-clock',
    color: 'var(--el-color-warning, #e6a23c)',
    bg: 'var(--el-color-warning-light-9, #fdf6ec)',
    tagType: 'warning',
    active: true
  },
  preparing: {
    code: 'PREPARE_ENV',
    get label() { return t('pipeline.status.preparing') },
    icon: 'fa-spinner fa-spin',
    color: 'var(--el-color-primary, #409eff)',
    bg: 'var(--el-color-primary-light-9, #ecf5ff)',
    tagType: 'primary',
    active: true
  },
  PREPARE_ENV: {
    code: 'PREPARE_ENV',
    get label() { return t('pipeline.status.preparing') },
    icon: 'fa-spinner fa-spin',
    color: 'var(--el-color-primary, #409eff)',
    bg: 'var(--el-color-primary-light-9, #ecf5ff)',
    tagType: 'primary',
    active: true
  },
  dependent_waiting: {
    code: 'DEPENDENT_WAITING',
    get label() { return t('pipeline.status.dependency') },
    icon: 'fa-hourglass-half',
    color: 'var(--el-color-warning, #e6a23c)',
    bg: 'var(--el-color-warning-light-9, #fdf6ec)',
    tagType: 'warning',
    active: true
  },
  DEPENDENT_WAITING: {
    code: 'DEPENDENT_WAITING',
    get label() { return t('pipeline.status.dependency') },
    icon: 'fa-hourglass-half',
    color: 'var(--el-color-warning, #e6a23c)',
    bg: 'var(--el-color-warning-light-9, #fdf6ec)',
    tagType: 'warning',
    active: true
  },
  running: {
    code: 'RUNNING',
    get label() { return t('pipeline.status.running') },
    icon: 'fa-spinner fa-spin',
    color: 'var(--el-color-primary, #409eff)',
    bg: 'var(--el-color-primary-light-9, #ecf5ff)',
    tagType: 'primary',
    active: true
  },
  RUNNING: {
    code: 'RUNNING',
    get label() { return t('pipeline.status.running') },
    icon: 'fa-spinner fa-spin',
    color: 'var(--el-color-primary, #409eff)',
    bg: 'var(--el-color-primary-light-9, #ecf5ff)',
    tagType: 'primary',
    active: true
  },
  approval: {
    code: 'REVIEWING',
    get label() { return t('pipeline.status.approval') },
    icon: 'fa-user-check',
    color: 'var(--el-color-warning, #e6a23c)',
    bg: 'var(--el-color-warning-light-9, #fdf6ec)',
    tagType: 'warning',
    active: true
  },
  waiting: {
    code: 'REVIEWING',
    get label() { return t('pipeline.status.approval') },
    icon: 'fa-user-check',
    color: 'var(--el-color-warning, #e6a23c)',
    bg: 'var(--el-color-warning-light-9, #fdf6ec)',
    tagType: 'warning',
    active: true
  },
  REVIEWING: {
    code: 'REVIEWING',
    get label() { return t('pipeline.status.approval') },
    icon: 'fa-user-check',
    color: 'var(--el-color-warning, #e6a23c)',
    bg: 'var(--el-color-warning-light-9, #fdf6ec)',
    tagType: 'warning',
    active: true
  },
  paused: {
    code: 'PAUSE',
    get label() { return t('pipeline.status.paused') },
    icon: 'fa-pause-circle',
    color: 'var(--el-color-warning, #e6a23c)',
    bg: 'var(--el-color-warning-light-9, #fdf6ec)',
    tagType: 'warning',
    active: false
  },
  PAUSE: {
    code: 'PAUSE',
    get label() { return t('pipeline.status.paused') },
    icon: 'fa-pause-circle',
    color: 'var(--el-color-warning, #e6a23c)',
    bg: 'var(--el-color-warning-light-9, #fdf6ec)',
    tagType: 'warning',
    active: false
  },
  stage_success: {
    code: 'STAGE_SUCCESS',
    get label() { return t('pipeline.status.stageSuccess') },
    icon: 'fa-check-circle',
    color: 'var(--el-color-success, #67c23a)',
    bg: 'var(--el-color-success-light-9, #f0f9eb)',
    tagType: 'success',
    active: false
  },
  STAGE_SUCCESS: {
    code: 'STAGE_SUCCESS',
    get label() { return t('pipeline.status.stageSuccess') },
    icon: 'fa-check-circle',
    color: 'var(--el-color-success, #67c23a)',
    bg: 'var(--el-color-success-light-9, #f0f9eb)',
    tagType: 'success',
    active: false
  },
  success: {
    code: 'SUCCEED',
    get label() { return t('pipeline.status.success') },
    icon: 'fa-check-circle',
    color: 'var(--el-color-success, #67c23a)',
    bg: 'var(--el-color-success-light-9, #f0f9eb)',
    tagType: 'success',
    active: false
  },
  SUCCEED: {
    code: 'SUCCEED',
    get label() { return t('pipeline.status.success') },
    icon: 'fa-check-circle',
    color: 'var(--el-color-success, #67c23a)',
    bg: 'var(--el-color-success-light-9, #f0f9eb)',
    tagType: 'success',
    active: false
  },
  failed: {
    code: 'FAILED',
    get label() { return t('pipeline.status.failed') },
    icon: 'fa-times-circle',
    color: 'var(--el-color-danger, #f56c6c)',
    bg: 'var(--el-color-danger-light-9, #fef0f0)',
    tagType: 'danger',
    active: false
  },
  FAILED: {
    code: 'FAILED',
    get label() { return t('pipeline.status.failed') },
    icon: 'fa-times-circle',
    color: 'var(--el-color-danger, #f56c6c)',
    bg: 'var(--el-color-danger-light-9, #fef0f0)',
    tagType: 'danger',
    active: false
  },
  review_abort: {
    code: 'REVIEW_ABORT',
    get label() { return t('pipeline.status.reviewAbort') },
    icon: 'fa-ban',
    color: 'var(--el-color-danger, #f56c6c)',
    bg: 'var(--el-color-danger-light-9, #fef0f0)',
    tagType: 'danger',
    active: false
  },
  REVIEW_ABORT: {
    code: 'REVIEW_ABORT',
    get label() { return t('pipeline.status.reviewAbort') },
    icon: 'fa-ban',
    color: 'var(--el-color-danger, #f56c6c)',
    bg: 'var(--el-color-danger-light-9, #fef0f0)',
    tagType: 'danger',
    active: false
  },
  canceled: {
    code: 'CANCELED',
    get label() { return t('pipeline.status.canceled') },
    icon: 'fa-ban',
    color: 'var(--el-text-color-secondary, #909399)',
    bg: 'var(--el-fill-color-light, #f5f7fa)',
    tagType: 'info',
    active: false
  },
  CANCELED: {
    code: 'CANCELED',
    get label() { return t('pipeline.status.canceled') },
    icon: 'fa-ban',
    color: 'var(--el-text-color-secondary, #909399)',
    bg: 'var(--el-fill-color-light, #f5f7fa)',
    tagType: 'info',
    active: false
  },
  terminated: {
    code: 'TERMINATE',
    get label() { return t('pipeline.status.terminated') },
    icon: 'fa-stop-circle',
    color: 'var(--el-color-danger, #f56c6c)',
    bg: 'var(--el-color-danger-light-9, #fef0f0)',
    tagType: 'danger',
    active: false
  },
  timeout: {
    code: 'EXEC_TIMEOUT',
    get label() { return t('pipeline.status.timeout') },
    icon: 'fa-clock',
    color: 'var(--el-color-danger, #f56c6c)',
    bg: 'var(--el-color-danger-light-9, #fef0f0)',
    tagType: 'danger',
    active: false
  },
  skipped: {
    code: 'SKIP',
    get label() { return t('pipeline.status.skipped') },
    icon: 'fa-forward',
    color: 'var(--el-text-color-placeholder, #a8abb2)',
    bg: 'var(--el-fill-color-light, #f5f7fa)',
    tagType: 'info',
    active: false
  },
  SKIP: {
    code: 'SKIP',
    get label() { return t('pipeline.status.skipped') },
    icon: 'fa-forward',
    color: 'var(--el-text-color-placeholder, #a8abb2)',
    bg: 'var(--el-fill-color-light, #f5f7fa)',
    tagType: 'info',
    active: false
  },
  pending: {
    code: 'UNEXEC',
    get label() { return t('pipeline.status.pending') },
    icon: 'fa-circle',
    color: 'var(--el-text-color-placeholder, #a8abb2)',
    bg: 'var(--el-fill-color-lighter, #fafafa)',
    tagType: 'info',
    active: false
  },
  idle: {
    code: 'UNEXEC',
    get label() { return t('pipeline.status.idle') },
    icon: 'fa-circle',
    color: 'var(--el-text-color-placeholder, #a8abb2)',
    bg: 'var(--el-fill-color-lighter, #fafafa)',
    tagType: 'info',
    active: false
  }
}

export const PIPELINE_SCENES = {
  general: { get label() { return t('pipeline.scene.general') }, icon: 'fa-stream', tagType: 'info' },
  'patch-install': { get label() { return t('pipeline.scene.patchInstall') }, icon: 'fa-shield-alt', tagType: 'primary' },
  'patch-rollback': { get label() { return t('pipeline.scene.patchRollback') }, icon: 'fa-undo', tagType: 'warning' }
}

/**
 * Job 构建资源类型（对齐 BK-CI 有编译环境/无编译环境模型）
 */
export const JOB_ENVIRONMENTS = {
  'acm-linux': {
    get label() { return t('pipeline.environment.linuxTarget') },
    get shortLabel() { return t('pipeline.environment.linux') },
    icon: 'fab fa-linux',
    get description() { return t('pipeline.environment.linuxDescription') }
  },
  'cluster-pool': {
    get label() { return t('pipeline.environment.privateCluster') },
    get shortLabel() { return t('pipeline.environment.cluster') },
    icon: 'fas fa-server',
    get description() { return t('pipeline.environment.clusterDescription') }
  },
  'docker-runner': {
    get label() { return t('pipeline.environment.publicDocker') },
    shortLabel: 'Docker',
    icon: 'fab fa-docker',
    get description() { return t('pipeline.environment.dockerDescription') }
  },
  agentless: {
    get label() { return t('pipeline.environment.agentless') },
    get shortLabel() { return t('pipeline.environment.agentless') },
    icon: 'fas fa-cloud',
    get description() { return t('pipeline.environment.agentlessDescription') }
  }
}

export const DOCKER_IMAGES = [
  'bkci/ci:rhel8-ops',
  'bkci/ci:centos7-ops',
  'bkci/ci:ubuntu22-ops',
  'bkci/ci:alpine-curl'
]

/**
 * Task 插件 5 种运行条件（严格对齐 BK-CI Task.md）
 */
export const TASK_RUN_CONDITIONS = [
  {
    value: 'PRE_TASK_SUCCESS',
    get label() { return t('pipeline.condition.previousSuccess') }
  },
  {
    value: 'PRE_TASK_FAILED_EVEN',
    get label() { return t('pipeline.condition.alwaysUnlessCanceled') }
  },
  {
    value: 'PRE_TASK_FAILED_ONLY',
    get label() { return t('pipeline.condition.previousFailure') }
  },
  {
    value: 'CUSTOM_VARIABLE_MATCH',
    get label() { return t('pipeline.condition.taskMatch') }
  },
  {
    value: 'CUSTOM_VARIABLE_MATCH_NOT_RUN',
    get label() { return t('pipeline.condition.taskNotMatch') }
  }
]

export const STAGE_JOB_RUN_CONDITIONS = [
  { value: 'AFTER_DO', get label() { return t('pipeline.condition.afterDo') } },
  { value: 'CUSTOM_VARIABLE_MATCH', get label() { return t('pipeline.condition.match') } },
  { value: 'CUSTOM_VARIABLE_MATCH_NOT_RUN', get label() { return t('pipeline.condition.taskNotMatch') } }
]

/**
 * 统一插件商店目录
 */
export const ATOM_CATEGORIES = [
  { key: 'all', get label() { return t('pipeline.atom.all') }, icon: 'fa-th-large' },
  { key: 'automation', get label() { return t('pipeline.atom.builtIn') }, icon: 'fa-cogs' }
]

export const ATOM_CATALOG = [
  {
    atomCode: 'jao-job',
    category: 'automation',
    get name() { return t('pipeline.atom.jao') },
    legacyType: 'command',
    version: '1.latest',
    versions: ['1.latest', '1.2.0', '1.0.0'],
    icon: 'fa-toolbox',
    color: '#409eff',
    get summary() { return t('pipeline.atom.jaoSummary') },
    defaultTarget: '',
    defaultParams: { toolId: '', toolName: '', hostsParam: '', jobParams: {}, args: '' }
  },
  {
    atomCode: 'gfs-script',
    category: 'automation',
    get name() { return t('pipeline.atom.gfs') },
    legacyType: 'script',
    version: '1.latest',
    versions: ['1.latest', '1.1.0'],
    icon: 'fa-file-code',
    color: '#14b8a6',
    get summary() { return t('pipeline.atom.gfsSummary') },
    defaultTarget: '',
    defaultParams: { repoType: 'git', scriptPath: '', location: '', scriptType: 'adhoc', argline: '', args: '' }
  },
  {
    atomCode: 'wait-window',
    category: 'automation',
    get name() { return t('pipeline.atom.wait') },
    legacyType: 'command',
    version: '1.latest',
    versions: ['1.latest'],
    icon: 'fa-hourglass-half',
    color: '#64748b',
    summary: '',
    get defaultTarget() { return t('pipeline.defaults.waitingToRun') },
    defaultParams: {}
  },
  {
    atomCode: 'cmd-exec',
    category: 'automation',
    get name() { return t('pipeline.atom.command') },
    legacyType: 'command',
    version: '1.latest',
    versions: ['1.latest'],
    icon: 'fa-terminal',
    color: '#475569',
    get summary() { return t('pipeline.atom.commandSummary') },
    defaultTarget: '',
    defaultParams: {
      commandType: 'shell',
      command: ''
    }
  },
  {
    atomCode: 'cac-audit',
    category: 'automation',
    get name() { return t('pipeline.atom.cac') },
    legacyType: 'script',
    version: '1.latest',
    versions: ['1.latest', '1.0.0'],
    icon: 'fa-shield-alt',
    color: '#7c3aed',
    get summary() { return t('pipeline.atom.cacSummary') },
    defaultTarget: 'Linux 等保安全基线检查',
    defaultParams: { templateId: '', templateName: 'Linux 等保安全基线检查', minScore: 85 }
  },
  {
    atomCode: 'rest-webhook',
    category: 'automation',
    get name() { return t('pipeline.atom.rest') },
    legacyType: 'rest',
    version: '1.latest',
    versions: ['1.latest', '1.0.0'],
    icon: 'fa-plug',
    color: '#0ea5e9',
    get summary() { return t('pipeline.atom.restSummary') },
    defaultTarget: 'https://ops-gateway.internal/api/health',
    defaultParams: { method: 'POST', url: 'https://ops-gateway.internal/api/drain', headers: '{"Content-Type":"application/json"}', body: '{"hosts":"${{ patch.hosts }}"}', expectStatus: '200,204' }
  },
  {
    atomCode: 'patch-upgrade-bundle',
    category: 'patch',
    get name() { return t('pipeline.atom.upgrade') },
    isBundle: true,
    bundlePreview: 'yum update + reboot',
    legacyType: 'command',
    version: '1.latest',
    versions: ['1.latest'],
    icon: 'fa-cubes',
    color: '#409eff',
    summary: '',
    defaultTarget: 'yum update + reboot',
    defaultParams: {
      packageManager: 'auto',
      backupRpmDb: true,
      securityOnly: false,
      autoReboot: true,
      waitReconnect: true,
      waitTimeoutSec: 300,
      verifyKernel: true
    }
  },
  {
    atomCode: 'patch-precheck',
    category: 'patch',
    get name() { return t('pipeline.atom.precheck') },
    legacyType: 'command',
    version: '1.latest',
    versions: ['1.latest', '1.0.0'],
    icon: 'fa-stethoscope',
    color: '#409eff',
    summary: '',
    defaultTarget: 'yum check',
    defaultParams: { checkRepo: true, minDiskMb: 1024, scriptSource: 'wizard' }
  },
  {
    atomCode: 'patch-install',
    category: 'patch',
    get name() { return t('pipeline.atom.install') },
    legacyType: 'command',
    version: '1.latest',
    versions: ['1.latest', '1.0.0'],
    icon: 'fa-download',
    color: '#67c23a',
    summary: '',
    defaultTarget: 'yum update',
    defaultParams: { packageManager: 'auto', backupRpmDb: true, securityOnly: false }
  },
  {
    atomCode: 'patch-rollback',
    category: 'patch',
    get name() { return t('pipeline.atom.rollback') },
    legacyType: 'command',
    version: '1.latest',
    versions: ['1.latest', '1.0.0'],
    icon: 'fa-undo',
    color: '#e6a23c',
    summary: '',
    defaultTarget: 'yum history undo',
    defaultParams: { verifyDependencies: true, createSnapshot: true }
  },
  {
    atomCode: 'system-reboot',
    category: 'patch',
    get name() { return t('pipeline.atom.reboot') },
    legacyType: 'command',
    version: '1.latest',
    versions: ['1.latest', '1.0.0'],
    icon: 'fa-power-off',
    color: '#e6a23c',
    summary: '',
    defaultTarget: 'reboot',
    defaultParams: { waitReconnect: true, waitTimeoutSec: 300, verifyKernel: true }
  },
  {
    atomCode: 'service-probe',
    category: 'patch',
    get name() { return t('pipeline.atom.probe') },
    legacyType: 'rest',
    version: '1.latest',
    versions: ['1.latest', '1.0.0'],
    icon: 'fa-heartbeat',
    color: '#67c23a',
    get summary() { return t('pipeline.atom.probeSummary') },
    defaultTarget: 'https://app.example.internal/health',
    defaultParams: { probeType: 'http', target: 'https://app.example.internal/health', port: 443, timeout: 10, retries: 2 }
  },
  {
    atomCode: 'patch-validate',
    category: 'patch',
    get name() { return t('pipeline.atom.validate') },
    legacyType: 'script',
    version: '1.latest',
    versions: ['1.latest', '1.0.0'],
    icon: 'fa-check-double',
    color: '#409eff',
    get summary() { return t('pipeline.atom.validateSummary') },
    defaultTarget: '核验软件包版本并执行向导校验脚本',
    defaultParams: { scriptSource: 'wizard', verifyRpmVersion: true }
  },
  {
    atomCode: 'manual-review',
    category: 'governance',
    get name() { return t('pipeline.atom.review') },
    legacyType: 'command',
    version: '1.latest',
    versions: ['1.latest'],
    icon: 'fa-user-check',
    color: '#e6a23c',
    get summary() { return t('pipeline.atom.reviewSummary') },
    defaultTarget: '变更上线前人工复核确认',
    defaultParams: { reviewers: ['admin'], description: '请确认灰度节点指标正常后再放行后续节点', timeoutHours: 24 }
  },
  {
    atomCode: 'artifact-report',
    category: 'governance',
    get name() { return t('pipeline.atom.report') },
    legacyType: 'artifact',
    version: '1.latest',
    versions: ['1.latest', '1.0.0'],
    icon: 'fa-archive',
    color: '#6366f1',
    get summary() { return t('pipeline.atom.reportSummary') },
    defaultTarget: 'patch-compliance-report.md',
    defaultParams: { reportName: 'patch-compliance-report.md', format: 'markdown', includeHostDetail: true }
  }
]

export const ATOM_MAP = Object.fromEntries(ATOM_CATALOG.map(atom => [atom.atomCode, atom]))

// 对齐后端接口文档：内置插件包含 job / script / command / wait 四类
const MARKET_VISIBLE_ATOM_CODES = ['jao-job', 'gfs-script', 'cmd-exec', 'wait-window']

export const COMMAND_TYPES = [
  { value: 'shell', label: 'shell' },
  { value: 'powershell', label: 'powershell' },
  { value: 'cmd', label: 'cmd' },
  { value: 'python', label: 'python' }
]

export const MARKET_ATOM_CATALOG = ATOM_CATALOG.filter(atom =>
  MARKET_VISIBLE_ATOM_CODES.includes(atom.atomCode)
)

/**
 * 后端内置流水线变量（对应接口文档第 2 节）
 */
export const PREDEFINED_VARIABLES = [
  { key: 'PIPELINE_ID', get label() { return t('pipeline.variable.pipelineId') }, example: '${PIPELINE_ID}' },
  { key: 'PIPELINE_NAME', get label() { return t('pipeline.variable.pipelineName') }, example: '${PIPELINE_NAME}' },
  { key: 'BUILD_ID', get label() { return t('pipeline.variable.buildId') }, example: '${BUILD_ID}' },
  { key: 'BUILD_NO', get label() { return t('pipeline.variable.buildNumber') }, example: '${BUILD_NO}' },
  { key: 'TRIGGER_USER', get label() { return t('pipeline.variable.triggerUser') }, example: '${TRIGGER_USER}' },
  { key: 'TRIGGER_TYPE', get label() { return t('pipeline.variable.triggerType') }, example: '${TRIGGER_TYPE}' }
]

export const VARIABLE_TYPES = [
  { value: 'string', get label() { return t('pipeline.variable.string') } },
  { value: 'text', get label() { return t('pipeline.variable.text') } },
  { value: 'select', get label() { return t('pipeline.variable.select') } },
  { value: 'boolean', get label() { return t('pipeline.variable.boolean') } },
  { value: 'hosts', get label() { return t('pipeline.variable.hosts') } },
  { value: 'file', get label() { return t('pipeline.variable.file') } }
]
