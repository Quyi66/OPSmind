import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
  get: vi.fn(() => Promise.resolve({ data: [] })),
  post: vi.fn(() => Promise.resolve({ data: {} })),
  put: vi.fn(() => Promise.resolve({ data: {} })),
  delete: vi.fn(() => Promise.resolve({ data: null }))
}))

vi.mock('@/core/api', () => ({
  apiService: apiMocks,
  getJaoOperationLogs: vi.fn()
}))

import { mitigationApi, patchScanApi, vulnerabilityApi } from '@/modules/patches/api'
import { PATCHES_ROUTE_DEFS } from '@/modules/patches/routes'
import { patchesModule } from '@/modules/patches'
import { getPatchStatusText, getPatchStatusType } from '@/modules/patches/composables/useFormatters'
import { PATCH_STATUS, PATCH_STATUS_LABELS, PATCH_STATUS_STYLES } from '@/modules/patches/constants'
import {
  extractMitigationErrorMessage,
  extractPatchStatusIdsFromRows,
  formatMitigationPatchStatus,
  getMitigationPatchStatusTagType,
  parseMitigationNames
} from '@/modules/patches/utils/mitigation'

describe('漏洞规避方案 API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('列表接口支持按 keyword 模糊匹配且不分页', async () => {
    apiMocks.get.mockResolvedValueOnce({
      data: [{ id: 3, name: '关闭 sshd 端口转发', hostCount: 12, cveCount: 2 }]
    })

    const res = await mitigationApi.list({ keyword: 'sshd' })
    expect(apiMocks.get).toHaveBeenCalledWith('/secops/api/secops/v2/cve/mitigation?keyword=sshd')
    expect(res).toEqual([{ id: 3, name: '关闭 sshd 端口转发', hostCount: 12, cveCount: 2 }])

    apiMocks.get.mockResolvedValueOnce({ data: [] })
    await mitigationApi.list({ keyword: '   ' })
    expect(apiMocks.get).toHaveBeenLastCalledWith('/secops/api/secops/v2/cve/mitigation')
  })

  it('详情接口按 id 获取方案信息与关联记录列表', async () => {
    const detailPayload = {
      mitigation: { id: 3, type: 'mitigation', name: '关闭 sshd 端口转发', content: 'AllowTcpForwarding no' },
      items: [{ id: 101, hostId: 'IMmtvf', hostKey: '192.168.1.144', vulId: 'CVE-2024-6387', patchStatus: 'is_mitigated' }]
    }
    apiMocks.get.mockResolvedValueOnce({ data: detailPayload })

    const res = await mitigationApi.getDetail(3)
    expect(apiMocks.get).toHaveBeenCalledWith('/secops/api/secops/v2/cve/mitigation/3')
    expect(res).toEqual(detailPayload)
  })

  it('新建方案并关联漏洞发送 name / content / statusIds', async () => {
    const created = { id: 5, type: 'mitigation', name: '临时禁用服务', content: 'systemctl stop foo' }
    apiMocks.post.mockResolvedValueOnce({ data: created })

    const res = await mitigationApi.create({
      name: '临时禁用服务',
      content: 'systemctl stop foo',
      statusIds: ['id-1', 'id-2']
    })

    expect(apiMocks.post).toHaveBeenCalledWith('/secops/api/secops/v2/cve/mitigation', {
      name: '临时禁用服务',
      content: 'systemctl stop foo',
      statusIds: ['id-1', 'id-2']
    })
    expect(res).toEqual(created)
  })

  it('修改方案名称和说明调用 PUT /{id}', async () => {
    const updated = { id: 3, name: '新名称', content: '新说明' }
    apiMocks.put.mockResolvedValueOnce({ data: updated })

    const res = await mitigationApi.update(3, { name: '新名称', content: '新说明' })
    expect(apiMocks.put).toHaveBeenCalledWith('/secops/api/secops/v2/cve/mitigation/3', {
      name: '新名称',
      content: '新说明'
    })
    expect(res).toEqual(updated)
  })

  it('追加关联与移除关联正确返回计数（包含 0）', async () => {
    apiMocks.post.mockResolvedValueOnce({ data: 0 })
    const added = await mitigationApi.addItems(3, ['id-3'])
    expect(apiMocks.post).toHaveBeenCalledWith('/secops/api/secops/v2/cve/mitigation/3/items', {
      statusIds: ['id-3']
    })
    expect(added).toBe(0)

    apiMocks.post.mockResolvedValueOnce({ data: 2 })
    const removed = await mitigationApi.removeItems(3, [101, 102])
    expect(apiMocks.post).toHaveBeenCalledWith(
      '/secops/api/secops/v2/cve/mitigation/3/items/remove',
      { itemIds: [101, 102] }
    )
    expect(removed).toBe(2)
  })

  it('删除方案调用 DELETE /{id} 并返回 null', async () => {
    apiMocks.delete.mockResolvedValueOnce({ data: null })

    const res = await mitigationApi.delete(3)
    expect(apiMocks.delete).toHaveBeenCalledWith('/secops/api/secops/v2/cve/mitigation/3')
    expect(res).toBeNull()
  })

  it('单机漏洞列表调用 /v2/cve/host-cve-list，多主机查询与导出默认不传状态、回看时透传 is_mitigated', async () => {
    apiMocks.get.mockResolvedValueOnce({
      data: [{ id: 'row-1', vul_id: 'CVE-2024-6387', patch_status: '未修复' }]
    })
    const hostRes = await patchScanApi.getMachineCVEList({ host_id: 'host-1' })
    expect(apiMocks.get).toHaveBeenCalledWith('/secops/api/secops/v2/cve/host-cve-list?host_id=host-1')
    expect(hostRes.data.records).toHaveLength(1)
    expect(hostRes.data.records[0].patch_status).toBe('未修复')

    apiMocks.get.mockResolvedValueOnce({ data: { content: [], totalElements: 0 } })
    await vulnerabilityApi.getVulnerabilityList({ patch_status: 'all', page: 0, size: 20 })
    expect(apiMocks.get).toHaveBeenLastCalledWith(
      '/secops/api/secops/v2/cve/patch-by-cves?page=0&size=20'
    )

    apiMocks.get.mockResolvedValueOnce({
      data: {
        content: [
          {
            id: 'row-2',
            vul_id: 'CVE-2024-6387',
            patch_status: '已规避',
            mitigation: '方案A；方案B'
          }
        ],
        totalElements: 1
      }
    })
    const mitigatedRes = await vulnerabilityApi.getVulnerabilityList({
      patch_status: 'is_mitigated',
      page: 0,
      size: 20
    })
    expect(apiMocks.get).toHaveBeenLastCalledWith(
      '/secops/api/secops/v2/cve/patch-by-cves?patch_status=is_mitigated&page=0&size=20'
    )
    expect(mitigatedRes.data.records[0].mitigation).toBe('方案A；方案B')

    apiMocks.get.mockResolvedValueOnce({ data: new Blob() })
    await vulnerabilityApi.exportVulnerabilityList({ patch_status: 'all' })
    expect(apiMocks.get).toHaveBeenLastCalledWith(
      '/secops/api/secops/v2/cve/patch-by-cves/export',
      { responseType: 'blob' }
    )

    apiMocks.get.mockResolvedValueOnce({ data: new Blob() })
    await vulnerabilityApi.exportVulnerabilityList({ patch_status: 'is_mitigated' })
    expect(apiMocks.get).toHaveBeenLastCalledWith(
      '/secops/api/secops/v2/cve/patch-by-cves/export?patch_status=is_mitigated',
      { responseType: 'blob' }
    )
  })
})

describe('漏洞规避方案工具函数与状态映射', () => {
  it('按文档映射原始补丁状态码为中文并支持 null', () => {
    expect(formatMitigationPatchStatus('is_mitigated')).toBe('已规避')
    expect(formatMitigationPatchStatus('no_repair')).toBe('未修复')
    expect(formatMitigationPatchStatus('is_repair')).toBe('已修复')
    expect(formatMitigationPatchStatus('is_repair_artificial')).toBe('人工已修复')
    expect(formatMitigationPatchStatus('repair_faild')).toBe('修复失败')
    expect(formatMitigationPatchStatus(null)).toBe('-')
    expect(getMitigationPatchStatusTagType('is_mitigated')).toBe('primary')
  })

  it('通用格式化与常量支持已规避状态', () => {
    expect(PATCH_STATUS.MITIGATED).toBe('MITIGATED')
    expect(PATCH_STATUS_LABELS[PATCH_STATUS.MITIGATED]).toBe('已规避')
    expect(PATCH_STATUS_STYLES[PATCH_STATUS.MITIGATED]).toBe('primary')
    expect(getPatchStatusText('已规避')).toBe('已规避')
    expect(getPatchStatusText('is_mitigated')).toBe('已规避')
    expect(getPatchStatusType('已规避')).toBe('primary')
    expect(getPatchStatusType('is_mitigated')).toBe('primary')
  })

  it('仅按全角分号拆分规避方案名称，保留名称中的半角分号', () => {
    expect(parseMitigationNames(null)).toEqual([])
    expect(parseMitigationNames('隔离入口;保留内网')).toEqual(['隔离入口;保留内网'])
    expect(
      parseMitigationNames('关闭 sshd 端口转发；隔离入口;保留内网；关闭 sshd 端口转发')
    ).toEqual(['关闭 sshd 端口转发', '隔离入口;保留内网'])
  })

  it('提取 statusIds 与 HTTP 400 error 消息', () => {
    expect(
      extractPatchStatusIdsFromRows([
        { id: '101' },
        { patch_status_id: '102' },
        { patch_status_ids: '101, 103' },
        { patchStatusIds: ['104'] }
      ])
    ).toEqual(['101', '102', '103', '104'])

    expect(
      extractMitigationErrorMessage({ response: { status: 400, data: { error: '方案名称已存在' } } })
    ).toBe('方案名称已存在')
    expect(extractMitigationErrorMessage({}, '默认错误')).toBe('默认错误')
  })
})

describe('规避方案路由与侧边菜单注册', () => {
  it('在漏洞管理分组下注册规避方案页面', () => {
    const routeDef = PATCHES_ROUTE_DEFS.find(def => def.key === 'mitigationManage')
    expect(routeDef).toBeDefined()
    expect(routeDef.path).toBe('mitigationManage')
    expect(routeDef.name).toBe('patches-mitigationManage')
    expect(routeDef.navLabel).toBe('规避方案')
    expect(routeDef.navGroup).toBe('vulnManage')
    expect(routeDef.platform).toBe('linux')

    const vulnGroup = patchesModule.navItems.find(item => item.key === 'vulnManage')
    expect(vulnGroup).toBeDefined()
    expect(vulnGroup.children.some(child => child.key === 'mitigationManage')).toBe(true)
  })
})
