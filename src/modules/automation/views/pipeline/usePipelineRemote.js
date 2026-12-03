/**
 * 流水线正式后端联调状态管理 Composable
 * 统一封装列表加载、分组/标签元数据、CRUD、组件库、预览、409 冲突确认、构建轮询与日志拉取
 */
import { message, messageRef } from '@/core/i18n/feedback'
import { onUnmounted, reactive, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useReviewCountStore } from '@/stores/useReviewCountStore.js'
import { deleteCronJob, fetchCronJobs, stopCronJob } from '@/modules/automation/api/jao'
import {
  batchMovePipelinesToGroup,
  cancelPipelineBuild,
  copyPipeline,
  createPipeline,
  createPipelineComponent,
  createPipelineGroup,
  deletePipeline,
  deletePipelineComponent,
  deletePipelineGroup,
  extractPipelineErrorMessage,
  fetchBuildDetail,
  fetchPipelineBuilds,
  fetchPipelineComponentDetail,
  fetchPipelineComponents,
  fetchPipelineDetail,
  fetchPipelineGroups,
  fetchPipelineMeta,
  fetchPipelinePlugins,
  fetchPipelineStats,
  fetchPipelineRunLogResult,
  fetchPipelineRunLogText,
  fetchPipelines,
  fetchPipelineVersionModel,
  fetchPipelineVersions,
  parsePipelineConflictError,
  previewPipelineBuild,
  restorePipelineApi,
  retryPipelineBuild,
  reviewPipelineBuildStage,
  rollbackPipelineVersion,
  startPipelineBuild,
  togglePipelineEnabled,
  togglePipelineFavorite,
  unwrapPipelineData,
  updatePipeline,
  updatePipelineComponent,
  updatePipelineGroup,
  uploadPipelineFile
} from '@/modules/automation/api/pipeline'
import {
  fromApiBuildDetail,
  fromApiBuildSummary,
  fromApiComponent,
  fromApiModel,
  fromApiPipelineDetail,
  fromApiPipelineSummary,
  mapUiStatusToApi,
  mapUiTriggerToApi,
  toApiComponentPayload,
  toApiModel
} from './pipelineApiAdapter.js'

const ACTIVE_API_BUILD_STATUSES = ['RUNNING', 'REVIEWING']
const BUILD_POLL_INTERVAL_MS = 4000

export function usePipelineRemote() {
  const reviewStore = useReviewCountStore()
  const { pipelineReviews: todoReviews } = storeToRefs(reviewStore)
  const remoteAvailable = ref(true)
  const loadingList = ref(false)
  const loadingDetail = ref(false)
  const loadingBuilds = ref(false)
  const loadingComponents = ref(false)
  const lastError = messageRef()
  const statsError = messageRef()

  const remoteMeta = ref({ groups: [], tags: [] })
  const remoteStats = ref(null)
  const remotePlugins = ref([])
  const remotePipelines = ref([])
  const remotePipelineTotal = ref(0)
  const pipelineDetails = reactive(new Map())
  const remoteComponents = ref([])
  const remoteBuildsByPipeline = ref({})
  const remoteBuildsTotalByPipeline = ref({})
  const activeBuildDetail = ref(null)

  let pollTimer = null
  let selectedBuildId = ''
  let pollGeneration = 0
  let listRequestId = 0
  let statsRequestId = 0

  function stopBuildPolling() {
    pollGeneration += 1
    if (pollTimer !== null) {
      window.clearTimeout(pollTimer)
      pollTimer = null
    }
    selectedBuildId = ''
  }

  onUnmounted(() => {
    stopBuildPolling()
    listRequestId += 1
    statsRequestId += 1
  })

  async function loadMeta() {
    try {
      const res = await fetchPipelineMeta()
      const body = unwrapPipelineData(res) || {}
      remoteMeta.value = {
        groups: Array.isArray(body.groups) ? body.groups.filter(Boolean) : [],
        tags: Array.isArray(body.tags) ? body.tags.filter(Boolean) : []
      }
      remoteAvailable.value = true
      return remoteMeta.value
    } catch (err) {
      if (!err?.response || err.response.status === 404 || err.response.status >= 500) {
        remoteAvailable.value = false
      }
      return remoteMeta.value
    }
  }

  async function loadStats() {
    const requestId = ++statsRequestId
    statsError.value = ''
    try {
      const body = unwrapPipelineData(await fetchPipelineStats()) || {}
      if (requestId !== statsRequestId) return
      remoteStats.value = {
        ...body,
        groups: Array.isArray(body.groups) ? body.groups : []
      }
    } catch (err) {
      if (requestId !== statsRequestId) return
      remoteStats.value = null
      statsError.value = extractPipelineErrorMessage(err, '') || message('pipeline.errors.stats')
    }
  }

  async function loadPipelines(params = {}) {
    const requestId = ++listRequestId
    loadingList.value = true
    lastError.value = ''
    try {
      const { records, total } = await fetchPipelines(params)
      if (requestId !== listRequestId) return null
      remotePipelines.value = records.map(fromApiPipelineSummary)
      remotePipelineTotal.value = total
      remoteAvailable.value = true
      return total
    } catch (err) {
      if (requestId !== listRequestId) return null
      remotePipelines.value = []
      remotePipelineTotal.value = 0
      lastError.value = extractPipelineErrorMessage(err, '') || message('pipeline.errors.list')
      if (!err?.response || err.response.status === 404 || err.response.status >= 500) {
        remoteAvailable.value = false
      }
      return null
    } finally {
      if (requestId === listRequestId) loadingList.value = false
    }
  }

  async function loadPipelineDetail(id, { reportListError = true } = {}) {
    if (!id) return null
    loadingDetail.value = true
    try {
      const [detailRes, versionsRes] = await Promise.all([
        fetchPipelineDetail(id),
        fetchPipelineVersions(id).catch(() => null)
      ])
      const detail = unwrapPipelineData(detailRes)
      const versionsRaw = versionsRes ? unwrapPipelineData(versionsRes) : []
      const versionsList = Array.isArray(versionsRaw)
        ? versionsRaw
        : (Array.isArray(versionsRaw?.records) ? versionsRaw.records : [])
      const hydrated = fromApiPipelineDetail(detail, versionsList)
      pipelineDetails.set(hydrated.id, hydrated)
      remoteAvailable.value = true
      return hydrated
    } catch (err) {
      if (reportListError) lastError.value = extractPipelineErrorMessage(err, '') || message('pipeline.errors.detail')
      throw err
    } finally {
      loadingDetail.value = false
    }
  }

  async function createRemotePipeline({
    name,
    description = '',
    groupName = '',
    tags = [],
    config,
    rawModel = null,
    remark = ''
  }) {
    const payload = {
      name: String(name || '').trim(),
      description: String(description || '').trim(),
      groupName: String(groupName || '').trim(),
      tags: Array.isArray(tags) ? tags : [],
      model: rawModel || toApiModel(config),
      remark: String(remark || '').trim()
    }
    const res = await createPipeline(payload)
    const created = fromApiPipelineDetail(unwrapPipelineData(res))
    pipelineDetails.set(created.id, created)
    return created
  }

  async function saveRemotePipeline(pipeline, config, remark = '') {
    const payload = {
      name: pipeline.name,
      description: pipeline.description || '',
      groupName: pipeline.groupName || '',
      tags: Array.isArray(pipeline.tags) ? pipeline.tags : [],
      model: toApiModel(config),
      remark: String(remark || '').trim()
    }
    await updatePipeline(pipeline.id, payload)
    // 保存后重新拉取详情与版本列表，确保历史版本下拉框完整保留
    const hydrated = await loadPipelineDetail(pipeline.id)
    void loadMeta()
    return hydrated
  }

  async function updateRemotePipelineMeta(pipeline, patch = {}) {
    let existingModel =
      patch.model ||
      pipelineDetails.get(pipeline.id)?.rawModel ||
      pipeline.rawModel ||
      null
    if (!existingModel && pipeline?.id) {
      const detailRes = await fetchPipelineDetail(pipeline.id)
      const detail = unwrapPipelineData(detailRes)
      existingModel = detail?.model || null
    }
    const payload = {
      name: patch.name !== undefined ? patch.name : pipeline.name,
      description: patch.description !== undefined ? patch.description : (pipeline.description || ''),
      groupName: patch.groupName !== undefined ? patch.groupName : (pipeline.groupName || ''),
      tags: patch.tags !== undefined ? patch.tags : (pipeline.tags || []),
      ...(existingModel ? { model: existingModel } : {})
    }
    const res = await updatePipeline(pipeline.id, payload)
    const updated = fromApiPipelineSummary(unwrapPipelineData(res) || { ...pipeline, ...payload })
    const cached = pipelineDetails.get(pipeline.id)
    if (cached) {
      Object.assign(cached, {
        name: updated.name,
        description: updated.description,
        groupName: updated.groupName,
        tags: updated.tags,
        updatedAt: updated.updatedAt
      })
    }
    return updated
  }

  async function deleteRemotePipeline(id, { force = false } = {}) {
    await deletePipeline(id, { force })
    pipelineDetails.delete(id)
  }

  async function loadRemoteGroups() {
    const res = await fetchPipelineGroups()
    const body = unwrapPipelineData(res)
    return Array.isArray(body) ? body : []
  }

  async function createRemoteGroup({ name, sort = 0 }) {
    const res = await createPipelineGroup({ name, sort })
    const created = unwrapPipelineData(res)
    await Promise.allSettled([loadStats(), loadMeta()])
    return created
  }

  async function updateRemoteGroup(id, payload = {}) {
    const res = await updatePipelineGroup(id, payload)
    const updated = unwrapPipelineData(res)
    pipelineDetails.clear()
    await Promise.allSettled([loadStats(), loadMeta()])
    return updated
  }

  async function deleteRemoteGroup(id) {
    await deletePipelineGroup(id)
    pipelineDetails.clear()
    await Promise.allSettled([loadStats(), loadMeta()])
  }

  async function moveRemotePipelinesToGroup({ ids, groupName = '' }) {
    const res = await batchMovePipelinesToGroup({ ids, groupName })
    const body = unwrapPipelineData(res)
    pipelineDetails.clear()
    await Promise.allSettled([loadStats(), loadMeta()])
    return body || { moved: ids.length }
  }

  async function restoreRemotePipeline(id) {
    await restorePipelineApi(id)
    pipelineDetails.delete(id)
  }

  async function toggleRemoteFavorite(pipeline) {
    const next = !pipeline.starred
    await togglePipelineFavorite(pipeline.id, next)
    pipeline.starred = next
    return next
  }

  async function copyRemotePipeline(id, name) {
    const res = await copyPipeline(id, name)
    const copied = fromApiPipelineDetail(unwrapPipelineData(res))
    pipelineDetails.set(copied.id, copied)
    return copied
  }

  async function toggleRemoteEnabled(pipeline, enabled) {
    await togglePipelineEnabled(pipeline.id, enabled)
    pipeline.enabled = Boolean(enabled)
    const cached = pipelineDetails.get(pipeline.id)
    if (cached) cached.enabled = pipeline.enabled
  }

  async function loadPlugins() {
    try {
      const res = await fetchPipelinePlugins()
      const body = unwrapPipelineData(res)
      remotePlugins.value = Array.isArray(body) ? body : []
      return remotePlugins.value
    } catch {
      return remotePlugins.value
    }
  }

  function loadTodoReviews(options) {
    return reviewStore.fetchPipelineReviews(options)
  }

  async function loadVersionConfig(pipelineId, version) {
    const res = await fetchPipelineVersionModel(pipelineId, version)
    const body = unwrapPipelineData(res)
    const model = body?.model || body || {}
    return fromApiModel(model)
  }

  async function rollbackRemoteVersion(pipelineId, version) {
    await rollbackPipelineVersion(pipelineId, version)
    return loadPipelineDetail(pipelineId)
  }

  // ==================== 组件库 ====================

  async function loadComponents(params = {}) {
    loadingComponents.value = true
    try {
      const res = await fetchPipelineComponents(params)
      const body = unwrapPipelineData(res)
      const rows = Array.isArray(body) ? body : (Array.isArray(body?.records) ? body.records : [])
      remoteComponents.value = rows.map(fromApiComponent)
      return remoteComponents.value
    } catch {
      return remoteComponents.value
    } finally {
      loadingComponents.value = false
    }
  }

  async function ensureComponentContent(plugin) {
    if (!plugin || !plugin.isRemote || plugin.contentLoaded) return plugin
    const res = await fetchPipelineComponentDetail(plugin.remoteId || plugin.id)
    const full = fromApiComponent(unwrapPipelineData(res))
    const idx = remoteComponents.value.findIndex(c => c.id === plugin.id)
    if (idx >= 0) remoteComponents.value.splice(idx, 1, full)
    return full
  }

  async function saveRemoteComponent(uiPlugin) {
    const payload = toApiComponentPayload(uiPlugin)
    const res = await createPipelineComponent(payload)
    const saved = fromApiComponent(unwrapPipelineData(res) || { ...payload, id: uiPlugin.id })
    remoteComponents.value.unshift(saved)
    return saved
  }

  async function updateRemoteComponent(plugin, patch = {}) {
    const full = await ensureComponentContent(plugin)
    const basePayload = toApiComponentPayload({
      ...full,
      name: patch.name !== undefined ? patch.name : full.name,
      description: patch.description !== undefined ? patch.description : full.description
    })
    const id = full.remoteId || full.id
    const res = await updatePipelineComponent(id, basePayload)
    const updated = fromApiComponent(unwrapPipelineData(res) || { ...basePayload, id })
    const idx = remoteComponents.value.findIndex(c => c.id === full.id || c.remoteId === id)
    if (idx >= 0) remoteComponents.value.splice(idx, 1, updated)
    return updated
  }

  async function deleteRemoteComponent(id) {
    await deletePipelineComponent(id)
    remoteComponents.value = remoteComponents.value.filter(c => c.id !== id && c.remoteId !== id)
  }

  // ==================== 构建 & 预览 & 轮询 ====================

  async function loadPipelineBuilds(pipeline, { page = 1, size = 20, status = '' } = {}) {
    if (!pipeline?.id) return []
    loadingBuilds.value = true
    try {
      const res = await fetchPipelineBuilds(pipeline.id, {
        page,
        size,
        status: mapUiStatusToApi(status)
      })
      const body = unwrapPipelineData(res) || {}
      const rows = Array.isArray(body) ? body : (Array.isArray(body.records) ? body.records : [])
      const total = Number(body.total ?? rows.length) || rows.length
      const mapped = rows.map(r => fromApiBuildSummary(r, pipeline))
      remoteBuildsByPipeline.value = {
        ...remoteBuildsByPipeline.value,
        [pipeline.id]: mapped
      }
      remoteBuildsTotalByPipeline.value = {
        ...remoteBuildsTotalByPipeline.value,
        [pipeline.id]: total
      }
      return mapped
    } catch (err) {
      lastError.value = extractPipelineErrorMessage(err, '') || message('pipeline.errors.history')
      return []
    } finally {
      loadingBuilds.value = false
    }
  }

  async function runRemotePreview(pipelineId, { params = {}, skip = [] } = {}) {
    const res = await previewPipelineBuild(pipelineId, { params, skip })
    return unwrapPipelineData(res)
  }

  async function launchRemoteBuild(
    pipeline,
    { params = {}, remark = '', skip = [] } = {},
    { trigger = 'manual', confirm = false } = {}
  ) {
    try {
      const res = await startPipelineBuild(
        pipeline.id,
        { params, remark, skip },
        { trigger: mapUiTriggerToApi(trigger), confirm }
      )
      const body = unwrapPipelineData(res)
      const build = body?.state
        ? fromApiBuildDetail(body, pipeline)
        : fromApiBuildSummary(body, pipeline)
      return { ok: true, build }
    } catch (err) {
      const conflict = parsePipelineConflictError(err)
      if (conflict) {
        return { ok: false, conflict }
      }
      throw err
    }
  }

  async function loadBuildDetail(buildId, fallbackPipeline = {}) {
    if (!buildId) return null
    const res = await fetchBuildDetail(buildId)
    return fromApiBuildDetail(unwrapPipelineData(res), fallbackPipeline)
  }

  function publishBuildDetail(detail, fallbackPipeline) {
    activeBuildDetail.value = detail
    // 同步更新列表中的对应构建摘要
    const pid = detail.pipelineId || fallbackPipeline.id
    if (pid && Array.isArray(remoteBuildsByPipeline.value[pid])) {
      const list = [...remoteBuildsByPipeline.value[pid]]
      const idx = list.findIndex(b => b.id === detail.id)
      if (idx >= 0) list.splice(idx, 1, detail)
      else list.unshift(detail)
      remoteBuildsByPipeline.value = { ...remoteBuildsByPipeline.value, [pid]: list }
    }
  }

  function startBuildPolling(buildId, fallbackPipeline = {}, { refresh = false } = {}) {
    if (!buildId || (selectedBuildId === buildId && !refresh)) return
    if (activeBuildDetail.value?.id !== buildId) activeBuildDetail.value = null
    stopBuildPolling()
    selectedBuildId = buildId
    const generation = pollGeneration

    const pollOnce = async () => {
      pollTimer = null
      try {
        const detail = await loadBuildDetail(buildId, fallbackPipeline)
        if (generation !== pollGeneration) return
        if (detail) {
          const previouslyReviewing = activeBuildDetail.value?.apiStatus === 'REVIEWING'
          publishBuildDetail(detail, fallbackPipeline)
          if (previouslyReviewing !== (detail.apiStatus === 'REVIEWING')) void loadTodoReviews()
        }
        if (detail && !ACTIVE_API_BUILD_STATUSES.includes(String(detail.apiStatus || '').toUpperCase())) return
      } catch {
        // 保留轮询，避免偶发网络波动中断状态刷新
      }
      if (generation === pollGeneration) pollTimer = window.setTimeout(pollOnce, BUILD_POLL_INTERVAL_MS)
    }

    void pollOnce()
  }

  function refreshSelectedBuild(buildId, fallbackPipeline) {
    if (selectedBuildId === buildId) startBuildPolling(buildId, fallbackPipeline, { refresh: true })
  }

  async function cancelRemoteBuild(buildId, fallbackPipeline = {}) {
    await cancelPipelineBuild(buildId)
    refreshSelectedBuild(buildId, fallbackPipeline)
    void loadTodoReviews({ refresh: true })
  }

  async function retryRemoteBuild(buildId, fallbackPipeline = {}) {
    await retryPipelineBuild(buildId)
    refreshSelectedBuild(buildId, fallbackPipeline)
    void loadTodoReviews({ refresh: true })
  }

  async function reviewRemoteStage(buildId, stageKey, { action, comment = '' }, fallbackPipeline = {}) {
    await reviewPipelineBuildStage(buildId, stageKey, { action, comment })
    refreshSelectedBuild(buildId, fallbackPipeline)
    void loadTodoReviews({ refresh: true })
  }

  // ==================== 文件上传与日志 ====================

  async function uploadRemoteFile(file) {
    const res = await uploadPipelineFile(file)
    return unwrapPipelineData(res)
  }

  async function loadTaskRunLogs(runIds = []) {
    if (!Array.isArray(runIds) || !runIds.length) return { logs: [], results: [] }
    const settled = await Promise.all(
      runIds.map(async runId => {
        const [logRes, resultRes] = await Promise.all([
          fetchPipelineRunLogText(runId).catch(() => null),
          fetchPipelineRunLogResult(runId).catch(() => null)
        ])
        const logText = logRes ? unwrapPipelineData(logRes) : ''
        const resultData = resultRes ? unwrapPipelineData(resultRes) : null
        return {
          runId,
          logText: typeof logText === 'string' ? logText : JSON.stringify(logText || ''),
          result: resultData
        }
      })
    )
    const logs = []
    settled.forEach(item => {
      if (item.logText) {
        logs.push(`--- RunLog #${item.runId} ---`)
        logs.push(...item.logText.split(/\r?\n/))
      }
    })
    return { logs, results: settled }
  }

  async function findPipelineCronJobs(pipelineId) {
    if (!pipelineId) return []
    const res = await fetchCronJobs()
    const body = unwrapPipelineData(res)
    const rows = Array.isArray(body)
      ? body
      : (Array.isArray(body?.records) ? body.records : (Array.isArray(body?.data) ? body.data : []))
    return rows.filter(
      row =>
        String(row?.jobType || '').toLowerCase() === 'pipeline' &&
        String(row?.jobId || '') === String(pipelineId)
    )
  }

  async function cleanupPipelineCronJobs(pipelineId, { mode = 'stop', knownCrons = null } = {}) {
    const result = { succeeded: 0, failed: 0, lookupFailed: false }
    const crons = knownCrons ?? await findPipelineCronJobs(pipelineId).catch(() => null)
    if (!crons) return { ...result, lookupFailed: true }
    const targets = mode === 'delete' ? crons : crons.filter(c => Number(c.triggerStatus) === 1)
    const cleanup = mode === 'delete' ? deleteCronJob : stopCronJob
    for (const cron of targets) {
      try {
        await cleanup(cron.id)
        result.succeeded += 1
      } catch {
        result.failed += 1
      }
    }
    return result
  }

  return {
    remoteAvailable,
    loadingList,
    loadingDetail,
    loadingBuilds,
    loadingComponents,
    lastError,
    statsError,
    remoteMeta,
    remoteStats,
    remotePlugins,
    todoReviews,
    remotePipelines,
    remotePipelineTotal,
    pipelineDetails,
    remoteComponents,
    remoteBuildsByPipeline,
    remoteBuildsTotalByPipeline,
    activeBuildDetail,
    loadMeta,
    loadStats,
    loadPlugins,
    loadTodoReviews,
    loadVersionConfig,
    loadPipelines,
    loadPipelineDetail,
    createRemotePipeline,
    saveRemotePipeline,
    updateRemotePipelineMeta,
    deleteRemotePipeline,
    loadRemoteGroups,
    createRemoteGroup,
    updateRemoteGroup,
    deleteRemoteGroup,
    moveRemotePipelinesToGroup,
    restoreRemotePipeline,
    toggleRemoteFavorite,
    copyRemotePipeline,
    toggleRemoteEnabled,
    rollbackRemoteVersion,
    loadComponents,
    ensureComponentContent,
    saveRemoteComponent,
    updateRemoteComponent,
    deleteRemoteComponent,
    loadPipelineBuilds,
    runRemotePreview,
    launchRemoteBuild,
    loadBuildDetail,
    startBuildPolling,
    stopBuildPolling,
    cancelRemoteBuild,
    retryRemoteBuild,
    reviewRemoteStage,
    uploadRemoteFile,
    loadTaskRunLogs,
    findPipelineCronJobs,
    cleanupPipelineCronJobs
  }
}
