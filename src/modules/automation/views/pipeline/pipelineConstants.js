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
    label: '排队中',
    icon: 'fa-clock',
    color: 'var(--el-color-warning, #e6a23c)',
    bg: 'var(--el-color-warning-light-9, #fdf6ec)',
    tagType: 'warning',
    active: true
  },
  QUEUE: {
    code: 'QUEUE',
    label: '排队中',
    icon: 'fa-clock',
    color: 'var(--el-color-warning, #e6a23c)',
    bg: 'var(--el-color-warning-light-9, #fdf6ec)',
    tagType: 'warning',
    active: true
  },
  preparing: {
    code: 'PREPARE_ENV',
    label: '准备环境中',
    icon: 'fa-spinner fa-spin',
    color: 'var(--el-color-primary, #409eff)',
    bg: 'var(--el-color-primary-light-9, #ecf5ff)',
    tagType: 'primary',
    active: true
  },
  PREPARE_ENV: {
    code: 'PREPARE_ENV',
    label: '准备环境中',
    icon: 'fa-spinner fa-spin',
    color: 'var(--el-color-primary, #409eff)',
    bg: 'var(--el-color-primary-light-9, #ecf5ff)',
    tagType: 'primary',
    active: true
  },
  dependent_waiting: {
    code: 'DEPENDENT_WAITING',
    label: '依赖等待',
    icon: 'fa-hourglass-half',
    color: 'var(--el-color-warning, #e6a23c)',
    bg: 'var(--el-color-warning-light-9, #fdf6ec)',
    tagType: 'warning',
    active: true
  },
  DEPENDENT_WAITING: {
    code: 'DEPENDENT_WAITING',
    label: '依赖等待',
    icon: 'fa-hourglass-half',
    color: 'var(--el-color-warning, #e6a23c)',
    bg: 'var(--el-color-warning-light-9, #fdf6ec)',
    tagType: 'warning',
    active: true
  },
  running: {
    code: 'RUNNING',
    label: '运行中',
    icon: 'fa-spinner fa-spin',
    color: 'var(--el-color-primary, #409eff)',
    bg: 'var(--el-color-primary-light-9, #ecf5ff)',
    tagType: 'primary',
    active: true
  },
  RUNNING: {
    code: 'RUNNING',
    label: '运行中',
    icon: 'fa-spinner fa-spin',
    color: 'var(--el-color-primary, #409eff)',
    bg: 'var(--el-color-primary-light-9, #ecf5ff)',
    tagType: 'primary',
    active: true
  },
  approval: {
    code: 'REVIEWING',
    label: '待审核',
    icon: 'fa-user-check',
    color: 'var(--el-color-warning, #e6a23c)',
    bg: 'var(--el-color-warning-light-9, #fdf6ec)',
    tagType: 'warning',
    active: true
  },
  waiting: {
    code: 'REVIEWING',
    label: '待审核',
    icon: 'fa-user-check',
    color: 'var(--el-color-warning, #e6a23c)',
    bg: 'var(--el-color-warning-light-9, #fdf6ec)',
    tagType: 'warning',
    active: true
  },
  REVIEWING: {
    code: 'REVIEWING',
    label: '待审核',
    icon: 'fa-user-check',
    color: 'var(--el-color-warning, #e6a23c)',
    bg: 'var(--el-color-warning-light-9, #fdf6ec)',
    tagType: 'warning',
    active: true
  },
  paused: {
    code: 'PAUSE',
    label: '暂停执行',
    icon: 'fa-pause-circle',
    color: 'var(--el-color-warning, #e6a23c)',
    bg: 'var(--el-color-warning-light-9, #fdf6ec)',
    tagType: 'warning',
    active: false
  },
  PAUSE: {
    code: 'PAUSE',
    label: '暂停执行',
    icon: 'fa-pause-circle',
    color: 'var(--el-color-warning, #e6a23c)',
    bg: 'var(--el-color-warning-light-9, #fdf6ec)',
    tagType: 'warning',
    active: false
  },
  stage_success: {
    code: 'STAGE_SUCCESS',
    label: '阶段性完成',
    icon: 'fa-check-circle',
    color: 'var(--el-color-success, #67c23a)',
    bg: 'var(--el-color-success-light-9, #f0f9eb)',
    tagType: 'success',
    active: false
  },
  STAGE_SUCCESS: {
    code: 'STAGE_SUCCESS',
    label: '阶段性完成',
    icon: 'fa-check-circle',
    color: 'var(--el-color-success, #67c23a)',
    bg: 'var(--el-color-success-light-9, #f0f9eb)',
    tagType: 'success',
    active: false
  },
  success: {
    code: 'SUCCEED',
    label: '执行成功',
    icon: 'fa-check-circle',
    color: 'var(--el-color-success, #67c23a)',
    bg: 'var(--el-color-success-light-9, #f0f9eb)',
    tagType: 'success',
    active: false
  },
  SUCCEED: {
    code: 'SUCCEED',
    label: '执行成功',
    icon: 'fa-check-circle',
    color: 'var(--el-color-success, #67c23a)',
    bg: 'var(--el-color-success-light-9, #f0f9eb)',
    tagType: 'success',
    active: false
  },
  failed: {
    code: 'FAILED',
    label: '执行失败',
    icon: 'fa-times-circle',
    color: 'var(--el-color-danger, #f56c6c)',
    bg: 'var(--el-color-danger-light-9, #fef0f0)',
    tagType: 'danger',
    active: false
  },
  FAILED: {
    code: 'FAILED',
    label: '执行失败',
    icon: 'fa-times-circle',
    color: 'var(--el-color-danger, #f56c6c)',
    bg: 'var(--el-color-danger-light-9, #fef0f0)',
    tagType: 'danger',
    active: false
  },
  review_abort: {
    code: 'REVIEW_ABORT',
    label: '审核驳回',
    icon: 'fa-ban',
    color: 'var(--el-color-danger, #f56c6c)',
    bg: 'var(--el-color-danger-light-9, #fef0f0)',
    tagType: 'danger',
    active: false
  },
  REVIEW_ABORT: {
    code: 'REVIEW_ABORT',
    label: '审核驳回',
    icon: 'fa-ban',
    color: 'var(--el-color-danger, #f56c6c)',
    bg: 'var(--el-color-danger-light-9, #fef0f0)',
    tagType: 'danger',
    active: false
  },
  canceled: {
    code: 'CANCELED',
    label: '已取消',
    icon: 'fa-ban',
    color: 'var(--el-text-color-secondary, #909399)',
    bg: 'var(--el-fill-color-light, #f5f7fa)',
    tagType: 'info',
    active: false
  },
  CANCELED: {
    code: 'CANCELED',
    label: '已取消',
    icon: 'fa-ban',
    color: 'var(--el-text-color-secondary, #909399)',
    bg: 'var(--el-fill-color-light, #f5f7fa)',
    tagType: 'info',
    active: false
  },
  terminated: {
    code: 'TERMINATE',
    label: '已终止',
    icon: 'fa-stop-circle',
    color: 'var(--el-color-danger, #f56c6c)',
    bg: 'var(--el-color-danger-light-9, #fef0f0)',
    tagType: 'danger',
    active: false
  },
  timeout: {
    code: 'EXEC_TIMEOUT',
    label: '执行超时',
    icon: 'fa-clock',
    color: 'var(--el-color-danger, #f56c6c)',
    bg: 'var(--el-color-danger-light-9, #fef0f0)',
    tagType: 'danger',
    active: false
  },
  skipped: {
    code: 'SKIP',
    label: '已跳过',
    icon: 'fa-forward',
    color: 'var(--el-text-color-placeholder, #a8abb2)',
    bg: 'var(--el-fill-color-light, #f5f7fa)',
    tagType: 'info',
    active: false
  },
  SKIP: {
    code: 'SKIP',
    label: '已跳过',
    icon: 'fa-forward',
    color: 'var(--el-text-color-placeholder, #a8abb2)',
    bg: 'var(--el-fill-color-light, #f5f7fa)',
    tagType: 'info',
    active: false
  },
  pending: {
    code: 'UNEXEC',
    label: '未执行',
    icon: 'fa-circle',
    color: 'var(--el-text-color-placeholder, #a8abb2)',
    bg: 'var(--el-fill-color-lighter, #fafafa)',
    tagType: 'info',
    active: false
  },
  idle: {
    code: 'UNEXEC',
    label: '待执行',
    icon: 'fa-circle',
    color: 'var(--el-text-color-placeholder, #a8abb2)',
    bg: 'var(--el-fill-color-lighter, #fafafa)',
    tagType: 'info',
    active: false
  }
}

export const PIPELINE_SCENES = {
  general: { label: '通用运维', icon: 'fa-stream', tagType: 'info' },
  'patch-install': { label: 'Linux 补丁安装', icon: 'fa-shield-alt', tagType: 'primary' },
  'patch-rollback': { label: 'Linux 补丁回滚', icon: 'fa-undo', tagType: 'warning' }
}

/**
 * Job 构建资源类型（对齐 BK-CI 有编译环境/无编译环境模型）
 */
export const JOB_ENVIRONMENTS = {
  'acm-linux': {
    label: 'Linux 目标主机环境',
    shortLabel: 'Linux 主机',
    icon: 'fab fa-linux',
    description: '基于 CMDB / 补丁向导选定的目标 Linux 节点执行'
  },
  'cluster-pool': {
    label: '私有：执行节点集群',
    shortLabel: '节点集群',
    icon: 'fas fa-server',
    description: '从自动化调度节点池分配机器，支持多 Job 资源锁定共享 WORKSPACE'
  },
  'docker-runner': {
    label: 'Docker 公共构建机',
    shortLabel: 'Docker',
    icon: 'fab fa-docker',
    description: '在容器沙箱中运行脚本或探活，构建后保留 WORKSPACE 缓存'
  },
  agentless: {
    label: '无编译环境',
    shortLabel: '无编译环境',
    icon: 'fas fa-cloud',
    description: '无需构建机，由平台直接调度 API、审批或通知动作'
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
    label: '所有前置插件运行成功时运行'
  },
  {
    value: 'PRE_TASK_FAILED_EVEN',
    label: '即使前面有插件运行失败也运行，除非被取消才不运行'
  },
  {
    value: 'PRE_TASK_FAILED_ONLY',
    label: '只有前面有插件运行失败时才运行'
  },
  {
    value: 'CUSTOM_VARIABLE_MATCH',
    label: '自定义变量全部满足时才运行'
  },
  {
    value: 'CUSTOM_VARIABLE_MATCH_NOT_RUN',
    label: '自定义变量全部不满足时运行'
  }
]

export const STAGE_JOB_RUN_CONDITIONS = [
  { value: 'AFTER_DO', label: '前置阶段/Stage开始运行时' },
  { value: 'CUSTOM_VARIABLE_MATCH', label: '自定义变量全部满足时运行' },
  { value: 'CUSTOM_VARIABLE_MATCH_NOT_RUN', label: '自定义变量全部不满足时运行' }
]

/**
 * 统一插件商店目录
 */
export const ATOM_CATEGORIES = [
  { key: 'all', label: '全部插件', icon: 'fa-th-large' },
  { key: 'automation', label: '内置插件', icon: 'fa-cogs' }
]

export const ATOM_CATALOG = [
  {
    atomCode: 'jao-job',
    category: 'automation',
    name: 'JAO 运维工具作业',
    legacyType: 'command',
    version: '1.latest',
    versions: ['1.latest', '1.2.0', '1.0.0'],
    icon: 'fa-toolbox',
    color: '#409eff',
    summary: '调用平台已注册的 JAO 运维工具（脚本/命令/流程模板）并传递动态参数',
    defaultTarget: '',
    defaultParams: { toolId: '', toolName: '', hostsParam: '', jobParams: {}, args: '' }
  },
  {
    atomCode: 'gfs-script',
    category: 'automation',
    name: 'GFS 脚本库执行',
    legacyType: 'script',
    version: '1.latest',
    versions: ['1.latest', '1.1.0'],
    icon: 'fa-file-code',
    color: '#14b8a6',
    summary: '从 GFS 脚本库拉取已审核版本脚本，在目标节点上按指定解释器执行',
    defaultTarget: '',
    defaultParams: { repoType: 'git', scriptPath: '', location: '', scriptType: 'adhoc', argline: '', args: '' }
  },
  {
    atomCode: 'wait-window',
    category: 'automation',
    name: '纯等待步骤',
    legacyType: 'command',
    version: '1.latest',
    versions: ['1.latest'],
    icon: 'fa-hourglass-half',
    color: '#64748b',
    summary: '',
    defaultTarget: '等待执行',
    defaultParams: {}
  },
  {
    atomCode: 'cmd-exec',
    category: 'automation',
    name: '临时命令',
    legacyType: 'command',
    version: '1.latest',
    versions: ['1.latest'],
    icon: 'fa-terminal',
    color: '#475569',
    summary: '同控制台「执行命令」，在目标主机直接执行临时命令，支持 shell / powershell / cmd / python 与 ::set-output',
    defaultTarget: '',
    defaultParams: {
      commandType: 'shell',
      command: ''
    }
  },
  {
    atomCode: 'cac-audit',
    category: 'automation',
    name: 'CAC 基线合规巡检',
    legacyType: 'script',
    version: '1.latest',
    versions: ['1.latest', '1.0.0'],
    icon: 'fa-shield-alt',
    color: '#7c3aed',
    summary: '运行 CAC 合规检查模板，校验操作系统安全基线与配置漂移',
    defaultTarget: 'Linux 等保安全基线检查',
    defaultParams: { templateId: '', templateName: 'Linux 等保安全基线检查', minScore: 85 }
  },
  {
    atomCode: 'rest-webhook',
    category: 'automation',
    name: 'HTTP / REST 接口调用',
    legacyType: 'rest',
    version: '1.latest',
    versions: ['1.latest', '1.0.0'],
    icon: 'fa-plug',
    color: '#0ea5e9',
    summary: '调用外部负载均衡、CMDB 或通知 Webhook REST API 并校验响应状态',
    defaultTarget: 'https://ops-gateway.internal/api/health',
    defaultParams: { method: 'POST', url: 'https://ops-gateway.internal/api/drain', headers: '{"Content-Type":"application/json"}', body: '{"hosts":"${{ patch.hosts }}"}', expectStatus: '200,204' }
  },
  {
    atomCode: 'patch-upgrade-bundle',
    category: 'patch',
    name: '升级软件包',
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
    name: '补丁环境预检与前置脚本',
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
    name: 'Linux 补丁安装 (yum update)',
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
    name: 'Linux 补丁回滚 (history undo)',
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
    name: '主机重启 (reboot)',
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
    name: '业务健康探活 (HTTP/TCP/Host)',
    legacyType: 'rest',
    version: '1.latest',
    versions: ['1.latest', '1.0.0'],
    icon: 'fa-heartbeat',
    color: '#67c23a',
    summary: '支持 HTTP/HTTPS 接口拨测、TCP 端口监听检测、主机 ICMP/SSH 连通性探活',
    defaultTarget: 'https://app.example.internal/health',
    defaultParams: { probeType: 'http', target: 'https://app.example.internal/health', port: 443, timeout: 10, retries: 2 }
  },
  {
    atomCode: 'patch-validate',
    category: 'patch',
    name: '补丁后置校验脚本',
    legacyType: 'script',
    version: '1.latest',
    versions: ['1.latest', '1.0.0'],
    icon: 'fa-check-double',
    color: '#409eff',
    summary: '核验升级/回滚后 rpm -q 目标软件包版本，并执行向导配置的校验脚本',
    defaultTarget: '核验软件包版本并执行向导校验脚本',
    defaultParams: { scriptSource: 'wizard', verifyRpmVersion: true }
  },
  {
    atomCode: 'manual-review',
    category: 'governance',
    name: '步骤人工确认卡点',
    legacyType: 'command',
    version: '1.latest',
    versions: ['1.latest'],
    icon: 'fa-user-check',
    color: '#e6a23c',
    summary: '在 Job 内部暂停并等待指定审批人人工确认或调整变量后再继续',
    defaultTarget: '变更上线前人工复核确认',
    defaultParams: { reviewers: ['admin'], description: '请确认灰度节点指标正常后再放行后续节点', timeoutHours: 24 }
  },
  {
    atomCode: 'artifact-report',
    category: 'governance',
    name: '变更报告与制品归档',
    legacyType: 'artifact',
    version: '1.latest',
    versions: ['1.latest', '1.0.0'],
    icon: 'fa-archive',
    color: '#6366f1',
    summary: '汇总执行日志、补丁清单与合规结果，产出结构化报告归档至构建产出物',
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
  { key: 'PIPELINE_ID', label: '流水线 ID', example: '${PIPELINE_ID}' },
  { key: 'PIPELINE_NAME', label: '流水线名称', example: '${PIPELINE_NAME}' },
  { key: 'BUILD_ID', label: '构建 ID', example: '${BUILD_ID}' },
  { key: 'BUILD_NO', label: '构建序号', example: '${BUILD_NO}' },
  { key: 'TRIGGER_USER', label: '触发人账号', example: '${TRIGGER_USER}' },
  { key: 'TRIGGER_TYPE', label: '触发来源 (MANUAL / CRON / API)', example: '${TRIGGER_TYPE}' }
]

export const VARIABLE_TYPES = [
  { value: 'string', label: '单行文本 (string)' },
  { value: 'text', label: '多行文本 (text)' },
  { value: 'select', label: '下拉选择 (select)' },
  { value: 'boolean', label: '布尔开关 (boolean)' },
  { value: 'hosts', label: '目标主机 (hosts)' },
  { value: 'file', label: '文件上传 (file)' }
]
