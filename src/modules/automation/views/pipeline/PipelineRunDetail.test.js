import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ElMessage } from 'element-plus'
import { setLocale, t } from '@/core/i18n'
import {
  fetchPipelineRunLogResult,
  fetchPipelineRunLogText
} from '@/modules/automation/api/pipeline'
import { downloadRunReport } from '@/modules/automation/utils/reportDownload'
import PipelineCanvas from './PipelineCanvas.vue'
import PipelineRunDetail from './PipelineRunDetail.vue'
import { formatJobHostsSummary } from './usePipelineHostLabels.js'

vi.mock('@/modules/automation/api/pipeline', () => ({
  fetchPipelineRunLogResult: vi.fn(),
  fetchPipelineRunLogText: vi.fn(),
  unwrapPipelineData: response => response?.data
}))

vi.mock('@/modules/automation/utils/reportDownload', () => ({
  downloadRunReport: vi.fn(),
  extractBlobErrorMessage: vi.fn()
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

function openRun(tasks, { run = makeRun(tasks), stubCanvas = true, attachTo } = {}) {
  wrapper = mount(PipelineRunDetail, {
    attachTo,
    props: { run, now: startedAt + 1000 },
    global: {
      stubs: {
        PipelineCanvas: stubCanvas,
        'el-button': { template: '<button><slot /></button>' },
        'el-checkbox': true,
        'el-dialog': {
          props: ['modelValue'],
          template: '<div v-if="modelValue" role="dialog"><slot /><slot name="footer" /></div>'
        },
        'el-dropdown': {
          name: 'ElDropdown',
          emits: ['command'],
          template: '<div><slot /><slot name="dropdown" /></div>'
        },
        'el-dropdown-menu': { template: '<div><slot /></div>' },
        'el-dropdown-item': { template: '<button><slot /></button>' },
        'el-input': true,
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

it.each([true, false])('reports the actual result of copying a runtime variable (%s)', async copied => {
  const originalExecCommand = Object.getOwnPropertyDescriptor(document, 'execCommand')
  const run = makeRun([])
  run.vars = { env: 'prod' }
  run.snapshot.variables = [{ key: 'env', type: 'string' }]

  let copiedText
  const execCommand = vi.fn(() => {
    copiedText = document.activeElement.value
    return copied
  })
  const success = vi.spyOn(ElMessage, 'success').mockImplementation(() => {})
  const error = vi.spyOn(ElMessage, 'error').mockImplementation(() => {})
  vi.stubGlobal('navigator', {})
  Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand })
  try {
    openRun([], { run, attachTo: document.body })
    await wrapper.get('.bk-run-vars-btn').trigger('click')
    const dialog = wrapper.get('[role="dialog"]')
    await dialog.get('.bk-run-vars-table button').trigger('click')
    await flushPromises()

    expect(execCommand).toHaveBeenCalledWith('copy')
    expect(copiedText).toBe('prod')
    expect(dialog.find('textarea').exists()).toBe(false)
    if (copied) {
      expect(success).toHaveBeenCalledWith(t('pipelineRun.detail.copiedValue'))
      expect(error).not.toHaveBeenCalled()
    } else {
      expect(error).toHaveBeenCalledWith(t('automation.file.copyFailed'))
      expect(success).not.toHaveBeenCalled()
    }
  } finally {
    if (originalExecCommand) Object.defineProperty(document, 'execCommand', originalExecCommand)
    else delete document.execCommand
    success.mockRestore()
    error.mockRestore()
  }
})

describe('pipeline task reports', () => {
  let successMessage

  beforeEach(() => {
    downloadRunReport.mockReset().mockResolvedValue(undefined)
    fetchPipelineRunLogText.mockResolvedValue({ data: '' })
    successMessage = vi.spyOn(ElMessage, 'success').mockImplementation(() => {})
  })

  afterEach(() => {
    successMessage.mockRestore()
  })

  it('does not offer a report for a template step that produced no runs', async () => {
    const task = { ...makeTask('wait', [], 'success'), stepId: 'wait-for-release' }
    openRun([task])
    await selectTask(task.id)

    expect(wrapper.get('.bk-log-panel__actions').text()).not.toContain(t('automation.records.downloadReport'))
    expect(downloadRunReport).not.toHaveBeenCalled()
  })

  it('passes through a returned aggregate run ID', async () => {
    const task = { ...makeTask('execute', ['step_runtime-12'], 'success'), stepId: 'template-12' }
    openRun([task])
    await selectTask(task.id)

    const button = wrapper.get('.bk-log-panel__actions').findAll('button')
      .find(item => item.text() === t('automation.records.downloadReport'))
    await button.trigger('click')
    await flushPromises()

    expect(downloadRunReport.mock.calls).toEqual([['step_runtime-12']])
  })

  it('downloads only the selected report when a task produced multiple runs', async () => {
    const task = makeTask('execute', ['run-a', 'run-b', 'run-b'], 'success')
    openRun([task])
    await selectTask(task.id)

    const dropdown = wrapper.getComponent({ name: 'ElDropdown' })
    expect(dropdown.findAll('button').map(item => item.text())).toEqual([
      t('automation.records.downloadReport'), 'run-a', 'run-b'
    ])
    dropdown.vm.$emit('command', 'run-b')
    await flushPromises()

    expect(downloadRunReport.mock.calls).toEqual([['run-b']])
  })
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

  it('falls back to archived log-text when WebSocket closes without streaming and suppresses 404 while running', async () => {
    vi.useFakeTimers()
    fetchPipelineRunLogText
      .mockRejectedValueOnce({ response: { status: 404 } })
      .mockResolvedValueOnce({ data: 'Fallback archive output' })

    openRun([makeTask('script', ['run-ws'])])
    await selectTask('script')
    expect(sockets).toHaveLength(1)

    // First disconnect while log-text still returns 404: should NOT show logMissing warning
    sockets[0].disconnect()
    await flushPromises()
    expect(fetchPipelineRunLogText).toHaveBeenCalledTimes(1)
    expect(logLines().join('\n')).not.toContain('暂无法拉取作业日志')

    // Reconnects after 2s, closes again without data, fallback log-text now succeeds
    await vi.advanceTimersByTimeAsync(2000)
    expect(sockets).toHaveLength(2)
    sockets[1].disconnect()
    await flushPromises()
    expect(fetchPipelineRunLogText).toHaveBeenCalledTimes(2)
    expect(logLines()).toContain('Fallback archive output')
  })

  it('freezes job and task duration at endTime - startTime and formats structured UnreachableHosts/FailedTask errors', async () => {
    const end = startedAt + (60 * 60 + 1) * 1000 // 60:01
    const later = startedAt + (84 * 60 + 43) * 1000 // 84:43
    const failedTask = {
      ...makeTask('probe', ['run-fail'], 'timeout'),
      name: '升级软件包',
      startedAt,
      endedAt: end,
      error: '{"UnreachableHosts":1,"FailedTask":2}',
      logs: ['[ERROR] {"UnreachableHosts":1,"FailedTask":2}']
    }
    const job = {
      id: 'job',
      name: '升级组',
      status: 'timeout',
      startedAt,
      endedAt: end,
      tasks: [failedTask]
    }
    const stage = { id: 'stage', name: '变更', status: 'failed', jobs: [job] }
    const run = {
      id: 'build-3',
      number: 3,
      status: 'failed',
      isRemote: true,
      attempts: [{}],
      createdAt: startedAt,
      startedAt,
      endedAt: end,
      states: {
        probe: { status: 'timeout', startedAt, endedAt: end, error: failedTask.error }
      },
      jobStates: { job: 'timeout' },
      stageStates: { stage: 'failed' },
      stages: [stage],
      snapshot: { stages: [stage] }
    }

    fetchPipelineRunLogText.mockResolvedValue({ data: '' })
    wrapper = mount(PipelineRunDetail, {
      props: { run, now: later },
      global: {
        stubs: {
          'el-button': { template: '<button><slot /></button>' },
          'el-checkbox': true,
          'el-input': true,
          'el-radio-button': true,
          'el-radio-group': true,
          'el-table': {
            props: ['data'],
            template: '<div><slot v-for="row in data" :row="row" /></div>'
          },
          'el-table-column': {
            template: '<div><slot :row="{ id: \'probe\' }" /></div>'
          },
          'el-tag': { template: '<span><slot /></span>' },
          teleport: true
        }
      }
    })
    await flushPromises()

    expect(wrapper.get('.bk-job-duration').text()).toBe('60:01')
    expect(wrapper.get('.bk-task-time').text()).toBe('60:01')
    expect(wrapper.text()).toContain('主机不可达：1 台，任务失败：2 项')

    await setLocale('en-US', { persist: false })
    await flushPromises()
    expect(wrapper.text()).toContain('Unreachable hosts: 1, Failed tasks: 2')
  })

  it('counts visible runtime variables and step outputs and masks secret values', async () => {
    const task = {
      ...makeTask('check', [], 'success'),
      apiKey: 'check',
      name: '预检查',
      outputs: { version: '2.4.1' }
    }
    const stage = {
      id: 'stage-1',
      name: '部署',
      status: 'success',
      jobs: [{ id: 'job-1', apiKey: 'web', name: '应用组', status: 'success', tasks: [task] }]
    }
    const run = {
      id: 'build-vars',
      number: 9,
      status: 'success',
      isRemote: true,
      attempts: [{}],
      createdAt: startedAt,
      startedAt,
      endedAt: startedAt + 5000,
      vars: {
        env: 'prod',
        apiToken: '******',
        deployTargets: 'host-1,host-2',
        installFile: 'file-001',
        'installFile.name': 'package.zip',
        BUILD_NO: '9',
        version: '2.4.1'
      },
      states: { check: { status: 'success', outputs: { version: '2.4.1' } } },
      stages: [stage],
      snapshot: {
        variables: [
          { key: 'env', label: '环境', type: 'string', defaultValue: 'test', isParam: true },
          { key: 'apiToken', label: '密钥', type: 'string', defaultValue: '******', isParam: false, secret: true },
          { key: 'deployTargets', label: '部署主机', type: 'HOST', isParam: true },
          { key: 'installFile', label: '安装包', type: 'FILE', isParam: false }
        ],
        stages: [stage]
      }
    }

    wrapper = mount(PipelineRunDetail, {
      props: { run, now: startedAt + 6000 },
      global: {
        stubs: {
          PipelineCanvas: true,
          'el-button': { template: '<button><slot /></button>' },
          'el-checkbox': true,
          'el-dialog': {
            props: ['modelValue'],
            template: '<div v-if="modelValue" class="mock-dialog"><slot /><slot name="footer" /></div>'
          },
          'el-input': true,
          'el-radio-button': true,
          'el-radio-group': true,
          'el-table': true,
          'el-table-column': true,
          'el-tag': { template: '<span><slot /></span>' },
          teleport: true
        }
      }
    })

    const varsBtn = wrapper.get('.bk-run-vars-btn')
    expect(varsBtn.text()).toBe(t('pipelineRun.detail.runtimeVarsWithCount', { count: 3 }))
    await varsBtn.trigger('click')
    expect(wrapper.get('.bk-run-vars-summary').text()).toBe(t('pipelineRun.detail.runtimeVarsCountSummary', { count: 3 }))
    const dialogText = wrapper.get('.mock-dialog').text()
    expect(dialogText).toContain('env')
    expect(dialogText).toContain('prod')
    expect(dialogText).toContain('apiToken')
    expect(dialogText).toContain('******')
    expect(dialogText).toContain('${web.check.version}')
    expect(dialogText).toContain('2.4.1')
    expect(dialogText).not.toContain('deployTargets')
    expect(dialogText).not.toContain('installFile')
    expect(dialogText).not.toContain('package.zip')
    expect(dialogText).not.toContain('BUILD_NO')
  })

  it('maps non-string Ansible status fields (systemd object / uri numeric code) via ansibleHostStatus instead of [object Object]', async () => {
    const task = makeTask('t-svc', ['run-svc'], 'failed')
    fetchPipelineRunLogText.mockResolvedValue({ data: '' })
    fetchPipelineRunLogResult.mockResolvedValue({
      data: [
        {
          output: JSON.stringify({
            plays: [
              {
                tasks: [
                  {
                    task: { name: 'Restart service sshd' },
                    hosts: {
                      '192.168.1.97': {
                        changed: true,
                        status: { ActiveState: 'active', SubState: 'running' }
                      }
                    }
                  },
                  {
                    task: { name: 'HTTP probe http://192.168.1.97/health' },
                    hosts: {
                      '192.168.1.97': {
                        failed: true,
                        status: -1,
                        msg: 'Connection refused'
                      }
                    }
                  }
                ]
              }
            ]
          })
        }
      ]
    })

    openRun([task])
    await selectTask('t-svc')

    const rows = wrapper.vm.$.setupState.selectedTaskHostResults
    expect(rows).toEqual([
      {
        host: '192.168.1.97',
        status: t('pipelineRun.detail.changed'),
        message: 'Restart service sshd · —'
      },
      {
        host: '192.168.1.97',
        status: t('pipelineRun.detail.failed'),
        message: 'HTTP probe http://192.168.1.97/health · Connection refused'
      }
    ])
  })

  it('shows Ansible URI outcomes and keeps the HTTP code in host details', async () => {
    const task = makeTask('http-check', ['run-http-check'], 'failed')
    fetchPipelineRunLogText.mockResolvedValue({ data: '' })
    fetchPipelineRunLogResult.mockResolvedValue({
      data: [
        { host: '192.0.2.1', status: 'COMPLETED', message: 'Job result' },
        {
          output: JSON.stringify({
            plays: [{
              tasks: [{
                task: { name: 'HTTP probe' },
                hosts: {
                  '192.0.2.2': { status: 200, changed: false, msg: 'OK' },
                  '192.0.2.3': { action: 'ansible.builtin.uri', status: 404, changed: false, msg: 'Expected response' },
                  '192.0.2.4': { action: 'uri', status: 200, changed: false, failed: true, result: 'OK', msg: 'Expected 204' }
                }
              }]
            }]
          })
        }
      ]
    })

    openRun([task])
    await selectTask(task.id)

    expect(wrapper.vm.$.setupState.selectedTaskHostResults).toEqual([
      { host: '192.0.2.1', status: 'COMPLETED', message: 'Job result' },
      { host: '192.0.2.2', status: t('pipelineRun.detail.success'), message: 'HTTP 200 · HTTP probe · OK' },
      { host: '192.0.2.3', status: t('pipelineRun.detail.success'), message: 'HTTP 404 · HTTP probe · Expected response' },
      { host: '192.0.2.4', status: t('pipelineRun.detail.failed'), message: 'HTTP 200 · HTTP probe · Expected 204' }
    ])
  })

  it('shows viewing state instead of viewLogs button when an error task log is already open', async () => {
    const failedTask = {
      ...makeTask('failed-step', ['run-fail'], 'failed'),
      error: '{"FailedTask":1}'
    }
    const run = makeRun([failedTask])
    run.states[failedTask.id] = { status: 'failed', error: '{"FailedTask":1}' }
    fetchPipelineRunLogText.mockResolvedValue({ data: 'error output' })

    openRun([failedTask], { run })
    await flushPromises()

    const errorsDrawer = wrapper.get('.bk-errors-drawer')
    // 默认已展开首条报错日志，操作列应显示「当前查看」而非可点击的「查看日志」
    expect(errorsDrawer.text()).toContain(t('pipelineRun.detail.viewingLogs'))
    expect(errorsDrawer.text()).not.toContain(t('pipelineRun.detail.viewLogs'))

    // 收起日志后，恢复为可点击的「查看日志」按钮
    await wrapper.get('.bk-log-panel__actions button').trigger('click')
    await flushPromises()
    expect(errorsDrawer.text()).toContain(t('pipelineRun.detail.viewLogs'))
    expect(errorsDrawer.text()).not.toContain(t('pipelineRun.detail.viewingLogs'))

    // 点击「查看日志」重新展开并切回「当前查看」
    await errorsDrawer.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.find('.bk-log-panel').exists()).toBe(true)
    expect(errorsDrawer.text()).toContain(t('pipelineRun.detail.viewingLogs'))
  })
})
