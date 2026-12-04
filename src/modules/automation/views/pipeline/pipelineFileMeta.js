import { reactive } from 'vue'

/**
 * 当前会话内已上传的流水线文件元信息缓存（fileId -> { name, size }）
 * 用于在后端暂无 GET /files/{id} 查询接口时，在编排弹窗、启动预览、定时触发与构建详情间共享文件名展示
 */
export const pipelineFileMetaMap = reactive({})

export function rememberPipelineFileMeta(fileId, meta = {}) {
  const id = String(fileId || '').trim()
  if (!id) return
  const name = String(meta?.name || '').trim()
  if (!name) return
  pipelineFileMetaMap[id] = {
    name,
    size: Number(meta?.size || 0)
  }
}

export function getPipelineFileName(fileId) {
  const id = String(fileId || '').trim()
  if (!id) return ''
  return pipelineFileMetaMap[id]?.name || ''
}
