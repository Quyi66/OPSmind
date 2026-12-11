/**
 * 格式化工具函数 Composable
 */

import { formatDateTime as formatDateTimeGlobal } from '@/utils/date'

// 格式化日期
export function formatDate(dateStr) {
  if (!dateStr) return '-'
  return formatDateTimeGlobal(dateStr, 'YYYY-MM-DD')
}

// 格式化日期时间
export function formatDateTime(timestamp) {
  return formatDateTimeGlobal(timestamp)
}

// 获取已安装软件包数量
export function getInstalledPkgsCount(pkgsStr) {
  if (!pkgsStr) return 0
  try {
    const pkgs = JSON.parse(pkgsStr)
    return Array.isArray(pkgs) ? pkgs.length : 0
  } catch {
    return 0
  }
}

// 格式化软件包列表
export function formatPackages(pkgsStr) {
  if (!pkgsStr) return ''
  const pkgs = pkgsStr.split(',')
  if (pkgs.length > 3) {
    return `${pkgs.slice(0, 3).join(', ')}...`
  }
  return pkgs.join(', ')
}

// 获取CVE/CNNVD列表
export function getCVEList(vulsStr) {
  if (!vulsStr) return []
  if (Array.isArray(vulsStr)) {
    return vulsStr.map(v => String(v).trim()).filter(Boolean)
  }
  return String(vulsStr)
    .split(',')
    .map(v => v.trim())
    .filter(Boolean)
}

function normalizeCveLinkTarget(source) {
  const value = String(source || '')
    .trim()
    .toLowerCase()
  if (!value) return 'redhat'
  if (value.includes('suse') || value.includes('sles') || value.includes('opensuse')) return 'suse'
  if (value.includes('oracle')) return 'oracle'
  if (value.includes('ubuntu')) return 'ubuntu'
  if (value.includes('kylin')) return 'kylin'
  if (value.includes('redhat') || value.includes('rhel')) return 'redhat'
  return 'redhat'
}

export function normalizeCveSourceKey(source) {
  const raw = String(source || '').trim()
  if (!raw) return ''

  const lower = raw.toLowerCase()
  if (lower.includes('redhat') || lower.includes('red hat') || lower.includes('rhel')) {
    return 'redhat'
  }
  if (lower.includes('kylin')) return 'kylin'
  if (lower.includes('suse') || lower.includes('sles') || lower.includes('opensuse')) return 'suse'
  if (lower.includes('ubuntu')) return 'ubuntu'
  if (lower.includes('oracle')) return 'oracle'
  if (lower === 'nvd') return 'nvd'

  return lower
}

export function getCveSourceLabel(source) {
  const key = normalizeCveSourceKey(source)
  const labelMap = {
    redhat: 'Red Hat',
    kylin: '麒麟',
    suse: 'SUSE',
    ubuntu: 'Ubuntu',
    oracle: 'Oracle',
    nvd: 'NVD'
  }

  return labelMap[key] || source
}

export function getCveSourceType(source) {
  const key = normalizeCveSourceKey(source)
  const typeMap = {
    redhat: 'danger',
    kylin: 'primary',
    suse: 'success',
    ubuntu: 'warning',
    oracle: 'info',
    nvd: 'info'
  }

  return typeMap[key] || 'info'
}

export function isSameCveSource(source, targetSource) {
  if (!targetSource || targetSource === 'all') return true

  const rawSource = String(source || '')
    .trim()
    .toLowerCase()
  const rawTarget = String(targetSource || '')
    .trim()
    .toLowerCase()
  if (rawSource && rawSource === rawTarget) return true

  return normalizeCveSourceKey(source) === normalizeCveSourceKey(targetSource)
}

export function buildCveSourceOptions(sourceList = [], options = {}) {
  const { includeAll = false, dedupe = false } = options
  const items = []
  const seen = new Set()

  if (includeAll) {
    items.push({ value: 'all', label: '全部' })
    seen.add('all')
  }

  sourceList.forEach(source => {
    const rawValue = String(source || '').trim()
    if (!rawValue) return

    const dedupeKey = dedupe
      ? normalizeCveSourceKey(rawValue) || rawValue.toLowerCase()
      : rawValue.toLowerCase()

    if (seen.has(dedupeKey)) return

    seen.add(dedupeKey)
    items.push({
      value: rawValue,
      label: getCveSourceLabel(rawValue)
    })
  })

  return items
}

// 获取 CVE 外链地址（根据厂商或操作系统发行版）
export function getCveUrl(cveId, source) {
  const id = String(cveId || '').trim()
  if (!id) return ''

  const target = normalizeCveLinkTarget(source)
  if (target === 'suse') {
    return `https://www.suse.com/security/cve/${encodeURIComponent(id)}.html`
  }
  if (target === 'oracle') {
    return `https://linux.oracle.com/cve/${encodeURIComponent(id)}.html`
  }
  if (target === 'ubuntu') {
    return `https://ubuntu.com/security/${encodeURIComponent(id)}`
  }
  if (target === 'kylin') {
    return `https://support.kylinos.cn/#/security/cveDetail?allTitle=${encodeURIComponent(id)}`
  }
  return `https://access.redhat.com/security/cve/${id}`
}

// 获取 CNNVD 外链地址
export function getCnnvdUrl(cnnvdId) {
  const id = String(cnnvdId || '').trim()
  if (!id) return ''
  return `https://www.cnnvd.org.cn/home/globalSearch?keyword=${encodeURIComponent(id)}`
}

function normalizeSeverityKey(severity) {
  const raw = String(severity || '').trim()
  if (!raw) return ''

  const lower = raw.toLowerCase()
  if (lower === 'critical' || raw === '严重' || raw === 'Critical') return 'critical'
  else if (lower === 'important' || raw === '重要' || raw === '高危' || raw === 'Important')
    return 'important'
  else if (lower === 'moderate' || raw === '中等' || raw === '中危' || raw === 'Moderate')
    return 'moderate'
  else if (lower === 'low' || raw === '低' || raw === '低危' || raw === 'Low') return 'low'

  return ''
}

// 获取严重程度类型
export function getSeverityType(severity) {
  const key = normalizeSeverityKey(severity)

  const typeMap = {
    critical: 'danger',
    important: 'warning',
    moderate: 'primary',
    low: 'info'
  }

  return typeMap[key] || 'info'
}

export function getSeverityClass(severity) {
  const key = normalizeSeverityKey(severity)
  return key ? `is-${key}` : ''
}

export function getSeverityLabel(severity) {
  const key = normalizeSeverityKey(severity)
  const labelMap = {
    critical: '严重',
    important: '重要',
    moderate: '中等',
    low: '低危'
  }

  return labelMap[key] || severity || '-'
}

// 获取补丁状态类型
export function getPatchStatusType(status) {
  const typeMap = {
    未修复: 'info',
    no_repair: 'info',
    已修复: 'success',
    is_repair: 'success',
    '已修复(手动)': 'success',
    人工已修复: 'success',
    is_repair_artificial: 'success',
    已规避: 'primary',
    is_mitigated: 'primary',
    修复中: 'primary',
    repairing: 'primary',
    修复失败: 'warning',
    repair_faild: 'warning',
    回滚中: 'primary',
    rolling_back: 'primary',
    回滚失败: 'warning',
    rolling_back_faild: 'warning',
    回滚成功: 'info',
    rolling_back_success: 'info'
  }
  return typeMap[status] || 'info'
}

// 获取补丁状态文本
export function getPatchStatusText(status) {
  const textMap = {
    已修复: '已修复',
    is_repair: '已修复',
    未修复: '未修复',
    no_repair: '未修复',
    已规避: '已规避',
    is_mitigated: '已规避',
    修复中: '修复中',
    repairing: '修复中',
    修复失败: '修复失败',
    repair_faild: '修复失败',
    回滚中: '回滚中',
    rolling_back: '回滚中',
    回滚失败: '回滚失败',
    rolling_back_faild: '回滚失败',
    回滚成功: '回滚成功',
    rolling_back_success: '回滚成功',
    '已修复(手动)': '已修复(手动)',
    人工已修复: '人工已修复',
    is_repair_artificial: '人工已修复'
  }
  return textMap[status] || status
}
