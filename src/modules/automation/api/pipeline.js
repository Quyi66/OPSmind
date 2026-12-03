import { t } from '@/core/i18n'
/**
 * 流水线正式接口封装
 * 对应接口文档：docs/流水线-前端接口文档.md
 * 基础前缀：/sjxy-console/workflow/api/workflow/pipeline（useApi() 自动附加 /sjxy-console）
 */
import { useApi } from '@/core/api'

const PIPELINE_BASE = '/workflow/api/workflow/pipeline'
const WORKFLOW_BASE = '/workflow/api/workflow'

/**
 * 统一解包后端返回体
 */
export function unwrapPipelineData(response) {
  const body = response?.data
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    if ('data' in body && body.data !== undefined && body.total === undefined) {
      return body.data
    }
  }
  return body !== undefined ? body : response
}

/**
 * 提取后端错误提示，保留服务器原文
 */
export function extractPipelineErrorMessage(error, fallback = t('pipeline.errors.operationFailed')) {
  const data = error?.response?.data
  if (typeof data === 'string' && data.trim()) return data.trim()
  if (data && typeof data === 'object') {
    const msg = data.detail || data.message || data.title || data.error
    if (typeof msg === 'string' && msg.trim()) return msg.trim()
  }
  if (typeof error?.message === 'string' && error.message.trim()) {
    return error.message.trim()
  }
  return fallback
}

/**
 * 解析启动构建时的 409 冲突响应
 * @returns {{ needConfirm: boolean, message: string, conflicts: Array } | null}
 */
export function parsePipelineConflictError(error) {
  const status = error?.response?.status
  const data = error?.response?.data
  if (status !== 409) return null
  if (data && typeof data === 'object' && (data.needConfirm || Array.isArray(data.conflicts))) {
    return {
      needConfirm: true,
      message: data.message || data.detail || t('pipeline.errors.buildConflict'),
      conflicts: Array.isArray(data.conflicts) ? data.conflicts : []
    }
  }
  return {
    needConfirm: true,
    message: extractPipelineErrorMessage(error, t('pipeline.errors.buildConflict')),
    conflicts: []
  }
}

function cleanQueryParams(params = {}) {
  const cleaned = {}
  Object.keys(params).forEach(key => {
    const val = params[key]
    if (val !== undefined && val !== null && val !== '') {
      cleaned[key] = val
    }
  })
  return cleaned
}

// ==================== 3.1 流水线定义 ====================

/** 获取插件清单 */
export function fetchPipelinePlugins() {
  return useApi().get(`${PIPELINE_BASE}/plugins`)
}

/** 获取列表筛选项 { groups: [], tags: [] } */
export function fetchPipelineMeta() {
  return useApi().get(`${PIPELINE_BASE}/pipelines/meta`)
}

/** 获取当前用户可见的流水线侧栏统计 */
export function fetchPipelineStats() {
  return useApi().get(`${PIPELINE_BASE}/pipelines/stats`)
}

/** 批量移入/移出分组 { ids: [], groupName } -> { moved } */
export function batchMovePipelinesToGroup({ ids, groupName = '' }) {
  return useApi().put(`${PIPELINE_BASE}/pipelines/group`, {
    ids: Array.isArray(ids) ? ids : [],
    groupName: groupName || ''
  })
}

/** 获取分组列表（含空分组） */
export function fetchPipelineGroups() {
  return useApi().get(`${PIPELINE_BASE}/groups`)
}

/** 新建分组 { name, sort } */
export function createPipelineGroup({ name, sort = 0 }) {
  return useApi().post(`${PIPELINE_BASE}/groups`, {
    name: String(name || '').trim(),
    ...(sort !== undefined && sort !== null && sort !== '' ? { sort: Number(sort) } : {})
  })
}

/** 修改分组名称 / 排序 { name, sort } */
export function updatePipelineGroup(id, payload = {}) {
  const body = {}
  if (payload.name !== undefined) body.name = String(payload.name || '').trim()
  if (payload.sort !== undefined && payload.sort !== null && payload.sort !== '') {
    body.sort = Number(payload.sort)
  }
  return useApi().put(`${PIPELINE_BASE}/groups/${encodeURIComponent(id)}`, body)
}

/** 删除分组（组内流水线变为未分组） */
export function deletePipelineGroup(id) {
  return useApi().delete(`${PIPELINE_BASE}/groups/${encodeURIComponent(id)}`)
}

/**
 * 获取流水线列表分页。status 可使用逗号连接多个最近构建状态，NONE 表示从未构建。
 * @param {{ keyword?: string, group?: string, tag?: string, status?: string, favorite?: boolean, trash?: boolean, page?: number, size?: number }} params
 */
export async function fetchPipelines(params = {}) {
  const response = await useApi().get(`${PIPELINE_BASE}/pipelines`, {
    params: cleanQueryParams(params)
  })
  const { records, total } = unwrapPipelineData(response) || {}
  if (!Array.isArray(records) || !Number.isInteger(total) || total < 0) {
    throw new Error(t('pipeline.errors.listFormat'))
  }
  return { records, total }
}

/** 供流水线选择器读取全部可选记录 */
export async function fetchAllPipelines() {
  const size = 200
  const pipelines = new Map()
  let page = 1
  let total = 0
  do {
    const result = await fetchPipelines({ page, size })
    if (!result.records.length) break
    for (const pipeline of result.records) pipelines.set(pipeline.id, pipeline)
    total = result.total
    page += 1
  } while ((page - 1) * size < total)
  return Array.from(pipelines.values())
}

/** 获取流水线详情（含 model、favorited） */
export function fetchPipelineDetail(id) {
  return useApi().get(`${PIPELINE_BASE}/pipelines/${encodeURIComponent(id)}`)
}

/**
 * 新建流水线
 * @param {{ name: string, description?: string, groupName?: string, tags?: string[], model: object, remark?: string }} payload
 */
export function createPipeline(payload) {
  return useApi().post(`${PIPELINE_BASE}/pipelines`, payload)
}

/**
 * 修改流水线（编排有变化时后端自动 version+1）
 * @param {string} id
 * @param {{ name?: string, description?: string, groupName?: string, tags?: string[], model?: object, remark?: string }} payload
 */
export function updatePipeline(id, payload) {
  return useApi().put(`${PIPELINE_BASE}/pipelines/${encodeURIComponent(id)}`, payload)
}

/**
 * 删除流水线（默认进回收站；force=true 永久删除）
 * @param {string} id
 * @param {{ force?: boolean }} options
 */
export function deletePipeline(id, { force = false } = {}) {
  return useApi().delete(`${PIPELINE_BASE}/pipelines/${encodeURIComponent(id)}`, {
    params: { force: Boolean(force) }
  })
}

/** 从回收站恢复流水线 */
export function restorePipelineApi(id) {
  return useApi().post(`${PIPELINE_BASE}/pipelines/${encodeURIComponent(id)}/restore`)
}

/** 收藏 / 取消收藏（按当前用户） */
export function togglePipelineFavorite(id, favorited) {
  return useApi().put(`${PIPELINE_BASE}/pipelines/${encodeURIComponent(id)}/favorite`, null, {
    params: { favorited: Boolean(favorited) }
  })
}

/** 复制流水线 */
export function copyPipeline(id, name) {
  const body = name ? { name } : {}
  return useApi().post(`${PIPELINE_BASE}/pipelines/${encodeURIComponent(id)}/copy`, body)
}

/** 启用 / 停用流水线 */
export function togglePipelineEnabled(id, enabled) {
  return useApi().put(`${PIPELINE_BASE}/pipelines/${encodeURIComponent(id)}/enabled`, null, {
    params: { enabled: Boolean(enabled) }
  })
}

/** 获取流水线版本列表 */
export function fetchPipelineVersions(id) {
  return useApi().get(`${PIPELINE_BASE}/pipelines/${encodeURIComponent(id)}/versions`)
}

/** 获取指定版本编排 model */
export function fetchPipelineVersionModel(id, version) {
  return useApi().get(
    `${PIPELINE_BASE}/pipelines/${encodeURIComponent(id)}/versions/${encodeURIComponent(version)}`
  )
}

/** 回滚到指定版本（后端另存为新版本） */
export function rollbackPipelineVersion(id, version) {
  return useApi().post(
    `${PIPELINE_BASE}/pipelines/${encodeURIComponent(id)}/versions/${encodeURIComponent(version)}/rollback`
  )
}

// ==================== 3.2 流水线构建 ====================

/**
 * 执行预览（不启动，返回各节点 action=RUN|SKIP|CONDITIONAL）
 * @param {string} id
 * @param {{ params?: Record<string, any>, skip?: string[] }} payload
 */
export function previewPipelineBuild(id, { params = {}, skip = [] } = {}) {
  return useApi().post(`${PIPELINE_BASE}/pipelines/${encodeURIComponent(id)}/preview`, {
    params,
    skip
  })
}

/**
 * 启动构建（冲突时返回 409，用户确认后传 confirm=true 重新提交）
 * @param {string} id
 * @param {{ params?: Record<string, any>, remark?: string, skip?: string[] }} payload
 * @param {{ trigger?: string, confirm?: boolean }} options
 */
export function startPipelineBuild(
  id,
  { params = {}, remark = '', skip = [] } = {},
  { trigger = 'MANUAL', confirm = false } = {}
) {
  return useApi().post(
    `${PIPELINE_BASE}/pipelines/${encodeURIComponent(id)}/builds`,
    { params, remark, skip },
    { params: { trigger, confirm: Boolean(confirm) } }
  )
}

/**
 * 获取构建历史
 * @param {string} id
 * @param {{ page?: number, size?: number, status?: string }} query
 */
export function fetchPipelineBuilds(id, { page = 1, size = 20, status = '' } = {}) {
  return useApi().get(`${PIPELINE_BASE}/pipelines/${encodeURIComponent(id)}/builds`, {
    params: cleanQueryParams({ page, size, status })
  })
}

/** 获取构建详情（含 model 与 state 状态树，在途时 3~5 秒轮询） */
export function fetchBuildDetail(buildId) {
  return useApi().get(`${PIPELINE_BASE}/builds/${encodeURIComponent(buildId)}`)
}

/** 取消构建 */
export function cancelPipelineBuild(buildId) {
  return useApi().post(`${PIPELINE_BASE}/builds/${encodeURIComponent(buildId)}/cancel`)
}

/** 失败步骤重试（从失败处继续） */
export function retryPipelineBuild(buildId) {
  return useApi().post(`${PIPELINE_BASE}/builds/${encodeURIComponent(buildId)}/retry`)
}

/**
 * 阶段审核
 * @param {string} buildId
 * @param {string} stageKey
 * @param {{ action: 'APPROVE' | 'REJECT', comment?: string }} payload
 */
export function reviewPipelineBuildStage(buildId, stageKey, { action, comment = '' }) {
  return useApi().post(
    `${PIPELINE_BASE}/builds/${encodeURIComponent(buildId)}/stages/${encodeURIComponent(stageKey)}/review`,
    { action, comment }
  )
}

/** 获取我的待审核列表 */
export function fetchTodoPipelineReviews() {
  return useApi().get(`${PIPELINE_BASE}/reviews/todo`)
}

// ==================== 3.3 组件库 ====================

/**
 * 获取组件列表（不含 content）
 * @param {{ type?: 'stage' | 'job' | 'task', keyword?: string }} params
 */
export function fetchPipelineComponents(params = {}) {
  return useApi().get(`${PIPELINE_BASE}/components`, {
    params: cleanQueryParams(params)
  })
}

/** 获取组件详情（含 content） */
export function fetchPipelineComponentDetail(id) {
  return useApi().get(`${PIPELINE_BASE}/components/${encodeURIComponent(id)}`)
}

/**
 * 保存为组件（名称租户内唯一）
 * @param {{ name: string, type: 'stage' | 'job' | 'task', content: object, description?: string }} payload
 */
export function createPipelineComponent(payload) {
  return useApi().post(`${PIPELINE_BASE}/components`, payload)
}

/** 修改组件名称 / 描述 / content */
export function updatePipelineComponent(id, payload) {
  return useApi().put(`${PIPELINE_BASE}/components/${encodeURIComponent(id)}`, payload)
}

/** 删除组件（不影响已插入编排的流水线） */
export function deletePipelineComponent(id) {
  return useApi().delete(`${PIPELINE_BASE}/components/${encodeURIComponent(id)}`)
}

// ==================== 3.4 文件 / 引用 / 权限 ====================

/**
 * 上传文件（multipart，字段名 file）
 * 返回 { id, name, size, createdBy, createdAt }
 */
export function uploadPipelineFile(file) {
  const formData = new FormData()
  formData.append('file', file)
  return useApi().post(`${PIPELINE_BASE}/files`, formData)
}

/**
 * 查询作业 / 仓库脚本被哪些流水线引用
 * @param {{ jobId?: string, location?: string }} params
 */
export function fetchPipelineReferences(params = {}) {
  return useApi().get(`${PIPELINE_BASE}/references`, {
    params: cleanQueryParams(params)
  })
}

/**
 * 获取业务组权限分配表
 * @param {'PIPELINE' | 'SCRIPT'} module
 */
export function fetchPipelinePermissionTable(module) {
  return useApi().get(`${PIPELINE_BASE}/permission/table`, {
    params: { module }
  })
}

/**
 * 保存业务组权限分配（复用 console 接口）
 * @param {'PIPELINE' | 'SCRIPT'} module
 * @param {object} payload
 */
export function savePipelinePermissionTable(module, payload) {
  return useApi().post(`/api/team/permission/table/permission/${encodeURIComponent(module)}`, payload)
}

/**
 * 获取单条流水线操作留痕（含回收站中的）
 * @param {string} id
 * @param {{ page?: number, size?: number }} params
 */
export function fetchPipelineLogs(id, params = {}) {
  return useApi().get(`${PIPELINE_BASE}/pipelines/${encodeURIComponent(id)}/logs`, {
    params: cleanQueryParams(params)
  })
}

/**
 * 获取全部流水线操作留痕
 * @param {{ pipelineId?: string, action?: string, operator?: string, keyword?: string, page?: number, size?: number }} params
 */
export function fetchAllPipelineLogs(params = {}) {
  return useApi().get(`${PIPELINE_BASE}/logs`, {
    params: cleanQueryParams(params)
  })
}

// ==================== 4. 复用的现有 Workflow 接口 ====================

/** 获取 Task 关联作业的主机执行结果 */
export function fetchPipelineRunLogResult(runId) {
  return useApi().get(`${WORKFLOW_BASE}/runlogs/${encodeURIComponent(runId)}/result`)
}

/** 获取 Task 关联作业的纯文本日志 */
export function fetchPipelineRunLogText(runId) {
  return useApi().get(`${WORKFLOW_BASE}/runlogs/${encodeURIComponent(runId)}/log-text`, {
    responseType: 'text'
  })
}
