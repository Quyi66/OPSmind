import { reactive } from 'vue'
import { t } from '@/core/i18n'
import { useApi } from '@/core/api'
import { getAcmCiTypesAuto, queryAcmInstances } from '@/modules/automation/api/jao'
import { normalizeAcmDeviceSelection } from '@/modules/automation/components/job/schedule/components/acmDeviceSelector.utils.js'
import { PLACEHOLDER_JOB_ENVIRONMENTS } from './pipelineModel.js'

const IPV4_RE = /^\d{1,3}(\.\d{1,3}){3}$/
const ENVIRONMENT_LABELS = new Map([
  ['未指定主机', 'pipelineRun.hosts.unspecified'],
  ['生产主机组', 'pipelineRun.hosts.production'],
  ['默认主机组', 'pipelineRun.hosts.defaultGroup'],
  ['无编译环境', 'pipelineRun.hosts.agentless']
])

/**
 * 全局响应式主机 ID -> 展示信息缓存
 * key: CMDB 资产 ID
 * value: { ip: string, hostname?: string, assetType?: string, missing?: boolean }
 */
export const hostLabelMap = reactive({})

const inFlightPromises = new Map()
let batchWarmupPromise = null
let batchWarmupDone = false

function extractIpFromAttrPayload(payload) {
  if (!payload) return null
  const body = payload?.data?.data ?? payload?.data ?? payload
  if (Array.isArray(body)) {
    const ipAttr = body.find(item => {
      const code = String(item?.code || item?.attrCode || item?.name || '').toLowerCase()
      return code === 'ip' || code === 'ip_address' || code === 'ipaddress'
    })
    const hostAttr = body.find(item => {
      const code = String(item?.code || item?.attrCode || item?.name || '').toLowerCase()
      return code === 'hostname' || code === 'host_name'
    })
    const ip = String(ipAttr?.value ?? ipAttr?.val ?? '').trim()
    const hostname = String(hostAttr?.value ?? hostAttr?.val ?? '').trim()
    return ip || hostname ? { ip: ip || hostname, hostname } : null
  }
  if (body && typeof body === 'object') {
    const ip = String(body.IP || body.ip || body.ipAddress || body.ip_address || '').trim()
    const hostname = String(body.hostname || body.hostName || body.host_name || '').trim()
    const assetType = String(body.assetType || body.ciType || body.citCode || '').trim()
    if (ip || hostname) {
      return { ip: ip || hostname, hostname, assetType }
    }
  }
  return null
}

function isResolvableHostId(raw) {
  const id = String(raw || '').trim()
  if (!id) return false
  if (id.startsWith('${')) return false
  if (PLACEHOLDER_JOB_ENVIRONMENTS.has(id)) return false
  if (IPV4_RE.test(id)) return false
  if (id.startsWith('@@') || id.startsWith('#') || id.startsWith('/')) return false
  return true
}

export function registerHostEntries(entries = []) {
  if (!Array.isArray(entries)) return
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue
    const key = String(entry.key || entry.id || entry.ci_id || entry.hostId || '').trim()
    const value = String(entry.value || entry.IP || entry.ip || entry.hostname || '').trim()
    const assetType = String(entry.assetType || entry.ciType || '').trim()
    if (key && value && value !== key) {
      hostLabelMap[key] = {
        ip: value,
        hostname: String(entry.hostname || '').trim(),
        assetType
      }
    }
  }
}

function getUnavailableHostLabel(host, localized) {
  return localized ? t('pipelineRun.hosts.unavailable', { host }) : `${host} (已失效)`
}

export function getHostDisplayLabel(entry, { localized = true } = {}) {
  if (!entry) return ''
  if (typeof entry === 'object') {
    const key = String(entry.key || entry.id || entry.hostId || '').trim()
    const val = String(entry.value || entry.IP || entry.ip || '').trim()
    if (val && val !== key) return val
    if (key) {
      const cached = hostLabelMap[key]
      if (cached?.ip) return cached.ip
      if (cached?.missing) return getUnavailableHostLabel(key, localized)
      return key
    }
    return val
  }
  const str = String(entry).trim()
  if (!str || str.startsWith('${')) return str
  const cached = hostLabelMap[str]
  if (cached?.ip) return cached.ip
  if (cached?.missing) return getUnavailableHostLabel(str, localized)
  return str
}

export function getHostAssetType(entry) {
  if (!entry) return ''
  if (typeof entry === 'object' && entry.assetType) return String(entry.assetType)
  const key = typeof entry === 'object' ? String(entry.key || entry.id || '') : String(entry)
  return hostLabelMap[key]?.assetType || ''
}

export function getHostEnvironmentLabel(environment) {
  const key = ENVIRONMENT_LABELS.get(environment)
  return key ? t(key) : environment
}

export function formatJobHostsSummary(job, { localized = true } = {}) {
  const unspecified = localized ? t('pipelineRun.hosts.unspecified') : '未指定主机'
  if (!job) return unspecified
  const hasExplicitHosts = Array.isArray(job.hosts)
  const hosts = hasExplicitHosts ? job.hosts : []
  const environment = String(job.environment || '').trim()
  if (!hosts.length) {
    if (hasExplicitHosts) {
      return PLACEHOLDER_JOB_ENVIRONMENTS.has(environment)
        ? (localized ? getHostEnvironmentLabel(environment) : environment) || unspecified
        : unspecified
    }
    if (!environment || PLACEHOLDER_JOB_ENVIRONMENTS.has(environment)) {
      return (localized ? getHostEnvironmentLabel(environment) : environment) || unspecified
    }
  }
  const entries = hasExplicitHosts
    ? hosts
    : environment.split(/[,，]/).map(value => value.trim()).filter(Boolean)
  const labels = entries.map(entry => getHostDisplayLabel(entry, { localized })).filter(Boolean)
  if (!labels.length) return unspecified
  if (labels.length <= 2) return labels.join(', ')
  const joined = labels.slice(0, 2).join(', ')
  return localized
    ? t('pipelineRun.hosts.summary', { hosts: joined, count: labels.length })
    : `${joined} 等 ${labels.length} 台`
}

export function collectHostIdsFromConfig(config) {
  const ids = new Set()
  const stages = Array.isArray(config?.stages) ? config.stages : []
  for (const stage of stages) {
    const jobs = Array.isArray(stage?.jobs) ? stage.jobs : []
    for (const job of jobs) {
      const hosts = Array.isArray(job?.hosts) ? job.hosts : []
      for (const h of hosts) {
        if (typeof h === 'object' && h) {
          registerHostEntries([h])
          const key = String(h.key || h.id || h.hostId || '').trim()
          const val = String(h.value || h.IP || h.ip || '').trim()
          if (isResolvableHostId(key) && (!val || val === key)) {
            ids.add(key)
          }
        } else if (isResolvableHostId(h)) {
          ids.add(String(h).trim())
        }
      }
    }
  }
  const variables = Array.isArray(config?.variables) ? config.variables : []
  for (const variable of variables) {
    if (String(variable?.type || '').toLowerCase() !== 'hosts') continue
    const raw = variable.defaultValue ?? variable.value ?? ''
    const hosts = normalizeAcmDeviceSelection(
      typeof raw === 'string' ? raw.replaceAll('，', ',') : raw
    )
    for (const host of hosts) {
      const key = String(host.key).trim()
      const value = String(host.value).trim()
      if (isResolvableHostId(key) && (!value || value === key)) ids.add(key)
    }
  }
  return Array.from(ids)
}

async function warmupFromAcmList() {
  if (batchWarmupDone) return
  if (batchWarmupPromise) return batchWarmupPromise
  batchWarmupPromise = (async () => {
    try {
      const typesRes = await getAcmCiTypesAuto()
      const rawTypes = typesRes?.data?.data ?? typesRes?.data ?? typesRes
      const ciTypes = Array.isArray(rawTypes)
        ? rawTypes.map(item => (typeof item === 'string' ? item : item?.code)).filter(Boolean)
        : rawTypes && typeof rawTypes === 'object'
          ? Object.keys(rawTypes).filter(Boolean)
          : ['linux']
      const targetTypes = ciTypes.length ? ciTypes.slice(0, 4) : ['linux']
      await Promise.allSettled(
        targetTypes.map(async ciType => {
          const res = await queryAcmInstances({ ciType, page: 1, pageSize: 500 })
          const records = res?.data?.records || []
          for (const item of records) {
            const id = String(item?.id || item?.ci_id || '').trim()
            const ip = String(item?.IP || item?.ip || item?.hostname || '').trim()
            if (id && ip) {
              hostLabelMap[id] = {
                ip,
                hostname: String(item?.hostname || '').trim(),
                assetType: ciType
              }
            }
          }
        })
      )
    } catch {
      /* 批量预热失败时继续走按 ID 兜底查询 */
    } finally {
      batchWarmupDone = true
      batchWarmupPromise = null
    }
  })()
  return batchWarmupPromise
}

async function fetchSingleHostAttr(id) {
  try {
    const res = await useApi().get(`/cmdb/api/cmdb/ci/attr/${encodeURIComponent(id)}`)
    const info = extractIpFromAttrPayload(res)
    if (info?.ip) {
      hostLabelMap[id] = info
    } else {
      hostLabelMap[id] = { ip: '', missing: true }
    }
  } catch {
    // 网络或权限异常时不标记为永久缺失，允许后续重试
  }
}

export async function resolveHostIds(ids = []) {
  const normalizedIds = Array.from(new Set(ids.map(s => String(s || '').trim())))
    .filter(id => isResolvableHostId(id) && !hostLabelMap[id])
  if (!normalizedIds.length) return

  const waitingPromises = []
  const pending = []
  for (const id of normalizedIds) {
    const existing = inFlightPromises.get(id)
    if (existing) {
      waitingPromises.push(existing)
    } else {
      pending.push(id)
    }
  }

  let currentBatchPromise = null
  if (pending.length) {
    currentBatchPromise = (async () => {
      try {
        await warmupFromAcmList()
        const stillMissing = pending.filter(id => !hostLabelMap[id])
        if (!stillMissing.length) return

        const CONCURRENCY = 6
        let cursor = 0
        const workers = Array.from({ length: Math.min(CONCURRENCY, stillMissing.length) }, async () => {
          while (cursor < stillMissing.length) {
            const id = stillMissing[cursor]
            cursor += 1
            await fetchSingleHostAttr(id)
          }
        })
        await Promise.allSettled(workers)
      } finally {
        pending.forEach(id => {
          if (inFlightPromises.get(id) === currentBatchPromise) {
            inFlightPromises.delete(id)
          }
        })
      }
    })()

    pending.forEach(id => inFlightPromises.set(id, currentBatchPromise))
  }

  const allPromises = currentBatchPromise
    ? [...waitingPromises, currentBatchPromise]
    : waitingPromises
  if (allPromises.length) {
    await Promise.allSettled(allPromises)
  }
}

export function resolveConfigHosts(config) {
  const ids = collectHostIdsFromConfig(config)
  if (!ids.length) return Promise.resolve()
  return resolveHostIds(ids)
}

export function __resetHostLabelCacheForTest() {
  Object.keys(hostLabelMap).forEach(k => delete hostLabelMap[k])
  inFlightPromises.clear()
  batchWarmupPromise = null
  batchWarmupDone = false
}
