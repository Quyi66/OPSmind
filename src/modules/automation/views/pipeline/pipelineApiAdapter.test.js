import { describe, expect, it, vi } from 'vitest'
import { useApi } from '@/core/api'
import {
  batchMovePipelinesToGroup,
  createPipelineGroup,
  deletePipelineGroup,
  extractPipelineErrorMessage,
  fetchAllPipelines,
  fetchPipelineGroups,
  fetchPipelines,
  parsePipelineConflictError,
  updatePipelineGroup
} from '@/modules/automation/api/pipeline'
import {
  cloneComponentWithFreshKeys,
  fromApiBuildDetail,
  fromApiComponent,
  fromApiModel,
  mapApiStatusToUi,
  sanitizeApiKey,
  setPipelineSkipPath,
  toApiComponentPayload,
  toApiModel,
  toSkipPaths
} from './pipelineApiAdapter.js'
import {
  formatTaskErrorMessage,
  getTaskValidationIssues,
  makeCheckIn,
  makeConfig,
  makeJob,
  makeStage,
  makeTask,
  normalizeTask,
  resolveElapsedMs,
  validateConfig
} from './pipelineModel.js'
import {
  __resetHostLabelCacheForTest,
  formatJobHostsSummary,
  getHostDisplayLabel,
  registerHostEntries,
  resolveHostIds
} from './usePipelineHostLabels.js'

vi.mock('@/core/api', () => ({ useApi: vi.fn() }))

describe('pipelineApiAdapter & pipeline API helpers', () => {
  it('returns the server page and total when filtering by latest build status', async () => {
    const page = { records: [{ id: 'p-21' }], total: 21 }
    const get = vi.fn().mockResolvedValue({ data: page })
    vi.mocked(useApi).mockReturnValue({ get })

    const params = { status: 'RUNNING,REVIEWING', page: 2, size: 20 }
    await expect(fetchPipelines({ ...params, keyword: '' })).resolves.toEqual(page)
    expect(get).toHaveBeenCalledWith('/workflow/api/workflow/pipeline/pipelines', { params })
  })

  it('loads pipeline options beyond the first server page', async () => {
    const firstPage = Array.from({ length: 200 }, (_, index) => ({ id: `p-${index + 1}` }))
    const secondPage = [{ id: 'p-201' }]
    const get = vi.fn()
      .mockResolvedValueOnce({ data: { records: firstPage, total: 201 } })
      .mockResolvedValueOnce({ data: { records: secondPage, total: 201 } })
    vi.mocked(useApi).mockReturnValue({ get })

    await expect(fetchAllPipelines()).resolves.toEqual([...firstPage, ...secondPage])
    expect(get.mock.calls.map(([, { params }]) => params)).toEqual([
      { page: 1, size: 200 },
      { page: 2, size: 200 }
    ])
  })

  it('sanitizes and deduplicates API keys to match backend rules', () => {
    const used = new Set()
    expect(sanitizeApiKey('123阶段!', 'stage', used)).toBe('stage_1')
    expect(sanitizeApiKey('123阶段!', 'stage', used)).toBe('stage_1_2')
    expect(sanitizeApiKey('install-prod_1', 'stage', used)).toBe('install-prod_1')
  })

  it('keeps legacy scripts as script plugins when importing an unnormalized config', () => {
    const task = {
      type: 'script',
      params: { scriptPath: 'ops/check.sh', args: 'healthcheck' }
    }
    const config = { stages: [{ jobs: [{ tasks: [task] }] }] }

    expect(toApiModel(config).stages[0].jobs[0].tasks[0]).toMatchObject({
      plugin: 'script',
      inputs: { location: 'ops/check.sh', scriptType: 'adhoc', argline: 'healthcheck' }
    })
  })

  it('migrates the body of a legacy command and preserves an explicitly cleared command', () => {
    const script = 'echo ${env}\necho done'
    const task = normalizeTask({ atomCode: 'cmd-exec', params: { script } })
    const config = { stages: [{ jobs: [{ tasks: [task] }] }] }

    expect(task.params.command).toBe(script)
    expect(getTaskValidationIssues(task)).toEqual([])
    expect(toApiModel(config).stages[0].jobs[0].tasks[0]).toMatchObject({
      plugin: 'command',
      inputs: { command: script, commandType: 'shell' }
    })

    task.params.command = ''
    const clearedTask = normalizeTask(task)
    expect(clearedTask.params.command).toBe('')
    expect(getTaskValidationIssues(clearedTask)).toContain('未填写临时命令内容')
  })

  it('converts UI config to backend model and back with full fidelity', () => {
    const t1 = makeTask('gfs-script', '装补丁', 'sjxy/xxx/site.yml', {
      apiKey: 't1',
      params: { scriptPath: 'sjxy/xxx/site.yml', scriptType: 'playbook', argline: '{"url":"${pkg}"}' },
      flowControl: {
        retryOnFail: true,
        retryCount: 2,
        retryIntervalSec: 60,
        waitBeforeSec: 15,
        timeoutMinutes: 30,
        continueOnError: false,
        runCondition: 'PRE_TASK_SUCCESS'
      }
    })
    const t2 = makeTask('wait-window', '重启后等待', '', {
      apiKey: 't2',
      flowControl: { waitBeforeSec: 120, retryOnFail: false, runCondition: 'PRE_TASK_SUCCESS' }
    })
    const job = makeJob('Web组', [t1, t2], 'hostId1, ${hosts}', { apiKey: 'web' })
    const stage = makeStage('安装', [job], true, {
      apiKey: 'install',
      when: '${env} == prod',
      checkIn: makeCheckIn(true, {
        reviewers: ['admin'],
        description: '发布到 ${env}',
        timeoutMinutes: 60,
        timeoutAction: 'REJECT'
      })
    })
    const cfg = makeConfig([stage], {
      variables: [
        { key: 'env', label: '环境', type: 'select', options: ['test', 'prod'], value: 'test', required: true },
        { key: 'pkg', label: '安装包', type: 'file', value: '' }
      ]
    })

    const apiModel = toApiModel(cfg)
    expect(apiModel.variables).toHaveLength(2)
    expect(apiModel.variables[0]).toMatchObject({
      key: 'env',
      type: 'select',
      options: ['test', 'prod'],
      value: 'test',
      required: true
    })
    expect(apiModel.stages).toHaveLength(1)
    expect(apiModel.stages[0]).toMatchObject({
      key: 'install',
      name: '安装',
      when: '${env} == prod',
      runIf: 'success',
      review: {
        reviewers: ['admin'],
        description: '发布到 ${env}',
        timeoutMinutes: 60,
        timeoutAction: 'REJECT'
      }
    })
    expect(apiModel.stages[0].jobs[0].hosts).toEqual(['hostId1', '${hosts}'])
    expect(apiModel.stages[0].jobs[0].tasks[0]).toMatchObject({
      key: 't1',
      plugin: 'script',
      inputs: { location: 'sjxy/xxx/site.yml', scriptType: 'playbook', argline: '{"url":"${pkg}"}' },
      retry: 2,
      retryIntervalSeconds: 60,
      delaySeconds: 15
    })
    expect(apiModel.stages[0].jobs[0].tasks[1]).toMatchObject({
      key: 't2',
      plugin: 'wait',
      delaySeconds: 120
    })

    const roundTripped = fromApiModel(apiModel)
    expect(roundTripped.stages).toHaveLength(1)
    expect(roundTripped.stages[0].approval).toBe(true)
    expect(roundTripped.stages[0].jobs[0].tasks[0].flowControl.retryCount).toBe(2)
    expect(roundTripped.stages[0].jobs[0].tasks[1].atomCode).toBe('wait-window')
  })

  it('preserves spaces in job tag names when saving and reloading a pipeline', () => {
    const config = {
      stages: [{
        jobs: [{ hosts: ['#Ops', { key: '#Ops ', value: 'Ops ', runType: 'tag' }, '# Ops', ' host-1 '] }]
      }]
    }
    const expectedHosts = ['#Ops', '#Ops ', '# Ops', 'host-1']

    const apiModel = toApiModel(config)
    expect(apiModel.stages[0].jobs[0].hosts).toEqual(expectedHosts)
    const restored = fromApiModel(apiModel)
    expect(restored.stages[0].jobs[0].hosts).toEqual(expectedHosts)
    expect(toApiModel(restored).stages[0].jobs[0].hosts).toEqual(expectedHosts)
  })

  it('round-trips service-probe and patch-upgrade-bundle plugins with backend inputs', () => {
    const httpProbe = makeTask('service-probe', 'HTTP 探活', 'https://${host}/health', {
      apiKey: 'probe_http',
      params: {
        probeType: 'http',
        target: 'https://${host}/health',
        expectStatus: '200,204',
        timeout: 15,
        retries: 3,
        interval: 20
      }
    })
    const tcpProbe = makeTask('service-probe', 'TCP 探活', '10.0.0.10', {
      apiKey: 'probe_tcp',
      params: {
        probeType: 'tcp',
        target: '10.0.0.10',
        port: 8080,
        timeout: 10,
        retries: 0,
        interval: 15
      }
    })
    const hostProbe = makeTask('service-probe', '主机探活', '${target_ip}', {
      apiKey: 'probe_host',
      params: {
        probeType: 'host',
        target: '${target_ip}',
        timeout: 8,
        retries: 2
      }
    })
    const upgradeTask = makeTask('patch-upgrade-bundle', '升级软件包', 'yum -y update + reboot', {
      apiKey: 'upgrade',
      params: { waitTimeoutSec: 600 }
    })

    const cfg = makeConfig([
      makeStage('变更与探活', [
        makeJob('应用组', [upgradeTask, httpProbe, tcpProbe, hostProbe], 'host-1', {
          apiKey: 'app',
          hosts: ['host-1']
        })
      ], false, { apiKey: 'deploy' })
    ])

    expect(validateConfig(cfg)).toBe('')

    const apiModel = toApiModel(cfg)
    const apiTasks = apiModel.stages[0].jobs[0].tasks
    expect(apiTasks[0]).toMatchObject({
      key: 'upgrade',
      plugin: 'patch-upgrade-bundle',
      inputs: { waitTimeoutSec: 600 }
    })
    expect(apiTasks[1]).toMatchObject({
      key: 'probe_http',
      plugin: 'service-probe',
      delaySeconds: 60,
      inputs: {
        probeType: 'http',
        target: 'https://${host}/health',
        expectStatus: '200,204',
        timeout: 15,
        retries: 3,
        interval: 20
      }
    })
    expect(apiTasks[1].inputs).not.toHaveProperty('port')
    expect(apiTasks[2]).toMatchObject({
      key: 'probe_tcp',
      plugin: 'service-probe',
      inputs: {
        probeType: 'tcp',
        target: '10.0.0.10',
        port: 8080,
        timeout: 10,
        retries: 0,
        interval: 15
      }
    })
    expect(apiTasks[2].inputs).not.toHaveProperty('expectStatus')
    expect(apiTasks[3]).toMatchObject({
      key: 'probe_host',
      plugin: 'service-probe',
      inputs: {
        probeType: 'host',
        target: '${target_ip}',
        timeout: 8,
        retries: 2,
        interval: 10
      }
    })
    expect(apiTasks[3].inputs).not.toHaveProperty('port')

    const restored = fromApiModel(apiModel)
    const restoredTasks = restored.stages[0].jobs[0].tasks
    expect(restoredTasks[0]).toMatchObject({
      atomCode: 'patch-upgrade-bundle',
      params: { waitTimeoutSec: 600 }
    })
    expect(restoredTasks[1]).toMatchObject({
      atomCode: 'service-probe',
      target: 'https://${host}/health',
      params: {
        probeType: 'http',
        target: 'https://${host}/health',
        expectStatus: '200,204',
        timeout: 15,
        retries: 3
      }
    })
    expect(restoredTasks[2]).toMatchObject({
      atomCode: 'service-probe',
      target: '10.0.0.10',
      params: {
        probeType: 'tcp',
        target: '10.0.0.10',
        port: 8080,
        timeout: 10,
        retries: 0
      }
    })
    expect(restoredTasks[3]).toMatchObject({
      atomCode: 'service-probe',
      target: '${target_ip}',
      params: {
        probeType: 'host',
        target: '${target_ip}',
        timeout: 8,
        retries: 2
      }
    })
  })

  it('validates required hosts and inputs for service-probe and patch-upgrade-bundle', () => {
    const probeNoHost = makeJob(
      '探活作业',
      [makeTask('service-probe', '健康探活', 'https://app/health', { params: { probeType: 'http', target: 'https://app/health' } })],
      '未指定主机',
      { hosts: [] }
    )
    expect(validateConfig(makeConfig([makeStage('阶段 1', [probeNoHost])]))).toContain('需选择目标主机')

    const upgradeNoHost = makeJob(
      '升级作业',
      [makeTask('patch-upgrade-bundle', '升级软件包', 'yum -y update + reboot', { params: { waitTimeoutSec: 300 } })],
      '未指定主机',
      { hosts: [] }
    )
    expect(validateConfig(makeConfig([makeStage('阶段 1', [upgradeNoHost])]))).toContain('需选择目标主机')

    const emptyProbe = makeTask('service-probe', '空探活', '', { params: { probeType: 'tcp', target: '', port: null, timeout: 90, interval: 301 } })
    const issues = getTaskValidationIssues(emptyProbe)
    expect(issues).toContain('未填写探活目标地址')
    expect(issues).toContain('TCP 探活端口须为 1~65535 的整数')
    expect(issues).toContain('探活超时须为 1~60 秒')
    expect(issues).toContain('探活重试间隔须为 1~300 秒')

    const badUpgrade = makeTask('patch-upgrade-bundle', '升级软件包', 'yum -y update + reboot', { params: { waitTimeoutSec: 0 } })
    expect(getTaskValidationIssues(badUpgrade)).toContain('重连超时须为 1~86400 秒的整数')
  })

  it('rejects plugin inputs above their maximums and bounds serialized numbers', () => {
    const probe = makeTask('service-probe', '健康探活', 'https://app/health', {
      params: { retries: 101 }
    })
    const upgrade = makeTask('patch-upgrade-bundle', '升级软件包', '', {
      params: { waitTimeoutSec: 86401 }
    })
    const config = makeConfig([
      makeStage('变更', [makeJob('主机组', [probe, upgrade], 'h1', { hosts: ['h1'] })])
    ])
    const [probeTask, upgradeTask] = config.stages[0].jobs[0].tasks

    expect(validateConfig(config)).toContain('探活重试次数须为 0~100 的整数')
    probeTask.params.retries = 100
    expect(validateConfig(config)).toContain('重连超时须为 1~86400 秒的整数')
    upgradeTask.params.waitTimeoutSec = 86400
    expect(validateConfig(config)).toBe('')

    probeTask.params.retries = 101
    upgradeTask.params.waitTimeoutSec = 86401
    const [apiProbe, apiUpgrade] = toApiModel(config).stages[0].jobs[0].tasks
    expect(apiProbe.inputs.retries).toBe(100)
    expect(apiUpgrade.inputs.waitTimeoutSec).toBe(86400)
  })

  it('allows variable references in numeric plugin inputs and defaults patch-upgrade timeoutMinutes to 60', () => {
    const varProbe = makeTask('service-probe', '变量探活', '${host}', {
      apiKey: 'probe_var',
      params: {
        probeType: 'tcp',
        target: '${host}',
        port: '${probe_port}',
        timeout: '${probe_timeout}',
        retries: '${probe_retries}',
        interval: '${probe_interval}'
      }
    })
    const varUpgrade = makeTask('patch-upgrade-bundle', '升级软件包', 'yum -y update + reboot', {
      apiKey: 'upgrade_var',
      params: { waitTimeoutSec: '${wait_sec}' },
      flowControl: { timeoutMinutes: undefined }
    })

    expect(getTaskValidationIssues(varProbe)).toEqual([])
    expect(getTaskValidationIssues(varUpgrade)).toEqual([])

    const cfg = makeConfig([
      makeStage('变更', [makeJob('主机组', [varProbe, varUpgrade], 'h1', { hosts: ['h1'] })])
    ])
    expect(validateConfig(cfg)).toBe('')

    const apiModel = toApiModel(cfg)
    expect(apiModel.stages[0].jobs[0].tasks[0].inputs).toEqual({
      probeType: 'tcp',
      target: '${host}',
      port: '${probe_port}',
      timeout: '${probe_timeout}',
      retries: '${probe_retries}',
      interval: '${probe_interval}'
    })
    expect(apiModel.stages[0].jobs[0].tasks[1]).toMatchObject({
      plugin: 'patch-upgrade-bundle',
      timeoutMinutes: 60,
      inputs: { waitTimeoutSec: '${wait_sec}' }
    })

    const restored = fromApiModel(apiModel)
    expect(restored.stages[0].jobs[0].tasks[0].params).toMatchObject({
      port: '${probe_port}',
      timeout: '${probe_timeout}',
      retries: '${probe_retries}',
      interval: '${probe_interval}'
    })
    expect(restored.stages[0].jobs[0].tasks[1].params.waitTimeoutSec).toBe('${wait_sec}')
    expect(restored.stages[0].jobs[0].tasks[1].flowControl.timeoutMinutes).toBe(60)
  })

  it('serializes, deserializes, and validates business-mode service-probe while requiring job hosts', () => {
    const bizProbe = makeTask('service-probe', '手机银行探活重启', '', {
      apiKey: 'biz_probe',
      params: { probeScope: 'business', business: '手机银行', restart: true }
    })
    const bizVarProbe = makeTask('service-probe', '变量业务探活', '', {
      apiKey: 'biz_var_probe',
      params: { probeScope: 'business', business: '${target_biz}', restart: '${do_restart}' }
    })
    const emptyBizProbe = makeTask('service-probe', '空业务探活', '', {
      params: { probeScope: 'business', business: '', restart: false }
    })

    expect(getTaskValidationIssues(bizProbe)).toEqual([])
    expect(getTaskValidationIssues(bizVarProbe)).toEqual([])
    expect(getTaskValidationIssues(emptyBizProbe)).toContain('请选择或输入所属业务')

    const jobNoHosts = makeJob('按业务探活作业', [bizProbe, bizVarProbe], '未指定主机', { hosts: [] })
    expect(validateConfig(makeConfig([makeStage('验证阶段', [jobNoHosts])]))).toContain('业务健康探活')

    const jobWithHosts = makeJob('按业务探活作业', [bizProbe, bizVarProbe], 'h1', { hosts: ['h1'] })
    const cfg = makeConfig([makeStage('验证阶段', [jobWithHosts])])
    expect(validateConfig(cfg)).toBe('')

    const apiModel = toApiModel(cfg)
    expect(apiModel.stages[0].jobs[0].tasks[0]).toMatchObject({
      plugin: 'service-probe',
      inputs: { business: '手机银行', restart: true }
    })
    expect(Object.keys(apiModel.stages[0].jobs[0].tasks[0].inputs).sort()).toEqual(['business', 'restart'])
    expect(apiModel.stages[0].jobs[0].tasks[1].inputs).toEqual({
      business: '${target_biz}',
      restart: '${do_restart}'
    })

    const restored = fromApiModel(apiModel)
    expect(restored.stages[0].jobs[0].tasks[0].params).toEqual({
      probeScope: 'business',
      business: '手机银行',
      restart: true
    })
    expect(restored.stages[0].jobs[0].tasks[1].params).toEqual({
      probeScope: 'business',
      business: '${target_biz}',
      restart: '${do_restart}'
    })
    expect(validateConfig(restored)).toBe('')

    // 验证对象形式的 task error 不会在 logs 中退化为 [object Object]
    const buildDetail = fromApiBuildDetail({
      id: 'build-1',
      status: 'FAILED',
      model: apiModel,
      state: {
        stages: [
          {
            key: apiModel.stages[0].key,
            status: 'FAILED',
            jobs: [
              {
                key: apiModel.stages[0].jobs[0].key,
                status: 'FAILED',
                tasks: [
                  {
                    key: apiModel.stages[0].jobs[0].tasks[0].key,
                    status: 'FAILED',
                    error: { FailedTask: 1 }
                  }
                ]
              }
            ]
          }
        ]
      }
    })
    expect(buildDetail.stages[0].jobs[0].tasks[0].logs[0]).toBe('[ERROR] {"FailedTask":1}')
  })

  it('computes elapsed duration strictly from endTime or in-flight status and formats structured task errors', () => {
    const start = 1700000000000
    const end = start + 3601000 // 60:01
    const later = start + 5083000 // 84:43

    expect(resolveElapsedMs({ startedAt: start, endedAt: end, status: 'failed' }, later)).toBe(3601000)
    expect(resolveElapsedMs({ startedAt: start, endedAt: end, status: 'timeout' }, later)).toBe(3601000)
    expect(resolveElapsedMs({ startedAt: start, endedAt: 0, status: 'timeout' }, later)).toBeNull()
    expect(resolveElapsedMs({ startedAt: start, endedAt: 0, status: 'failed' }, later)).toBeNull()
    expect(resolveElapsedMs({ startedAt: start, endedAt: 0, status: 'running' }, later)).toBe(5083000)
    expect(resolveElapsedMs({ startedAt: start, endedAt: 0, status: 'dependent_waiting' }, later)).toBe(5083000)
    expect(resolveElapsedMs({ startedAt: start, endedAt: 0, status: 'approval' }, later)).toBe(5083000)

    expect(formatTaskErrorMessage('{"UnreachableHosts":2}')).toBe('主机不可达：2 台')
    expect(formatTaskErrorMessage('{"UnreachableHosts":1,"FailedTask":3}')).toBe('主机不可达：1 台，任务失败：3 项')
    expect(formatTaskErrorMessage('plain timeout error')).toBe('plain timeout error')
  })

  it('hydrates build detail with state tree, outputs, waitUntil and review deadline', () => {
    const build = {
      id: 'b-101',
      pipelineId: 'p-1',
      pipelineName: '生产发布',
      buildNo: 7,
      version: 3,
      status: 'REVIEWING',
      triggerType: 'MANUAL',
      triggerUser: 'alice',
      remark: '发版测试',
      startTime: 1700000000000,
      vars: { env: 'prod', token: '******' },
      model: {
        variables: [],
        stages: [
          {
            key: 's1',
            name: '预检',
            review: { reviewers: ['admin'], timeoutMinutes: 60, timeoutAction: 'REJECT' },
            jobs: [
              {
                key: 'j1',
                name: '主机组',
                hosts: ['h1'],
                tasks: [{ key: 't1', name: '探活', plugin: 'script', inputs: { location: 'echo.sh' } }]
              }
            ]
          }
        ]
      },
      state: {
        stages: [
          {
            key: 's1',
            name: '预检',
            status: 'REVIEWING',
            review: { reviewers: ['admin'], deadline: 1700003600000 },
            jobs: [
              {
                key: 'j1',
                name: '主机组',
                status: 'WAITING',
                tasks: [
                  {
                    key: 't1',
                    name: '探活',
                    plugin: 'script',
                    status: 'WAITING',
                    waitUntil: 1700000060000,
                    attempt: 2,
                    error: 'timeout once',
                    runIds: ['run-99'],
                    outputs: { VERSION: '1.2.3' }
                  }
                ]
              }
            ]
          }
        ]
      }
    }

    const uiRun = fromApiBuildDetail(build)
    expect(uiRun.isRemote).toBe(true)
    expect(uiRun.status).toBe('approval')
    expect(uiRun.number).toBe(7)
    expect(uiRun.stages[0].approvalState.deadline).toBe(1700003600000)
    const task = uiRun.stages[0].jobs[0].tasks[0]
    expect(task.status).toBe('dependent_waiting')
    expect(task.waitUntil).toBe(1700000060000)
    expect(task.outputs).toEqual({ VERSION: '1.2.3' })
    expect(task.runIds).toEqual(['run-99'])
    expect(mapApiStatusToUi('SKIPPED')).toBe('skipped')
  })

  it('builds skip path arrays across stage / job / task levels', () => {
    const cfg = {
      stages: [
        {
          id: 's1',
          apiKey: 'prepare',
          jobs: [
            {
              id: 'j1',
              apiKey: 'web',
              tasks: [
                { id: 't1', apiKey: 'check' },
                { id: 't2', apiKey: 'deploy' }
              ]
            },
            {
              id: 'j2',
              apiKey: 'db',
              tasks: [{ id: 't3', apiKey: 'migrate' }]
            }
          ]
        },
        {
          id: 's2',
          apiKey: 'verify',
          jobs: [{ id: 'j3', apiKey: 'smoke', tasks: [{ id: 't4', apiKey: 'ping' }] }]
        }
      ]
    }

    expect(toSkipPaths(cfg, ['prepare/web/deploy', 'prepare/db', 'verify'])).toEqual([
      'prepare/web/deploy',
      'prepare/db',
      'verify'
    ])
    expect(toSkipPaths(cfg, ['prepare/db/migrate', 'verify/smoke/ping'])).toEqual([
      'prepare/db/migrate',
      'verify/smoke/ping'
    ])
    expect(setPipelineSkipPath(cfg, ['prepare', 'verify'], 'prepare/web/check', false)).toEqual([
      'prepare/web/deploy',
      'prepare/db',
      'verify'
    ])
  })

  it('keeps skip selections scoped when jobs and tasks reuse keys under different parents', () => {
    const cfg = {
      stages: [
        {
          id: 'condition',
          jobs: [
            { id: 'shared', tasks: [{ id: 'wait' }, { id: 'finish' }] },
            { id: 'extra', tasks: [{ id: 'wait' }] }
          ]
        },
        {
          id: 'approval',
          jobs: [{ id: 'shared', tasks: [{ id: 'wait' }] }]
        }
      ]
    }

    expect(toSkipPaths(cfg, ['condition/shared/wait'])).toEqual(['condition/shared/wait'])
    expect(toSkipPaths(cfg, ['condition/shared/wait', 'condition/shared/finish'])).toEqual([
      'condition/shared/wait',
      'condition/shared/finish'
    ])
    expect(toSkipPaths(cfg, ['condition/shared', 'condition/shared/finish'])).toEqual(['condition/shared'])
  })

  it('converts components between UI and backend and regenerates keys on clone', () => {
    const task = makeTask('gfs-script', '健康检查', 'ops/check.sh', { apiKey: 'check' })
    const payload = toApiComponentPayload({ name: '通用健康检查', scope: 'task', template: task })
    expect(payload).toMatchObject({ name: '通用健康检查', type: 'task' })
    expect(payload.content.plugin).toBe('script')

    const summaryOnly = fromApiComponent({ id: 'cmp-1', name: '通用健康检查', type: 'task' })
    expect(summaryOnly.contentLoaded).toBe(false)
    expect(summaryOnly.isRemote).toBe(true)

    const hydrated = fromApiComponent({ id: 'cmp-1', name: '通用健康检查', type: 'task', content: payload.content })
    expect(hydrated.contentLoaded).toBe(true)
    const cloned = cloneComponentWithFreshKeys(hydrated.template, 'task')
    expect(cloned.id).not.toBe(hydrated.template.id)
  })

  it('extracts backend 400 detail and 409 conflict structures', () => {
    expect(
      extractPipelineErrorMessage({ response: { status: 400, data: { detail: '流水线名称已存在' } } })
    ).toBe('流水线名称已存在')

    const conflict = parsePipelineConflictError({
      response: {
        status: 409,
        data: {
          needConfirm: true,
          message: '存在运行中的构建',
          conflicts: [{ buildId: 'b1', pipelineName: '发布', buildNo: 3, samePipeline: true }]
        }
      }
    })
    expect(conflict).not.toBeNull()
    expect(conflict.needConfirm).toBe(true)
    expect(conflict.conflicts).toHaveLength(1)
    expect(parsePipelineConflictError({ response: { status: 400, data: {} } })).toBeNull()
  })

  it('drops placeholder job environment labels and validates required host/plugin fields', () => {
    const jobWithPlaceholder = makeJob(
      '收尾作业',
      [makeTask('wait-window', '等待', '', { flowControl: { waitBeforeSec: 5 } })],
      '生产主机组'
    )
    const apiModel = toApiModel(makeConfig([makeStage('阶段 1', [jobWithPlaceholder])]))
    expect(apiModel.stages[0].jobs[0].hosts).toEqual([])
    expect(validateConfig(makeConfig([makeStage('阶段 1', [jobWithPlaceholder])]))).toBe('')

    const scriptJobNoHost = makeJob(
      '脚本作业',
      [makeTask('gfs-script', '检查脚本', 'ops/check.sh', { params: { scriptPath: 'ops/check.sh' } })],
      '未指定主机',
      { hosts: [] }
    )
    expect(validateConfig(makeConfig([makeStage('阶段 1', [scriptJobNoHost])]))).toContain('需选择目标主机')

    const jaoJobMissingHost = makeJob(
      '连通性检测',
      [makeTask('jao-job', '设备连通性检测', '', { params: { toolId: 'M1x855', hostsParam: 'hosts' } })],
      '未指定主机',
      { hosts: [] }
    )
    expect(validateConfig(makeConfig([makeStage('阶段 1', [jaoJobMissingHost])]))).toContain('需选择目标主机')

    const jaoJobMissingId = makeJob(
      '未选工具',
      [makeTask('jao-job', 'JAO 作业', '', { params: { toolId: '' } })],
      '未指定主机',
      { hosts: [] }
    )
    expect(validateConfig(makeConfig([makeStage('阶段 1', [jaoJobMissingId])]))).toContain('未选择 JAO 运维工具')

    const legacyArtifactJob = makeJob(
      '旧归档作业',
      [makeTask('artifact-report', '变更报告与制品归档', 'patch-compliance-report.md')],
      '未指定主机',
      { hosts: [] }
    )
    expect(validateConfig(makeConfig([makeStage('Final', [legacyArtifactJob], false, { isFinally: true })]))).toContain(
      '非后端受支持插件'
    )
  })

  it('resolves CMDB host IDs to IP labels via warmup + per-ID fallback and preserves variable refs', async () => {
    __resetHostLabelCacheForTest()
    const get = vi.fn(async url => {
      if (url === '/cmdb/api/cmdb/cit/get/auto/list') {
        return { data: [{ code: 'linux' }] }
      }
      if (url === '/cmdb/api/cmdb/ci/attr/HOST_FALLBACK_2') {
        return { data: { id: 'HOST_FALLBACK_2', IP: '10.1.40.202' } }
      }
      return { data: null }
    })
    const post = vi.fn(async url => {
      if (url === '/cmdb/api/cmdb/ci/list-by-groups-tags') {
        return { data: { records: [{ id: 'HOST_BATCH_1', IP: '10.1.40.101', hostname: 'web-01' }], total: 1 } }
      }
      return { data: { records: [], total: 0 } }
    })
    vi.mocked(useApi).mockReturnValue({ get, post })

    await resolveHostIds(['HOST_BATCH_1', 'HOST_FALLBACK_2', '${hosts}'])

    expect(getHostDisplayLabel('HOST_BATCH_1')).toBe('10.1.40.101')
    expect(getHostDisplayLabel('HOST_FALLBACK_2')).toBe('10.1.40.202')
    expect(getHostDisplayLabel('${hosts}')).toBe('${hosts}')

    registerHostEntries([{ key: 'HOST_SELECTED_3', value: '10.1.40.303', assetType: 'linux' }])
    expect(
      formatJobHostsSummary({ hosts: ['HOST_BATCH_1', 'HOST_FALLBACK_2', 'HOST_SELECTED_3'] })
    ).toBe('10.1.40.101, 10.1.40.202 等 3 台')
  })

  it('stores the Final shortcut as runIf=always and allows ordinary always-running stages anywhere', () => {
    const finalStage = makeStage(
      'Final 收尾阶段',
      [makeJob('收尾作业', [makeTask('wait-window', '收尾等待', '', { flowControl: { waitBeforeSec: 5 } })])],
      false,
      { isFinally: true }
    )
    const apiModel = toApiModel(makeConfig([finalStage]))
    expect(apiModel.stages[0].runIf).toBe('always')

    const restored = fromApiModel({
      stages: [
        { ...apiModel.stages[0], key: 'always_first' },
        { ...apiModel.stages[0], key: 'regular', runIf: 'success' },
        { ...apiModel.stages[0], key: 'always_last' }
      ]
    })
    expect(restored.stages[0].isFinally).toBe(false)
    expect(restored.stages[0].flowControl.runCondition).toBe('ALWAYS')
    expect(validateConfig(restored)).toBe('')
    expect(toApiModel(restored).stages.map(stage => stage.runIf)).toEqual(['always', 'success', 'always'])
  })

  it('preserves reviewer edits and explicit script settings on round trip', () => {
    const config = fromApiModel({
      stages: [{
        key: 'deploy',
        review: { reviewers: ['admin'] },
        jobs: [{
          key: 'web',
          hosts: ['host'],
          tasks: [{
            key: 'bootstrap',
            plugin: 'script',
            timeoutMinutes: 0,
            inputs: { location: 'ops/bootstrap.yml', scriptType: 'adhoc' }
          }]
        }]
      }]
    })
    const stage = config.stages[0]
    stage.checkIn.reviewers = ['qy']
    const saved = toApiModel(config).stages[0]
    expect(saved.review.reviewers).toEqual(['qy'])
    expect(saved.jobs[0].tasks[0]).toMatchObject({
      timeoutMinutes: 0,
      inputs: { scriptType: 'adhoc' }
    })
    stage.checkIn.reviewers = []
    expect(validateConfig(config)).toContain('请至少指定一位审核人')
  })

  it('stores runtime state independently for identical job and task keys in different scopes', () => {
    const job = { key: 'parallel', tasks: [{ key: 'wait', plugin: 'wait', delaySeconds: 10 }] }
    const run = fromApiBuildDetail({
      model: { stages: [{ key: 'first', jobs: [job] }, { key: 'second', jobs: [job] }] },
      state: {
        stages: [
          { key: 'first', jobs: [{ key: 'parallel', status: 'SUCCEEDED', tasks: [{ key: 'wait', status: 'SUCCEEDED' }] }] },
          { key: 'second', jobs: [{ key: 'parallel', status: 'WAITING', tasks: [{ key: 'wait', status: 'WAITING' }] }] }
        ]
      }
    })
    expect(run.states['first/parallel/wait'].status).toBe('success')
    expect(run.states['second/parallel/wait'].status).toBe('dependent_waiting')
    expect(run.jobStates['first/parallel']).toBe('success')
    expect(run.jobStates['second/parallel']).toBe('dependent_waiting')
    expect(toApiModel(run.config).stages[1].jobs[0].tasks[0].key).toBe('wait')
  })

  it('calls pipeline group CRUD and batch move endpoints with expected payloads', async () => {
    const get = vi.fn().mockResolvedValue({ data: [{ id: 'g1', name: '生产', sort: 1, count: 0 }] })
    const post = vi.fn().mockResolvedValue({ data: { id: 'g2', name: '灰度', sort: 2 } })
    const put = vi.fn().mockResolvedValue({ data: { moved: 2 } })
    const del = vi.fn().mockResolvedValue({ data: null })
    vi.mocked(useApi).mockReturnValue({ get, post, put, delete: del })

    await fetchPipelineGroups()
    expect(get).toHaveBeenCalledWith('/workflow/api/workflow/pipeline/groups')

    await createPipelineGroup({ name: '灰度', sort: 2 })
    expect(post).toHaveBeenCalledWith('/workflow/api/workflow/pipeline/groups', { name: '灰度', sort: 2 })

    await updatePipelineGroup('g2', { name: '预发', sort: 3 })
    expect(put).toHaveBeenCalledWith('/workflow/api/workflow/pipeline/groups/g2', { name: '预发', sort: 3 })

    await deletePipelineGroup('g2')
    expect(del).toHaveBeenCalledWith('/workflow/api/workflow/pipeline/groups/g2')

    await batchMovePipelinesToGroup({ ids: ['p1', 'p2'], groupName: '预发' })
    expect(put).toHaveBeenCalledWith('/workflow/api/workflow/pipeline/pipelines/group', {
      ids: ['p1', 'p2'],
      groupName: '预发'
    })
  })

  it('normalizes boolean variable values across fromApiModel and toApiModel', () => {
    const config = fromApiModel({
      variables: [
        { key: 'flag_str_true', label: '开关1', type: 'boolean', value: 'true' },
        { key: 'flag_str_upper', label: '开关2', type: 'boolean', value: ' TRUE ' },
        { key: 'flag_str_false', label: '开关3', type: 'boolean', value: 'false' },
        { key: 'flag_empty', label: '开关4', type: 'boolean', value: '' },
        { key: 'flag_bool', label: '开关5', type: 'boolean', value: true },
        { key: 'flag_secret_masked', label: '保密开关', type: 'boolean', secret: true, value: '******' }
      ],
      stages: []
    })

    expect(config.variables.map(v => [v.key, v.defaultValue, v.value])).toEqual([
      ['flag_str_true', true, true],
      ['flag_str_upper', true, true],
      ['flag_str_false', false, false],
      ['flag_empty', false, false],
      ['flag_bool', true, true],
      ['flag_secret_masked', '******', '******']
    ])

    const apiModel = toApiModel({
      variables: [
        { key: 'flag_true', type: 'boolean', defaultValue: true },
        { key: 'flag_false', type: 'boolean', defaultValue: false },
        { key: 'flag_uninitialized', type: 'boolean', defaultValue: '' },
        { key: 'flag_str', type: 'boolean', defaultValue: 'true' },
        { key: 'flag_secret_keep', type: 'boolean', secret: true, defaultValue: '******' },
        { key: 'flag_secret_edited', type: 'boolean', secret: true, defaultValue: true }
      ],
      stages: []
    })

    expect(apiModel.variables.map(v => [v.key, v.value])).toEqual([
      ['flag_true', true],
      ['flag_false', false],
      ['flag_uninitialized', false],
      ['flag_str', true],
      ['flag_secret_keep', '******'],
      ['flag_secret_edited', true]
    ])
  })
})
