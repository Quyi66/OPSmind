import { normalizeAcmDeviceJobHosts } from '@/modules/automation/components/job/schedule/components/acmDeviceSelector.utils'

export const MAX_REMOTE_FILE_BYTES = 1024 * 1024 // 1MB
export const REMOTE_FILE_POLL_INTERVAL_MS = 2000
export const REMOTE_FILE_POLL_TIMEOUT_MS = 3 * 60 * 1000 // 前台轮询等待上限 3 分钟

export const REMOTE_FILE_ENCODINGS = ['UTF-8', 'GBK', 'UTF-16LE', 'UTF-16BE']

export const REMOTE_FILE_LANGUAGES = [
  'json',
  'yaml',
  'xml',
  'html',
  'ini',
  'properties',
  'shell',
  'powershell',
  'bat',
  'python',
  'sql',
  'markdown',
  'javascript',
  'java',
  'log',
  'plaintext'
]

/**
 * 判断资产类型是否为 Windows 平台（避免 `/win/i` 误判 `darwin` 等名称）
 * @param {string} assetType
 * @returns {boolean}
 */
export function isWindowsAssetType(assetType = '') {
  const normalized = String(assetType || '')
    .trim()
    .toLowerCase()
  if (!normalized) return false
  return (
    normalized.includes('windows') ||
    /(?:^|[^a-z])win(?:\d+|server|srv|nt)?(?:$|[^a-z])/i.test(normalized)
  )
}

/**
 * 判断选机项是否为具体主机（排除分组、标签、全量分组）
 * @param {object} host
 * @returns {boolean}
 */
export function isConcreteRemoteFileHost(host) {
  if (!host || typeof host !== 'object') return false
  const runType = String(host.runType || '')
    .trim()
    .toLowerCase()
  if (['group', 'tag', 'all'].includes(runType)) return false
  const key = String(host.key ?? '').trim()
  if (!key || key === '@@' || key.startsWith('#') || key.startsWith('/')) return false
  return true
}

/**
 * 规范化主机列表并检测是否混选了 Linux/Unix 与 Windows 主机
 * @param {Array} hosts
 * @returns {{ hosts: Array, hasWindows: boolean, hasUnix: boolean, mixed: boolean }}
 */
export function inspectRemoteFileHosts(hosts = []) {
  const normalized = normalizeAcmDeviceJobHosts(hosts, '')
  let hasWindows = false
  let hasUnix = false

  for (const host of normalized) {
    const assetType = String(host.assetType || '')
      .trim()
      .toLowerCase()
    if (!assetType) continue
    if (isWindowsAssetType(assetType)) {
      hasWindows = true
    } else {
      hasUnix = true
    }
  }

  return {
    hosts: normalized,
    hasWindows,
    hasUnix,
    mixed: hasWindows && hasUnix
  }
}

/**
 * 判断路径是否为 Windows 风格路径
 */
export function isWindowsPath(path = '') {
  const value = String(path ?? '')
  return /^[a-zA-Z]:(?:[\\/]|$)/.test(value) || value.startsWith('\\\\') || value === '\\'
}

/**
 * 拼接目录与子项路径，避免出现双斜杠
 */
export function joinRemotePath(dirPath = '', entryName = '', windows = isWindowsPath(dirPath)) {
  const base = String(dirPath ?? '')
  const child = String(entryName ?? '')
  if (!base || !child) return base || child

  const trailingSeparator = windows ? /[/\\]$/ : /\/$/
  if (trailingSeparator.test(base)) return `${base}${child}`

  const separator = windows && !base.includes('/') ? '\\' : '/'
  return `${base}${separator}${child}`
}

/**
 * 获取上级目录路径；已在根目录时返回空字符串
 */
export function getParentRemotePath(currentPath = '', windows = isWindowsPath(currentPath)) {
  const raw = String(currentPath ?? '')
  const cleaned = raw.replace(windows ? /[/\\]+$/ : /\/+$/, '')
  const driveRoot = /^[a-zA-Z]:$/
  const shareRoot = /^(?:\\\\|\/\/)[^/\\]+[/\\][^/\\]+$/
  if (!cleaned || (windows && (driveRoot.test(cleaned) || shareRoot.test(cleaned)))) return ''

  const slashIndex = cleaned.lastIndexOf('/')
  const lastSepIdx = windows ? Math.max(slashIndex, cleaned.lastIndexOf('\\')) : slashIndex
  if (lastSepIdx < 0) return ''

  const parent = cleaned.slice(0, lastSepIdx)
  if (lastSepIdx === 0 || (windows && driveRoot.test(parent))) {
    return cleaned.slice(0, lastSepIdx + 1)
  }
  return parent
}

/**
 * 计算 UTF-8 或 UTF-16 文本的字节数。GBK 由服务端编码并检查大小。
 */
export function getContentByteSize(content = '', encoding = 'UTF-8') {
  const text = String(content ?? '')
  const upper = String(encoding || 'UTF-8').toUpperCase()
  if (upper === 'GBK') return null
  if (upper === 'UTF-16LE' || upper === 'UTF-16BE') {
    return text.length * 2
  }
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length
  }
  return new Blob([text]).size
}

/**
 * 格式化文件字节数
 */
export function formatByteSize(bytes) {
  if (bytes == null) return '-'
  const num = Number(bytes)
  if (!Number.isFinite(num) || num < 0) return '-'
  if (num < 1024) return `${num} B`
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`
  return `${(num / (1024 * 1024)).toFixed(2)} MB`
}

function formatJsonWhitespace(source) {
  // Validate the JSON, then format the source tokens so values keep their original spelling.
  JSON.parse(source)
  const tokenPattern = /"[^"\\]*(?:\\.[^"\\]*)*"|[{}[\],:]|[^\s"{}[\],:]+/g
  let formatted = ''
  let indent = 0
  let previous = ''

  for (const [token] of source.matchAll(tokenPattern)) {
    const closesContainer = token === '}' || token === ']'
    const followsOpen = previous === '{' || previous === '['
    if (closesContainer) indent -= 1

    const isEmptyContainer = followsOpen && closesContainer
    const startsLine = !isEmptyContainer && (previous === ',' || followsOpen || closesContainer)
    let spacing = ''
    if (startsLine) spacing = `\n${'  '.repeat(indent)}`
    else if (previous === ':') spacing = ' '

    if (formatted.length + spacing.length + token.length > MAX_REMOTE_FILE_BYTES) {
      throw new Error('Formatted JSON exceeds the 1 MB file limit')
    }

    formatted += spacing + token
    if (token === '{' || token === '[') indent += 1
    previous = token
  }

  return formatted
}

/**
 * 前端文件内容格式化（保留 UTF-16 开头 BOM `\uFEFF`）
 * @param {string} content
 * @param {string} language
 * @returns {{ formatted: string, supported: boolean, error?: string }}
 */
export function formatRemoteFileContent(content = '', language = 'plaintext') {
  const raw = String(content ?? '')
  if (String(language || 'plaintext').toLowerCase() !== 'json') {
    return { formatted: raw, supported: false }
  }
  const hasBom = raw.startsWith('\uFEFF')
  const body = hasBom ? raw.slice(1) : raw

  try {
    const pretty = formatJsonWhitespace(body)
    return { formatted: `${hasBom ? '\uFEFF' : ''}${pretty}`, supported: true }
  } catch (error) {
    return { formatted: raw, supported: true, error: error?.message || 'Invalid JSON' }
  }
}

/**
 * 按目录优先、名称升序整理目录条目（接口已排序时保持稳定）
 */
export function sortDirectoryEntries(entries = []) {
  if (!Array.isArray(entries)) return []
  return [...entries].sort((a, b) => {
    const aDir = a?.dir ? 0 : 1
    const bDir = b?.dir ? 0 : 1
    if (aDir !== bDir) return aDir - bDir
    return String(a?.name || '').localeCompare(String(b?.name || ''))
  })
}

/**
 * 根据文件操作返回的 files 数组归纳状态与 MD5
 */
export function summarizeFileResults(files = []) {
  const list = Array.isArray(files) ? files : []
  const okFiles = list.filter(f => f?.status === 'OK')
  const writtenFiles = list.filter(f => f?.status === 'WRITTEN')
  const changedFiles = list.filter(f => f?.status === 'CHANGED')
  const uniqueOkMd5s = [...new Set(okFiles.map(f => f.md5).filter(Boolean))]
  return {
    files: list,
    okFiles,
    writtenFiles,
    changedFiles,
    hasMd5Divergence: uniqueOkMd5s.length > 1,
    commonMd5: uniqueOkMd5s.length === 1 ? uniqueOkMd5s[0] : ''
  }
}

/**
 * 解析写入历史记录中的 hosts 字段（逗号分隔的主机 IP）
 * @param {string|string[]} hostsField
 * @returns {string[]}
 */
export function parseHistoryHostIps(hostsField) {
  if (Array.isArray(hostsField)) {
    return [...new Set(hostsField.map(item => String(item || '').trim()).filter(Boolean))]
  }
  return [
    ...new Set(
      String(hostsField || '')
        .split(/[,，]/)
        .map(item => item.trim())
        .filter(Boolean)
    )
  ]
}

/**
 * 根据资产 IP 匹配历史记录关联的主机，同一 IP 对应多个资产时视为有歧义。
 * @param {string[]} targetIps
 * @param {{ key: string, value: string, assetType: string }[]} candidates
 * @returns {{ matched: Array, missingIps: string[], ambiguousIps: string[] }}
 */
export function matchHistoryHostsByIp(targetIps = [], candidates = []) {
  const candidatesByIp = new Map()
  for (const candidate of candidates) {
    const value = String(candidate?.value ?? '').trim()
    const key = String(candidate?.key ?? '').trim()
    const assetType = String(candidate?.assetType ?? '')
      .trim()
      .toLowerCase()
    if (!value || !key || !assetType) continue

    const identities = candidatesByIp.get(value) ?? new Map()
    identities.set(JSON.stringify([key, assetType]), { key, value, assetType })
    candidatesByIp.set(value, identities)
  }

  const matched = []
  const missingIps = []
  const ambiguousIps = []

  for (const ip of parseHistoryHostIps(targetIps)) {
    const identities = candidatesByIp.get(ip)
    if (!identities) {
      missingIps.push(ip)
    } else if (identities.size > 1) {
      ambiguousIps.push(ip)
    } else {
      matched.push(identities.values().next().value)
    }
  }

  return { matched, missingIps, ambiguousIps }
}
