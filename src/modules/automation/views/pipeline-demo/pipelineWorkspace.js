import { effectScope, ref, watch } from 'vue'
import { createDemoSeed } from './pipelineDemoSeed.js'
import { normalizePipeline } from './pipelineDemoModel.js'

const workspaces = new Map()
const defaultNamespace = 'koreops.pipeline-demo.v1'

function upgradeWorkspaceData(raw) {
  const seed = createDemoSeed()
  const pipelines = (Array.isArray(raw?.pipelines) ? raw.pipelines : []).map(pipe =>
    normalizePipeline(pipe)
  )

  return {
    pipelines,
    runs: Array.isArray(raw?.runs) ? raw.runs : seed.runs,
    groups: Array.isArray(raw?.groups) ? raw.groups : seed.groups,
    flowEdits: raw?.flowEdits || {},
    customPlugins: Array.isArray(raw?.customPlugins) ? raw.customPlugins : []
  }
}

export function usePipelineWorkspace(login = 'session') {
  const key = `${defaultNamespace}:${login || 'session'}`
  if (!workspaces.has(key)) {
    let initial
    try {
      const saved = JSON.parse(localStorage.getItem(key) || localStorage.getItem(defaultNamespace))
      if (
        Array.isArray(saved?.pipelines) &&
        Array.isArray(saved?.runs) &&
        Array.isArray(saved?.groups)
      ) {
        initial = upgradeWorkspaceData(saved)
      }
    } catch {
      /* Keep the workspace usable when storage is unavailable. */
    }
    const data = ref(initial || { ...createDemoSeed(), flowEdits: {}, customPlugins: [] })
    let receiving = false
    // The workspace is shared across routes, so persistence outlives the view that first opens it.
    effectScope(true).run(() => {
      watch(
        data,
        value => {
          if (receiving) return
          try {
            localStorage.setItem(key, JSON.stringify(value))
          } catch {
            /* Keep in-memory edits. */
          }
        },
        { deep: true, flush: 'sync', immediate: true }
      )
    })
    workspaces.set(key, data)
    window.addEventListener('storage', event => {
      if (event.key !== key || !event.newValue) return
      try {
        const remote = JSON.parse(event.newValue)
        if (!['pipelines', 'runs', 'groups'].every(field => Array.isArray(remote[field]))) return
        receiving = true
        for (const field of ['pipelines', 'runs', 'groups']) {
          const previous = new Map(data.value[field].map(item => [item.id, item]))
          data.value[field].splice(
            0,
            data.value[field].length,
            ...remote[field].map(item =>
              previous.has(item.id) ? Object.assign(previous.get(item.id), item) : item
            )
          )
        }
        data.value.flowEdits = remote.flowEdits || {}
        data.value.customPlugins = Array.isArray(remote.customPlugins) ? remote.customPlugins : []
      } catch {
        /* Ignore incomplete external writes. */
      } finally {
        receiving = false
      }
    })
  }
  return workspaces.get(key)
}

export function resetPipelineWorkspace(login = 'session') {
  const workspace = usePipelineWorkspace(login)
  const fresh = createDemoSeed()
  workspace.value.pipelines = fresh.pipelines
  workspace.value.groups = fresh.groups
  workspace.value.runs = fresh.runs
  workspace.value.flowEdits = {}
  workspace.value.customPlugins = []
  return workspace
}
