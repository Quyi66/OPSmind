import { expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { KeepAlive, computed, defineComponent, h, ref } from 'vue'
import { RouterView, createMemoryHistory, createRouter } from 'vue-router'
import LinuxHostDetailPage from '@/modules/patches/views/LinuxHostDetailPage.vue'
import VulnerabilitiesTab from '@/modules/patches/components/host-detail/tabs/VulnerabilitiesTab.vue'
import MarkMitigationDialog from '@/modules/patches/components/mitigation/MarkMitigationDialog.vue'

const getMachineCVEList = vi.hoisted(() => vi.fn())
vi.mock('@/modules/patches/api', () => ({
  patchScanApi: { getMachineCVEList },
  rpmInfoApi: {},
  mitigationApi: {}
}))
vi.mock('@/modules/patches/composables/useHostDetail', () => ({
  useHostDetail: hostId => ({
    machineInfo: computed(() => ({ hostKey: hostId.value })),
    machineLoading: ref(false),
    loadMachineInfo: vi.fn()
  })
}))
vi.mock('@/modules/patches/components/host-detail/tabs/PatchesTab.vue', () => ({
  default: { template: '<div />' }
}))
vi.mock('@/modules/patches/components/host-detail/tabs/PackagesTab.vue', () => ({
  default: { template: '<div />' }
}))
vi.mock('@/modules/patches/components/patch-task/wizard/PatchInstallWizard.vue', () => ({
  default: { template: '<div />' }
}))

const Table = defineComponent({
  name: 'ElTable',
  props: ['data'],
  emits: ['select'],
  setup(_props, { expose, slots }) {
    expose({ clearSelection() {}, toggleRowSelection() {} })
    return () => h('div', slots.default?.())
  }
})

it('切换到另一台主机后只显示和提交当前主机的漏洞，并忽略上一台主机的迟到结果', async () => {
  const rowA = { id: 'status-a', vul_id: 'CVE-2026-0001' }
  const rowB = { id: 'status-b', vul_id: 'CVE-2026-0002' }
  const response = row => ({ data: { records: [row] } })
  const lateA = Promise.withResolvers()
  const pendingB = Promise.withResolvers()
  getMachineCVEList
    .mockResolvedValueOnce(response(rowA))
    .mockReturnValueOnce(lateA.promise)
    .mockReturnValueOnce(pendingB.promise)

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/hostDetail', name: 'patches-hostDetail', component: LinuxHostDetailPage },
      { path: '/mitigationManage', component: { template: '<div />' } }
    ]
  })
  await router.push('/hostDetail?host_id=A&tab=vulnerabilities')

  const CachedRoutes = defineComponent({
    setup: () => () => h(RouterView, null, {
      default: ({ Component, route }) => h(KeepAlive, null, {
        default: () => h(Component, { key: route.path })
      })
    })
  })
  const wrapper = mount(CachedRoutes, {
    global: {
      plugins: [router],
      directives: { loading() {} },
      stubs: {
        'router-view': false,
        'el-button': {
          props: ['disabled'],
          template: '<button :disabled="disabled"><slot /></button>'
        },
        'el-table': Table,
        'el-table-column': true,
        'el-breadcrumb-item': true,
        'el-breadcrumb': true,
        'el-tab-pane': true,
        'el-tabs': true,
        'el-icon': true,
        'el-option': true,
        'el-select': true,
        'el-popover': true,
        'el-tag': true,
        'el-tooltip': true,
        'el-pagination': true,
        RpmPackageDetailDialog: true,
        MarkMitigationDialog: true
      }
    }
  })

  const tab = () => wrapper.getComponent(VulnerabilitiesTab)
  const table = () => tab().getComponent({ name: 'ElTable' })
  const mark = () => tab().findAll('button').find(button => button.text().includes('标记规避'))
  try {
    await flushPromises()
    expect(table().props('data')).toEqual([rowA])
    table().vm.$emit('select', [rowA])
    await tab().get('button[title="刷新"]').trigger('click')

    await router.push('/mitigationManage')
    await flushPromises()
    await router.push('/hostDetail?host_id=B&tab=vulnerabilities')
    await flushPromises()
    expect(getMachineCVEList.mock.calls.map(([params]) => params.host_id)).toEqual(['A', 'A', 'B'])
    expect(table().props('data')).toEqual([])
    expect(mark().element.disabled).toBe(true)

    pendingB.resolve(response(rowB))
    await flushPromises()
    lateA.resolve(response(rowA))
    await flushPromises()
    expect(table().props('data')).toEqual([rowB])
    expect(mark().element.disabled).toBe(true)

    table().vm.$emit('select', [rowB])
    await flushPromises()
    await mark().trigger('click')
    expect(tab().getComponent(MarkMitigationDialog).props('statusIds')).toEqual(['status-b'])
  } finally {
    wrapper.unmount()
  }
})
