import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { h, nextTick, ref } from 'vue'
import { patchInstallApi } from '@/modules/patches/api'
import {
  providePatchApprovalBadge,
  usePatchApprovalBadgeRefresh
} from '@/modules/patches/composables/usePatchApprovalBadge'

vi.mock('@/modules/patches/api', () => ({ patchInstallApi: { listTasks: vi.fn() } }))

let wrapper

function mountBadge(enabled) {
  const RefreshButton = {
    setup() {
      const refresh = usePatchApprovalBadgeRefresh()
      return () => h('button', { onClick: refresh }, 'Refresh')
    }
  }

  wrapper = mount({
    setup() {
      const pendingCount = providePatchApprovalBadge(enabled)
      return () => h('div', [pendingCount.value > 0 && h('span', pendingCount.value), h(RefreshButton)])
    }
  })
}

afterEach(() => {
  wrapper?.unmount()
  vi.resetAllMocks()
  vi.useRealTimers()
})

describe('patch approval badge', () => {
  it('checks only when enabled, polls for new applications and stops when disabled', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    patchInstallApi.listTasks.mockResolvedValueOnce({ data: { totalElements: 0 } })
      .mockResolvedValueOnce({ data: { totalElements: 2 } })
    const enabled = ref(false)
    mountBadge(enabled)
    expect(patchInstallApi.listTasks).not.toHaveBeenCalled()

    enabled.value = true
    await flushPromises()
    expect(patchInstallApi.listTasks).toHaveBeenCalledExactlyOnceWith({
      status: 'PENDING_APPROVAL', page: 0, size: 1
    })
    expect(wrapper.find('span').exists()).toBe(false)

    await vi.advanceTimersByTimeAsync(30000)
    expect(wrapper.get('span').text()).toBe('2')

    enabled.value = false
    await nextTick()
    await vi.advanceTimersByTimeAsync(30000)
    expect(wrapper.find('span').exists()).toBe(false)
    expect(patchInstallApi.listTasks).toHaveBeenCalledTimes(2)
  })

  it('clears the badge after review and ignores a late background result', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    let resolveBackground
    const background = new Promise(resolve => { resolveBackground = resolve })
    patchInstallApi.listTasks.mockResolvedValueOnce({ data: { totalElements: 1 } })
      .mockReturnValueOnce(background)
      .mockResolvedValueOnce({ data: { totalElements: 0 } })
    mountBadge(ref(true))
    await flushPromises()
    expect(wrapper.find('span').exists()).toBe(true)

    await vi.advanceTimersByTimeAsync(30000)
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.find('span').exists()).toBe(false)

    resolveBackground({ data: { totalElements: 1 } })
    await flushPromises()
    expect(wrapper.find('span').exists()).toBe(false)
  })
})
