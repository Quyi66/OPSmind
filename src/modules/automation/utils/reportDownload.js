import { t } from '@/core/i18n'
import { downloadExecuteReport } from '@/modules/automation/api/jao'

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export function parseContentDispositionFilename(headerValue) {
  const source = String(headerValue || '')
  if (!source) return ''

  const utf8Match = source.match(/filename\*=UTF-8''([^;]+)/i)
  if (utf8Match?.[1]) {
    const rawName = utf8Match[1].trim()
    try {
      return decodeURIComponent(rawName)
    } catch {
      return rawName
    }
  }

  const plainMatch = source.match(/filename="?([^";]+)"?/i)
  return plainMatch?.[1]?.trim() || ''
}

function readBlobAsText(blob) {
  if (typeof blob?.text === 'function') {
    return blob.text()
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error || new Error('Failed to read blob'))
    reader.readAsText(blob)
  })
}

export async function extractBlobErrorMessage(error, fallback = '') {
  const responseData = error?.response?.data
  if (typeof Blob !== 'undefined' && responseData instanceof Blob) {
    try {
      const text = await readBlobAsText(responseData)
      if (text) {
        try {
          const parsed = JSON.parse(text)
          const msg = parsed?.message || parsed?.detail || parsed?.error || parsed?.title
          if (typeof msg === 'string' && msg.trim()) return msg.trim()
        } catch {
          if (text.trim() && text.trim().length < 300) return text.trim()
        }
      }
    } catch {
      // ignore blob read error
    }
  }
  if (typeof responseData === 'string' && responseData.trim()) return responseData.trim()
  if (responseData && typeof responseData === 'object' && !(typeof Blob !== 'undefined' && responseData instanceof Blob)) {
    const msg = responseData.message || responseData.detail || responseData.error || responseData.title
    if (typeof msg === 'string' && msg.trim()) return msg.trim()
  }
  if (error?.response?.status === 403 || error?.message === 'Access denied') {
    return t('automation.records.reportAccessDenied')
  }
  if (typeof error?.message === 'string' && error.message.trim()) return error.message.trim()
  return fallback
}

export function triggerBlobDownload(data, filename, contentType = XLSX_MIME) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: contentType })
  const url = window.URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  window.setTimeout(() => window.URL.revokeObjectURL(url), 1000)
}

/**
 * 下载指定 runId（支持普通 runId 及流水线步骤聚合 step_{stepId}）的执行报表 (xlsx)
 * @param {string} runId
 * @returns {Promise<string>} 下载的文件名
 */
export async function downloadRunReport(runId) {
  const normalizedRunId = String(runId || '').trim()
  if (!normalizedRunId) {
    throw new Error('Missing runId')
  }
  const response = await downloadExecuteReport(normalizedRunId)
  const contentType = response?.headers?.['content-type'] || XLSX_MIME
  const data = response?.data ?? response

  if (typeof Blob !== 'undefined' && data instanceof Blob && /application\/json/i.test(data.type || contentType)) {
    const msg = await extractBlobErrorMessage({ response: { data } })
    throw new Error(msg || 'Failed to download report')
  }

  const filename =
    parseContentDispositionFilename(response?.headers?.['content-disposition']) ||
    `${normalizedRunId}_report.xlsx`
  triggerBlobDownload(data, filename, contentType)
  return filename
}
