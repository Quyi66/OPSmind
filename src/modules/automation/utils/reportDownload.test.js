import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockDownloadExecuteReport } = vi.hoisted(() => ({
  mockDownloadExecuteReport: vi.fn()
}))

vi.mock('@/core/i18n', () => ({ t: key => key }))
vi.mock('@/modules/automation/api/jao', () => ({
  downloadExecuteReport: mockDownloadExecuteReport
}))

import {
  downloadRunReport,
  extractBlobErrorMessage,
  parseContentDispositionFilename
} from './reportDownload'

describe('reportDownload', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.URL.createObjectURL = vi.fn(() => 'blob:mock-url')
    window.URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })

  it('parses Content-Disposition filenames', () => {
    expect(
      parseContentDispositionFilename('attachment; filename="run123_report.xlsx"')
    ).toBe('run123_report.xlsx')
    expect(
      parseContentDispositionFilename("attachment; filename*=UTF-8''step_abc_report.xlsx")
    ).toBe('step_abc_report.xlsx')
    expect(parseContentDispositionFilename('')).toBe('')
  })

  it('downloads xlsx report and falls back to {runId}_report.xlsx', async () => {
    mockDownloadExecuteReport.mockResolvedValue({
      data: new Blob(['xlsx-bytes'], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      }),
      headers: {}
    })

    const filename = await downloadRunReport('step_42')
    expect(mockDownloadExecuteReport).toHaveBeenCalledWith('step_42')
    expect(filename).toBe('step_42_report.xlsx')
    expect(window.URL.createObjectURL).toHaveBeenCalled()
  })

  it('extracts JSON error messages from blob responses', async () => {
    const errorBlob = new Blob([JSON.stringify({ message: '无权访问该执行记录' })], {
      type: 'application/json'
    })
    const msg = await extractBlobErrorMessage({ response: { data: errorBlob } }, 'fallback')
    expect(msg).toBe('无权访问该执行记录')

    mockDownloadExecuteReport.mockResolvedValue({
      data: errorBlob,
      headers: { 'content-type': 'application/json' }
    })
    await expect(downloadRunReport('run-err')).rejects.toThrow('无权访问该执行记录')
  })

  it('preserves 403 blob body messages and localizes generic Access denied errors', async () => {
    const errorBlob = new Blob([JSON.stringify({ message: '仅允许查看本租户执行报表' })], {
      type: 'application/json'
    })
    const interceptedWithBody = Object.assign(new Error('Access denied'), {
      response: { status: 403, data: errorBlob }
    })
    await expect(extractBlobErrorMessage(interceptedWithBody, 'fallback')).resolves.toBe(
      '仅允许查看本租户执行报表'
    )

    await expect(extractBlobErrorMessage(new Error('Access denied'), 'fallback')).resolves.toBe(
      'automation.records.reportAccessDenied'
    )
  })
})
