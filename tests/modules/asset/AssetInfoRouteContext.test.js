import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, KeepAlive } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { ElForm, ElMessage, ElTable, ElTableColumn } from 'element-plus'
import Page from '@/modules/asset/views/AssetInfoPage.vue'
import { ACM_ROUTE_DEFS } from '@/modules/asset/routes'

const api = vi.hoisted(() => ({
  getAssetTypes: vi.fn(),
  getAssetList: vi.fn(),
  getAttrValues: vi.fn(),
  getGroupList: vi.fn(),
  getTagList: vi.fn(),
  post: vi.fn()
}))
vi.mock('@/modules/asset/api', () => ({
  assetApi: api,
  agentApi: {
    getHostAgentInfo: vi.fn(async ids => ids.map(hostId => ({ hostId, connectionType: 'ssh' })))
  },
  getAgentErrorMessage: (error, fallback) => error?.message || fallback,
  dataManageApi: { getCurrentTenantId: vi.fn().mockResolvedValue('original-tenant') }
}))
vi.mock('@/core/api', () => ({ apiService: { post: api.post } }))
vi.mock('@/core/auth', () => ({
  authService: { hasPermission: () => true, hasRole: () => true }
}))
vi.mock('@/composables/useJobPolling', () => ({ pollJobStatus: vi.fn() }))
let root, router
const page = () => root.findComponent(Page)
const state = () => page().vm.$.setupState
const rows = [
  { id: 'original-a', HOSTNAME: 'original-host-a', IP: '192.0.2.1' },
  { id: 'original-b', HOSTNAME: 'original-host-b', IP: '192.0.2.2' }
]
async function open(query = {}) {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/acm/info', component: Page },
      { ...ACM_ROUTE_DEFS.find(def => def.key === 'batches'), path: '/acm/batches' },
      { path: '/acm/automation', component: { template: '<div>连接凭据</div>' } },
      { path: '/acm/log', component: { template: '<div>操作日志</div>' } }
    ]
  })
  await router.push({ path: '/acm/info', query })
  await router.isReady()
  const Host = defineComponent({
    setup: () => () =>
      h(RouterView, null, {
        default: ({ Component, route }) =>
          h(KeepAlive, null, {
            default: () => h(Component, { key: route.path.replace(/\/$/, '') })
          })
      })
  })
  root = mount(Host, {
    global: {
      plugins: [router],
      directives: { loading() {} },
      stubs: {
        'router-view': false,
        'el-form': ElForm,
        'el-table': ElTable,
        'el-table-column': ElTableColumn,
        'el-form-item': { template: '<div><slot /></div>' },
        'el-button': {
          props: ['disabled', 'loading'],
          template: '<button :disabled="disabled || loading"><slot /></button>'
        },
        'el-tooltip': { template: '<span><slot /></span>' },
        'el-tag': { template: '<span><slot /></span>' },
        'el-dropdown': {
          name: 'ElDropdown',
          template: '<div><slot /><slot name="dropdown" /></div>'
        },
        'el-dropdown-menu': { template: '<div><slot /></div>' },
        transition: { template: '<div><slot /></div>' },
        ...Object.fromEntries(
          [
            'ElTabs',
            'ElTreeSelect',
            'ElTabPane',
            'ElSelect',
            'ElOption',
            'ElInput',
            'ElIcon',
            'ElLink',
            'ElPagination',
            'ElAlert',
            'ElDialog',
            'ElDrawer',
            'ElDropdownItem',
            'ElRadioGroup',
            'ElRadio',
            'ElSwitch',
            'ElRow',
            'ElCol',
            'ElProgress',
            'ElAvatar',
            'AssetSidebar',
            'AssetDetailDialog',
            'AssetEditDialog',
            'AssetHistoryDialog',
            'AutoEntryDialog',
            'ImportAssetDialog',
            'DeleteAssetImportDialog',
            'BatchEditDialog',
            'AddTagDialog',
            'AgentEnrollmentDialog',
            'AgentBatchCreateDialog',
            'AgentBatchPanel',
            'AddGroupDialog'
          ].map(name => [name, true])
        )
      }
    }
  })
  await flushPromises()
}
async function selectFirst() {
  const table = page()
    .findAllComponents(ElTable)
    .find(item => item.props('height') === '100%')
  await table.get('tbody tr input[type="checkbox"]').setValue(true)
  await flushPromises()
}
beforeEach(() => {
  Object.values(api).forEach(mock => mock.mockReset())
  api.getAssetTypes.mockResolvedValue({ records: [{ code: 'linux', title: 'Linux' }] })
  api.getAssetList.mockResolvedValue({ records: rows, total: 2 })
  api.getAttrValues.mockResolvedValue({ records: [] })
  api.getGroupList.mockResolvedValue({ records: [] })
  api.getTagList.mockResolvedValue({ records: [] })
  vi.spyOn(ElMessage, 'info').mockImplementation(() => {})
  vi.spyOn(ElMessage, 'error').mockImplementation(() => {})
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
})
afterEach(() => {
  root?.unmount()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('设备清单只消费自身路由IP', () => {
  it('Agent 下拉支持生成安装命令，默认系统跟随设备类型且保留列表上下文', async () => {
    await open({ ip: '192.0.2.1' })
    const context = state()
    context.currentType = 'windows'
    await flushPromises()
    await selectFirst()
    context.currentPage = 3
    const reads = api.getAssetList.mock.calls.length
    const dropdown = page().find('[command="enroll"]')
    expect(dropdown.exists()).toBe(true)
    page().findAllComponents({ name: 'ElDropdown' })[0].vm.$emit('command', 'enroll')
    await flushPromises()
    const dialog = page().findComponent({ name: 'AgentEnrollmentDialog' })
    expect(dialog.props('modelValue')).toBe(true)
    expect(dialog.props('mode')).toBe('enroll')
    expect(dialog.props('defaultTargetOs')).toBe('windows')
    expect(router.currentRoute.value.query).toEqual({ ip: '192.0.2.1' })
    expect(context.currentPage).toBe(3)
    expect(context.selectedRows.map(row => row.id)).toEqual(['original-a'])
    expect(api.getAssetList).toHaveBeenCalledTimes(reads)
  })

  it('在设备清单内打开和关闭批次抽屉，保留筛选、页码和勾选', async () => {
    await open({ ip: '192.0.2.1' })
    await selectFirst()
    const context = state()
    context.currentPage = 3
    const reads = api.getAssetList.mock.calls.length
    context.openAgentBatches('batch-1')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/acm/info')
    expect(router.currentRoute.value.query).toEqual({ ip: '192.0.2.1', agentView: 'batches', batchId: 'batch-1' })
    expect(context.agentBatchVisible).toBe(true)
    expect(context.agentBatchId).toBe('batch-1')
    context.openAgentBatches()
    await flushPromises()
    expect(context.agentBatchVisible).toBe(true)
    expect(context.agentBatchId).toBe('')
    expect(context.currentPage).toBe(3)
    expect(context.selectedRows.map(row => row.id)).toEqual(['original-a'])
    expect(api.getAssetList).toHaveBeenCalledTimes(reads)
    context.agentBatchVisible = false
    await flushPromises()
    expect(context.agentBatchVisible).toBe(false)
    expect(router.currentRoute.value.query).toEqual({ ip: '192.0.2.1' })
    context.handleBatchDrawerClosed()
    await flushPromises()
    expect(context.currentPage).toBe(3)
    expect(context.selectedRows.map(row => row.id)).toEqual(['original-a'])
    expect(api.getAssetList).toHaveBeenCalledTimes(reads + 1)
  })
  it('旧批量纳管链接转入设备清单抽屉，左侧不再提供独立入口', async () => {
    await open()
    const definition = ACM_ROUTE_DEFS.find(def => def.key === 'batches')
    expect(definition.navLabel).toBeUndefined()
    await router.push({ path: '/acm/batches', query: { batchId: 'legacy-batch' } })
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/acm/info')
    expect(state().agentBatchVisible).toBe(true)
    expect(state().agentBatchId).toBe('legacy-batch')
  })
  it('抽屉中的冲突入口打开待处理 Agent，并保留设备选择', async () => {
    await open({ agentView: 'batches', batchId: 'batch-1' })
    await selectFirst()
    state().openBatchPendingAgents()
    await flushPromises()
    expect(state().agentBatchVisible).toBe(false)
    expect(state().agentEnrollmentVisible).toBe(true)
    expect(state().selectedRows.map(row => row.id)).toEqual(['original-a'])
  })
  it('批次冲突链接可直接打开待处理 Agent', async () => {
    await open({ agentMode: 'pending' })
    expect(state().agentEnrollmentVisible).toBe(true)
    expect(page().findComponent({ name: 'AgentEnrollmentDialog' }).props('mode')).toBe('pending')
    state().agentEnrollmentVisible = false
    await flushPromises()
    state().handleAgentActionCommand('enroll')
    await flushPromises()
    expect(page().findComponent({ name: 'AgentEnrollmentDialog' }).props('mode')).toBe('enroll')
  })
  it('缓存切到带IP的凭据/日志页面不读取设备，也不清真实勾选与原搜索页码', async () => {
    await open({ ip: '192.0.2.1' })
    await selectFirst()
    const context = state()
    context.currentPage = 3
    expect(context.selectedRows.map(row => row.id)).toEqual(['original-a'])
    const reads = api.getAssetList.mock.calls.length
    await router.push({ path: '/acm/automation', query: { ip: 'other-credential-host' } })
    await flushPromises()
    await router.push({ path: '/acm/log', query: { ip: 'other-log-host' } })
    await flushPromises()
    expect(context.searchText).toBe('192.0.2.1')
    expect(context.currentPage).toBe(3)
    expect(context.selectedRows.map(row => row.id)).toEqual(['original-a'])
    expect(api.getAssetList).toHaveBeenCalledTimes(reads)
    expect(api.post).not.toHaveBeenCalled()
  })
  it('主动带IP返回自身路由才查询，回首页并沿原规则清旧上下文选择', async () => {
    await open()
    await selectFirst()
    const context = state()
    context.currentPage = 3
    const reads = api.getAssetList.mock.calls.length
    await router.push({ path: '/acm/automation', query: { ip: '192.0.2.2' } })
    await flushPromises()
    expect(context.selectedRows).toHaveLength(1)
    await router.push({ path: '/acm/info', query: { ip: '192.0.2.2' } })
    await flushPromises()
    expect(state()).toBe(context)
    expect(context.currentPage).toBe(1)
    expect(context.searchText).toBe('192.0.2.2')
    expect(context.selectedRows).toEqual([])
    expect(api.getAssetList).toHaveBeenCalledTimes(reads + 1)
    const [params, options] = api.getAssetList.mock.lastCall
    expect(params.assetType).toBe('linux')
    expect(options.page).toBe(1)
    expect(options.filter).toContain('192.0.2.2')
  })
  it('自身IP变化和尾斜线继续查询；移除IP保持原不清空手动条件的规则', async () => {
    await open({ ip: '192.0.2.1' })
    const reads = api.getAssetList.mock.calls.length
    await router.replace({ path: '/acm/info/', query: { ip: '192.0.2.2' } })
    await flushPromises()
    expect(state().searchText).toBe('192.0.2.2')
    expect(api.getAssetList).toHaveBeenCalledTimes(reads + 1)
    await router.replace({ path: '/acm/info/', query: {} })
    await flushPromises()
    expect(state().searchText).toBe('192.0.2.2')
    expect(api.getAssetList).toHaveBeenCalledTimes(reads + 1)
  })
  it('自身无关query字段变化不重复读取或清已选，搜索表单阻止原生提交', async () => {
    await open({ ip: '192.0.2.1' })
    await selectFirst()
    const reads = api.getAssetList.mock.calls.length
    await router.replace({ path: '/acm/info', query: { ip: '192.0.2.1', display: 'same-context' } })
    await flushPromises()
    expect(api.getAssetList).toHaveBeenCalledTimes(reads)
    expect(state().selectedRows.map(row => row.id)).toEqual(['original-a'])
    const event = new Event('submit', { bubbles: true, cancelable: true })
    page().get('form').element.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })
})
