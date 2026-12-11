/**
 * 漏洞规避方案相关工具函数
 */

import { ref } from 'vue'

export const MITIGATION_PATCH_STATUS_LABELS = {
  is_mitigated: '已规避',
  no_repair: '未修复',
  is_repair: '已修复',
  is_repair_artificial: '人工已修复',
  repair_faild: '修复失败',
  repairing: '修复中',
  rolling_back: '回滚中',
  rolling_back_faild: '回滚失败',
  rolling_back_success: '回滚成功',
  已规避: '已规避',
  未修复: '未修复',
  已修复: '已修复',
  '已修复(手动)': '已修复(手动)',
  人工已修复: '人工已修复',
  修复失败: '修复失败',
  修复中: '修复中',
  回滚中: '回滚中',
  回滚失败: '回滚失败',
  回滚成功: '回滚成功'
}

export const MITIGATION_PATCH_STATUS_TAG_TYPES = {
  is_mitigated: 'primary',
  已规避: 'primary',
  no_repair: 'info',
  未修复: 'info',
  is_repair: 'success',
  已修复: 'success',
  is_repair_artificial: 'success',
  '已修复(手动)': 'success',
  人工已修复: 'success',
  repair_faild: 'danger',
  修复失败: 'danger',
  repairing: 'warning',
  修复中: 'warning',
  rolling_back: 'warning',
  回滚中: 'warning',
  rolling_back_faild: 'danger',
  回滚失败: 'danger',
  rolling_back_success: 'info',
  回滚成功: 'info'
}

/**
 * 将规避方案详情中的原始补丁状态码转换为中文展示文案
 * @param {string | null | undefined} status
 * @returns {string}
 */
export function formatMitigationPatchStatus(status) {
  if (status === null || status === undefined || status === '') {
    return '-'
  }
  const key = String(status).trim()
  return MITIGATION_PATCH_STATUS_LABELS[key] || key || '-'
}

/**
 * 获取规避方案详情中补丁状态的 Tag 类型
 * @param {string | null | undefined} status
 * @returns {string}
 */
export function getMitigationPatchStatusTagType(status) {
  if (!status) return 'info'
  const key = String(status).trim()
  return MITIGATION_PATCH_STATUS_TAG_TYPES[key] || 'info'
}

const mitigationChangeVersion = ref(0)

/**
 * 获取当前规避方案数据的全局变更版本号（用于 keep-alive 缓存页跨页同步）
 * @returns {number}
 */
export function getMitigationChangeVersion() {
  return mitigationChangeVersion.value
}

/**
 * 通知依赖规避方案和关联关系的页面刷新
 * @returns {number}
 */
export function notifyMitigationChanged() {
  mitigationChangeVersion.value += 1
  return mitigationChangeVersion.value
}

/**
 * 解析中文全角分号拼接的规避方案名称列表
 * 后端规范：多个规避方案名称用全角分号「；」拼接，无则 null
 * @param {string | Array<string> | null | undefined} mitigation
 * @returns {Array<string>}
 */
export function parseMitigationNames(mitigation) {
  if (!mitigation) return []
  if (Array.isArray(mitigation)) {
    return Array.from(new Set(mitigation.map(item => String(item ?? '').trim()).filter(Boolean)))
  }
  return Array.from(
    new Set(
      String(mitigation)
        .split('；')
        .map(item => item.trim())
        .filter(Boolean)
    )
  )
}

/**
 * 从漏洞行中提取唯一补丁状态行 ID 列表（statusIds）
 * @param {Array<Object>} rows
 * @returns {Array<string>}
 */
export function extractPatchStatusIdsFromRows(rows = []) {
  if (!Array.isArray(rows)) return []
  const ids = new Set()

  rows.forEach(row => {
    if (!row || typeof row !== 'object') return
    const value =
      row.patch_status_id ??
      row.patch_status_ids ??
      row.id ??
      row.patchStatusId ??
      row.patchStatusIds

    if (Array.isArray(value)) {
      value
        .map(item => String(item ?? '').trim())
        .filter(Boolean)
        .forEach(id => ids.add(id))
    } else if (typeof value === 'string') {
      value
        .split(',')
        .map(item => item.trim())
        .filter(Boolean)
        .forEach(id => ids.add(id))
    } else if (value !== null && value !== undefined && value !== '') {
      ids.add(String(value))
    }
  })

  return Array.from(ids)
}

/**
 * 提取接口业务错误提示（约定 HTTP 400 返回 {"error": "原因"}）
 * @param {any} error
 * @param {string} fallback
 * @returns {string}
 */
export function extractMitigationErrorMessage(error, fallback = '操作失败，请稍后重试') {
  const responseData = error?.response?.data
  if (typeof responseData === 'string' && responseData.trim()) {
    return responseData.trim()
  }
  const msg = responseData?.error || responseData?.message || error?.message
  return msg && String(msg).trim() ? String(msg).trim() : fallback
}
