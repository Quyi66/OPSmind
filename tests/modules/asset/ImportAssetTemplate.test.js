import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { flushPromises, shallowMount } from '@vue/test-utils'
import ImportAssetDialog from '@/modules/asset/components/asset-info/ImportAssetDialog.vue'
import ExecuteResultDialog from '@/modules/automation/components/job/JobListView/ExecuteResultDialog.vue'
import { ElMessage } from 'element-plus'
import { setLocale } from '@/core/i18n'

const api = vi.hoisted(() => ({ download: vi.fn(), post: vi.fn(), logs: vi.fn(), result: vi.fn() }))
vi.mock('@/core/api', () => ({ apiService: api, getJaoOperationLogs: api.logs }))
vi.mock('@/modules/automation/api/jao', () => ({ getExecuteResult: api.result }))
vi.mock('element-plus', () => ({
  ElMessage: { error: vi.fn(), warning: vi.fn(), success: vi.fn() }
}))
vi.mock('@/modules/automation/components/job/JobListView/ExecuteResultDialog.vue', () => ({
  default: { props: ['runId', 'loadResult'], template: '<div />' }
}))

const wrappers = []
function mountDialog(tenantId = 'tenant-1') {
  const wrapper = shallowMount(ImportAssetDialog, {
    props: { modelValue: true, tenantId },
    global: {
      stubs: {
        'el-dialog': { template: '<div><slot /><slot name="footer" /></div>' },
        'el-button': {
          name: 'ElButton',
          props: ['loading', 'disabled'],
          emits: ['click'],
          template:
            '<button :disabled="disabled || loading" @click="$emit(\'click\')"><slot /></button>'
        },
        ElUpload: true
      }
    }
  })
  wrappers.push(wrapper)
  return wrapper
}
const downloadButton = wrapper =>
  wrapper
    .findAllComponents({ name: 'ElButton' })
    .find(button => button.text().includes('下载资产信息导入模板'))

beforeEach(() => {
  api.download.mockReset().mockResolvedValue({})
  api.post.mockReset().mockResolvedValue({ data: 'ok' })
  api.logs.mockReset()
  api.result.mockReset()
  vi.clearAllMocks()
  vi.spyOn(window, 'open').mockImplementation(() => null)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

it('loads the final message for the imported file by its exact audit run ID', async () => {
  const wrapper = mountDialog()
  const vm = wrapper.vm.$.setupState
  vm.handleFileChange({ raw: new File(['workbook'], 'assets.xlsx') })
  await vm.handleUpload()
  await flushPromises()

  const result = wrapper.findComponent(ExecuteResultDialog)
  const runId = result.props('runId')
  const loadResult = result.props('loadResult')
  const message = '本次导入资产1个；sheet[Linux服务器] 第2行所属业务不存在: 不存在的业务'
  const otherRun = { run_id: `${runId}-other`, status: 'COMPLETED', message: '另一条导入记录' }
  api.logs.mockResolvedValueOnce({ records: [otherRun] }).mockResolvedValueOnce({
    records: [otherRun, { run_id: runId, status: 'COMPLETED', message, run_record: true }]
  })
  api.result.mockResolvedValueOnce({ data: null }).mockResolvedValueOnce({
    data: { status: 'SUCCESS', message: '工作流摘要', data: [] }
  })

  expect(await loadResult(runId)).toEqual({ status: 'PENDING' })
  expect(await loadResult(runId)).toMatchObject({
    run_id: runId,
    status: 'COMPLETED',
    message,
    data: []
  })
  expect(api.result.mock.calls).toEqual([[runId], [runId]])
  expect(api.logs).toHaveBeenCalledWith(
    {
      module: 'cmdb',
      action: 'asset_import,#{acm.job.import_assert}',
      status: 'all',
      day: 2
    },
    {}
  )
})
afterEach(async () => {
  wrappers.splice(0).forEach(wrapper => wrapper.unmount())
  vi.restoreAllMocks()
  await setLocale('zh-CN', { persist: false })
})

describe('CMDB asset import template download', () => {
  it('keeps a selected file and tenant header through language changes, and localizes the downloaded filename', async () => {
    const wrapper = mountDialog('原始租户-ID')
    const vm = wrapper.vm.$.setupState
    const file = new File(['raw workbook'], '原始中文文件.xlsx')
    vm.handleFileChange({ raw: file })
    await setLocale('en-US', { persist: false }); await flushPromises()
    expect(vm.selectedFile).toBe(file)
    const button = wrapper.findAllComponents({ name: 'ElButton' }).find(item => item.text() === 'Download the asset import template')
    await button.trigger('click'); await flushPromises()
    expect(api.download).toHaveBeenCalledExactlyOnceWith(
      '/cmdb/api/cmdb/business/import-template',
      'Asset import template.xlsx',
      { headers: { 'Tenant-Id': '原始租户-ID' } }
    )
    api.post.mockResolvedValue({})
    await vm.handleUpload(); await flushPromises()
    const [url, body, config] = api.post.mock.calls[0]
    expect(url).toBe('/cmdb/api/cmdb/ci/import2')
    expect(body.get('file').name).toBe('原始中文文件.xlsx')
    expect(config.headers['Tenant-Id']).toBe('原始租户-ID')
    expect(config.headers['X-Run-Id']).toBe(vm.currentRunId)
    expect(vm.resultDialogVisible).toBe(true)
  })
  it('downloads the authenticated business import template via blob download instead of window.open', async () => {
    const wrapper = mountDialog('tenant/a b')
    await downloadButton(wrapper).trigger('click')
    await flushPromises()
    expect(api.download).toHaveBeenLastCalledWith(
      '/cmdb/api/cmdb/business/import-template',
      '资产信息导入模板.xlsx',
      { headers: { 'Tenant-Id': 'tenant/a b' } }
    )
    expect(window.open).not.toHaveBeenCalled()
  })

  it('blocks duplicate requests while the download is pending', async () => {
    let finishDownload
    api.download.mockReturnValue(
      new Promise(resolve => {
        finishDownload = resolve
      })
    )
    const wrapper = mountDialog()
    const button = downloadButton(wrapper)
    button.vm.$emit('click')
    await nextTick()
    expect(button.props('loading')).toBe(true)
    button.vm.$emit('click')
    expect(api.download).toHaveBeenCalledTimes(1)

    finishDownload({})
    await flushPromises()
    expect(button.props('loading')).toBe(false)
  })

  it('reports download errors and allows retry without falling back to the old template', async () => {
    api.download.mockRejectedValueOnce(new Error('network failure'))
    const wrapper = mountDialog()
    const button = downloadButton(wrapper)
    await button.trigger('click')
    await flushPromises()
    expect(ElMessage.error).toHaveBeenCalledWith('下载导入模板失败，请稍后重试')
    expect(button.props('loading')).toBe(false)
    expect(window.open).not.toHaveBeenCalled()

    await button.trigger('click')
    await flushPromises()
    expect(api.download).toHaveBeenCalledTimes(2)
  })

  it('allows downloading authenticated business template with fallback Tenant-Id when tenantId prop is empty', async () => {
    const wrapper = mountDialog('')
    expect(downloadButton(wrapper).props('disabled')).toBeFalsy()
    await downloadButton(wrapper).trigger('click')
    await flushPromises()
    expect(api.download).toHaveBeenCalledWith(
      '/cmdb/api/cmdb/business/import-template',
      '资产信息导入模板.xlsx',
      expect.objectContaining({
        headers: expect.objectContaining({ 'Tenant-Id': expect.any(String) })
      })
    )
  })
})
