import { flushPromises, mount } from '@vue/test-utils'
import { ElPagination } from 'element-plus'
import { afterEach, expect, it, vi } from 'vitest'
import { fetchPipelineLogs } from '@/modules/automation/api/pipeline'
import PipelineAuditLogs from './PipelineAuditLogs.vue'

vi.mock('@/modules/automation/api/pipeline', () => ({
  extractPipelineErrorMessage: error => error.message,
  fetchAllPipelineLogs: vi.fn(),
  fetchPipelineLogs: vi.fn(),
  unwrapPipelineData: response => response.data
}))

afterEach(() => vi.unstubAllGlobals())

it('allows retrying a failed audit page without resetting pagination', async () => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  const response = { data: { records: [], total: 45 } }
  fetchPipelineLogs
    .mockResolvedValueOnce(response)
    .mockRejectedValueOnce(new Error('加载第二页失败'))
    .mockResolvedValueOnce(response)

  const wrapper = mount(PipelineAuditLogs, {
    props: { pipelineId: 'pipeline-1' },
    global: {
      components: { ElPagination },
      directives: { loading: () => {} },
      stubs: {
        'el-alert': { props: ['title'], template: '<div role="alert">{{ title }}</div>' },
        'el-button': { template: '<button><slot /></button>' },
        'el-option': true,
        'el-select': true,
        'el-table': true,
        'el-table-column': true,
        'el-tag': true
      }
    }
  })

  try {
    await flushPromises()
    await wrapper.get('button.btn-next').trigger('click')
    await flushPromises()

    const pagination = wrapper.getComponent(ElPagination)
    expect(pagination.props('currentPage')).toBe(2)
    expect(pagination.props('total')).toBe(45)
    expect(wrapper.get('[role="alert"]').text()).toBe('加载第二页失败')
    expect(fetchPipelineLogs).toHaveBeenCalledTimes(2)

    await wrapper.get('.pipeline-audit-logs__bar > button').trigger('click')
    await flushPromises()

    expect(fetchPipelineLogs).toHaveBeenLastCalledWith('pipeline-1', { page: 2, size: 20 })
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  } finally {
    wrapper.unmount()
  }
})
