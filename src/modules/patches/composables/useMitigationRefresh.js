import { onActivated, onDeactivated, watch } from 'vue'
import { getMitigationChangeVersion } from '../utils/mitigation'

export function useMitigationRefresh(refresh) {
  let active = true
  let refreshedVersion = getMitigationChangeVersion()

  function refreshIfChanged(version) {
    if (!active || version === refreshedVersion) return
    refreshedVersion = version
    return refresh()
  }

  watch(getMitigationChangeVersion, refreshIfChanged, { flush: 'post' })
  onActivated(() => {
    active = true
    return refreshIfChanged(getMitigationChangeVersion())
  })
  onDeactivated(() => {
    active = false
  })
}
