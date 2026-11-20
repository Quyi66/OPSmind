import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn()
}))

vi.mock('@/core/api', () => ({
  apiService: apiMocks
}))

import { winPatchApi } from '@/modules/patches/windows-patch/api'

describe('Windows patch API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('passes host list filters to the backend', () => {
    winPatchApi.getHosts({
      page: 2,
      size: 50,
      os: ' Windows Server 2025 ',
      osVersion: ' 10.0.26100 ',
      keyword: ' 192.168.1 '
    })

    expect(apiMocks.get).toHaveBeenCalledWith('/secops/api/secops/win-patch/hosts?page=2&size=50&os=Windows+Server+2025&osVersion=10.0.26100&keyword=192.168.1')
  })

  it('omits empty optional host list filters', () => {
    winPatchApi.getHosts({
      os: ' ',
      osVersion: null,
      keyword: undefined
    })

    expect(apiMocks.get).toHaveBeenCalledWith('/secops/api/secops/win-patch/hosts?page=0&size=20')
  })

  it.each([[true, 'system'], [false, 'none']])('creates Windows installation directly with reboot=%s', async (reboot, restartAction) => {
    apiMocks.post.mockResolvedValueOnce({ data: { id: 'windows-task', status: 'CREATED' } })

    await winPatchApi.createInstallTask({
      hostIds: ['host'], patchStatusIds: ['patch'], reboot,
      planStartTime: '2026-11-21 22:00:00', planEndTime: '2026-11-21 23:00:00', applyReason: 'old draft'
    })

    expect(apiMocks.post).toHaveBeenCalledExactlyOnceWith('/secops/api/secops/v2/patch/task/create', {
      osType: 'windows', hostIds: ['host'], patchStatusIds: ['patch'], restartRequired: reboot, restartAction
    })
  })

  it('returns a server refusal on Windows installation without opening a change-window confirmation', async () => {
    const error = { response: { status: 400, data: { code: 'NON_WINDOW_CONFIRM_REQUIRED', confirmText: 'confirm' } } }
    apiMocks.post.mockRejectedValueOnce(error)

    await expect(winPatchApi.executeTaskStep('windows-task', null, { stepKey: 'INSTALL' })).rejects.toBe(error)
    expect(apiMocks.post).toHaveBeenCalledExactlyOnceWith('/secops/api/secops/v2/patch/task/windows-task/install/execute')
  })

  it('uses the Windows installation restart decision without an additional prompt', async () => {
    apiMocks.post.mockResolvedValueOnce({ data: { status: 'INSTALL_DONE' } })
      .mockResolvedValueOnce({ data: { status: 'RESTARTING' } })

    await winPatchApi.executeTaskStep('windows-task', { taskType: 'install', currentStep: 'RESTART' })

    expect(apiMocks.get).not.toHaveBeenCalled()
    expect(apiMocks.post).toHaveBeenCalledTimes(2)
    expect(apiMocks.post).toHaveBeenNthCalledWith(
      1,
      '/secops/api/secops/v2/patch/task/windows-task/restart/confirm',
      { confirm: true, confirmText: '确认重启' }
    )
    expect(apiMocks.post).toHaveBeenNthCalledWith(
      2,
      '/secops/api/secops/v2/patch/task/windows-task/restart/execute'
    )
  })

  it('loads task detail without calling deprecated /win-patch/tasks/{id} endpoint', async () => {
    apiMocks.get.mockImplementation(url => {
      if (url.includes('/secops/v2/patch/task/task-123/audit/detail')) {
        return Promise.resolve({ data: {
          task: { id: 'task-123', status: 'CREATED', currentStep: 'PRE_CHECK', errorMessage: 'old error' },
          steps: [{ step: 'INSTALL', status: 'SUCCESS' }]
        } })
      }
      if (url.includes('/secops/v2/patch/task/task-123')) {
        return Promise.resolve({ data: {
          id: 'task-123', status: 'INSTALL_DONE', currentStep: 'RESTART', errorMessage: null
        } })
      }
      return Promise.resolve({ data: {} })
    })

    const result = await winPatchApi.getTaskDetail('task-123')

    expect(result.data.task).toMatchObject({
      id: 'task-123', status: 'INSTALL_DONE', currentStep: 'RESTART', errorMessage: null
    })
    expect(result.data.steps).toEqual([{ step: 'INSTALL', status: 'SUCCESS' }])
    expect(apiMocks.get).not.toHaveBeenCalledWith(expect.stringMatching(/\/win-patch\/tasks\/task-123/))
  })
})
