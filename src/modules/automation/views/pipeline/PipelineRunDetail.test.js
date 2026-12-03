import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLocale } from '@/core/i18n'
import {
  fetchPipelineRunLogResult,
  fetchPipelineRunLogText
} from '@/modules/automation/api/pipeline'
import PipelineCanvas from './PipelineCanvas.vue'
import PipelineRunDetail from './PipelineRunDetail.vue'
import { formatJobHostsSummary } from './usePipelineHostLabels.js'

vi.mock('@/modules/automation/api/pipeline', () => ({
  fetchPipelineRunLogResult: vi.fn(),
  fetchPipelineRunLogText: vi.fn(),
  unwrapPipelineData: response => response?.data
}))

const sockets = []
class FakeWebSocket extends window.EventTarget {
  static CONNECTING = 0
  static OPEN = 1
  static CLOSED = 3

  readyState = FakeWebSocket.OPEN

  constructor(url) {
    super()
    this.url = String(url)
    sockets.push(this)
  }

  receive(data) {
    const event = new window.MessageEvent('message', { data })
    this.dispatchEvent(event)
    this.onmessage?.(event)
  }

  disconnect() {
    this.readyState = FakeWebSocket.CLOSED
    const event = new window.Event('close')
    this.dispatchEvent(event)
    this.onclose?.(event)
  }

  close = vi.fn(() => this.disconnect())
}

const startedAt = Date.UTC(2026, 0, 1)
let wrapper

function makeTask(id, runIds, status = 'running') {
  return { id, name: id, status, runIds, logs: [] }
}

function makeRun(tasks) {
  const stages = [{ id: 'stage', jobs: [{ id: 'job', tasks }] }]
  return {
    id: 'build',
    number: 1,
    status: 'running',
    isRemote: true,
    attempts: [{}],
    createdAt: startedAt,
    startedAt,
    states: Object.fromEntries(tasks.map(task => [task.id, { status: task.status }])),
    stages,
    snapshot: { stages }
  }
}

function openRun(tasks, { run = makeRun(tasks), stubCanvas = true } = {}) {
  wrapper = mount(PipelineRunDetail, {
    props: { run, now: startedAt + 1000 },
    global: {
      stubs: {
        PipelineCanvas: stubCanvas,
        'el-button': { template: '<button><slot /></button>' },
        'el-checkbox': true,
        'el-radio-button': true,
        'el-radio-group': true,
        'el-table': {
          props: ['data'],
          template: '<div>{{ data.map(row => row.host).join(", ") }}</div>'
        },
        'el-table-column': true,
        'el-tag': { template: '<span><slot /></span>' },
        teleport: true
      }
    }
  })
}

async function selectTask(taskId) {
  wrapper.getComponent(PipelineCanvas).vm.$emit('select-task', { taskId })
  await flushPromises()
}

function logLines() {
  return wrapper.findAll('.bk-log-txt').map(line => line.text())
}

beforeEach(() => {
  fetchPipelineRunLogText.mockReset()
  fetchPipelineRunLogResult.mockReset().mockResolvedValue({ data: [] })
  vi.stubGlobal('WebSocket', FakeWebSocket)
})

afterEach(async () => {
  wrapper?.unmount()
  wrapper = undefined
  sockets.length = 0
  vi.useRealTimers()
  vi.unstubAllGlobals()
  await setLocale('zh-CN', { persist: false })
})

describe('pipeline task logs', () => {
  it('translates build details and the canvas in place while keeping names and live logs intact', async () => {
    await setLocale('zh-CN', { persist: false })
    const task = {
      ...makeTask('stage-script', ['run-i18n']),
      name: '自定义步骤',
      target: 'echo 原始命令',
      flowControl: { waitBeforeSec: 10 }
    }
    const run = makeRun([task])
    const [stage] = run.snapshot.stages
    stage.name = '自定义阶段'
    stage.flowControl = { runCondition: 'ALWAYS' }
    stage.jobs[0].name = '自定义作业'
    openRun([task], { run, stubCanvas: false })
    await wrapper.get('.bk-task-card').trigger('click')
    expect(wrapper.text()).toContain('取消构建')
    expect(wrapper.text()).toContain('总是执行')
    expect(logLines()).toContain('等待实时日志输出')
    const [socket] = sockets
    const rawLog = '原始日志：{{ value }} @ops'
    socket.receive(rawLog)
    await flushPromises()

    await setLocale('en-US', { persist: false })
    await flushPromises()

    const display = wrapper.text()
    for (const label of ['Cancel build', 'Running', 'Always run', 'Wait 10s', 'Collapse logs']) {
      expect(display).toContain(label)
    }
    for (const name of [stage.name, stage.jobs[0].name, task.name]) expect(display).toContain(name)
    expect(display).toContain(task.target)
    expect(logLines()).toContain(rawLog)
    expect(sockets).toHaveLength(1)
    expect(socket.close).not.toHaveBeenCalled()
  })

  it('keeps the saved environment summary stable when the English host summary is displayed', async () => {
    await setLocale('en-US', { persist: false })
    const job = { hosts: ['192.0.2.1', '192.0.2.2', '192.0.2.3'] }

    expect(formatJobHostsSummary(job)).toBe('192.0.2.1, 192.0.2.2 (3 hosts total)')
    expect(formatJobHostsSummary(job, { localized: false })).toBe('192.0.2.1, 192.0.2.2 等 3 台')
  })

  it('streams a running task and replaces its output with the archive after the task completes', async () => {
    const runId = 'run/one'
    let taskCompleted = false
    fetchPipelineRunLogText.mockResolvedValue({ data: 'Archived first line\nArchived last line' })
    fetchPipelineRunLogResult.mockImplementation(async () => ({
      data: taskCompleted ? [{ host: '192.0.2.1', ok: true }] : []
    }))
    openRun([makeTask('script', [runId])])

    await selectTask('script')
    expect(sockets).toHaveLength(1)
    const [socket] = sockets
    const scheme = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    expect(socket.url).toBe(`${scheme}//${window.location.host}/sjxy-ws/log/run%2Fone`)
    socket.receive(JSON.stringify({ batchId: 'default', message: 'Streaming ' }))
    socket.receive('line\nMore output\n')
    socket.receive('{"changed":true}')
    await flushPromises()

    expect(logLines()).toEqual(
      expect.arrayContaining(['Streaming line', 'More output', '{"changed":true}'])
    )
    expect(fetchPipelineRunLogText).not.toHaveBeenCalled()

    taskCompleted = true
    await wrapper.setProps({ run: makeRun([makeTask('script', [runId], 'success')]) })
    await flushPromises()

    expect(socket.close).toHaveBeenCalledOnce()
    expect(fetchPipelineRunLogText).toHaveBeenCalledWith(runId)
    expect(logLines()).toEqual(
      expect.arrayContaining(['Archived first line', 'Archived last line'])
    )
    expect(logLines()).not.toContain('Streaming line')
    expect(wrapper.get('.bk-task-host-results').text()).toContain('192.0.2.1')
  })

  it('closes connections when switching and collapsing the log panel', async () => {
    openRun([makeTask('script', ['run-1']), makeTask('command', ['run-2'])])
    await selectTask('script')
    await selectTask('command')
    expect(sockets).toHaveLength(2)

    const [previousSocket, currentSocket] = sockets
    expect(previousSocket.close).toHaveBeenCalledOnce()
    previousSocket.receive('Previous task output')
    currentSocket.receive('Current task output')
    await flushPromises()
    expect(logLines()).toContain('Current task output')
    expect(logLines()).not.toContain('Previous task output')

    await wrapper.get('.bk-log-panel__actions button').trigger('click')
    expect(currentSocket.close).toHaveBeenCalledOnce()
    expect(wrapper.find('.bk-log-terminal').exists()).toBe(false)
    await selectTask('script')
    expect(logLines()).not.toContain('Previous task output')
    expect(fetchPipelineRunLogText).not.toHaveBeenCalled()
  })

  it('reconnects a running task without duplicating replayed output', async () => {
    vi.useFakeTimers()
    const tasks = [makeTask('script', ['run-1'])]
    openRun(tasks)
    await selectTask('script')
    sockets[0].receive('First line\n')
    await wrapper.setProps({ run: makeRun([makeTask('script', ['run-1'])]) })
    expect(sockets).toHaveLength(1)

    sockets[0].disconnect()
    await vi.advanceTimersByTimeAsync(2000)
    expect(sockets).toHaveLength(2)
    expect(logLines()).toContain('First line')
    sockets[1].receive('First ')
    sockets[1].receive('line\nNew line')
    await flushPromises()

    expect(logLines()).toEqual(['=== RunLog run-1 ===', 'First line', 'New line'])
    expect(fetchPipelineRunLogText).not.toHaveBeenCalled()
  })

  it('keeps streamed output and retries the missing archive independently of other runs', async () => {
    vi.useFakeTimers()
    const runIds = ['run-1', 'run-2']
    let archiveReady = false
    fetchPipelineRunLogText.mockImplementation(runId =>
      runId === 'run-1' && !archiveReady
        ? Promise.reject({ response: { status: 404 } })
        : Promise.resolve({ data: runId === 'run-1' ? 'First run archive' : 'Second run archive' })
    )
    openRun([makeTask('script', runIds)])
    await selectTask('script')
    expect(sockets).toHaveLength(2)
    sockets[0].receive('First run live output')
    sockets[1].receive('Second run live output')

    await wrapper.setProps({ run: makeRun([makeTask('script', runIds, 'failed')]) })
    await flushPromises()

    expect(logLines()).toEqual(
      expect.arrayContaining(['First run live output', 'Second run archive'])
    )
    expect(logLines()).not.toContain('Second run live output')

    archiveReady = true
    await vi.advanceTimersByTimeAsync(2000)
    expect(logLines()).toEqual(expect.arrayContaining(['First run archive', 'Second run archive']))
    expect(logLines()).not.toContain('First run live output')
    expect(fetchPipelineRunLogText.mock.calls).toEqual([['run-1'], ['run-2'], ['run-1']])
  })
})
