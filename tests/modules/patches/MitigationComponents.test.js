import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { KeepAlive, computed, defineComponent, h, inject, provide, ref } from 'vue'
import { deferred } from './helpers/hostDialogTestUtils'
import { notifyMitigationChanged } from '@/modules/patches/utils/mitigation'

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  getDetail: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  addItems: vi.fn(),
  removeItems: vi.fn(),
  delete: vi.fn(),
  push: vi.fn(),
  confirm: vi.fn(),
  messageSuccess: vi.fn(),
  messageWarning: vi.fn(),
  messageError: vi.fn(),
  messageInfo: vi.fn()
}))

vi.mock('@/modules/patches/api', () => ({
  mitigationApi: {
    list: mocks.list,
    getDetail: mocks.getDetail,
    create: mocks.create,
    update: mocks.update,
    addItems: mocks.addItems,
    removeItems: mocks.removeItems,
    delete: mocks.delete
  }
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push }),
  useRoute: () => ({ query: {} })
}))

vi.mock('element-plus', () => ({
  ElMessage: {
    success: mocks.messageSuccess,
    warning: mocks.messageWarning,
    error: mocks.messageError,
    info: mocks.messageInfo
  },
  ElMessageBox: {
    confirm: mocks.confirm
  }
}))

import MarkMitigationDialog from '@/modules/patches/components/mitigation/MarkMitigationDialog.vue'
import MitigationDetailDrawer from '@/modules/patches/components/mitigation/MitigationDetailDrawer.vue'
import MitigationManagePage from '@/modules/patches/views/MitigationManagePage.vue'

const FormStub = defineComponent({
  name: 'ElForm',
  setup(_props, { slots, expose }) {
    expose({
      validate: vi.fn(() => Promise.resolve(true)),
      clearValidate: vi.fn()
    })
    return () => h('form', slots.default?.())
  }
})

const TableStub = defineComponent({
  name: 'ElTable',
  props: ['data'],
  emits: ['selection-change'],
  setup(props, { slots, expose }) {
    provide(
      'tableRows',
      computed(() => props.data || [])
    )
    expose({ clearSelection: vi.fn() })
    return () =>
      h('div', { class: 'el-table-stub' }, [
        slots.default?.(),
        !(props.data && props.data.length) ? slots.empty?.() : null
      ])
  }
})

const TableColumnStub = defineComponent({
  name: 'ElTableColumn',
  props: ['prop', 'label', 'type'],
  setup(props, { slots }) {
    const rows = inject('tableRows', computed(() => []))
    return () =>
      h('div', { 'data-column': props.prop || props.label || props.type }, [
        props.label,
        ...rows.value.map(row =>
          h('div', { class: 'cell-item' }, slots.default ? slots.default({ row }) : String(row[props.prop] ?? ''))
        )
      ])
  }
})

const InputStub = defineComponent({
  name: 'ElInput',
  inheritAttrs: false,
  props: ['modelValue'],
  emits: ['update:modelValue'],
  setup(props, { emit, attrs }) {
    return () =>
      h('input', {
        placeholder: attrs.placeholder,
        value: props.modelValue,
        onInput: event => emit('update:modelValue', event.target.value)
      })
  }
})

const ButtonStub = defineComponent({
  name: 'ElButton',
  props: ['disabled', 'loading'],
  emits: ['click'],
  setup(props, { slots, emit, attrs }) {
    return () =>
      h(
        'button',
        {
          ...attrs,
          type: 'button',
          disabled: props.disabled,
          onClick: event => emit('click', event)
        },
        slots.default?.()
      )
  }
})

const commonGlobal = {
  directives: { loading: () => {} },
  stubs: {
    'el-dialog': {
      name: 'ElDialog',
      props: ['modelValue', 'title', 'showClose', 'beforeClose'],
      emits: ['update:modelValue'],
      template:
        '<div v-if="modelValue" class="el-dialog-stub" :data-show-close="String(showClose)"><div>{{ title }}</div><slot /><slot name="footer" /></div>'
    },
    'el-drawer': {
      props: ['modelValue', 'title'],
      template: '<div v-if="modelValue" class="el-drawer-stub"><div>{{ title }}</div><slot /></div>'
    },
    'el-form': FormStub,
    'el-form-item': { props: ['label'], template: '<div><label>{{ label }}</label><slot /></div>' },
    'el-input': InputStub,
    'el-button': ButtonStub,
    'el-radio-group': {
      name: 'ElRadioGroup',
      props: ['modelValue'],
      emits: ['update:modelValue', 'change'],
      template: '<div class="el-radio-group-stub"><slot /></div>'
    },
    'el-radio-button': { props: ['value'], template: '<button type="button"><slot /></button>' },
    'el-select': {
      name: 'ElSelect',
      props: ['modelValue'],
      emits: ['update:modelValue'],
      template: '<div class="el-select-stub"><slot /></div>'
    },
    'el-option': { props: ['label', 'value'], template: '<div><slot>{{ label }}</slot></div>' },
    'el-table': TableStub,
    'el-table-column': TableColumnStub,
    'el-descriptions': { template: '<div><slot /></div>' },
    'el-descriptions-item': {
      props: ['label'],
      template: '<div><span>{{ label }}</span><slot /></div>'
    },
    'el-tag': { template: '<span class="el-tag-stub"><slot /></span>' },
    'el-link': {
      emits: ['click'],
      template: '<a href="javascript:void(0)" @click="$emit(\'click\')"><slot /></a>'
    },
    'el-tooltip': { props: ['content'], template: '<span :title="content"><slot /></span>' },
    'el-empty': { props: ['description'], template: '<div>{{ description }}<slot /></div>' },
    'el-icon': { template: '<span><slot /></span>' },
    CveLinkList: { props: ['cves'], template: '<span>{{ (cves || []).join(",") }}</span>' }
  }
}

const wrappers = []

beforeEach(() => {
  vi.clearAllMocks()
  mocks.list.mockResolvedValue([])
  mocks.confirm.mockResolvedValue('confirm')
})

afterEach(() => {
  wrappers.splice(0).forEach(w => w.unmount())
})

describe('MarkMitigationDialog', () => {
  it('打开时加载已有方案，新建方案提交调用 create 接口', async () => {
    mocks.list.mockResolvedValue([{ id: 3, name: '已有方案A', hostCount: 2, cveCount: 1 }])
    mocks.create.mockResolvedValue({ id: 9, name: '关闭 sshd 端口转发' })

    const wrapper = mount(MarkMitigationDialog, {
      props: {
        modelValue: false,
        statusIds: ['s1', 's2'],
        selectedRows: [
          { host_key: '10.0.0.1', vul_id: 'CVE-2024-6387' },
          { host_key: '10.0.0.2', vul_id: 'CVE-2024-6387' }
        ]
      },
      global: commonGlobal
    })
    wrappers.push(wrapper)

    await wrapper.setProps({ modelValue: true })
    await flushPromises()

    expect(mocks.list).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('2')
    expect(wrapper.text()).toContain('涉及 2 台主机、1 个 CVE')
    expect(wrapper.text()).toContain('默认扫描结果和相关统计将不再包含这些漏洞')
    expect(wrapper.text()).toContain('移除全部关联后')

    const inputs = wrapper.findAll('input')
    await inputs[0].setValue('关闭 sshd 端口转发')
    await inputs[1].setValue('AllowTcpForwarding no')

    const submitBtn = wrapper.findAll('button').find(btn => btn.text().includes('确定标记'))
    await submitBtn.trigger('click')
    await flushPromises()

    expect(mocks.create).toHaveBeenCalledWith({
      name: '关闭 sshd 端口转发',
      content: 'AllowTcpForwarding no',
      statusIds: ['s1', 's2']
    })
    expect(wrapper.emitted('success')).toBeTruthy()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([false])
  })

  it('切换为关联已有方案并提交调用 addItems 接口', async () => {
    mocks.list.mockResolvedValue([
      {
        id: 7,
        name: '关闭 sshd 端口转发',
        content: 'sshd_config 设置 AllowTcpForwarding no',
        hostCount: 5,
        cveCount: 1,
        createdBy: 'admin'
      }
    ])
    mocks.addItems.mockResolvedValue(2)

    const wrapper = mount(MarkMitigationDialog, {
      props: {
        modelValue: false,
        statusIds: ['s1', 's2']
      },
      global: commonGlobal
    })
    wrappers.push(wrapper)

    await wrapper.setProps({ modelValue: true })
    await flushPromises()

    await wrapper.findComponent({ name: 'ElRadioGroup' }).vm.$emit('update:modelValue', 'existing')
    await flushPromises()
    await wrapper.findComponent({ name: 'ElSelect' }).vm.$emit('update:modelValue', 7)
    await flushPromises()

    expect(wrapper.text()).toContain('sshd_config 设置 AllowTcpForwarding no')

    const submitBtn = wrapper.findAll('button').find(btn => btn.text().includes('确定标记'))
    await submitBtn.trigger('click')
    await flushPromises()

    expect(mocks.addItems).toHaveBeenCalledWith(7, ['s1', 's2'])
    expect(mocks.messageSuccess).toHaveBeenCalledWith(
      expect.stringContaining('已成功关联 2 条漏洞')
    )
    expect(wrapper.emitted('success')).toBeTruthy()
  })

  it('提交期间禁用关闭且旧提交完成后不会关闭重新打开的弹窗', async () => {
    const firstSubmit = deferred()
    mocks.list.mockResolvedValue([])
    mocks.create.mockReturnValueOnce(firstSubmit.promise)

    const wrapper = mount(MarkMitigationDialog, {
      props: {
        modelValue: false,
        statusIds: ['s1']
      },
      global: commonGlobal
    })
    wrappers.push(wrapper)

    await wrapper.setProps({ modelValue: true })
    await flushPromises()

    const inputs = wrapper.findAll('input')
    await inputs[0].setValue('方案A')

    const submitBtn = wrapper.findAll('button').find(btn => btn.text().includes('确定标记'))
    await submitBtn.trigger('click')
    await flushPromises()

    // 提交期间 showClose 为 false 且 emit update:modelValue(false) 被拦截
    const dialogStub = wrapper.findComponent({ name: 'ElDialog' })
    expect(dialogStub.attributes('data-show-close')).toBe('false')
    dialogStub.vm.$emit('update:modelValue', false)
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')).toBeFalsy()

    // 即使父组件强制关闭并重开弹窗选中新批次，旧请求完成也不应触发 success 或关闭新弹窗
    await wrapper.setProps({ modelValue: false })
    await wrapper.setProps({ modelValue: true, statusIds: ['s2'] })
    await flushPromises()

    firstSubmit.resolve({ id: 11, name: '方案A' })
    await flushPromises()

    expect(wrapper.emitted('success')).toBeFalsy()
    expect(wrapper.emitted('update:modelValue')).toBeFalsy()
  })
})

describe('MitigationDetailDrawer', () => {
  it('展示关联记录（含已不在扫描结果中的 null 字段）并支持移除关联', async () => {
    mocks.getDetail.mockResolvedValue({
      mitigation: {
        id: 3,
        name: '关闭 sshd 端口转发',
        content: 'sshd_config 设置 AllowTcpForwarding no 并重启 sshd',
        createdBy: 'admin',
        createdAt: '2026-12-10 11:20:00'
      },
      items: [
        {
          id: 101,
          hostId: 'IMmtvf',
          hostKey: '192.168.1.144',
          vulId: 'CVE-2024-6387',
          severity: 'important',
          patchStatus: 'is_mitigated',
          createdBy: 'admin',
          createdAt: '2026-12-10 11:20:00'
        },
        {
          id: 102,
          hostId: 'OFFLINE1',
          hostKey: null,
          vulId: 'CVE-2024-0001',
          severity: null,
          patchStatus: null,
          createdBy: 'admin',
          createdAt: '2026-12-10 11:21:00'
        }
      ]
    })
    mocks.removeItems.mockResolvedValue(1)

    const wrapper = mount(MitigationDetailDrawer, {
      props: { modelValue: true, mitigationId: 3 },
      global: commonGlobal
    })
    wrappers.push(wrapper)
    await flushPromises()

    expect(mocks.getDetail).toHaveBeenCalledWith(3)
    expect(wrapper.text()).toContain('关闭 sshd 端口转发')
    expect(wrapper.text()).toContain('192.168.1.144')
    expect(wrapper.text()).toContain('CVE-2024-6387')
    expect(wrapper.text()).toContain('重要')
    expect(wrapper.text()).toContain('已规避')
    expect(wrapper.text()).toContain('已不在扫描结果')

    const removeBtn = wrapper.findAll('button').find(btn => btn.text().trim() === '移除')
    await removeBtn.trigger('click')
    await flushPromises()

    expect(mocks.confirm).toHaveBeenCalled()
    expect(mocks.removeItems).toHaveBeenCalledWith(3, [101])
    expect(wrapper.emitted('changed')).toBeTruthy()
  })

  it('切换方案加载失败时不残留上一条方案数据且不可编辑', async () => {
    mocks.getDetail.mockResolvedValueOnce({
      mitigation: { id: 1, name: '方案A', content: 'A说明', createdBy: 'admin' },
      items: [{ id: 101, hostId: 'h1', hostKey: '10.0.0.1', vulId: 'CVE-2024-0001' }]
    })
    mocks.getDetail.mockRejectedValueOnce({ response: { data: { error: '方案B不存在' } } })

    const wrapper = mount(MitigationDetailDrawer, {
      props: { modelValue: true, mitigationId: 1 },
      global: commonGlobal
    })
    wrappers.push(wrapper)
    await flushPromises()

    expect(wrapper.text()).toContain('方案A')
    expect(wrapper.findAll('button').some(btn => btn.text().includes('编辑方案'))).toBe(true)

    await wrapper.setProps({ modelValue: false })
    await wrapper.setProps({ modelValue: true, mitigationId: 2 })
    await flushPromises()

    expect(wrapper.text()).not.toContain('方案A')
    expect(wrapper.text()).not.toContain('10.0.0.1')
    expect(wrapper.text()).toContain('方案B不存在')
    expect(wrapper.findAll('button').some(btn => btn.text().includes('编辑方案'))).toBe(false)
    expect(wrapper.emitted('edit')).toBeFalsy()
  })
})

describe('MitigationManagePage', () => {
  it('加载方案列表并执行删除二次确认（提示恢复为未修复）', async () => {
    mocks.list.mockResolvedValue([
      {
        id: 3,
        name: '关闭 sshd 端口转发',
        content: 'sshd_config 设置 AllowTcpForwarding no',
        createdBy: 'admin',
        createdAt: '2026-12-10 11:20:00',
        updatedBy: null,
        updatedAt: null,
        hostCount: 12,
        cveCount: 2
      }
    ])
    mocks.delete.mockResolvedValue(null)

    const wrapper = mount(MitigationManagePage, { global: commonGlobal })
    wrappers.push(wrapper)
    await flushPromises()

    expect(mocks.list).toHaveBeenCalledWith({ keyword: '' })
    expect(wrapper.text()).toContain('关闭 sshd 端口转发')
    expect(wrapper.text()).toContain('12')

    const deleteBtn = wrapper.findAll('button').find(btn => btn.text().trim() === '删除')
    await deleteBtn.trigger('click')
    await flushPromises()

    expect(mocks.confirm).toHaveBeenCalledWith(
      expect.stringContaining('关联的漏洞将恢复为未修复'),
      '删除规避方案',
      expect.any(Object)
    )
    expect(mocks.delete).toHaveBeenCalledWith(3)
    expect(mocks.messageSuccess).toHaveBeenCalledWith('规避方案已删除')
  })

  it('编辑规避方案名称与说明调用 update 接口', async () => {
    mocks.list.mockResolvedValue([
      {
        id: 3,
        name: '旧方案名称',
        content: '旧措施说明',
        createdBy: 'admin',
        createdAt: '2026-12-10 11:20:00',
        hostCount: 1,
        cveCount: 1
      }
    ])
    mocks.update.mockResolvedValue({ id: 3, name: '新方案名称', content: '新措施说明' })

    const wrapper = mount(MitigationManagePage, { global: commonGlobal })
    wrappers.push(wrapper)
    await flushPromises()

    const editBtn = wrapper.findAll('button').find(btn => btn.text().trim() === '编辑')
    await editBtn.trigger('click')
    await flushPromises()

    const dialogInputs = wrapper.find('.el-dialog-stub').findAll('input')
    await dialogInputs[0].setValue('新方案名称')
    await dialogInputs[1].setValue('新措施说明')

    const saveBtn = wrapper
      .find('.el-dialog-stub')
      .findAll('button')
      .find(btn => btn.text().trim() === '保存')
    await saveBtn.trigger('click')
    await flushPromises()

    expect(mocks.update).toHaveBeenCalledWith(3, {
      name: '新方案名称',
      content: '新措施说明'
    })
    expect(mocks.messageSuccess).toHaveBeenCalledWith('规避方案更新成功')
  })

  it('较慢的旧搜索结果不会覆盖重置后的列表', async () => {
    const initialList = [{ id: 1, name: '方案1' }, { id: 2, name: '方案2' }]
    const slowSearch = deferred()
    mocks.list
      .mockResolvedValueOnce(initialList)
      .mockReturnValueOnce(slowSearch.promise)
      .mockResolvedValueOnce(initialList)

    const wrapper = mount(MitigationManagePage, { global: commonGlobal })
    wrappers.push(wrapper)
    await flushPromises()

    const searchInput = wrapper.find('input')
    await searchInput.setValue('方案1')
    const searchBtn = wrapper.findAll('button').find(btn => btn.text().includes('搜索'))
    await searchBtn.trigger('click')

    const resetBtn = wrapper.findAll('button').find(btn => btn.text().includes('重置'))
    await resetBtn.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('方案1')
    expect(wrapper.text()).toContain('方案2')

    // 旧搜索后返回，不应覆盖重置后的全部列表
    slowSearch.resolve([{ id: 1, name: '方案1' }])
    await flushPromises()

    expect(wrapper.text()).toContain('方案1')
    expect(wrapper.text()).toContain('方案2')
  })

  it('跨页发生规避变更后，keep-alive 缓存页重新激活时自动刷新列表', async () => {
    mocks.list
      .mockResolvedValueOnce([{ id: 1, name: '旧方案', hostCount: 1, cveCount: 1 }])
      .mockResolvedValueOnce([{ id: 1, name: '旧方案', hostCount: 3, cveCount: 2 }])

    const active = ref(true)
    const HostWrapper = defineComponent({
      setup() {
        return () => h(KeepAlive, null, { default: () => (active.value ? h(MitigationManagePage) : null) })
      }
    })

    const wrapper = mount(HostWrapper, { global: commonGlobal })
    wrappers.push(wrapper)
    await flushPromises()

    expect(mocks.list).toHaveBeenCalledTimes(1)

    // 切走标签页并模拟在漏洞明细页新建/追加规避方案
    active.value = false
    await flushPromises()
    notifyMitigationChanged()

    // 切回规避方案管理页应自动重新拉取最新数据
    active.value = true
    await flushPromises()

    expect(mocks.list).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('3')
  })
})
