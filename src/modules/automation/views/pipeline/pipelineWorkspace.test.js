import { beforeEach, describe, expect, it } from 'vitest'
import { usePipelineWorkspace } from './pipelineWorkspace.js'

const workspaceNamespace = 'koreops.pipeline-workspace.v1'
const legacyNamespace = 'koreops.pipeline-demo.v1'

function workspaceData(id) {
  return {
    pipelines: [],
    runs: [{ id }],
    groups: [{ id }],
    flowEdits: { [id]: { versions: [] } },
    customPlugins: [{ id }]
  }
}

function saveWorkspace(key, data) {
  window.localStorage.setItem(key, JSON.stringify(data))
}

function readWorkspace(key) {
  return JSON.parse(window.localStorage.getItem(key))
}

beforeEach(() => {
  window.localStorage.clear()
})

describe('pipeline workspace storage', () => {
  it('copies the existing user workspace to the new key and only writes to the new key', () => {
    const login = 'workspace-migration'
    const legacyKey = `${legacyNamespace}:${login}`
    const newKey = `${workspaceNamespace}:${login}`
    const existing = workspaceData('user')
    const unscoped = workspaceData('unscoped')
    saveWorkspace(legacyKey, existing)
    saveWorkspace(legacyNamespace, unscoped)

    const workspace = usePipelineWorkspace(login)

    expect(workspace.value).toEqual(existing)
    expect(readWorkspace(newKey)).toEqual(existing)
    workspace.value.runs.push({ id: 'new-build' })
    expect(readWorkspace(newKey).runs).toEqual([{ id: 'user' }, { id: 'new-build' }])
    expect(readWorkspace(legacyKey)).toEqual(existing)
    expect(readWorkspace(legacyNamespace)).toEqual(unscoped)
  })

  it('prefers data already stored at the new key', () => {
    const login = 'workspace-current'
    const newKey = `${workspaceNamespace}:${login}`
    const current = workspaceData('current')
    saveWorkspace(newKey, current)
    saveWorkspace(`${legacyNamespace}:${login}`, workspaceData('legacy'))
    saveWorkspace(legacyNamespace, workspaceData('unscoped'))

    expect(usePipelineWorkspace(login).value).toEqual(current)
    expect(readWorkspace(newKey)).toEqual(current)
  })

  it('falls back to the unscoped legacy workspace when there is no user workspace', () => {
    const login = 'workspace-unscoped'
    const existing = workspaceData('unscoped')
    saveWorkspace(legacyNamespace, existing)

    expect(usePipelineWorkspace(login).value).toEqual(existing)
    expect(readWorkspace(`${workspaceNamespace}:${login}`)).toEqual(existing)
  })

  it('receives updates across tabs using the new key', () => {
    const login = 'workspace-cross-tab'
    const newKey = `${workspaceNamespace}:${login}`
    const remote = workspaceData('remote')
    saveWorkspace(newKey, workspaceData('local'))
    const workspace = usePipelineWorkspace(login)

    window.dispatchEvent(
      new window.StorageEvent('storage', {
        key: newKey,
        newValue: JSON.stringify(remote)
      })
    )

    expect(workspace.value).toEqual(remote)
  })
})
