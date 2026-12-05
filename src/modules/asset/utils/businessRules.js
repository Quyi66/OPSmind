import { authService } from '@/core/auth'
import { t } from '@/core/i18n'

// 同标签规则：仅允许中英文、数字、下划线和普通空格，最长 125 个字符
export const BUSINESS_NAME_MAX_LENGTH = 125
export const BUSINESS_NAME_PATTERN = /^[A-Za-z0-9_\u4e00-\u9fff ]+(?![\s\S])/

// 服务名规则：仅允许字母、数字、空格和 @ . _ : $ -
export const RESTART_SERVICE_PATTERN = /^[A-Za-z0-9 @._:$-]+(?![\s\S])/

// HTTP 状态码：逗号分隔的三位状态码，如 200,204
export const EXPECT_STATUS_PATTERN = /^\s*\d{3}(\s*,\s*\d{3})*\s*$/

export const COMMAND_MAX_LENGTH = 4000
export const MAX_ASSIGN_ASSETS = 2000

export function isBusinessAdmin() {
  return (
    authService.hasRole('ROLE_ADMIN') ||
    authService.hasRole('admin') ||
    authService.hasRole('ROLE_SUPER_ADMIN')
  )
}

export function canWriteBusiness() {
  if (isBusinessAdmin()) return true
  if (authService.hasRole('ROLE_PRIVUSER') || authService.hasRole('ROLE_FREE')) return true
  const user = authService.getCurrentUser?.()
  // 当用户角色列表尚未填充时，不提前隐藏入口（后端仍会做严格鉴权）
  return !Array.isArray(user?.roles) || user.roles.length === 0
}

export function extractBusinessErrorMessage(error, fallback = '') {
  const data = error?.response?.data
  if (typeof data === 'string' && data.trim()) return data.trim()
  if (data && typeof data === 'object') {
    const msg = data.message || data.detail || data.error || data.title
    if (typeof msg === 'string' && msg.trim()) return msg.trim()
  }
  if (typeof error?.message === 'string' && error.message.trim()) {
    return error.message.trim()
  }
  return fallback || t('asset.businessOperationFailed')
}

export function createBusinessNameRules() {
  return [
    {
      required: true,
      whitespace: true,
      message: t('asset.businessNameRequired'),
      trigger: ['blur', 'change']
    },
    {
      max: BUSINESS_NAME_MAX_LENGTH,
      message: t('asset.businessNameMaxLength', { max: BUSINESS_NAME_MAX_LENGTH }),
      trigger: ['blur', 'change']
    },
    {
      pattern: BUSINESS_NAME_PATTERN,
      message: t('asset.businessNameFormat'),
      trigger: ['blur', 'change']
    }
  ]
}

export function isValidExpectStatus(value) {
  const text = String(value ?? '').trim()
  if (!text) return true
  return EXPECT_STATUS_PATTERN.test(text)
}

export function isValidRestartServiceName(value) {
  const text = String(value ?? '').trim()
  if (!text) return false
  return RESTART_SERVICE_PATTERN.test(text)
}

export function normalizeOptionalInt(value) {
  if (value === '' || value === null || value === undefined) return null
  const num = Number(value)
  return Number.isInteger(num) ? num : null
}

export function buildBusinessSavePayload(form, originalName = '') {
  const business = String(form.business ?? '').trim()
  let probe = null
  if (form.probeEnabled) {
    const probeType = ['http', 'tcp', 'host'].includes(form.probeType) ? form.probeType : 'http'
    probe = {
      type: probeType,
      port: probeType === 'host' ? null : normalizeOptionalInt(form.probePort),
      path: probeType === 'http' ? (String(form.probePath ?? '').trim() || null) : null,
      expectStatus: probeType === 'http' ? (String(form.probeExpectStatus ?? '').trim() || null) : null,
      timeout: normalizeOptionalInt(form.probeTimeout),
      retries: normalizeOptionalInt(form.probeRetries),
      interval: normalizeOptionalInt(form.probeInterval)
    }
  }

  const restartType = ['none', 'reboot', 'service', 'command'].includes(form.restartType)
    ? form.restartType
    : 'none'
  const restart =
    restartType === 'none'
      ? {
          type: 'none',
          service: null,
          command: null,
          rebootTimeout: null,
          batchSize: null
        }
      : {
          type: restartType,
          service: restartType === 'service' ? String(form.restartService ?? '').trim() : null,
          command: restartType === 'command' ? String(form.restartCommand ?? '') : null,
          rebootTimeout: restartType === 'reboot' ? normalizeOptionalInt(form.rebootTimeout) : null,
          batchSize: normalizeOptionalInt(form.batchSize)
        }

  const payload = {
    business,
    probe,
    restart
  }
  if (originalName) {
    payload.originalName = originalName
  }
  return payload
}

export function formatProbeSummary(probe) {
  if (!probe || !probe.type) return t('asset.businessNoProbe')
  const type = String(probe.type).toLowerCase()
  const parts = []
  if (type === 'http') {
    const path = String(probe.path || '').trim()
    const isFullUrl = /^https?:\/\//i.test(path)
    if (isFullUrl) {
      parts.push(`HTTP ${path}`)
    } else {
      const portText = probe.port ? `:${probe.port}` : ` (${t('asset.businessAssetPort')})`
      parts.push(`HTTP${portText}${path || '/'}`)
    }
    if (probe.expectStatus) {
      parts.push(`${t('asset.businessStatusCode')} ${probe.expectStatus}`)
    }
  } else if (type === 'tcp') {
    const portText = probe.port ? `:${probe.port}` : ` (${t('asset.businessAssetPort')})`
    parts.push(`TCP${portText}`)
  } else if (type === 'host') {
    parts.push(t('asset.businessProbeHostShort'))
  } else {
    parts.push(type.toUpperCase())
  }
  const timeout = probe.timeout ?? 10
  const retries = probe.retries ?? 2
  const interval = probe.interval ?? 10
  parts.push(t('asset.businessProbeTimingSummary', { timeout, retries, interval }))
  return parts.join(' · ')
}

export function formatRestartSummary(restart) {
  const type = String(restart?.type || 'none').toLowerCase()
  if (type === 'none') return t('asset.businessNoRestart')
  const batchSize = restart?.batchSize ?? 1
  const batchText = t('asset.businessBatchSizeSummary', { count: batchSize })
  if (type === 'reboot') {
    const timeout = restart?.rebootTimeout ?? 600
    return `${t('asset.businessRestartReboot')} (${t('asset.businessRebootTimeoutSummary', { seconds: timeout })}) · ${batchText}`
  }
  if (type === 'service') {
    return `${t('asset.businessRestartService')}: ${restart?.service || '-'} · ${batchText}`
  }
  if (type === 'command') {
    const firstLine = String(restart?.command || '')
      .split(/\r?\n/)
      .map(line => line.trim())
      .find(Boolean) || ''
    const snippet = firstLine.length > 36 ? `${firstLine.slice(0, 36)}...` : firstLine
    return `${t('asset.businessRestartCommand')}${snippet ? `: ${snippet}` : ''} · ${batchText}`
  }
  return type
}
