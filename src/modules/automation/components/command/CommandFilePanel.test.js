import { flushPromises, shallowMount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { api, jaoApi, feedback, confirm } = vi.hoisted(() => ({
  api: {
    readRemoteFile: vi.fn(),
    writeRemoteFile: vi.fn(),
    getRemoteFileResult: vi.fn(),
    fetchRemoteFileHistory: vi.fn(),
    fetchRemoteFileHistoryDetail: vi.fn()
  },
  jaoApi: {
    getAcmCiTypesAuto: vi.fn(),
    searchAcmByAttr: vi.fn()
  },
  feedback: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
  confirm: vi.fn()
}))

vi.mock('@/modules/automation/api/command', () => api)
vi.mock('@/modules/automation/api/jao', () => jaoApi)
vi.mock('@/modules/automation/utils/reportDownload', () => ({
  downloadRunReport: vi.fn(),
  extractBlobErrorMessage: vi.fn()
}))
vi.mock('@/core/i18n', () => ({ t: key => key }))
vi.mock('element-plus', () => ({ ElMessage: feedback, ElMessageBox: { confirm } }))
vi.mock('vue-codemirror', () => ({ Codemirror: { template: '<div />' } }))

import CommandFilePanel from './CommandFilePanel.vue'

const hostA = { key: 'a', value: '10.0.0.1', assetType: 'linux' }
const hostB = { key: 'b', value: '10.0.0.2', assetType: 'linux' }
const hostC = { key: 'c', value: '10.0.0.3', assetType: 'linux' }
const path = '/etc/example.conf'
const md5 = 'a'.repeat(32)
const writtenMd5 = 'b'.repeat(32)

function existingFile(host, fields = {}) {
  return { host: host.value, path, status: 'OK', encoding: 'UTF-8', md5, content: 'original', ...fields }
}

function response(files, fields = {}) {
  return { data: { finished: true, files, ...fields } }
}

function writtenFile(host) {
  return { host: host.value, path, status: 'WRITTEN', md5: writtenMd5 }
}

function acmResponse(...hosts) {
  return {
    data: hosts.map(host => ({ id: host.key, IP: host.value, assetType: host.assetType }))
  }
}

function historyVersion(host, fields = {}) {
  return {
    path,
    hosts: host.value,
    content: 'history v1',
    encoding: 'UTF-8',
    ...fields
  }
}

function deferredResponse() {
  let resolve
  const promise = new Promise(resolvePromise => { resolve = resolvePromise })
  return { promise, resolve }
}

describe('CommandFilePanel', () => {
  let wrapper

  function mountPanel(hosts = [hostA]) {
    wrapper = shallowMount(CommandFilePanel, {
      props: { hosts },
      global: {
        directives: { loading: () => {} },
        stubs: {
          ...Object.fromEntries([
            'el-input', 'el-tag', 'el-empty', 'el-table', 'el-table-column', 'el-result', 'el-select',
            'el-option', 'el-alert', 'el-drawer', 'el-pagination', 'el-descriptions', 'el-descriptions-item',
            'el-checkbox'
          ].map(name => [name, true])),
          'el-dialog': {
            props: ['title', 'showClose', 'closeOnPressEscape'],
            template: `<div :data-dialog-title="title" :data-show-close="showClose"
                :data-close-on-escape="closeOnPressEscape">
              <slot /><slot name="footer" />
            </div>`
          },
          'el-checkbox-group': {
            props: ['disabled'],
            template: '<div class="checkboxes" :data-disabled="disabled"><slot /></div>'
          }
        }
      }
    })
    return wrapper.vm.$.setupState
  }

  beforeEach(() => {
    vi.resetAllMocks()
    confirm.mockResolvedValue('confirm')
  })

  afterEach(() => {
    vi.useRealTimers()
    wrapper?.unmount()
  })

  it('creates only on the host that returned NOT_FOUND', async () => {
    const panel = mountPanel([hostA, hostB])
    api.readRemoteFile.mockResolvedValue(response([
      existingFile(hostA),
      { host: hostB.value, path, status: 'NOT_FOUND' }
    ]))
    api.writeRemoteFile.mockResolvedValue(response([writtenFile(hostB)]))

    await panel.handleRead(path)
    panel.selectHostResult(panel.hostFiles[1])
    await panel.confirmNewFile(panel.activeFileResult)
    panel.updateEditorContent('new file')
    await panel.handleSave()

    expect(api.writeRemoteFile).toHaveBeenCalledWith({
      hosts: [hostB], path, encoding: 'UTF-8', content: 'new file'
    })
    expect(panel.hostFiles[0].content).toBe('original')
  })

  it('batches matching results and sends the new MD5 on the next save', async () => {
    const panel = mountPanel([hostA, hostB, hostC])
    api.readRemoteFile.mockResolvedValue(response([
      existingFile(hostA), existingFile(hostB), existingFile(hostC, { path: '/home/c/example.conf' })
    ]))
    api.writeRemoteFile.mockResolvedValue(response([writtenFile(hostA), writtenFile(hostB)]))

    await panel.handleRead('~/example.conf')
    panel.updateEditorContent('first revision')
    await panel.handleSave()
    panel.updateEditorContent('second revision')
    await panel.handleSave()

    expect(api.writeRemoteFile).toHaveBeenNthCalledWith(1, {
      hosts: [hostA, hostB], path, encoding: 'UTF-8', content: 'first revision', expectedMd5: md5
    })
    expect(api.writeRemoteFile).toHaveBeenNthCalledWith(2, {
      hosts: [hostA, hostB], path, encoding: 'UTF-8', content: 'second revision', expectedMd5: writtenMd5
    })
  })

  it('requires a fresh read after changing selected hosts', async () => {
    const panel = mountPanel()
    api.readRemoteFile.mockResolvedValue(response([existingFile(hostA)]))

    await panel.handleRead(path)
    await wrapper.setProps({ hosts: [hostB] })
    await panel.handleSave()

    expect(api.writeRemoteFile).not.toHaveBeenCalled()
  })

  it('invalidates the previous target when reading another path fails', async () => {
    const panel = mountPanel()
    api.readRemoteFile.mockResolvedValueOnce(response([existingFile(hostA)]))
      .mockRejectedValueOnce(new Error('Cannot read file'))

    await panel.handleRead(path)
    await panel.handleRead('/etc/unavailable')
    await panel.handleSave()

    expect(api.writeRemoteFile).not.toHaveBeenCalled()
  })

  it('forces only the matching host with the original path and submitted content', async () => {
    const panel = mountPanel([hostA, hostB])
    api.readRemoteFile.mockResolvedValue(response([existingFile(hostA), existingFile(hostB)]))
    api.writeRemoteFile.mockResolvedValueOnce(response([
      writtenFile(hostA),
      { host: hostB.value, path, status: 'CHANGED' }
    ])).mockResolvedValueOnce(response([writtenFile(hostB)]))

    await panel.handleRead(path)
    panel.updateEditorContent('submitted content')
    await panel.handleSave()
    panel.editorContent = 'later draft'
    await panel.handleForceOverwrite()
    await flushPromises()

    expect(api.writeRemoteFile).toHaveBeenNthCalledWith(2, {
      hosts: [hostB], path, encoding: 'UTF-8', content: 'submitted content'
    })
    expect(panel.isDirty).toBe(true)
  })

  it('never falls back to a different selected host when handling a conflict', async () => {
    const panel = mountPanel()
    api.readRemoteFile.mockResolvedValue(response([existingFile(hostA)]))
    api.writeRemoteFile.mockResolvedValue(response([{ host: hostA.value, path, status: 'CHANGED' }]))

    await panel.handleRead(path)
    await panel.handleSave()
    await wrapper.setProps({ hosts: [hostB] })
    await panel.handleForceOverwrite()

    expect(api.writeRemoteFile).toHaveBeenCalledTimes(1)
  })

  it('reads the historical version target before allowing an ordinary save', async () => {
    const panel = mountPanel()
    const historicalPath = '/etc/historical.conf '
    const target = existingFile(hostA, { path: historicalPath, md5: writtenMd5 })
    api.readRemoteFile.mockResolvedValueOnce(response([existingFile(hostA)]))
      .mockResolvedValueOnce(response([target]))
    api.writeRemoteFile.mockResolvedValue(response([{ ...writtenFile(hostA), path: historicalPath }]))

    await panel.handleRead(path)
    await panel.handleLoadHistoryToEditor(historyVersion(hostA, {
      path: historicalPath, content: 'history', encoding: 'GBK'
    }))
    await panel.handleSave()

    expect(api.readRemoteFile).toHaveBeenLastCalledWith({ hosts: [hostA], path: historicalPath })
    expect(api.writeRemoteFile).toHaveBeenCalledWith({
      hosts: [hostA], path: historicalPath, content: 'history', encoding: 'GBK', expectedMd5: writtenMd5
    })
  })

  it('tracks and reverts an encoding change when loading identical historical text', async () => {
    const panel = mountPanel()
    api.readRemoteFile.mockResolvedValue(response([existingFile(hostA)]))

    await panel.handleLoadHistoryToEditor(historyVersion(hostA, {
      content: 'original', encoding: 'GBK'
    }))
    expect(panel.isDirty).toBe(true)

    panel.handleRevertEdits()
    expect(panel.editorEncoding).toBe('UTF-8')
    expect(panel.isDirty).toBe(false)
  })

  it('blocks reading and edits while saving and retains CRLF and UTF-16 BOM', async () => {
    const panel = mountPanel()
    api.readRemoteFile.mockResolvedValue(response([
      existingFile(hostA, { encoding: 'UTF-16LE', content: '\uFEFFone\r\ntwo\r\n' })
    ]))
    let finishWrite
    api.writeRemoteFile.mockReturnValue(new Promise(resolve => { finishWrite = resolve }))

    await panel.handleRead(path)
    expect(panel.editorDisplayContent).toBe('\uFEFFone\ntwo\n')
    panel.updateEditorContent('\uFEFFedited\ntwo\n')
    const save = panel.handleSave()
    await panel.handleRead('/etc/other.conf')
    panel.updateEditorContent('a later edit')
    finishWrite(response([writtenFile(hostA)]))
    await save

    expect(api.readRemoteFile).toHaveBeenCalledTimes(1)
    expect(api.writeRemoteFile).toHaveBeenCalledWith(expect.objectContaining({
      content: '\uFEFFedited\r\ntwo\r\n',
      encoding: 'UTF-16LE'
    }))
    expect(panel.savedContent).toBe('\uFEFFedited\r\ntwo\r\n')
    expect(panel.saving).toBe(false)
  })

  it('reports failure when the API confirms no write', async () => {
    const panel = mountPanel()
    api.readRemoteFile.mockResolvedValue(response([existingFile(hostA)]))
    api.writeRemoteFile.mockResolvedValue(response([], { error: 'Remote write failed' }))

    await panel.handleRead(path)
    panel.updateEditorContent('unsaved change')
    await panel.handleSave()

    expect(feedback.error).toHaveBeenCalledWith('Remote write failed')
    expect(feedback.success).not.toHaveBeenCalled()
    expect(panel.isDirty).toBe(true)
  })

  it('does not accept a write result for another path as the new baseline', async () => {
    const panel = mountPanel()
    api.readRemoteFile.mockResolvedValue(response([existingFile(hostA)]))
    api.writeRemoteFile.mockResolvedValue(response([{ ...writtenFile(hostA), path: '/etc/other.conf' }]))

    await panel.handleRead(path)
    panel.updateEditorContent('unsaved change')
    await panel.handleSave()

    expect(feedback.success).not.toHaveBeenCalled()
    expect(panel.activeFileResult.path).toBe(path)
    expect(panel.currentMd5).toBe(md5)
    expect(panel.isDirty).toBe(true)
  })

  it('lets the server check encoded GBK size', async () => {
    const panel = mountPanel()
    api.readRemoteFile.mockResolvedValue(response([existingFile(hostA, { encoding: 'GBK' })]))
    api.writeRemoteFile.mockResolvedValue(response([writtenFile(hostA)]))

    await panel.handleRead(path)
    panel.updateEditorContent('\u6c49'.repeat(400000))
    await panel.handleSave()

    expect(api.writeRemoteFile).toHaveBeenCalledTimes(1)
    expect(feedback.error).not.toHaveBeenCalled()
  })

  it('rolls back only the host associated with the history record instead of all outer selected hosts', async () => {
    const panel = mountPanel([hostA, hostB])
    api.readRemoteFile.mockResolvedValue(response([existingFile(hostA), existingFile(hostB)]))
    jaoApi.searchAcmByAttr.mockResolvedValue(acmResponse(hostB))
    api.writeRemoteFile.mockResolvedValue(response([writtenFile(hostB)]))

    await panel.handleRead(path)
    panel.handleConfirmRollback({
      id: 1,
      path,
      hosts: hostB.value,
      content: 'rolled back content',
      encoding: 'UTF-8',
      createdTime: '2026-12-10T03:15:11'
    })

    expect(panel.rollbackDialogVisible).toBe(true)
    expect(panel.rollbackCandidateIps).toEqual([hostB.value])
    expect(panel.selectedRollbackHostIps).toEqual([hostB.value])

    await panel.executeRollback()

    expect(jaoApi.searchAcmByAttr).toHaveBeenCalledWith('linux', 'IP', [hostB.value])
    expect(api.writeRemoteFile).toHaveBeenCalledTimes(1)
    expect(api.writeRemoteFile).toHaveBeenCalledWith({
      hosts: [hostB],
      path,
      content: 'rolled back content',
      encoding: 'UTF-8'
    })
    expect(panel.hostFiles.find(f => f.host === hostA.value)?.content).toBe('original')
    expect(panel.hostFiles.find(f => f.host === hostB.value)?.content).toBe('rolled back content')
  })

  it('can roll back a host outside the selection without enabling ordinary saves to it', async () => {
    const panel = mountPanel([hostA])
    jaoApi.searchAcmByAttr.mockResolvedValue(acmResponse(hostB))
    api.writeRemoteFile.mockResolvedValue(response([writtenFile(hostB)]))

    panel.handleConfirmRollback({
      id: 2,
      path,
      hosts: hostB.value,
      content: 'history v1',
      encoding: 'UTF-8',
      createdTime: '2026-12-10T03:15:11'
    })
    await panel.executeRollback()

    expect(jaoApi.searchAcmByAttr).toHaveBeenCalledWith('linux', 'IP', [hostB.value])
    expect(api.writeRemoteFile).toHaveBeenCalledWith({
      hosts: [hostB],
      path,
      content: 'history v1',
      encoding: 'UTF-8'
    })
    expect(panel.writeTargets).toEqual([])
    panel.updateEditorContent('a later draft')
    await panel.handleSave()
    expect(api.writeRemoteFile).toHaveBeenCalledTimes(1)
  })

  it('keeps both outer host tabs and the rollback report after the automatic refresh', async () => {
    const panel = mountPanel([hostA, hostB])
    const otherPath = '/root/sjxy_time_check.txt'
    api.readRemoteFile
      .mockResolvedValueOnce(response([existingFile(hostA), existingFile(hostB)]))
      .mockResolvedValueOnce(response([
        existingFile(hostA, { path: otherPath, content: 'hostA content' }),
        existingFile(hostB, { path: otherPath, content: 'rolled back content', md5: writtenMd5 })
      ], { runId: 'automatic-read' }))
    jaoApi.searchAcmByAttr.mockResolvedValue(acmResponse(hostB))
    api.writeRemoteFile.mockResolvedValue(response(
      [{ ...writtenFile(hostB), path: otherPath }],
      { runId: 'rollback-write' }
    ))

    await panel.handleRead(path)
    panel.handleConfirmRollback({
      id: 3,
      path: otherPath,
      hosts: hostB.value,
      content: 'rolled back content',
      encoding: 'UTF-8',
      createdTime: '2026-12-10T03:15:11'
    })
    await panel.executeRollback()

    expect(api.writeRemoteFile).toHaveBeenCalledWith({
      hosts: [hostB],
      path: otherPath,
      content: 'rolled back content',
      encoding: 'UTF-8'
    })
    expect(api.readRemoteFile).toHaveBeenLastCalledWith({
      hosts: [hostA, hostB],
      path: otherPath
    })
    expect(panel.hostFiles).toHaveLength(2)
    expect(panel.activeHostKey).toBe(hostB.value)
    expect(panel.editorContent).toBe('rolled back content')
    expect(panel.lastRunId).toBe('rollback-write')
  })

  it('restricts a historical draft to its associated hosts even when an unrelated file matches', async () => {
    const panel = mountPanel([hostA, hostB, hostC])
    api.readRemoteFile.mockResolvedValue(response([
      existingFile(hostA), existingFile(hostB), existingFile(hostC)
    ]))
    api.writeRemoteFile.mockResolvedValue(response([writtenFile(hostB), writtenFile(hostC)]))

    await panel.handleLoadHistoryToEditor(historyVersion(hostB, {
      hosts: `${hostB.value},${hostC.value}`,
      content: 'associated draft'
    }))

    expect(api.readRemoteFile).toHaveBeenCalledWith({ hosts: [hostB, hostC], path })
    expect(panel.activeHostKey).toBe(hostB.value)
    expect(panel.editorContent).toBe('associated draft')

    await panel.handleSave()
    expect(api.writeRemoteFile).toHaveBeenCalledWith({
      hosts: [hostB, hostC],
      path,
      content: 'associated draft',
      encoding: 'UTF-8',
      expectedMd5: md5
    })
  })

  it('does not load a history version into an unrelated selected host', async () => {
    const panel = mountPanel([hostA])
    api.readRemoteFile.mockResolvedValue(response([existingFile(hostA)]))

    await panel.handleRead(path)
    await panel.handleLoadHistoryToEditor(historyVersion(hostB))

    expect(api.readRemoteFile).toHaveBeenCalledTimes(1)
    expect(panel.activeHostKey).toBe(hostA.value)
    expect(panel.editorContent).toBe('original')
  })

  it('does not apply historical content when the requested path resolves to a different file', async () => {
    const panel = mountPanel([hostB])
    api.readRemoteFile.mockResolvedValue(response([existingFile(hostB, { path: '/etc/other.conf' })]))

    await panel.handleLoadHistoryToEditor(historyVersion(hostB, { content: 'historical version' }))

    expect(panel.editorContent).toBe('original')
    expect(feedback.warning).toHaveBeenCalledWith('automation.remoteFile.historyReadRequired')
  })

  it('refuses to overwrite if two inventory assets match the historical IP', async () => {
    const panel = mountPanel([hostA, hostB])
    jaoApi.searchAcmByAttr.mockResolvedValue(acmResponse(hostB, { ...hostB, key: 'another-asset' }))

    panel.handleConfirmRollback(historyVersion(hostB))
    await panel.executeRollback()

    expect(jaoApi.searchAcmByAttr).toHaveBeenCalledWith('linux', 'IP', [hostB.value])
    expect(api.writeRemoteFile).not.toHaveBeenCalled()
    expect(feedback.error).toHaveBeenCalled()
  })

  it('drops an in-flight rollback confirmation after its dialog closes', async () => {
    const panel = mountPanel([hostB])
    const lookup = deferredResponse()
    jaoApi.searchAcmByAttr.mockReturnValue(lookup.promise)
    api.writeRemoteFile.mockResolvedValue(response([writtenFile(hostB)]))

    panel.handleConfirmRollback(historyVersion(hostB))
    const rollback = panel.executeRollback()
    expect(panel.resolvingRollbackHosts).toBe(true)
    await wrapper.vm.$nextTick()
    const dialog = wrapper.get('[data-dialog-title="automation.remoteFile.rollback"]')
    expect(dialog.attributes('data-show-close')).toBe('false')
    expect(dialog.attributes('data-close-on-escape')).toBe('false')
    expect(dialog.get('.checkboxes').attributes('data-disabled')).toBe('true')

    panel.rollbackDialogVisible = false
    lookup.resolve(acmResponse(hostB))
    await rollback

    expect(api.writeRemoteFile).not.toHaveBeenCalled()
  })

  it('does not replace the latest rollback confirmation with an older history response', async () => {
    const panel = mountPanel([hostA, hostB])
    const older = deferredResponse()
    const newer = deferredResponse()
    api.fetchRemoteFileHistoryDetail.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise)

    panel.historyDrawerVisible = true
    const openingOlder = panel.handleRollbackHistoryRow({ id: 1 })
    const openingNewer = panel.handleRollbackHistoryRow({ id: 2 })
    newer.resolve({ data: historyVersion(hostB, { id: 2 }) })
    await openingNewer
    older.resolve({ data: historyVersion(hostA, { id: 1 }) })
    await openingOlder

    expect(panel.pendingRollbackDetail.id).toBe(2)
    expect(panel.selectedRollbackHostIps).toEqual([hostB.value])
  })

  it('does not open a rollback confirmation after the history drawer closes', async () => {
    const panel = mountPanel([hostB])
    const detail = deferredResponse()
    api.fetchRemoteFileHistoryDetail.mockReturnValue(detail.promise)

    panel.historyDrawerVisible = true
    await wrapper.vm.$nextTick()
    const openRollback = panel.handleRollbackHistoryRow({ id: 1 })
    panel.historyDrawerVisible = false
    await wrapper.vm.$nextTick()
    detail.resolve({ data: historyVersion(hostB) })
    await openRollback

    expect(panel.rollbackDialogVisible).toBe(false)
  })

  it('does not offer rollback when history omits file content', async () => {
    const panel = mountPanel([hostB])

    panel.handleConfirmRollback(historyVersion(hostB, { content: null }))
    await panel.executeRollback()

    expect(panel.rollbackDialogVisible).toBe(false)
    expect(api.writeRemoteFile).not.toHaveBeenCalled()
    expect(feedback.error).toHaveBeenCalledWith('automation.remoteFile.historyContentUnavailable')
  })

  it('does not refresh a rollback path on hosts selected after the write started', async () => {
    const panel = mountPanel([hostA, hostB])
    const write = deferredResponse()
    api.readRemoteFile.mockResolvedValue(response([existingFile(hostA), existingFile(hostB)]))
    jaoApi.searchAcmByAttr.mockResolvedValue(acmResponse(hostB))
    api.writeRemoteFile.mockReturnValue(write.promise)

    panel.handleConfirmRollback(historyVersion(hostB))
    const rollback = panel.executeRollback()
    await flushPromises()
    expect(api.writeRemoteFile).toHaveBeenCalledTimes(1)
    await wrapper.setProps({ hosts: [hostA, hostC] })
    write.resolve(response([writtenFile(hostB)]))
    await rollback

    const readHostKeys = api.readRemoteFile.mock.calls.flatMap(([request]) =>
      request.hosts.map(host => host.key)
    )
    expect(readHostKeys).not.toContain(hostC.key)
  })

  it('rejects reading when pre-selected host groups or tags remain in selection', async () => {
    const groupItem = { key: '/prod/web', value: 'web', assetType: 'linux', runType: 'group' }
    const panel = mountPanel([hostA, groupItem])

    await panel.handleRead(path)

    expect(api.readRemoteFile).not.toHaveBeenCalled()
    expect(feedback.warning).toHaveBeenCalledWith('automation.remoteFile.selectConcreteHosts')
  })

  it('queries all compatible dynamic CI types on rollback without treating darwin as Windows or bypassing uniqueness', async () => {
    const kylinHost = { key: 'kylin-1', value: '10.0.0.8', assetType: 'kylin' }
    const panel = mountPanel([hostA])
    jaoApi.getAcmCiTypesAuto.mockResolvedValue({
      data: { linux: {}, kylin: {}, darwin: {}, windows: {} }
    })
    jaoApi.searchAcmByAttr.mockImplementation(ciType => {
      if (ciType === 'kylin') return Promise.resolve(acmResponse(kylinHost))
      return Promise.resolve(acmResponse())
    })
    api.writeRemoteFile.mockResolvedValue(response([writtenFile(kylinHost)]))

    panel.handleConfirmRollback(historyVersion(kylinHost))
    await panel.executeRollback()

    expect(jaoApi.searchAcmByAttr).toHaveBeenCalledWith('linux', 'IP', [kylinHost.value])
    expect(jaoApi.searchAcmByAttr).toHaveBeenCalledWith('kylin', 'IP', [kylinHost.value])
    expect(jaoApi.searchAcmByAttr).toHaveBeenCalledWith('darwin', 'IP', [kylinHost.value])
    expect(jaoApi.searchAcmByAttr).not.toHaveBeenCalledWith('windows', 'IP', expect.anything())
    expect(api.writeRemoteFile).toHaveBeenCalledWith({
      hosts: [kylinHost],
      path,
      content: 'history v1',
      encoding: 'UTF-8'
    })
  })

  it('blocks rollback when the same IP matches two different compatible CI types even if one is selected in console', async () => {
    const kylinDuplicate = { key: 'kylin-b', value: hostB.value, assetType: 'kylin' }
    const panel = mountPanel([hostB])
    jaoApi.getAcmCiTypesAuto.mockResolvedValue({
      data: { linux: {}, kylin: {} }
    })
    jaoApi.searchAcmByAttr.mockImplementation(ciType => {
      if (ciType === 'linux') return Promise.resolve(acmResponse(hostB))
      if (ciType === 'kylin') return Promise.resolve(acmResponse(kylinDuplicate))
      return Promise.resolve(acmResponse())
    })

    panel.handleConfirmRollback(historyVersion(hostB))
    await panel.executeRollback()

    expect(api.writeRemoteFile).not.toHaveBeenCalled()
    expect(feedback.error).toHaveBeenCalled()
  })

  it('reloads only the conflict host and merges it while keeping already written and other-path host tabs', async () => {
    const otherHostPath = '/home/c/example.conf'
    const refreshedMd5 = 'c'.repeat(32)
    const panel = mountPanel([hostA, hostB, hostC])
    api.readRemoteFile
      .mockResolvedValueOnce(
        response([
          existingFile(hostA),
          existingFile(hostB),
          existingFile(hostC, { path: otherHostPath, content: 'hostC file' })
        ])
      )
      .mockResolvedValueOnce(
        response([existingFile(hostB, { content: 'remote updated', md5: refreshedMd5 })])
      )
    api.writeRemoteFile.mockResolvedValueOnce(
      response([writtenFile(hostA), { host: hostB.value, path, status: 'CHANGED', md5: refreshedMd5 }])
    )

    await panel.handleRead('~/example.conf')
    panel.updateEditorContent('local edit')
    await panel.handleSave()
    expect(panel.conflictDialogVisible).toBe(true)

    panel.handleReloadFromConflict()
    await flushPromises()

    expect(api.readRemoteFile).toHaveBeenLastCalledWith({ hosts: [hostB], path })
    expect(panel.hostFiles).toHaveLength(3)
    expect(panel.hostFiles.find(f => f.host === hostA.value)?.status).toBe('WRITTEN')
    expect(panel.hostFiles.find(f => f.host === hostC.value)?.path).toBe(otherHostPath)
    expect(panel.activeHostKey).toBe(hostB.value)
    expect(panel.editorContent).toBe('remote updated')
    expect(panel.currentMd5).toBe(refreshedMd5)
  })

  it('asks for confirmation before discarding unsaved edits when switching host tabs', async () => {
    const panel = mountPanel([hostA, hostB])
    api.readRemoteFile.mockResolvedValue(
      response([existingFile(hostA), existingFile(hostB, { content: 'hostB original' })])
    )

    await panel.handleRead(path)
    panel.updateEditorContent('unsaved draft on hostA')
    expect(panel.isDirty).toBe(true)

    confirm.mockRejectedValueOnce('cancel')
    await panel.selectHostResult(panel.hostFiles[1])
    expect(panel.activeHostKey).toBe(hostA.value)
    expect(panel.editorContent).toBe('unsaved draft on hostA')

    confirm.mockResolvedValueOnce('confirm')
    await panel.selectHostResult(panel.hostFiles[1])
    expect(panel.activeHostKey).toBe(hostB.value)
    expect(panel.editorContent).toBe('hostB original')
    expect(panel.isDirty).toBe(false)
  })

  it('bounds foreground polling by wall-clock time, marks timed-out writes as pending, and allows resuming', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-10T00:00:00Z'))

    const panel = mountPanel([hostA])
    api.readRemoteFile.mockResolvedValue(response([existingFile(hostA)]))
    api.writeRemoteFile.mockResolvedValue({ data: { runId: 'slow-write-1', finished: false } })
    api.getRemoteFileResult.mockImplementation(async () => {
      // Simulate each poll request taking 65s of wall-clock time so 3 polls exceed the 3-minute budget
      vi.setSystemTime(new Date(Date.now() + 65_000))
      return { data: { runId: 'slow-write-1', finished: false } }
    })

    await panel.handleRead(path)
    panel.updateEditorContent('updated content')
    const savePromise = panel.handleSave()
    await vi.runAllTimersAsync()
    await savePromise

    expect(api.getRemoteFileResult.mock.calls.length).toBeLessThanOrEqual(4)
    expect(feedback.warning).toHaveBeenCalledWith('automation.remoteFile.writePollTimeoutPending')
    expect(feedback.error).not.toHaveBeenCalled()
    expect(panel.lastRunId).toBe('slow-write-1')
    expect(panel.pendingWriteConfirmation).toBe(true)

    // Blocks duplicate save submissions while the write result is still pending confirmation
    await panel.handleSave()
    expect(api.writeRemoteFile).toHaveBeenCalledTimes(1)

    // Resuming the pending poll fetches the completed result and updates the baseline MD5
    api.getRemoteFileResult.mockResolvedValueOnce(
      response([writtenFile(hostA)], { runId: 'slow-write-1' })
    )
    await panel.handleResumePendingPoll()

    expect(panel.pendingWriteConfirmation).toBe(false)
    expect(panel.currentMd5).toBe(writtenMd5)
    expect(panel.isDirty).toBe(false)
    expect(feedback.success).toHaveBeenCalledWith('automation.remoteFile.savedSuccess')
  })

  it('keeps other outer host tabs visible when loading a single-host history version while restricting saves to associated hosts', async () => {
    const panel = mountPanel([hostA, hostB])
    api.readRemoteFile
      .mockResolvedValueOnce(response([existingFile(hostA), existingFile(hostB)]))
      .mockResolvedValueOnce(response([existingFile(hostA)]))
    api.writeRemoteFile.mockResolvedValue(response([writtenFile(hostA)]))

    await panel.handleRead(path)
    await panel.handleLoadHistoryToEditor(historyVersion(hostA, { content: 'historical draft for A' }))

    // 两台主机标签页都保留可见，但保存目标仅限历史记录关联的 hostA
    expect(panel.hostFiles).toHaveLength(2)
    expect(panel.activeHostKey).toBe(hostA.value)
    expect(panel.editorContent).toBe('historical draft for A')
    expect(panel.writeTargets).toEqual([hostA])

    await panel.handleSave()
    expect(api.writeRemoteFile).toHaveBeenCalledWith({
      hosts: [hostA],
      path,
      content: 'historical draft for A',
      encoding: 'UTF-8',
      expectedMd5: md5
    })
    expect(panel.hostFiles).toHaveLength(2)
    expect(panel.hostFiles.find(f => f.host === hostB.value)?.content).toBe('original')

    // 切换到另一台主机标签后可正常查看与保存该主机
    await panel.selectHostResult(panel.hostFiles.find(f => f.host === hostB.value))
    expect(panel.activeHostKey).toBe(hostB.value)
    expect(panel.writeTargets).toEqual([hostB])
  })
})
