import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { KeepAlive, defineComponent, h, ref } from 'vue'
import CveDetail from '@/modules/patches/components/cve/details/CveDetail.vue'
import UrgencyDashboardPage from '@/modules/patches/views/UrgencyDashboardPage.vue'
import { notifyMitigationChanged } from '@/modules/patches/utils/mitigation'

const api = vi.hoisted(() => ({
  detail: vi.fn(),
  hosts: vi.fn(),
  lookup: vi.fn(),
  statistics: vi.fn(),
  rules: vi.fn(),
  page: vi.fn(),
  recomputeStatus: vi.fn()
}))

vi.mock('@/modules/patches/api', () => ({
  cveApi: { getCveDetail: api.detail, getAffectedHosts: api.hosts },
  patchScanApi: {},
  urgencyApi: {
    lookupUrgency: api.lookup,
    getStatistics: api.statistics,
    getRules: api.rules,
    getUrgencyPage: api.page,
    getRecomputeStatus: api.recomputeStatus
  }
}))
vi.mock('vue-router', () => ({
  useRoute: () => ({ name: 'patches-urgencyDashboard', query: {} }),
  useRouter: () => ({ push: vi.fn() })
}))
vi.mock('element-plus', () => ({
  ElMessage: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
  ElMessageBox: { confirm: vi.fn() }
}))
vi.mock('echarts', () => ({ init: () => ({ setOption() {}, dispose() {}, resize() {} }) }))
vi.mock('@/composables/useTheme', () => ({ useTheme: () => ({ isDark: ref(false) }) }))
vi.mock('@/modules/automation/components/job/JobListView/ExecuteResultDialog.vue', () => ({
  default: { template: '<div />' }
}))
vi.mock('@/modules/patches/components/rpm/RpmPackageDetailDialog.vue', () => ({
  default: { template: '<div />' }
}))
vi.mock('@/modules/patches/components/host-detail/dialogs/PatchDetailDialog.vue', () => ({
  default: { template: '<div />' }
}))
vi.mock('@/modules/patches/views/CveImportPage.vue', () => ({ default: { template: '<div />' } }))

const slotStub = { template: '<div><slot /></div>' }
const componentStubs = {
  ...Object.fromEntries(
    [
      'alert', 'breadcrumb', 'breadcrumb-item', 'button', 'dialog', 'empty', 'form', 'form-item',
      'icon', 'input', 'link', 'option', 'pagination', 'popover', 'radio-button', 'radio-group',
      'select', 'switch', 'table', 'tab-pane', 'tabs', 'tag', 'upload'
    ].map(name => [`el-${name}`, slotStub])
  ),
  'el-table-column': true
}

let wrapper

async function open(component, props = {}) {
  const active = ref(true)
  const Host = defineComponent({
    setup: () => () => h(KeepAlive, null, { default: () => active.value ? h(component, props) : null })
  })
  wrapper = mount(Host, {
    global: { stubs: componentStubs, directives: { loading() {} } }
  })
  await flushPromises()
  return { active, state: wrapper.findComponent(component).vm.$.setupState }
}

function deferredResponse(mock) {
  let resolve
  mock.mockImplementationOnce(() => new Promise(done => { resolve = done }))
  return value => resolve({ data: value })
}

beforeEach(() => {
  Object.values(api).forEach(mock => mock.mockReset())
  api.detail.mockResolvedValue({ data: { sources: [{ source: 'redhat', packages: {} }] } })
  api.hosts.mockResolvedValue({ data: { hosts: [], totalHosts: 0 } })
  api.lookup.mockResolvedValue({ data: { rows: [], totalInput: 1 } })
  api.statistics.mockResolvedValue({ data: {} })
  api.rules.mockResolvedValue({ data: [] })
  api.page.mockResolvedValue({ data: { rows: [], total: 0 } })
  api.recomputeStatus.mockResolvedValue({ data: { running: false } })
})

afterEach(() => wrapper?.unmount())

describe('规避变更刷新漏洞详情和紧急程度', () => {
  it('返回缓存的 CVE 详情时刷新受影响主机，忽略旧请求', async () => {
    const resolveOldHosts = deferredResponse(api.hosts)
    const { active, state } = await open(CveDetail, { cveId: 'CVE-2026-1234' })
    state.activeTab = 'hosts'
    await flushPromises()
    expect(api.hosts).toHaveBeenCalledTimes(1)

    active.value = false
    await flushPromises()
    notifyMitigationChanged()
    await flushPromises()
    expect(api.hosts).toHaveBeenCalledTimes(1)

    active.value = true
    await flushPromises()
    expect(api.hosts).toHaveBeenNthCalledWith(2, 'CVE-2026-1234')
    resolveOldHosts({ hosts: [{ hostId: 'host-1', patchStatus: 'no_repair' }], totalHosts: 1 })
    await flushPromises()
    expect(state.affectedHosts).toEqual([])
    expect(state.affectedHostsTotal).toBe(0)
    expect(state.activeTab).toBe('hosts')
  })

  it('即时排查重新执行已提交的查询，保留未提交文本和筛选', async () => {
    const { state } = await open(UrgencyDashboardPage)
    state.activeViewTab = 'lookup'
    state.lookupText = 'CVE-2026-1234'
    api.lookup.mockResolvedValueOnce({ data: { rows: [{ patchStatus: 'no_repair' }], totalInput: 1 } })
    await state.handleLookup()
    state.lookupText = '尚未提交的搜索文本'
    state.lookupPatchStatusFilter = 'no_repair'
    api.lookup.mockResolvedValueOnce({ data: { rows: [{ patchStatus: '已规避' }], totalInput: 1 } })

    notifyMitigationChanged()
    await flushPromises()

    expect(api.lookup.mock.calls).toEqual([
      [{ text: 'CVE-2026-1234' }],
      [{ text: 'CVE-2026-1234' }]
    ])
    expect(state.lookupText).toBe('尚未提交的搜索文本')
    expect(state.lookupPatchStatusFilter).toBe('no_repair')
    expect(state.lookupResults).toEqual([{ patchStatus: '已规避' }])
    expect(state.filteredLookupResults).toEqual([])
  })

  it('规避刷新替换进行中的手动排查后，按新结果重置筛选', async () => {
    const { state } = await open(UrgencyDashboardPage)
    state.activeViewTab = 'lookup'
    state.lookupText = 'CVE-2026-1234'
    state.lookupPatchStatusFilter = 'no_repair'
    const resolveOldLookup = deferredResponse(api.lookup)
    api.lookup.mockResolvedValueOnce({ data: { rows: [{ patchStatus: '已规避' }], totalInput: 1 } })
    const lookup = state.handleLookup()

    notifyMitigationChanged()
    await flushPromises()
    resolveOldLookup({ rows: [{ patchStatus: '未修复' }], totalInput: 1 })
    await lookup

    expect(api.lookup).toHaveBeenCalledTimes(2)
    expect(state.lookupPatchStatusFilter).toBe('all')
    expect(state.lookupResults).toEqual([{ patchStatus: '已规避' }])
  })

  it('紧急度明细刷新保留当前筛选和分页', async () => {
    const { state } = await open(UrgencyDashboardPage)
    state.listUrgency = '紧急'
    state.listPageSize = 50
    state.listCurrentPage = 2
    state.activeViewTab = 'urgencyList'
    await flushPromises()
    api.page.mockResolvedValueOnce({ data: { rows: [{ patchStatus: 'is_mitigated' }], total: 54 } })

    notifyMitigationChanged()
    await flushPromises()

    expect(api.statistics).toHaveBeenCalledTimes(2)
    expect(api.page).toHaveBeenLastCalledWith({ urgency: '紧急', page: 2, size: 50 })
    expect(state.listResults).toEqual([{ patchStatus: 'is_mitigated' }])
    expect(state.listTotal).toBe(54)
  })
})
