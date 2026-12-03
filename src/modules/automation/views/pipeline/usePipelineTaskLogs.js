import { computed, onActivated, onDeactivated, reactive, ref, watch } from 'vue'
import { t } from '@/core/i18n'
import {
  fetchPipelineRunLogResult,
  fetchPipelineRunLogText,
  unwrapPipelineData
} from '@/modules/automation/api/pipeline'
import { ACTIVE_STATUSES } from './pipelineModel.js'

const RESULT_POLL_MS = 4000
const RETRY_MS = 2000
const MAX_ARCHIVE_ATTEMPTS = 3

function getRunIds(task) {
  return Array.isArray(task?.runIds) ? [...new Set(task.runIds)].filter(Boolean) : []
}

function getLogMode(task, buildActive) {
  if (buildActive && task?.status === 'running') return 'live'
  if (buildActive && (task?.status === 'pending' || ACTIVE_STATUSES.includes(task?.status)))
    return 'waiting'
  return 'archive'
}

function getLogChunk(data) {
  try {
    const payload = JSON.parse(data)
    if (typeof payload?.message === 'string') {
      return { batchId: payload.batchId || 'default', message: payload.message }
    }
  } catch {
    // 兼容控制台使用的纯文本分块。
  }
  return { batchId: 'default', message: data }
}

function subscribeToRunLog(runId, batches, onDisconnect) {
  const { protocol, host } = window.location
  const scheme = protocol === 'https:' ? 'wss:' : 'ws:'
  const url = `${scheme}//${host}/sjxy-ws/log/${encodeURIComponent(runId)}`
  let socket
  let reconnectTimer
  let stopped = false

  function scheduleReconnect() {
    if (stopped) return
    reconnectTimer = window.setTimeout(connect, RETRY_MS)
  }

  function connect() {
    if (stopped) return
    try {
      socket = new window.WebSocket(url)
    } catch {
      onDisconnect?.()
      scheduleReconnect()
      return
    }

    const connection = socket
    const replay = new Map(batches)
    let receivedOnThisSocket = false
    connection.onmessage = ({ data }) => {
      if (socket !== connection || typeof data !== 'string') return
      const { batchId, message } = getLogChunk(data)
      if (typeof message !== 'string' || !message) return
      receivedOnThisSocket = true

      // 重连可能从头重放，按分片跳过已收到的前缀。
      const previous = replay.get(batchId)
      if (previous?.startsWith(message)) {
        replay.set(batchId, previous.slice(message.length))
        return
      }
      replay.delete(batchId)
      const chunk =
        previous && message.startsWith(previous) ? message.slice(previous.length) : message
      batches.set(batchId, (batches.get(batchId) || '') + chunk)
    }
    connection.onclose = () => {
      if (socket !== connection) return
      socket = null
      if (!receivedOnThisSocket) {
        onDisconnect?.()
      }
      scheduleReconnect()
    }
  }

  connect()
  return () => {
    stopped = true
    window.clearTimeout(reconnectTimer)
    const connection = socket
    socket = null
    if (connection && connection.readyState <= window.WebSocket.OPEN) connection.close()
  }
}

async function readArchivedLog(runId) {
  const response = await fetchPipelineRunLogText(runId).catch(() => null)
  const text = unwrapPipelineData(response)
  return typeof text === 'string' ? text : null
}

function formatRunLog(runId, log, archivedText) {
  const text = archivedText?.trim() ? archivedText : log && [...log.batches.values()].join('\n')
  if (text) return [`=== RunLog ${runId} ===`, ...text.split(/\r?\n/)]
  return archivedText === null ? [t('pipelineRun.detail.logMissing', { runId })] : []
}

export function usePipelineTaskLogs(selectedTask, buildActive) {
  const logs = reactive(new Map())
  const visible = ref(true)
  const mode = computed(() => getLogMode(selectedTask.value, buildActive.value))
  const selectedRunIds = computed(() => getRunIds(selectedTask.value))
  const runIdsKey = computed(() => JSON.stringify(selectedRunIds.value))

  onActivated(() => {
    visible.value = true
  })
  onDeactivated(() => {
    visible.value = false
  })

  watch(
    [runIdsKey, mode, visible],
    ([, logMode, isVisible], _, onCleanup) => {
      const runIds = selectedRunIds.value
      if (!isVisible || !runIds.length || logMode === 'waiting') return
      const isLive = logMode === 'live'
      const entries = runIds.map(runId => {
        if (!logs.has(runId)) {
          logs.set(runId, {
            batches: new Map(),
            archivedText: undefined,
            result: null,
            resultComplete: false
          })
        }
        return { runId, log: logs.get(runId) }
      })
      let current = true
      let timer
      let attempts = 0
      const disconnect = isLive
        ? entries.map(({ runId, log }) => {
            const close = subscribeToRunLog(runId, log.batches, () => {
              if (!current || typeof log.archivedText === 'string') return
              void readArchivedLog(runId).then(text => {
                if (!current || typeof text !== 'string') return
                log.archivedText = text
                close()
              })
            })
            return close
          })
        : []

      onCleanup(() => {
        current = false
        window.clearTimeout(timer)
        disconnect.forEach(close => close())
      })

      async function refresh() {
        attempts += 1
        await Promise.all(
          entries.flatMap(({ runId, log }) => {
            const requests = []
            if (isLive || !log.resultComplete) {
              requests.push(
                fetchPipelineRunLogResult(runId)
                  .catch(() => null)
                  .then(response => {
                    if (!current || !response) return
                    log.result = unwrapPipelineData(response)
                    log.resultComplete = !isLive
                  })
              )
            }
            if (!isLive && typeof log.archivedText !== 'string') {
              requests.push(
                readArchivedLog(runId).then(text => {
                  if (current) log.archivedText = text
                })
              )
            }
            return requests
          })
        )
        if (!current) return
        if (isLive) {
          timer = window.setTimeout(refresh, RESULT_POLL_MS)
        } else if (
          attempts < MAX_ARCHIVE_ATTEMPTS &&
          entries.some(({ log }) => log.archivedText === null)
        ) {
          timer = window.setTimeout(refresh, RETRY_MS)
        }
      }

      void refresh()
    },
    { immediate: true }
  )

  const lines = computed(() =>
    selectedRunIds.value.flatMap(runId => {
      const log = logs.get(runId)
      const archived = mode.value === 'archive'
        ? log?.archivedText
        : (typeof log?.archivedText === 'string' ? log.archivedText : undefined)
      return formatRunLog(runId, log, archived)
    })
  )
  const results = computed(() =>
    selectedRunIds.value.map(runId => logs.get(runId)?.result).filter(Boolean)
  )

  async function downloadTaskLogLines(task) {
    const isArchive = getLogMode(task, buildActive.value) === 'archive'
    const sections = await Promise.all(
      getRunIds(task).map(async runId => {
        const log = logs.get(runId)
        const text = isArchive ? (log?.archivedText ?? (await readArchivedLog(runId))) : undefined
        return formatRunLog(runId, log, text)
      })
    )
    return sections.flat()
  }

  return { lines, results, isLive: computed(() => mode.value === 'live'), downloadTaskLogLines }
}
