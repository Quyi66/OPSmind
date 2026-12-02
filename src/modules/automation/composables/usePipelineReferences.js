/**
 * 查询作业 / 仓库脚本被流水线引用的关系
 * 对应接口文档 3.4：GET /references（不传参返回全部，前端按 ref 分组）
 */
import { ref } from 'vue'
import { fetchPipelineReferences, unwrapPipelineData } from '@/modules/automation/api/pipeline'

function normalizePath(p) {
  return String(p || '')
    .trim()
    .replace(/^\/+/, '')
}

export function usePipelineReferences() {
  const references = ref([])
  const loading = ref(false)

  async function loadReferences(params = {}) {
    loading.value = true
    try {
      const res = await fetchPipelineReferences(params)
      const data = unwrapPipelineData(res)
      references.value = Array.isArray(data) ? data : []
    } catch {
      references.value = []
    } finally {
      loading.value = false
    }
    return references.value
  }

  function getJobReferences(jobId) {
    const key = String(jobId ?? '').trim()
    if (!key) return []
    return references.value.filter(
      item => item && item.plugin === 'job' && String(item.ref || '').trim() === key
    )
  }

  function getScriptReferences(location) {
    const target = normalizePath(location)
    if (!target) return []
    return references.value.filter(item => {
      if (!item || item.plugin !== 'script') return false
      const refPath = normalizePath(item.ref)
      // 精确匹配完整路径，避免根目录同名脚本被子目录脚本误标
      return refPath === target
    })
  }

  return {
    references,
    loading,
    loadReferences,
    getJobReferences,
    getScriptReferences
  }
}
