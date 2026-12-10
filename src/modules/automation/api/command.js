import { t } from '@/core/i18n'
import { useApi } from '@/core/api'

/**
 * 命令服务相关 API
 */

/**
 * 获取当前租户的所有命令
 */
export const findCommandByTenantId = () => {
  return useApi().get('/workflow/api/workflow/command/tenantId')
}

/**
 * 获取当前用户创建的命令
 */
export const findByTenantIdAndCreatedBy = () => {
  return useApi().get('/workflow/api/workflow/command/tenantId/user')
}

/**
 * 保存命令（新建或更新）
 * @param {object} command - 命令对象
 */
export const saveCommand = command => {
  if (command.id) {
    return useApi().put('/workflow/api/workflow/command', command)
  } else {
    return useApi().post('/workflow/api/workflow/command', command)
  }
}

/**
 * 根据ID获取命令详情
 * @param {string} id - 命令ID
 */
export const findCommandById = id => {
  return useApi().get(`/workflow/api/workflow/command/${id}`)
}

/**
 * 删除命令
 * @param {string} id - 命令ID
 */
export const deleteCommand = id => {
  return useApi().delete(`/workflow/api/workflow/command/${id}`)
}

/**
 * 获取所有待审核的命令
 */
export const findAllUnapprovedCommand = () => {
  return useApi().get('/workflow/api/workflow/command/unapproved')
}

/**
 * 获取所有已审核通过的命令
 */
export const findAllApproveCommand = () => {
  return useApi().get('/workflow/api/workflow/command/approve')
}

/**
 * 审核命令
 * @param {array} commands - 命令数组
 */
export const approveCommand = commands => {
  return useApi().put('/workflow/api/workflow/command/approve', commands)
}

/**
 * 执行命令
 * @param {object} request - 执行请求
 * @param {string[]} request.commands - 命令ID数组
 * @param {object[]} request.hosts - 主机列表
 */
export const runCommands = request => {
  return useApi().post('/workflow/api/workflow/run/command', request)
}

// ============ 作业相关 API ============

/**
 * 获取所有作业
 * @param {string} type - 作业类型: 'command', 'script', 'rest', 'process'
 */
export const findAllJobs = type => {
  let path = '/workflow/api/workflow/jobs'
  if (type) {
    path += `?type=${type}`
  }
  return useApi().get(path)
}

/**
 * 根据ID获取作业
 * @param {string} id - 作业ID
 */
export const findJobById = id => {
  return useApi().get(`/workflow/api/workflow/jobs/${id}`)
}

/**
 * 保存作业
 * @param {object} job - 作业对象
 */
export const saveJob = job => {
  if (job.id) {
    return useApi().put(`/workflow/api/workflow/jobs/${job.id}`, job)
  } else {
    return useApi().post('/workflow/api/workflow/jobs', job)
  }
}

/**
 * 删除作业
 * @param {string} id - 作业ID
 */
export const deleteJob = id => {
  return useApi().delete(`/workflow/api/workflow/jobs/${id}`)
}

/**
 * 运行作业
 * @param {string} id - 作业ID
 * @param {object} options - 运行选项
 */
export const runJob = (id, options = {}) => {
  return useApi().post(`/workflow/api/workflow/jobs/${id}/run`, options)
}

/**
 * 执行作业请求
 * @param {object} request - 作业请求对象
 */
export const runJobByRequest = request => {
  return useApi().post('/workflow/api/workflow/run', request)
}

/**
 * 获取作业运行日志列表
 * @param {string} jobId - 作业ID
 */
export const findBriefLogsByJobId = jobId => {
  return useApi().get(`/workflow/api/workflow/jobs/${jobId}/runlogs`)
}

/**
 * 获取运行结果
 * @param {string} runId - 运行ID
 */
export const getRunResult = runId => {
  return useApi().get(`/workflow/api/workflow/runlogs/${runId}/result`)
}

/**
 * 检查运行结果状态
 * @param {string} runId - 运行ID
 */
export const checkRunResult = runId => {
  return useApi().get(`/workflow/api/workflow/runlogs/${runId}/check-result`)
}

/**
 * 获取最后一次运行结果
 * @param {string} jobId - 作业ID
 */
export const getLastRunResult = jobId => {
  return useApi().get(`/workflow/api/workflow/jobs/${jobId}/lastrunresult`)
}

// ============ 文件操作相关 API ============

/**
 * 读取远程主机文件或列出目录
 * POST /workflow/api/workflow/file/read
 * @param {object} request - { hosts, path, scriptType? }
 */
export const readRemoteFile = request => {
  return useApi().post('/workflow/api/workflow/file/read', request)
}

/**
 * 写入远程主机文件（覆盖或新建）
 * POST /workflow/api/workflow/file/write
 * @param {object} request - { hosts, path, content, encoding?, expectedMd5?, scriptType? }
 */
export const writeRemoteFile = request => {
  return useApi().post('/workflow/api/workflow/file/write', request)
}

/**
 * 查询异步文件操作结果（finished=false 时轮询）
 * GET /workflow/api/workflow/file/result/{runId}
 * @param {string} runId
 */
export const getRemoteFileResult = runId => {
  return useApi().get(`/workflow/api/workflow/file/result/${encodeURIComponent(runId)}`)
}

/**
 * 查询文件写入历史列表（不含内容）
 * GET /workflow/api/workflow/file/history?path=&host=&page=1&size=20
 * @param {{ path?: string, host?: string, page?: number, size?: number }} params
 */
export const fetchRemoteFileHistory = (params = {}) => {
  const query = {}
  if (params.path !== undefined && params.path !== null && String(params.path).trim() !== '') {
    query.path = String(params.path)
  }
  if (params.host !== undefined && params.host !== null && String(params.host).trim() !== '') {
    query.host = String(params.host).trim()
  }
  if (params.page !== undefined) query.page = params.page
  if (params.size !== undefined) query.size = params.size
  return useApi().get('/workflow/api/workflow/file/history', { params: query })
}

/**
 * 查询单条文件写入历史详情（含 content）
 * GET /workflow/api/workflow/file/history/{id}
 * @param {string|number} id
 */
export const fetchRemoteFileHistoryDetail = id => {
  return useApi().get(`/workflow/api/workflow/file/history/${encodeURIComponent(id)}`)
}

// ============ 命令状态定义 ============

/**
 * 命令状态定义
 * 0 = 已发布/启用
 * 1 = 待审核
 * 2 = 审核未通过
 * 3 = 已停用
 */
export const COMMAND_STATUS = {
  PUBLISHED: 0,
  PENDING: 1,
  REJECTED: 2,
  DISABLED: 3
}

export const COMMAND_STATUS_MAP = {
  0: { get text() { return t('automation.command.published') }, color: 'success', type: 'success' },
  1: { get text() { return t('automation.command.pendingReview') }, color: 'warning', type: 'warning' },
  2: { get text() { return t('automation.command.reviewRejected') }, color: 'danger', type: 'danger' },
  3: { get text() { return t('automation.list.disabled') }, color: 'info', type: 'info' }
}

/**
 * 获取命令状态显示信息
 * @param {number} status - 状态码
 */
export const getCommandStatusInfo = status => {
  return COMMAND_STATUS_MAP[status] || { get text() { return t('automation.command.unknown') }, color: 'default', type: 'info' }
}

/**
 * 命令类型列表
 */
export const COMMAND_TYPES = ['cmd', 'shell', 'python', 'playbook', 'powershell']
