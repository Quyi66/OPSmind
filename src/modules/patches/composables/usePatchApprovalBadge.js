import { inject, provide, ref, watch } from 'vue'
import { patchInstallApi } from '../api'

const refreshBadgeKey = Symbol('refreshPatchApprovalBadge')

export function providePatchApprovalBadge(enabled) {
  const pendingCount = ref(0)
  let requestId = 0
  let loading = false

  async function refresh() {
    if (!enabled.value) return

    const id = ++requestId
    loading = true
    try {
      const { data } = await patchInstallApi.listTasks({ status: 'PENDING_APPROVAL', page: 0, size: 1 })
      if (id === requestId && enabled.value) {
        const count = Number(data?.totalElements)
        pendingCount.value = Number.isSafeInteger(count) && count > 0 ? count : 0
      }
    } catch {
      // Keep the last successful result when a background request fails.
    } finally {
      if (id === requestId) loading = false
    }
  }

  provide(refreshBadgeKey, refresh)
  watch(enabled, (visible, _, onCleanup) => {
    pendingCount.value = 0
    if (!visible) return

    refresh()
    const timer = setInterval(() => {
      if (!loading) refresh()
    }, 30000)

    onCleanup(() => {
      clearInterval(timer)
      requestId += 1
      loading = false
    })
  }, { immediate: true })

  return pendingCount
}

export function usePatchApprovalBadgeRefresh() {
  return inject(refreshBadgeKey, () => {})
}
