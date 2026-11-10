import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { h } from 'vue'
import CredentialOperationDialog from '@/modules/asset/components/asset-info/CredentialOperationDialog.vue'
import { ElMessage } from 'element-plus'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('@/core/api', () => ({ apiService: api }))
vi.mock('element-plus', () => ({
  ElMessage: { warning: vi.fn(), error: vi.fn() }
}))
vi.mock('@/modules/automation/components/job/JobListView/ExecuteResultDialog.vue', () => ({
  default: {
    name: 'ExecuteResultDialog',
    props: ['visible', 'runId', 'jobTitle'],
    emits: ['update:visible'],
    template: '<div class="shared-run-result" />'
  }
}))

let wrapper
const state = () => wrapper.vm.$.setupState
function open(props = {}, hostRow = null) {
  wrapper = shallowMount(CredentialOperationDialog, {
    props: { modelValue: true, hostIds: ['asset-1', 'asset-2'], ...props },
    global: {
      stubs: {
        'el-dialog': { template: '<div><slot /><slot name="footer" /></div>' },
        'el-form': { template: '<form><slot /></form>' },
        'el-form-item': { template: '<div><slot /></div>' },
        ElTable: { props: ['data'], template: '<div><slot /><slot name="empty" /></div>' },
        ElTableColumn: hostRow
          ? {
              props: ['label'],
              setup(props, { slots }) {
                return () =>
                  h(
                    'div',
                    props.label === '结果说明' ? slots.default?.({ row: hostRow, $index: 0 }) : []
                  )
              }
            }
          : true,
        ElTag: true,
        ElAlert: true,
        ElTooltip: {
          name: 'ElTooltip',
          props: ['content', 'disabled'],
          template: '<div><slot /></div>'
        },
        'el-button': {
          emits: ['click'],
          template: '<button @click="$emit(\'click\')"><slot /></button>'
        }
      }
    }
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  )
  vi.clearAllMocks()
  api.post.mockReset().mockResolvedValue({ data: { runId: 'operation-1' } })
  api.get.mockReset().mockResolvedValue({ data: { status: 'RUNNING', hosts: [] } })
})
afterEach(() => {
  wrapper?.unmount()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('主机凭据操作', () => {
  it('keeps the full message and enables its tooltip only when the text overflows three lines', async () => {
    const message =
      'Failed to connect to the host via ssh: ssh: connect to host 192.168.1.169 port 22: No route to host'
    const host = { ip: '192.168.1.169', success: false, message }
    open({}, host)
    await state().submit()
    await flushPromises()
    expect(wrapper.get('.host-message').text()).toBe(message)
    const tooltip = wrapper.findComponent({ name: 'ElTooltip' })
    expect(tooltip.props()).toMatchObject({ content: message, disabled: true })
    const element = wrapper.get('.host-message').element
    Object.defineProperties(element, {
      scrollHeight: { value: 120, configurable: true },
      clientHeight: { value: 60, configurable: true }
    })
    await wrapper.get('.host-message').trigger('mouseenter')
    expect(tooltip.props('disabled')).toBe(false)
    Object.defineProperty(element, 'scrollHeight', { value: 60 })
    await wrapper.get('.host-message').trigger('focus')
    expect(tooltip.props('disabled')).toBe(true)
    expect(wrapper.findAll('button').some(button => /展开详情|收起详情/.test(button.text()))).toBe(
      false
    )
  })

  it('shows short errors in full without offering an unnecessary expand action', async () => {
    open({}, { ip: '192.168.1.169', success: false, message: '公钥验证失败' })
    await state().submit()
    await flushPromises()
    expect(wrapper.get('.host-message').text()).toBe('公钥验证失败')
    await wrapper.get('.host-message').trigger('mouseenter')
    expect(wrapper.findComponent({ name: 'ElTooltip' }).props('disabled')).toBe(true)
    expect(wrapper.findAll('button').some(button => button.text() === '展开详情')).toBe(false)
  })

  it('hides internal identifiers and opens the shared result component with the active run ID', async () => {
    open()
    await state().submit()
    await flushPromises()
    expect(wrapper.text()).not.toContain('operation-1')
    expect(wrapper.text()).toContain('正在等待主机返回结果')
    const columns = wrapper.findAll('el-table-column-stub')
    expect(columns.some(column => column.attributes('prop') === 'hostId')).toBe(false)
    expect(columns.map(column => column.attributes('label'))).toEqual([
      '主机 IP',
      '执行结果',
      '结果说明'
    ])
    const resultButton = wrapper.findAll('button').find(button => button.text() === '查看运行结果')
    await resultButton.trigger('click')
    const resultDialog = wrapper.findComponent({ name: 'ExecuteResultDialog' })
    expect(resultDialog.props()).toMatchObject({
      visible: true,
      runId: 'operation-1',
      jobTitle: '下发公钥'
    })
    await wrapper.setProps({ modelValue: false })
    expect(wrapper.findComponent({ name: 'ExecuteResultDialog' }).exists()).toBe(false)
  })

  it('distinguishes partial failures from completion and preserves the original error', async () => {
    const message =
      'Failed to connect to the host via ssh:\nWARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!'
    const host = { hostId: 'internal-host-id', ip: '192.168.1.210', success: false, message }
    api.get.mockResolvedValue({
      data: { status: 'COMPLETED', hostTotal: 2, successCount: 1, failCount: 1, hosts: [host] }
    })
    open()
    await state().submit()
    await flushPromises()
    expect(state().statusLabel).toBe('部分失败')
    expect(state().resultTone).toBe('warning')
    expect(state().displayMessage(host)).toBe(message)
    expect(state().result.hosts[0].message).toBe(message)
    expect(wrapper.text()).not.toContain('internal-host-id')
  })

  it('uses asset IDs, omits optional empty credentials, and polls until completed', async () => {
    open()
    await state().submit()
    await flushPromises()
    expect(api.post).toHaveBeenCalledWith('/cmdb/api/cmdb/auto/credential/push-key', {
      hostIds: ['asset-1', 'asset-2']
    })
    expect(api.get).toHaveBeenCalledTimes(1)
    api.get.mockResolvedValue({
      data: {
        status: 'COMPLETED',
        hostTotal: 2,
        successCount: 1,
        failCount: 1,
        hosts: [{ hostId: 'asset-2', success: false, message: '公钥验证失败' }]
      }
    })
    await vi.advanceTimersByTimeAsync(4000)
    expect(api.get).toHaveBeenCalledTimes(2)
    expect(state().result.hosts[0].message).toBe('公钥验证失败')
    expect(wrapper.emitted('settled')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(12000)
    expect(api.get).toHaveBeenCalledTimes(2)
  })

  it('changes a whole import batch, preserves password whitespace and clears secrets after submission', async () => {
    open({ operation: 'change_passwd', importRunId: 'backend-import-id' })
    state().password = ' New@5678 '
    state().confirmPassword = ' New@5678 '
    await state().submit()
    expect(api.post).toHaveBeenCalledWith('/cmdb/api/cmdb/auto/credential/change-password', {
      importRunId: 'backend-import-id',
      password: ' New@5678 '
    })
    expect(state().password).toBe('')
    expect(state().confirmPassword).toBe('')
  })

  it('sends loginUser for public keys and username for password changes', async () => {
    open()
    state().username = ' root '
    state().password = 'old-password'
    await state().submit()
    expect(api.post.mock.calls[0][1]).toEqual({
      hostIds: ['asset-1', 'asset-2'],
      loginUser: 'root',
      password: 'old-password'
    })
    await wrapper.setProps({ modelValue: false })
    await wrapper.setProps({ modelValue: true, operation: 'change_passwd' })
    state().username = 'admin'
    state().password = 'new-password'
    state().confirmPassword = 'new-password'
    await state().submit()
    expect(api.post.mock.calls[1][1].username).toBe('admin')
    expect(api.post.mock.calls[1][1]).not.toHaveProperty('loginUser')
  })

  it('validates password confirmation and requires a target', async () => {
    open({ operation: 'change_passwd' })
    await state().submit()
    expect(ElMessage.warning).toHaveBeenLastCalledWith('请输入新密码')
    state().password = 'new-password'
    state().confirmPassword = 'different'
    await state().submit()
    expect(ElMessage.warning).toHaveBeenLastCalledWith('两次输入的新密码不一致')
    await wrapper.setProps({ hostIds: [] })
    await state().submit()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('blocks duplicate submissions and displays the backend HTTP 400 reason', async () => {
    let rejectRequest
    api.post.mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectRequest = reject
      })
    )
    open()
    const pending = state().submit()
    await state().submit()
    expect(api.post).toHaveBeenCalledTimes(1)
    rejectRequest({ response: { status: 400, data: { message: '主机凭据不可用' } } })
    await pending
    expect(ElMessage.error).toHaveBeenCalledWith('主机凭据不可用')
    expect(state().submitting).toBe(false)
  })

  it('stops on FAILED and exposes a retry after query errors without resubmitting', async () => {
    api.get.mockRejectedValueOnce({ response: { data: { message: '查询暂不可用' } } })
    open()
    await state().submit()
    await flushPromises()
    expect(state().queryError).toBe('查询暂不可用')
    await vi.advanceTimersByTimeAsync(8000)
    expect(api.get).toHaveBeenCalledTimes(1)
    api.get.mockResolvedValue({ data: { status: 'FAILED', hosts: [] } })
    await state().queryResult(1)
    expect(wrapper.emitted('settled')[0][0].status).toBe('FAILED')
    await vi.advanceTimersByTimeAsync(8000)
    expect(api.get).toHaveBeenCalledTimes(2)
    expect(api.post).toHaveBeenCalledTimes(1)
  })

  it('cancels polling on close and ignores a stale response after reopening', async () => {
    let resolveQuery
    api.get.mockReturnValueOnce(
      new Promise(resolve => {
        resolveQuery = resolve
      })
    )
    open()
    await state().submit()
    const signal = api.get.mock.calls[0][1].signal
    await wrapper.setProps({ modelValue: false })
    expect(signal.aborted).toBe(true)
    await wrapper.setProps({ modelValue: true })
    resolveQuery({ data: { status: 'COMPLETED', hosts: [] } })
    await flushPromises()
    expect(state().result).toBeNull()
    expect(wrapper.emitted('settled')).toBeUndefined()
    await vi.advanceTimersByTimeAsync(8000)
    expect(api.get).toHaveBeenCalledTimes(1)
  })
})
