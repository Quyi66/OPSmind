import {
  advanceRun,
  approveRun,
  makeConfig,
  makeJob,
  makeStage,
  makeTask,
  newRun,
  normalizePipeline
} from './pipelineDemoModel.js'

export function createStandardPatchInstallPipeline(now = Date.now(), owner = '运维平台组') {
  const hour = 3_600_000
  return normalizePipeline({
    id: 'std-patch-install',
    name: 'Linux 生产集群标准补丁安装流水线',
    scene: 'patch-install',
    description:
      '集成前置环境预检、多级人工审核、多业务并行补丁安装与平滑重启、HTTP/TCP 健康探活及 Final 合规报告归档。',
    owner,
    starred: true,
    tags: ['Linux', '补丁安装', '标准变更'],
    icon: 'fa-shield-alt',
    updatedAt: now - 2 * hour,
    versions: [
      {
        number: 1,
        savedAt: now - 2 * hour,
        config: makeConfig(
          [
            makeStage(
              '环境预检与前置准备',
              [
                makeJob(
                  '节点健康与前置脚本',
                  [
                    makeTask(
                      'patch-precheck',
                      '补丁环境预检与前置脚本',
                      '检查 YUM 源、RPM 锁、磁盘容量与前置脚本'
                    ),
                    makeTask('cmd-exec', '采集变更前 RPM 快照', 'rpm -qa --last | head -n 50', {
                      params: {
                        commandMode: 'inline',
                        script:
                          '#!/bin/bash\nrpm -qa --last | head -n 30\n::set-variable name=snapshot_ready::true'
                      }
                    })
                  ],
                  '由补丁向导指定目标主机'
                )
              ],
              false,
              { id: 'std-install-pre', tags: ['预检'] }
            ),
            makeStage(
              '安装与业务探活',
              [
                makeJob(
                  '核心交易应用集群',
                  [
                    makeTask('jao-job', '负载均衡摘流下线', 'SLB 节点摘流工具', {
                      position: 'before',
                      params: { toolId: 'preset-slb-drain', toolName: 'SLB 节点摘流工具', position: 'before' }
                    }),
                    makeTask('patch-upgrade-bundle', '升级软件包', 'yum update + reboot', {
                      id: 'core-app-upgrade',
                      fixed: true
                    }),
                    makeTask('service-probe', '交易网关 HTTP 探活', 'https://trade-api.internal/health', {
                      patchType: 'http',
                      params: {
                        probeType: 'http',
                        target: 'https://trade-api.internal/health',
                        timeout: 10
                      }
                    })
                  ],
                  '由补丁向导指定目标主机',
                  { id: 'sys-core-trade', jobId: 'job_trade' }
                ),
                makeJob(
                  '接入网关集群',
                  [
                    makeTask('patch-upgrade-bundle', '升级软件包', 'yum update + reboot', {
                      id: 'gateway-upgrade',
                      fixed: true
                    }),
                    makeTask('service-probe', '网关端口 TCP 探活', '10.10.20.11', {
                      patchType: 'tcp',
                      port: 443,
                      timeout: 8,
                      params: { probeType: 'tcp', target: '10.10.20.11', port: 443, timeout: 8 }
                    }),
                    makeTask('service-probe', '节点 SSH 连通性检查', '10.10.20.11', {
                      patchType: 'host',
                      timeout: 5,
                      params: { probeType: 'host', target: '10.10.20.11', timeout: 5 }
                    })
                  ],
                  '由补丁向导指定目标主机',
                  { id: 'sys-gateway', jobId: 'job_gateway' }
                )
              ],
              true,
              {
                id: 'patch-business',
                role: 'business',
                fastKill: false,
                tags: ['核心变更'],
                checkIn: {
                  mode: 'manual',
                  reviewers: ['admin', 'ops-lead'],
                  steps: [
                    { id: 'rev-1', name: '运维值班审核', reviewers: ['admin', 'ops-lead'] },
                    { id: 'rev-2', name: '应用负责人放行', reviewers: ['app-owner', 'admin'] }
                  ],
                  description: '请确认已完成预检快照及业务窗口报备，审批通过后将并行执行补丁安装与重启。',
                  timeoutHours: 24,
                  reviewParams: [
                    { key: 'CHANGE_TICKET', label: '变更单号', value: 'CHG-20261127-01' }
                  ]
                }
              }
            ),
            makeStage(
              '后置校验与基线检查',
              [
                makeJob(
                  '版本核验与 CAC 巡检',
                  [
                    makeTask(
                      'patch-validate',
                      '执行补丁校验脚本',
                      '核验软件包版本与向导校验脚本'
                    ),
                    makeTask('cac-audit', 'CAC 安全基线复检', 'Linux 等保安全基线检查', {
                      flowControl: { continueOnError: true }
                    })
                  ],
                  '由补丁向导指定目标主机'
                )
              ],
              false,
              { id: 'std-install-validate', tags: ['校验'] }
            ),
            makeStage(
              'Final 报告归档',
              [
                makeJob(
                  '变更审计与通知',
                  [
                    makeTask(
                      'artifact-report',
                      '生成 Linux 补丁变更合规报告',
                      'linux-patch-install-report.md'
                    )
                  ],
                  '无编译环境',
                  { envType: 'agentless' }
                )
              ],
              false,
              { id: 'patch-followup', role: 'followup', isFinally: true, tags: ['Final'] }
            )
          ],
          {
            patchMode: 'install',
            variables: [
              {
                key: 'CHANGE_TICKET',
                label: '变更单号',
                type: 'STRING',
                defaultValue: 'CHG-20261127-01',
                description: '用于关联 ITSM 变更工单号',
                isParam: true,
                required: false,
                readOnly: false
              },
              {
                key: 'PARALLEL_BATCH',
                label: '灰度分批策略',
                type: 'ENUM',
                options: ['all-parallel', 'canary-first'],
                defaultValue: 'all-parallel',
                description: '控制业务集群执行顺序',
                isParam: true,
                required: false,
                readOnly: false
              }
            ],
            triggers: {
              manual: { enabled: true },
              patchWizard: { enabled: true }
            }
          }
        )
      }
    ]
  })
}

export function createStandardPatchRollbackPipeline(now = Date.now(), owner = '运维平台组') {
  const hour = 3_600_000
  return normalizePipeline({
    id: 'std-patch-rollback',
    name: 'Linux 补丁紧急回滚与业务恢复流水线',
    scene: 'patch-rollback',
    description:
      '针对已安装补丁异常场景的标准化回滚流水线：自动前置确认、事务级回滚、平滑重启、探活与回滚审计报告。',
    owner,
    starred: true,
    tags: ['Linux', '补丁回滚', '应急恢复'],
    icon: 'fa-undo',
    updatedAt: now - 4 * hour,
    versions: [
      {
        number: 1,
        savedAt: now - 4 * hour,
        config: makeConfig(
          [
            makeStage(
              '回滚与业务探活',
              [
                makeJob(
                  '核心应用回滚分支',
                  [
                    makeTask('patch-precheck', '采集回滚前异常现场', '核验 yum history 事务与服务状态', {
                      position: 'before',
                      params: { checkRepo: true, minDiskMb: 512 }
                    }),
                    makeTask('patch-rollback', '补丁回滚', '补丁回滚（yum history undo）', {
                      id: 'rb-core-patch',
                      fixed: true
                    }),
                    makeTask('system-reboot', 'reboot', 'reboot（重启并等待节点在线）', {
                      id: 'rb-core-restart',
                      fixed: true
                    }),
                    makeTask('service-probe', '业务服务健康探活', 'https://trade-api.internal/health', {
                      patchType: 'http',
                      params: {
                        probeType: 'http',
                        target: 'https://trade-api.internal/health',
                        timeout: 10
                      }
                    })
                  ],
                  '由补丁向导指定目标主机',
                  { id: 'sys-rb-core', jobId: 'job_rb_core' }
                )
              ],
              true,
              {
                id: 'patch-business',
                role: 'business',
                checkIn: {
                  mode: 'manual',
                  reviewers: ['admin'],
                  steps: [{ id: 'rb-rev-1', name: '应急回滚审批', reviewers: ['admin'] }],
                  description: '管理员直接放行或操作员申请审批后执行回滚。',
                  timeoutHours: 12
                }
              }
            ),
            makeStage(
              'Final 回滚审计归档',
              [
                makeJob(
                  '归档回滚记录',
                  [
                    makeTask(
                      'artifact-report',
                      '生成补丁回滚核验报告',
                      'linux-patch-rollback-report.md'
                    )
                  ],
                  '无编译环境',
                  { envType: 'agentless' }
                )
              ],
              false,
              { id: 'patch-followup', role: 'followup', isFinally: true, tags: ['Final'] }
            )
          ],
          {
            patchMode: 'rollback',
            variables: [
              {
                key: 'ROLLBACK_REASON',
                label: '回滚原因说明',
                type: 'STRING',
                defaultValue: '业务指标波动触发版本回退',
                description: '写入变更审计报告',
                isParam: true,
                required: false,
                readOnly: false
              }
            ],
            triggers: {
              manual: { enabled: true },
              patchWizard: { enabled: true }
            }
          }
        )
      }
    ]
  })
}

export function createDemoSeed() {
  const now = Date.now()
  const hour = 3_600_000
  const pipeline = (id, name, description, owner, tags, icon, stages, settings = {}) => {
    const config = makeConfig(stages, {
      triggers: settings.triggers || settings,
      variables: settings.variables || []
    })
    return normalizePipeline({
      id,
      name,
      description,
      owner,
      tags,
      icon,
      updatedAt: now - 8 * hour,
      versions: [{ number: 1, savedAt: now - 18 * hour, config }]
    })
  }

  const stdInstall = createStandardPatchInstallPipeline(now)
  const stdRollback = createStandardPatchRollbackPipeline(now)

  const hostAudit = pipeline(
    'host-audit',
    '例行主机巡检与基线评估',
    '并行采集系统状态、磁盘容量与 CAC 安全基线，汇总生成统一巡检报告。',
    '基础设施组',
    ['例行运维', '巡检'],
    'fa-heartbeat',
    [
      makeStage('状态采集与基线核验', [
        makeJob('系统资源采集', [
          makeTask('cmd-exec', '采集 CPU 与内存负载', 'uptime && free -m')
        ]),
        makeJob('磁盘与脚本核验', [
          makeTask('gfs-script', '采集磁盘容量', '/inspection/disk-usage.sh')
        ]),
        makeJob('合规基线扫描', [
          makeTask('cac-audit', '运行安全基线模板', 'Linux 等保安全基线检查')
        ])
      ]),
      makeStage(
        '归档结果',
        [
          makeJob(
            '生成巡检报告',
            [makeTask('artifact-report', '生成巡检报告', 'host-audit-report.md')],
            '无编译环境',
            { envType: 'agentless' }
          )
        ],
        false,
        { isFinally: true }
      )
    ],
    {
      triggers: { cron: { enabled: true, ruleType: 'basic', weekDays: ['1', '3', '5'], time: '02:00' } },
      variables: [
        {
          key: 'AUDIT_SCOPE',
          label: '巡检集群范围',
          type: 'STRING',
          defaultValue: 'prod-linux-all',
          isParam: true
        }
      ]
    }
  )

  const scriptDist = pipeline(
    'script-distribution',
    '安全加固脚本灰度下发流水线',
    '从 GFS 脚本库拉取最新版本，经人工审核准入后灰度分发至目标节点并执行健康探活。',
    '安全运营组',
    ['发布管理', '脚本'],
    'fa-file-code',
    [
      makeStage('材料准备与语法校验', [
        makeJob('脚本版本验证', [
          makeTask('gfs-script', '校验加固脚本语法', '/scripts/harden-verify.sh')
        ])
      ]),
      makeStage(
        '灰度下发与探活',
        [
          makeJob(
            '灰度主机组下发',
            [
              makeTask('jao-job', '执行安全加固工具', 'Linux 安全基线加固工具'),
              makeTask('service-probe', '服务端口健康确认', '10.10.20.11', {
                patchType: 'tcp',
                port: 22
              })
            ],
            '灰度主机组'
          )
        ],
        true
      ),
      makeStage(
        '归档报告',
        [
          makeJob(
            '归档分发结果',
            [makeTask('artifact-report', '生成脚本分发报告', 'script-dist-report.md')],
            '无编译环境',
            { envType: 'agentless' }
          )
        ],
        false,
        { isFinally: true }
      )
    ],
    { triggers: { webhook: { enabled: true }, remote: { enabled: true } } }
  )

  const pipelines = [stdInstall, stdRollback, hostAudit, scriptDist]

  const groups = [
    {
      id: 'patch-group',
      name: 'Linux 补丁变更',
      scope: 'project',
      kind: 'static',
      members: ['std-patch-install', 'std-patch-rollback'],
      rule: ''
    },
    {
      id: 'routine-group',
      name: '例行运维',
      scope: 'project',
      kind: 'dynamic',
      members: [],
      rule: '例行运维'
    },
    {
      id: 'my-focus-group',
      name: '常用变更流水线',
      scope: 'personal',
      kind: 'static',
      members: ['std-patch-install', 'script-distribution'],
      rule: ''
    }
  ]

  function historicalRun(index, number, trigger, hoursAgo, expected) {
    const start = now - hoursAgo * hour
    const run = newRun(
      pipelines[index],
      number,
      trigger,
      {
        branch: 'main',
        environment: '灰度主机组 (10.10.20.11, 10.10.20.12)',
        note: expected === 'failed' ? '压测注入异常演练' : '例行变更验证',
        triggerUser: 'admin',
        scenario: expected === 'failed' ? 'failure' : 'success'
      },
      start
    )
    for (let step = 1; step <= 45; step += 1) {
      const clock = start + step * 1100
      advanceRun(run, clock)
      if (run.status === 'approval' && expected !== 'approval') {
        approveRun(run, { approved: true, reviewer: 'admin', comment: '自动演练放行' }, clock)
      }
      if (run.status === expected) break
    }
    return run
  }

  return {
    pipelines,
    groups,
    runs: [
      historicalRun(3, 2, 'manual', 0.3, 'approval'),
      historicalRun(0, 2, 'patchWizard', 1.2, 'success'),
      historicalRun(1, 1, 'patchWizard', 2.5, 'failed'),
      historicalRun(2, 2, 'cron', 4, 'success'),
      historicalRun(0, 1, 'manual', 9, 'success')
    ]
  }
}
