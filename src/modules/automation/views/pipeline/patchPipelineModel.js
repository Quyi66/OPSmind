import { t } from '@/core/i18n'
import { clone, latestVersion, makeConfig, makeId, makeJob, makeStage, makeTask, normalizeConfig, normalizePipeline } from './pipelineModel.js'
import { cloneComponentWithFreshKeys } from './pipelineApiAdapter.js'

function fallbackSystemSteps(system, mode) {
  const before = Array.isArray(system?.before) ? system.before : []
  const between = Array.isArray(system?.between) ? system.between : []
  const after = Array.isArray(system?.after) ? system.after : []
  return [
    ...before,
    { id: `${system.id}-patch`, name: mode === 'rollback' ? '补丁回滚' : 'yum update', fixed: true },
    ...between,
    { id: `${system.id}-restart`, name: 'reboot', fixed: true },
    ...after
  ]
}

export function patchPipelineConfig(workflow, mode) {
  const task = step => ({
    ...clone(step),
    patchType: step.type || 'fixed',
    type: step.type === 'http' ? 'rest' : 'command',
    target: step.target || step.toolId || step.name
  })
  const stages = [
    {
      id: 'patch-business',
      role: 'business',
      name: mode === 'rollback' ? '回滚与业务探活' : '安装与业务探活',
      approval: false,
      jobs: workflow.systems.map(system => ({
        id: system.id,
        name: system.name,
        environment: '由补丁向导指定目标主机',
        tasks: fallbackSystemSteps(system, mode).map(task)
      }))
    }
  ]
  if (workflow.followup.length) {
    stages.push({
      id: 'patch-followup',
      role: 'followup',
      name: '后续流程',
      approval: false,
      jobs: [
        {
          id: 'patch-followup-job',
          name: '后续流程',
          environment: '由补丁向导指定目标主机',
          tasks: workflow.followup.map(task)
        }
      ]
    })
  }
  return { ...makeConfig(stages), patchMode: mode }
}

const WORKFLOW_STEP_KEYS = [
  'id',
  'type',
  'name',
  'position',
  'target',
  'description',
  'port',
  'timeout',
  'toolId',
  'fixed'
]

const isPatchFixedTask = task =>
  Boolean(
    task?.fixed &&
      (task.atomCode === 'patch-upgrade-bundle' ||
        task.atomCode === 'patch-install' ||
        task.atomCode === 'patch-rollback' ||
        String(task.id || '').endsWith('-patch') ||
        String(task.id || '').endsWith('-upgrade') ||
        task.name === '升级软件包' ||
        task.name === 'yum update' ||
        task.name === '补丁回滚')
  )

const isRestartFixedTask = task =>
  Boolean(
    task?.fixed &&
      (task.atomCode === 'system-reboot' ||
        String(task.id || '').endsWith('-restart') ||
        task.name === 'reboot')
  )

export function expandAtomSelection(atom, options = {}) {
  if (atom?.isCustom) {
    if (atom.scope === 'task' && atom.template) {
      return [cloneComponentWithFreshKeys(atom.template, 'task')]
    }
    if (Array.isArray(atom.comboTasks) && atom.comboTasks.length) {
      return atom.comboTasks.map(item =>
        makeTask(item.atomCode || 'cmd-exec', item.name || t('pipeline.defaults.step'), item.target, {
          type: item.type,
          fixed: Boolean(item.fixed),
          params: clone(item.params || {}),
          flowControl: clone(item.flowControl || {}),
          ...(item.port != null ? { port: item.port } : {}),
          ...(item.timeout != null ? { timeout: item.timeout } : {}),
          ...(item.patchType ? { patchType: item.patchType } : {}),
          ...(item.toolId ? { toolId: item.toolId } : {})
        })
      )
    }
    return [
      makeTask(atom.baseAtomCode || 'cmd-exec', atom.name || t('pipeline.defaults.customPlugin'), atom.defaultTarget, {
        type: atom.legacyType,
        params: clone(atom.defaultParams || {}),
        flowControl: clone(atom.flowControl || {}),
        ...(atom.port != null ? { port: atom.port } : {}),
        ...(atom.timeout != null ? { timeout: atom.timeout } : {}),
        ...(atom.patchType ? { patchType: atom.patchType } : {}),
        ...(atom.toolId ? { toolId: atom.toolId } : {})
      })
    ]
  }
  if (atom?.atomCode === 'patch-upgrade-bundle') {
    return [
      makeTask(
        'patch-upgrade-bundle',
        t('pipeline.atom.upgrade'),
        'yum -y update + reboot',
        options.fixedPatchBundle ? { fixed: true } : {}
      )
    ]
  }
  return [makeTask(atom?.atomCode || 'cmd-exec')]
}

export function mergePatchUpgradeTasksInConfig(config) {
  if (!config || config.patchMode !== 'install' || !Array.isArray(config.stages)) return config
  for (const stage of config.stages) {
    for (const job of stage.jobs || []) {
      if (!Array.isArray(job.tasks)) continue
      const nextTasks = []
      for (let i = 0; i < job.tasks.length; i += 1) {
        const current = job.tasks[i]
        const next = job.tasks[i + 1]
        const isOldPatch = current?.atomCode === 'patch-install' || current?.name === 'yum update'
        const isOldReboot = next?.atomCode === 'system-reboot' || next?.name === 'reboot'
        if (isOldPatch && isOldReboot) {
          nextTasks.push(
            makeTask('patch-upgrade-bundle', '升级软件包', 'yum update + reboot', {
              id: current.id || makeId('step'),
              fixed: true,
              params: {
                packageManager: current.params?.packageManager || 'auto',
                backupRpmDb: current.params?.backupRpmDb !== false,
                securityOnly: Boolean(current.params?.securityOnly),
                autoReboot: true,
                waitReconnect: next.params?.waitReconnect !== false,
                waitTimeoutSec: Number(next.params?.waitTimeoutSec || 300),
                verifyKernel: next.params?.verifyKernel !== false
              }
            })
          )
          i += 1
        } else {
          nextTasks.push(current)
        }
      }
      job.tasks = nextTasks
    }
  }
  return config
}

export function syncJobTaskPositions(job) {
  if (!job || !Array.isArray(job.tasks)) return
  const patchIdx = job.tasks.findIndex(isPatchFixedTask)
  const restartIdx = job.tasks.findIndex(isRestartFixedTask)
  if (patchIdx < 0 && restartIdx < 0) return
  job.tasks.forEach((task, idx) => {
    if (task.fixed) return
    if (patchIdx >= 0 && idx < patchIdx) task.position = 'before'
    else if (restartIdx >= 0 && idx < restartIdx) task.position = 'between'
    else task.position = 'after'
  })
}

export function repositionTaskInPatchJob(job, task, position = 'after') {
  if (!job || !task || task.fixed || !Array.isArray(job.tasks)) return
  const currentIndex = job.tasks.findIndex(
    item => item === task || (task.id && item.id === task.id)
  )
  if (currentIndex < 0) return
  const [target] = job.tasks.splice(currentIndex, 1)
  if (target.fixed) {
    job.tasks.splice(currentIndex, 0, target)
    return
  }
  target.position = position
  if (task !== target) task.position = position

  const patchIdx = job.tasks.findIndex(isPatchFixedTask)
  const restartIdx = job.tasks.findIndex(isRestartFixedTask)
  let insertIndex = job.tasks.length
  if (position === 'before') {
    insertIndex = patchIdx >= 0 ? patchIdx : 0
  } else if (position === 'between') {
    insertIndex = restartIdx >= 0 ? restartIdx : patchIdx >= 0 ? patchIdx + 1 : job.tasks.length
  }
  job.tasks.splice(insertIndex, 0, target)
  syncJobTaskPositions(job)
}

const DEFAULT_STAGE_NAME_RE = /^(阶段|Stage)\s*\d+$/

export function syncDefaultStageNames(config) {
  if (!config || !Array.isArray(config.stages)) return
  config.stages.forEach((stage, idx) => {
    if (!stage || stage.isFinally) return
    const defaultName = String(stage.name || '').trim().match(DEFAULT_STAGE_NAME_RE)
    if (defaultName) stage.name = `${defaultName[1]} ${idx + 1}`
  })
}

export function applyCanvasDrop(config, payload) {
  if (!config || !Array.isArray(config.stages) || !payload?.kind) return null

  if (payload.kind === 'stage') {
    const { fromIndex, toIndex, after } = payload
    const stages = config.stages
    if (
      fromIndex < 0 ||
      fromIndex >= stages.length ||
      toIndex < 0 ||
      toIndex >= stages.length ||
      stages[fromIndex]?.isFinally
    ) {
      return null
    }
    const finalIdx = stages.findIndex(s => s.isFinally)
    let dest = after ? toIndex + 1 : toIndex
    if (fromIndex < dest) dest -= 1
    if (finalIdx >= 0 && dest >= finalIdx) dest = finalIdx - 1
    if (dest < 0 || dest === fromIndex) return null
    const [moved] = stages.splice(fromIndex, 1)
    stages.splice(dest, 0, moved)
    syncDefaultStageNames(config)
    return { type: 'stage', stageId: moved.id }
  }

  if (payload.kind === 'job') {
    const { fromStageId, fromJobId, toStageId, toJobId, after } = payload
    const fromStage = config.stages.find(s => s.id === fromStageId)
    const toStage = config.stages.find(s => s.id === toStageId)
    if (!fromStage || !toStage) return null
    if (fromStage.id !== toStage.id && (fromStage.jobs.length <= 1 || fromStage.isFinally || toStage.isFinally)) {
      return null
    }
    const fromIdx = fromStage.jobs.findIndex(j => j.id === fromJobId)
    if (fromIdx < 0) return null
    if (fromStage.id === toStage.id && fromJobId === toJobId) return null
    const [moved] = fromStage.jobs.splice(fromIdx, 1)
    let insertAt = toStage.jobs.length
    if (toJobId) {
      const toIdx = toStage.jobs.findIndex(j => j.id === toJobId)
      if (toIdx >= 0) insertAt = after ? toIdx + 1 : toIdx
    }
    toStage.jobs.splice(insertAt, 0, moved)
    return { type: 'job', stageId: toStage.id, jobId: moved.id }
  }

  if (payload.kind === 'task') {
    const { fromStageId, fromJobId, fromTaskId, toStageId, toJobId, toTaskId, after } = payload
    const fromStage = config.stages.find(s => s.id === fromStageId)
    const toStage = config.stages.find(s => s.id === toStageId)
    const fromJob = fromStage?.jobs.find(j => j.id === fromJobId)
    const toJob = toStage?.jobs.find(j => j.id === toJobId)
    if (!fromJob || !toJob) return null
    const fromIdx = fromJob.tasks.findIndex(t => t.id === fromTaskId)
    if (fromIdx < 0) return null
    if (fromJob.id !== toJob.id && fromJob.tasks.length <= 1) return null
    if (fromJob.id === toJob.id && fromTaskId === toTaskId) return null
    const [moved] = fromJob.tasks.splice(fromIdx, 1)
    let insertAt = toJob.tasks.length
    if (toTaskId) {
      const toIdx = toJob.tasks.findIndex(t => t.id === toTaskId)
      if (toIdx >= 0) insertAt = after ? toIdx + 1 : toIdx
    }
    toJob.tasks.splice(insertAt, 0, moved)

    // 同一作业内同时存在补丁安装/回滚与 reboot 时，必须保持补丁动作在 reboot 之前
    const nextPatchIdx = toJob.tasks.findIndex(isPatchFixedTask)
    const nextRestartIdx = toJob.tasks.findIndex(isRestartFixedTask)
    if (nextPatchIdx >= 0 && nextRestartIdx >= 0 && nextPatchIdx > nextRestartIdx) {
      toJob.tasks.splice(insertAt, 1)
      fromJob.tasks.splice(fromIdx, 0, moved)
      return null
    }

    syncJobTaskPositions(fromJob)
    if (toJob !== fromJob) syncJobTaskPositions(toJob)
    return { type: 'task', stageId: toStage.id, jobId: toJob.id, taskId: moved.id }
  }

  return null
}

export function insertAtomAtCanvasDrop(config, atom, target = {}) {
  if (!config || !Array.isArray(config.stages) || !atom) return null
  if (atom.template && ['stage', 'job'].includes(atom.scope)) {
    return insertStructuredComponent(config, atom, target)
  }
  const tasks = expandAtomSelection(atom, { fixedPatchBundle: Boolean(config.patchMode) })
  if (!tasks.length) return null

  if (target.createStage || Number.isInteger(target.insertStageIndex)) {
    const needsBusinessRole =
      Boolean(config.patchMode) &&
      !config.stages.some(s => s.role === 'business' || s.id === 'patch-business')
    const job = makeJob(
      needsBusinessRole ? t('pipeline.defaults.businessJob', { number: 1 }) : t('pipeline.defaults.job'),
      tasks,
      needsBusinessRole ? '由补丁向导指定目标主机' : '未指定主机',
      needsBusinessRole ? {} : { hosts: [] }
    )
    const stageName =
      atom.isCustom && Array.isArray(atom.comboTasks) && atom.comboTasks.length
        ? atom.name
        : t('pipeline.defaults.stageNumber', { number: config.stages.length + 1 })
    const stage = makeStage(stageName, [job], false, {
      ...(needsBusinessRole ? { role: 'business' } : {})
    })
    const finalIdx = config.stages.findIndex(s => s.isFinally)
    if (Number.isInteger(target.insertStageIndex)) {
      let idx = Math.max(0, Math.min(target.insertStageIndex, config.stages.length))
      if (finalIdx >= 0 && idx > finalIdx) idx = finalIdx
      config.stages.splice(idx, 0, stage)
    } else if (finalIdx >= 0) {
      config.stages.splice(finalIdx, 0, stage)
    } else {
      config.stages.push(stage)
    }
    const insertedStage = config.stages.find(s => s.id === stage.id) || stage
    const insertedJob = insertedStage.jobs[0]
    syncDefaultStageNames(config)
    syncJobTaskPositions(insertedJob)
    return {
      type: 'task',
      stageId: insertedStage.id,
      jobId: insertedJob.id,
      taskId: insertedJob.tasks[0]?.id || tasks[0].id
    }
  }

  const stage = config.stages.find(s => s.id === target.stageId)
  if (!stage) return null

  if (target.createJob) {
    const isBusiness = Boolean(
      config.patchMode && (stage.role === 'business' || stage.id === 'patch-business')
    )
    const job = makeJob(
      isBusiness ? t('pipeline.defaults.businessJob', { number: stage.jobs.length + 1 }) : t('pipeline.defaults.parallelJob', { number: stage.jobs.length + 1 }),
      tasks,
      isBusiness ? '由补丁向导指定目标主机' : '未指定主机',
      isBusiness ? {} : { hosts: [] }
    )
    stage.jobs.push(job)
    const insertedJob = stage.jobs[stage.jobs.length - 1]
    syncJobTaskPositions(insertedJob)
    return {
      type: 'task',
      stageId: stage.id,
      jobId: insertedJob.id,
      taskId: insertedJob.tasks[0]?.id || tasks[0].id
    }
  }

  const job = stage.jobs.find(j => j.id === target.jobId)
  if (!job) return null

  let insertAt = job.tasks.length
  if (target.taskId) {
    const idx = job.tasks.findIndex(t => t.id === target.taskId)
    if (idx >= 0) insertAt = target.after ? idx + 1 : idx
  }
  job.tasks.splice(insertAt, 0, ...tasks)
  syncJobTaskPositions(job)
  return {
    type: 'task',
    stageId: stage.id,
    jobId: job.id,
    taskId: tasks[0].id
  }
}

function insertStructuredComponent(config, atom, target) {
  const item = cloneComponentWithFreshKeys(atom.template, atom.scope)
  const anchorIndex = config.stages.findIndex(stage => stage.id === target.stageId)
  const insertStage = atom.scope === 'stage' || target.createStage || Number.isInteger(target.insertStageIndex)
  if (insertStage) {
    const stage = atom.scope === 'stage'
      ? item
      : makeStage(t('pipeline.defaults.stageNumber', { number: config.stages.length + 1 }), [item])
    const finalIndex = config.stages.findIndex(stage => stage.isFinally)
    const maxIndex = finalIndex < 0 ? config.stages.length : finalIndex
    const requestedIndex = Number.isInteger(target.insertStageIndex)
      ? target.insertStageIndex
      : (anchorIndex < 0 ? maxIndex : anchorIndex + 1)
    config.stages.splice(Math.max(0, Math.min(requestedIndex, maxIndex)), 0, stage)
    syncDefaultStageNames(config)
    return atom.scope === 'stage'
      ? { type: 'stage', stageId: stage.id }
      : { type: 'job', stageId: stage.id, jobId: item.id }
  }

  if (anchorIndex < 0) return null
  const stage = config.stages[anchorIndex]
  const jobIndex = stage.jobs.findIndex(job => job.id === target.jobId)
  stage.jobs.splice(jobIndex < 0 ? stage.jobs.length : jobIndex + 1, 0, item)
  return { type: 'job', stageId: stage.id, jobId: item.id }
}

export function patchWorkflowFromConfig(config) {
  const step = (task, inferredPosition) => {
    const copy = clone(task)
    const rawType = copy.patchType || (
      copy.atomCode === 'service-probe'
        ? (copy.params?.probeType || 'http')
        : copy.atomCode === 'artifact-report' || copy.type === 'artifact'
          ? 'custom'
          : copy.fixed
            ? undefined
            : 'custom'
    )
    const result = {}
    for (const key of WORKFLOW_STEP_KEYS) {
      if (copy[key] !== undefined) result[key] = copy[key]
    }
    if (rawType !== undefined) result.type = rawType
    else delete result.type
    if (inferredPosition && !copy.fixed) {
      result.position = inferredPosition
    } else if (result.type === 'custom' && !result.position) {
      result.position = 'after'
    }
    if (copy.atomCode === 'service-probe') {
      result.target = copy.params?.target || copy.target || ''
      if (rawType === 'tcp' && result.port == null && copy.params?.port != null) {
        result.port = copy.params.port
      }
      if (!Number.isInteger(result.timeout)) {
        const paramTimeout = Number(copy.params?.timeout)
        result.timeout = Number.isInteger(paramTimeout)
          ? Math.min(60, Math.max(1, paramTimeout))
          : 5
      }
    }
    if (result.type === 'custom' && !result.toolId && copy.params?.toolId) {
      result.toolId = copy.params.toolId
    }
    if (result.type === 'custom' && !result.toolId && copy.atomCode) {
      result.toolId = `atom:${copy.atomCode}`
    }
    return result
  }

  const businessStages = (config?.stages || []).filter(
    stage => stage.role === 'business' || stage.id === 'patch-business'
  )
  const followupStages = (config?.stages || []).filter(
    stage => stage.role === 'followup' || stage.id === 'patch-followup'
  )

  return {
    systems: businessStages.flatMap(stage =>
      (stage.jobs || []).map(job => {
        const tasks = job.tasks || []
        const patchIdx = tasks.findIndex(isPatchFixedTask)
        const restartIdx = tasks.findIndex(isRestartFixedTask)
        const steps = []
        tasks.forEach((task, idx) => {
          if (task.fixed) return
          let inferred = task.position || 'after'
          if (patchIdx >= 0 || restartIdx >= 0) {
            if (patchIdx >= 0 && idx < patchIdx) inferred = 'before'
            else if (restartIdx >= 0 && idx < restartIdx) inferred = 'between'
            else inferred = 'after'
          }
          steps.push(step(task, inferred))
        })
        return {
          id: job.id,
          name: job.name,
          steps
        }
      })
    ),
    followup: followupStages.flatMap(stage =>
      (stage.jobs || []).flatMap(job => (job.tasks || []).map(t => step(t)))
    )
  }
}

export function summarizeBoundPatchPipeline(config, mode, branchId, allBranches) {
  const enabledStages = (config?.stages || []).filter(
    stage => stage.flowControl?.enabled !== false
  )
  let stageCount = 0
  let jobCount = 0
  let stepCount = 0
  let businessJobs = []

  enabledStages.forEach((stage, stageIdx) => {
    const enabledJobs = (stage.jobs || []).filter(job => job.flowControl?.enabled !== false)
    if (!enabledJobs.length) return
    stageCount += 1
    const isBusiness =
      stage.role === 'business' ||
      stage.id === 'patch-business' ||
      (!enabledStages.some(s => s.role === 'business' || s.id === 'patch-business') && stageIdx === 0)
    let scopedJobs = enabledJobs
    if (isBusiness) {
      if (!allBranches && branchId) {
        const matched = enabledJobs.filter(job => job.id === branchId)
        scopedJobs = matched.length ? matched : [enabledJobs[0]]
      } else if (!allBranches && enabledJobs.length > 1) {
        scopedJobs = [enabledJobs[0]]
      }
      businessJobs = scopedJobs
    }
    jobCount += scopedJobs.length
    stepCount += scopedJobs.reduce(
      (sum, job) =>
        sum + (job.tasks || []).filter(task => task.flowControl?.enabled !== false).length,
      0
    )
  })

  const scopeText =
    businessJobs.length > 1
      ? `${businessJobs.length} 个并行业务分支`
      : businessJobs[0]?.name || (mode === 'rollback' ? '默认回滚分支' : '默认安装分支')
  const summaryText = `${scopeText} · ${stageCount} 个阶段 · ${stepCount} 个步骤`
  return {
    scopeText,
    stageCount,
    jobCount,
    stepCount,
    summaryText
  }
}

export function savePatchPipeline(data, { id, name, mode, workflow, config: rawFullConfig, owner, expectedVersion }) {
  let pipeline = data.pipelines.find(item => item.id === id)
  const config = rawFullConfig
    ? { ...normalizeConfig(clone(rawFullConfig)), patchMode: mode }
    : patchPipelineConfig(workflow, mode)

  if (pipeline) {
    const previous = latestVersion(pipeline)
    if (previous.config.patchMode !== mode) throw new Error('流水线操作类型不匹配。')
    const changed = rawFullConfig
      ? JSON.stringify(previous.config) !== JSON.stringify(config)
      : JSON.stringify(patchWorkflowFromConfig(previous.config)) !==
        JSON.stringify(patchWorkflowFromConfig(config))
    if (changed) {
      if (expectedVersion != null && previous.number !== expectedVersion) {
        throw new Error('流水线已有新版本，请重新选择后再编辑，避免覆盖他人的修改。')
      }
      if (!rawFullConfig) config.triggers = clone(previous.config.triggers)
      pipeline.versions.push({ number: previous.number + 1, savedAt: Date.now(), config })
      pipeline.updatedAt = Date.now()
    }
  } else {
    pipeline = normalizePipeline({
      id: id || makeId(),
      name,
      owner: owner || '',
      scene: mode === 'rollback' ? 'patch-rollback' : 'patch-install',
      description: mode === 'rollback' ? '补丁回滚流水线' : '补丁安装流水线',
      tags: ['Linux', mode === 'rollback' ? '补丁回滚' : '补丁安装'],
      icon: mode === 'rollback' ? 'fa-undo' : 'fa-shield-alt',
      versions: [{ number: 1, savedAt: Date.now(), config }]
    })
    data.pipelines.push(pipeline)
    pipeline = data.pipelines[data.pipelines.length - 1]
  }
  return pipeline
}

export function resolvePatchBinding(data, binding, mode) {
  const pipeline = data.pipelines.find(item => item.id === binding.pipelineId)
  const version = pipeline?.versions.find(item => item.number === binding.version)
  if (!version || version.config.patchMode !== mode) {
    throw new Error('绑定的流水线版本不可用，请重新选择流水线。')
  }
  return {
    ...binding,
    name: pipeline.name,
    config: clone(version.config),
    workflow: patchWorkflowFromConfig(version.config)
  }
}

export function migratePatchTemplates(data, login) {
  for (const mode of ['install', 'rollback']) {
    try {
      const templates = JSON.parse(
        localStorage.getItem(`koreops.patch-workflow-demo.v1.${mode}.templates.${login || 'local'}`)
      )
      for (const template of Array.isArray(templates) ? templates : []) {
        const id = `legacy-patch-${mode}-${template.id}`
        if (data.pipelines.some(pipeline => pipeline.id === id)) continue
        if (!template.workflow?.systems?.length || !Array.isArray(template.workflow.followup))
          continue
        savePatchPipeline(data, {
          id,
          name: template.name,
          mode,
          workflow: template.workflow,
          owner: login
        })
      }
    } catch {
      /* Preserve legacy storage if a template cannot be migrated. */
    }
  }
}
