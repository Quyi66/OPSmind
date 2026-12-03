import { afterEach, describe, expect, it, vi } from 'vitest'
import { fromApiComponent, toApiModel } from './pipelineApiAdapter.js'
import {
  advanceRun,
  approveRun,
  computeRetryWaitSec,
  formatBuildAlias,
  makeConfig,
  makeJob,
  makeStage,
  makeTask,
  newRun,
  normalizePipeline,
  normalizeTask,
  restartRun,
  stageStatus,
  taskLog
} from './pipelineModel.js'
import {
  applyCanvasDrop,
  insertAtomAtCanvasDrop,
  patchWorkflowFromConfig,
  repositionTaskInPatchJob,
  summarizeBoundPatchPipeline,
  syncDefaultStageNames
} from './patchPipelineModel.js'

afterEach(() => {
  vi.useRealTimers()
})

describe('pipeline canvas orchestration, execution engine, and API alignment', () => {
  it('inserts structured components without dropping their review, jobs or internal output references', () => {
    const atom = fromApiComponent({
      id: 'reusable',
      name: '复用阶段',
      type: 'stage',
      content: {
        key: 'deploy',
        name: '安装',
        when: '${env} == prod',
        review: { reviewers: ['qy'], description: '核对变更', timeoutMinutes: 10, timeoutAction: 'APPROVE' },
        jobs: [
          {
            key: 'emit',
            hosts: ['first_host'],
            tasks: [{ key: 'write', plugin: 'script', inputs: { location: 'emit.sh' } }]
          },
          {
            key: 'consume',
            hosts: ['second_host'],
            tasks: [{
              key: 'read',
              plugin: 'script',
              when: '${env} == prod',
              inputs: { location: 'read.sh', argline: '${emit.write.VALUE} ${env}' }
            }]
          }
        ]
      }
    })
    const config = makeConfig()
    expect(insertAtomAtCanvasDrop(config, atom, { createStage: true }).type).toBe('stage')
    const copied = toApiModel(config).stages[1]
    expect(copied.key).not.toBe('deploy')
    expect(copied).toMatchObject({
      name: '安装',
      when: '${env} == prod',
      review: { reviewers: ['qy'], description: '核对变更', timeoutMinutes: 10, timeoutAction: 'APPROVE' }
    })
    expect(copied.jobs.map(job => job.hosts)).toEqual([['first_host'], ['second_host']])
    expect(copied.jobs[1].tasks[0]).toMatchObject({
      when: '${env} == prod',
      inputs: {
        argline: '\${' + copied.jobs[0].key + '.' + copied.jobs[0].tasks[0].key + '.VALUE} ${env}'
      }
    })
    expect(atom.template.jobs[1].tasks[0].params.argline).toBe('${emit.write.VALUE} ${env}')
  })

  it('supports BK-CI stage check-in review, Final stage on failure, command directives, and build alias', () => {
    const config = makeConfig(
      [
        makeStage('前置执行', [
          makeJob('命令节点', [
            makeTask('cmd-exec', '输出变量命令', 'echo ok', {
              params: {
                commandMode: 'inline',
                script: '::set-variable name=PATCH_VER::2.4.1\n::set-output name=ok::yes\n::set-remark 灰度核验完成'
              }
            })
          ])
        ]),
        makeStage(
          '准入发布',
          [
            makeJob('应用更新', [
              makeTask('patch-install', 'yum update', 'yum update', { fixed: true })
            ])
          ],
          true
        ),
        makeStage(
          'Final 收尾',
          [
            makeJob(
              '归档报告',
              [makeTask('artifact-report', '生成合规报告', 'compliance-report.md')],
              '无编译环境',
              { envType: 'agentless' }
            )
          ],
          false,
          { isFinally: true }
        )
      ],
      {
        settings: {
          buildNoFormat: 'REL-${{YEAR}}${{MONTH_OF_YEAR}}-${{BUILD_NO_OF_DAY}}'
        }
      }
    )
    const pipe = normalizePipeline({
      id: 'bkci-test',
      name: 'BK-CI 标准流水线',
      owner: 'admin',
      versions: [{ number: 1, savedAt: Date.now(), config }]
    })
    const ts = new Date('2026-11-27T10:00:00Z').getTime()
    const run = newRun(pipe, 7, 'manual', { scenario: 'failure', environment: '灰度主机组' }, ts)
    expect(run.buildAlias).toBe('REL-202611-7')

    let clock = ts
    for (let i = 0; i < 20; i += 1) {
      clock += 1000
      advanceRun(run, clock)
      if (run.status === 'approval') break
    }
    expect(run.status).toBe('approval')
    expect(run.runtimeVars.PATCH_VER).toBe('2.4.1')
    expect(run.remark).toBe('灰度核验完成')

    approveRun(run, { approved: true, reviewer: 'ops-lead', comment: '同意放行', reviewParams: { TICKET: 'CHG-99' } }, clock)
    expect(run.runtimeVars.TICKET).toBe('CHG-99')

    for (let i = 0; i < 25; i += 1) {
      clock += 1000
      advanceRun(run, clock)
      if (run.status === 'failed' || run.status === 'success') break
    }
    // 第二阶段失败后，Final 收尾阶段依然执行并产出报告
    expect(run.status).toBe('failed')
    expect(stageStatus(run, 2)).toBe('success')
    expect(run.artifacts.length).toBe(1)
    expect(formatBuildAlias('BUILD-${{BUILD_NO}}', 12, ts)).toBe('BUILD-12')
  })

  it('infers task positions around fixed patch/reboot steps and counts multi-stage summaries accurately', () => {
    const config = makeConfig([
      makeStage('前置预检', [makeJob('环境检查', [makeTask('patch-precheck', '预检', 'yum check')])]),
      makeStage(
        '安装与业务探活',
        [
          makeJob('核心业务', [
            makeTask('jao-job', '摘流', 'SLB 摘流'),
            makeTask('patch-install', 'yum update', 'yum update', { fixed: true }),
            makeTask('cmd-exec', '清缓存', 'rm -rf /tmp/cache'),
            makeTask('system-reboot', 'reboot', 'reboot', { fixed: true }),
            makeTask('service-probe', '端口探活', '', {
              params: { probeType: 'tcp', target: '10.0.0.5', port: 8443, timeout: 15 }
            })
          ])
        ],
        false,
        { id: 'patch-business', role: 'business' }
      ),
      makeStage('Final 归档', [makeJob('归档', [makeTask('artifact-report', '合规报告', 'report.md')])], false, {
        id: 'patch-followup',
        role: 'followup',
        isFinally: true
      })
    ])

    const wf = patchWorkflowFromConfig(config)
    expect(wf.systems[0].steps.map(step => [step.name, step.position])).toEqual([
      ['摘流', 'before'],
      ['清缓存', 'between'],
      ['端口探活', 'after']
    ])
    expect(wf.systems[0].steps[2]).toMatchObject({
      type: 'tcp',
      target: '10.0.0.5',
      port: 8443,
      timeout: 15
    })
    expect(wf.followup.map(step => step.name)).toEqual(['合规报告'])

    const summary = summarizeBoundPatchPipeline(config, 'install', wf.systems[0].id, true)
    expect(summary).toMatchObject({ stageCount: 3, jobCount: 3, stepCount: 7 })
    expect(summary.summaryText).toContain('3 个阶段 · 7 个步骤')
  })

  it('synchronizes task order on repositionTaskInPatchJob and produces non-truncated stepIds', () => {
    const patchStep = normalizeTask({ id: 'core-app-patch', atomCode: 'patch-install', name: 'yum update', fixed: true })
    const restartStep = normalizeTask({ id: 'core-app-restart', atomCode: 'system-reboot', name: 'reboot', fixed: true })
    expect(patchStep.stepId).toBe('step_patch')
    expect(restartStep.stepId).toBe('step_reboot')

    const customTask = makeTask('jao-job', '服务摘流', 'SLB 摘流')
    const job = makeJob('核心业务', [patchStep, restartStep, customTask], '由补丁向导指定目标主机')

    repositionTaskInPatchJob(job, customTask, 'before')
    expect(job.tasks.map(t => t.name)).toEqual(['服务摘流', 'yum update', 'reboot'])
    expect(customTask.position).toBe('before')

    repositionTaskInPatchJob(job, customTask, 'between')
    expect(job.tasks.map(t => t.name)).toEqual(['yum update', '服务摘流', 'reboot'])
    expect(customTask.position).toBe('between')

    repositionTaskInPatchJob(job, customTask, 'after')
    expect(job.tasks.map(t => t.name)).toEqual(['yum update', 'reboot', '服务摘流'])
    expect(customTask.position).toBe('after')

    // Fixed tasks are never reordered
    repositionTaskInPatchJob(job, restartStep, 'before')
    expect(job.tasks.map(t => t.name)).toEqual(['yum update', 'reboot', '服务摘流'])
  })

  it('supports drag-and-drop reordering for stages, jobs, and tasks while protecting Final stage and fixed tasks', () => {
    const t1 = makeTask('cmd-exec', '步骤A', 'echo a')
    const t2 = makeTask('cmd-exec', '步骤B', 'echo b')
    const patchStep = makeTask('patch-install', 'yum update', 'yum update', { fixed: true })
    const rebootStep = makeTask('system-reboot', 'reboot', 'reboot', { fixed: true })
    const probeStep = makeTask('service-probe', '探活', 'https://app/health')

    const j1 = makeJob('作业1', [t1, t2])
    const j2 = makeJob('作业2', [patchStep, rebootStep, probeStep])
    const s1 = makeStage('阶段1', [j1])
    const s2 = makeStage('安装阶段', [j2], false, { id: 'patch-business', role: 'business' })
    const sFinal = makeStage('Final 归档', [makeJob('归档', [makeTask('artifact-report', '报告')])], false, { isFinally: true })
    const config = makeConfig([s1, s2, sFinal])

    // Reorder task inside patch job (before yum update) and sync position
    const movedTask = applyCanvasDrop(config, {
      kind: 'task',
      fromStageId: s2.id,
      fromJobId: j2.id,
      fromTaskId: probeStep.id,
      toStageId: s2.id,
      toJobId: j2.id,
      toTaskId: patchStep.id,
      after: false
    })
    expect(movedTask).toMatchObject({ type: 'task', taskId: probeStep.id })
    expect(config.stages[1].jobs[0].tasks.map(t => t.name)).toEqual(['探活', 'yum update', 'reboot'])
    expect(config.stages[1].jobs[0].tasks[0].position).toBe('before')

    // Drag task across stages/jobs (t2 from s1/j1 to s2/j2 after yum update)
    applyCanvasDrop(config, {
      kind: 'task',
      fromStageId: s1.id,
      fromJobId: j1.id,
      fromTaskId: t2.id,
      toStageId: s2.id,
      toJobId: j2.id,
      toTaskId: patchStep.id,
      after: true
    })
    expect(config.stages[0].jobs[0].tasks.map(t => t.name)).toEqual(['步骤A'])
    expect(config.stages[1].jobs[0].tasks.map(t => t.name)).toEqual(['探活', 'yum update', '步骤B', 'reboot'])
    expect(config.stages[1].jobs[0].tasks[2].position).toBe('between')

    // Reboot cannot be dragged before yum update inside the same job
    expect(
      applyCanvasDrop(config, {
        kind: 'task',
        fromStageId: s2.id,
        fromJobId: j2.id,
        fromTaskId: rebootStep.id,
        toStageId: s2.id,
        toJobId: j2.id,
        toTaskId: patchStep.id,
        after: false
      })
    ).toBe(null)
    expect(config.stages[1].jobs[0].tasks.map(t => t.name)).toEqual(['探活', 'yum update', '步骤B', 'reboot'])

    // Fixed task CAN be dragged around custom steps as long as yum update stays before reboot
    const movedFixed = applyCanvasDrop(config, {
      kind: 'task',
      fromStageId: s2.id,
      fromJobId: j2.id,
      fromTaskId: patchStep.id,
      toStageId: s2.id,
      toJobId: j2.id,
      toTaskId: probeStep.id,
      after: false
    })
    expect(movedFixed).toMatchObject({ type: 'task', taskId: patchStep.id })
    expect(config.stages[1].jobs[0].tasks.map(t => t.name)).toEqual(['yum update', '探活', '步骤B', 'reboot'])
    expect(config.stages[1].jobs[0].tasks[1].position).toBe('between')

    // Reorder stages (move s1 after s2) while keeping Final stage last and renumbering default stage names
    applyCanvasDrop(config, { kind: 'stage', fromIndex: 0, toIndex: 1, after: true })
    expect(config.stages.map(s => s.name)).toEqual(['安装阶段', '阶段 2', 'Final 归档'])

    // Final stage cannot be dragged
    expect(applyCanvasDrop(config, { kind: 'stage', fromIndex: 2, toIndex: 0, after: false })).toBe(null)
  })

  it('inserts dragged plugin cards into any task position or creates a new stage on empty drop', () => {
    const config = makeConfig([], { patchMode: 'install' })
    // Drop onto new-stage zone creates Stage 1 + Job 1 + Task
    const first = insertAtomAtCanvasDrop(
      config,
      { atomCode: 'patch-upgrade-bundle', name: '升级软件包' },
      { createStage: true }
    )
    expect(first).toMatchObject({ type: 'task' })
    expect(config.stages).toHaveLength(1)
    expect(config.stages[0].jobs[0].tasks.map(t => t.name)).toEqual(['升级软件包'])

    // Drop a probe card before the upgrade card
    const second = insertAtomAtCanvasDrop(
      config,
      { atomCode: 'jao-job', name: 'JAO 运维工具作业' },
      {
        stageId: first.stageId,
        jobId: first.jobId,
        taskId: first.taskId,
        after: false
      }
    )
    expect(second).toMatchObject({ type: 'task' })
    expect(config.stages[0].jobs[0].tasks.map(t => t.name)).toEqual(['JAO 运维工具作业', '升级软件包'])
    expect(config.stages[0].jobs[0].tasks[0].position).toBe('before')

    // Drop another card at the end of the job rail
    insertAtomAtCanvasDrop(
      config,
      { atomCode: 'service-probe', name: '业务健康探活 (HTTP/TCP/Host)' },
      { stageId: first.stageId, jobId: first.jobId, taskId: '', after: true }
    )
    expect(config.stages[0].jobs[0].tasks.map(t => t.name)).toEqual([
      'JAO 运维工具作业',
      '升级软件包',
      '业务健康探活 (HTTP/TCP/Host)'
    ])
    expect(config.stages[0].jobs[0].tasks[2].position).toBe('after')
    expect(config.stages[0].jobs[0].tasks[1].fixed).toBe(true)

    // In regular pipelines (non-patchMode), patch-upgrade-bundle stays editable and unlocked
    const generalConfig = makeConfig([])
    insertAtomAtCanvasDrop(
      generalConfig,
      { atomCode: 'patch-upgrade-bundle', name: '升级软件包' },
      { createStage: true }
    )
    expect(generalConfig.stages[0].jobs[0].tasks[0].atomCode).toBe('patch-upgrade-bundle')
    expect(Boolean(generalConfig.stages[0].jobs[0].tasks[0].fixed)).toBe(false)
  })

  it('supports random failure injection and recovers cleanly on retry from failure', () => {
    const config = makeConfig([
      makeStage('阶段 1', [makeJob('作业 1', [makeTask('cmd-exec', '步骤 1', 'echo 1')])]),
      makeStage('阶段 2', [makeJob('作业 2', [makeTask('cmd-exec', '步骤 2', 'echo 2')])]),
      makeStage(
        'Final 收尾',
        [makeJob('归档', [makeTask('artifact-report', '生成报告', 'report.md')], '无编译环境', { envType: 'agentless' })],
        false,
        { isFinally: true }
      )
    ])
    const pipe = normalizePipeline({
      id: 'random-fail-test',
      name: '随机失败演示流水线',
      owner: 'admin',
      versions: [{ number: 1, savedAt: Date.now(), config }]
    })
    const ts = Date.now()
    const run = newRun(pipe, 1, 'manual', { scenario: 'random-failure', randomFailure: true }, ts)
    const nonFinalTaskIds = config.stages.slice(0, 2).flatMap(s => s.jobs.flatMap(j => j.tasks.map(t => t.id)))
    expect(nonFinalTaskIds).toContain(run.failTaskId)

    let clock = ts
    for (let i = 0; i < 30; i += 1) {
      clock += 1000
      advanceRun(run, clock)
      if (run.status === 'failed' || run.status === 'success') break
    }
    expect(run.status).toBe('failed')
    expect(run.states[run.failTaskId].status).toBe('failed')
    expect(stageStatus(run, 2)).toBe('success')

    restartRun(run, true, clock + 1000)
    expect(run.failTaskId).toBe('')
    for (let i = 0; i < 30; i += 1) {
      clock += 1000
      advanceRun(run, clock)
      if (run.status === 'failed' || run.status === 'success') break
    }
    expect(run.status).toBe('success')
  })

  it('follows industry failure rules: blocks serial downstream, finishes sibling jobs without fastKill, honors continueOnError, and runs Final stage', () => {
    const tFail = makeTask('cmd-exec', '步骤1-失败', 'echo fail')
    const tSkip = makeTask('cmd-exec', '步骤2-被跳过', 'echo skip')
    const tSibling = makeTask('cmd-exec', '并行分支步骤', 'echo sibling')
    const tIgnoreFail = makeTask('cac-audit', '基线巡检-失败继续', 'cac', {
      flowControl: { continueOnError: true }
    })
    const tAfterIgnore = makeTask('cmd-exec', '继续执行步骤', 'echo after-ignore')

    const config = makeConfig([
      makeStage('并行变更阶段', [
        makeJob('集群A', [tFail, tSkip]),
        makeJob('集群B', [tSibling])
      ]),
      makeStage('后续常规阶段', [makeJob('常规收尾', [makeTask('cmd-exec', '常规步骤', 'echo next')])]),
      makeStage(
        'Final 收尾',
        [makeJob('归档', [makeTask('artifact-report', '归档报告', 'report.md')], '无编译环境', { envType: 'agentless' })],
        false,
        { isFinally: true }
      )
    ])
    const pipe = normalizePipeline({
      id: 'failure-rules-test',
      name: '失败策略验证流水线',
      owner: 'admin',
      versions: [{ number: 1, savedAt: Date.now(), config }]
    })
    const ts = Date.now()
    const run = newRun(pipe, 1, 'manual', { scenario: 'random-failure' }, ts)
    run.failTaskId = config.stages[0].jobs[0].tasks[0].id

    let clock = ts
    for (let i = 0; i < 40; i += 1) {
      clock += 1000
      advanceRun(run, clock)
      if (run.status === 'failed' || run.status === 'success') break
    }
    expect(run.status).toBe('failed')
    // 同 Job 后续串行步骤立即标记 skipped 并带原因
    const skippedTaskId = config.stages[0].jobs[0].tasks[1].id
    expect(run.states[skippedTaskId].status).toBe('skipped')
    expect(run.states[skippedTaskId].skipReason).toContain('前置步骤失败')
    // 同 Stage 并行兄弟 Job 在未开启 Fast-Kill 时正常跑完
    const siblingTaskId = config.stages[0].jobs[1].tasks[0].id
    expect(run.states[siblingTaskId].status).toBe('success')
    // 后续常规阶段被跳过，Final 阶段仍执行成功
    expect(stageStatus(run, 1)).toBe('skipped')
    expect(stageStatus(run, 2)).toBe('success')

    // 验证 continueOnError: true 失败后不阻断同 Job 后续步骤且不导致流水线失败
    const cfgIgnore = makeConfig([makeStage('巡检阶段', [makeJob('巡检作业', [tIgnoreFail, tAfterIgnore])])])
    const pipeIgnore = normalizePipeline({
      id: 'continue-on-error-test',
      name: '失败继续验证',
      owner: 'admin',
      versions: [{ number: 1, savedAt: Date.now(), config: cfgIgnore }]
    })
    const runIgnore = newRun(pipeIgnore, 1, 'manual', { scenario: 'random-failure' }, ts)
    runIgnore.failTaskId = cfgIgnore.stages[0].jobs[0].tasks[0].id
    let clock2 = ts
    for (let i = 0; i < 30; i += 1) {
      clock2 += 1000
      advanceRun(runIgnore, clock2)
      if (runIgnore.status === 'failed' || runIgnore.status === 'success') break
    }
    expect(runIgnore.status).toBe('success')
    expect(runIgnore.states[cfgIgnore.stages[0].jobs[0].tasks[0].id].status).toBe('failed')
    expect(runIgnore.states[cfgIgnore.stages[0].jobs[0].tasks[1].id].status).toBe('success')
  })

  it('reuses saved custom plugins with full params and flowControl across pipelines', () => {
    const customAtom = {
      id: 'cplug-1',
      atomCode: 'custom:cplug-1',
      baseAtomCode: 'service-probe',
      category: 'custom',
      isCustom: true,
      name: '核心交易探活模板',
      legacyType: 'rest',
      defaultTarget: 'https://trade.internal/health',
      defaultParams: { probeType: 'http', target: 'https://trade.internal/health', timeout: 12 },
      flowControl: { enabled: true, continueOnError: true },
      timeout: 12,
      patchType: 'http'
    }
    const config = makeConfig([], { patchMode: 'install' })
    const inserted = insertAtomAtCanvasDrop(config, customAtom, { createStage: true })
    expect(inserted).toMatchObject({ type: 'task' })
    const task = config.stages[0].jobs[0].tasks[0]
    expect(task.atomCode).toBe('service-probe')
    expect(task.name).toBe('核心交易探活模板')
    expect(task.target).toBe('https://trade.internal/health')
    expect(task.params.timeout).toBe(12)
    expect(task.flowControl.continueOnError).toBe(true)

    // Drop custom combo plugin directly onto a Stage connector index and onto "+ 添加并行作业"
    const comboAtom = {
      id: 'cplug-combo',
      atomCode: 'custom:cplug-combo',
      category: 'custom',
      isCustom: true,
      name: '标准探活组合',
      comboTasks: [
        makeTask('cmd-exec', '步骤甲', 'echo 1'),
        makeTask('service-probe', '步骤乙', 'https://app/health')
      ]
    }
    insertAtomAtCanvasDrop(config, comboAtom, { insertStageIndex: 0 })
    expect(config.stages).toHaveLength(2)
    expect(config.stages[0].name).toBe('标准探活组合')
    expect(config.stages[0].jobs[0].tasks.map(t => t.name)).toEqual(['步骤甲', '步骤乙'])

    insertAtomAtCanvasDrop(config, customAtom, { stageId: config.stages[0].id, createJob: true })
    expect(config.stages[0].jobs).toHaveLength(2)
    expect(config.stages[0].jobs[1].tasks.map(t => t.name)).toEqual(['核心交易探活模板'])
  })

  it('renumbers default stage names by execution order while preserving custom stage names', () => {
    const config = makeConfig([
      makeStage('环境预检'),
      makeStage('阶段 8'),
      makeStage('安装与业务探活'),
      makeStage('阶段 5'),
      makeStage('Final 归档', [makeJob('归档', [makeTask('artifact-report', '报告')])], false, { isFinally: true })
    ])
    syncDefaultStageNames(config)
    expect(config.stages.map(s => s.name)).toEqual([
      '环境预检',
      '阶段 2',
      '安装与业务探活',
      '阶段 4',
      'Final 归档'
    ])

    // Inserting a new single-plugin stage at index 1 shifts default stage names in execution order
    insertAtomAtCanvasDrop(config, { atomCode: 'cmd-exec', name: 'Shell / 批量命令' }, { insertStageIndex: 1 })
    expect(config.stages.map(s => s.name)).toEqual([
      '环境预检',
      '阶段 2',
      '阶段 3',
      '安装与业务探活',
      '阶段 5',
      'Final 归档'
    ])
  })

  it('supports API-doc syntax (${key}, ${jobKey.taskKey.KEY}, file vars), delaySeconds, retryIntervalSeconds, and REJECT->failed approval timeout', () => {
    expect(computeRetryWaitSec({ waitBeforeSec: 5, retryIntervalSec: 3 })).toBe(3)

    const stepA = makeTask('cmd-exec', '构建步骤', 'echo ${pkg.name}', {
      stepId: 't1',
      params: {
        script: '#!/bin/bash\n::set-output name=ver::nginx-1.24-${env}',
        outputKey: 'ver'
      },
      flowControl: {
        waitBeforeSec: 2,
        retryOnFail: true,
        retryCount: 1,
        retryIntervalSec: 2
      }
    })
    const stepB = makeTask('cmd-exec', '消费上游结果', 'echo ${job_web.t1.ver}', {
      params: { inputParam: 'url=${pkg} ver=${ver} env=${env}' }
    })

    const config = makeConfig(
      [makeStage('执行阶段', [makeJob('Web组', [stepA, stepB], '生产主机组', { jobId: 'job_web' })])],
      {
        variables: [
          { key: 'env', label: '环境', type: 'select', options: ['test', 'prod'], defaultValue: 'test', isParam: true },
          { key: 'pkg', label: '安装包', type: 'file', defaultValue: '', isParam: true }
        ]
      }
    )
    const pipe = normalizePipeline({
      id: 'api-aligned-features-test',
      name: '接口文档对齐验证',
      owner: 'admin',
      versions: [{ number: 1, savedAt: Date.now(), config }]
    })

    const ts = Date.now()
    const run = newRun(
      pipe,
      1,
      'manual',
      {
        scenario: 'random-failure',
        customParams: {
          env: 'prod',
          pkg: '/files/f1/download',
          'pkg.name': 'nginx.rpm'
        }
      },
      ts
    )
    run.failTaskId = config.stages[0].jobs[0].tasks[0].id

    let clock = ts
    for (let i = 0; i < 40; i += 1) {
      clock += 1000
      advanceRun(run, clock)
      if (run.status === 'success' || run.status === 'failed') break
    }
    expect(run.status).toBe('success')
    expect(run.stepOutputs.t1.ver).toBe('nginx-1.24-prod')
    const nextState = run.states[config.stages[0].jobs[0].tasks[1].id]
    expect(nextState.resolvedInput).toBe('url=/files/f1/download ver=nginx-1.24-prod env=prod')
    expect(nextState.resolvedTarget).toBe('echo nginx-1.24-prod')
    expect(taskLog(run, config.stages[0].jobs[0].tasks[0]).join('\n')).toContain('${job_web.t1.ver}')

    // Approval timeout with REJECT marks build as failed (per API doc)
    const approvalCfg = makeConfig([
      makeStage('审核阶段', [makeJob('作业', [makeTask('cmd-exec', '步骤', 'echo ok')])], true, {
        checkIn: { mode: 'manual', timeoutMinutes: 5, timeoutAction: 'REJECT' }
      })
    ])
    const approvalPipe = normalizePipeline({
      id: 'approval-timeout-test',
      name: '审核超时测试',
      owner: 'admin',
      versions: [{ number: 1, savedAt: Date.now(), config: approvalCfg }]
    })
    const runApproval = newRun(approvalPipe, 1, 'manual', {}, ts)
    advanceRun(runApproval, ts + 1000)
    expect(runApproval.status).toBe('approval')
    advanceRun(runApproval, ts + 1000 + 5 * 60_000)
    expect(runApproval.status).toBe('failed')
  })
})
