import { ref, shallowReactive } from 'vue'
import { authService } from '@/core/auth'
import { canAccessMenuCode } from '@/core/auth/permission-policy'
import {
  appTableList,
  fetchCacJobs,
  fetchCronJobs,
  fetchFlowDetail,
  fetchFlowInstances,
  fetchFlows
} from '@/modules/automation/api/jao'
import { findAllApproveCommand } from '@/modules/automation/api/command'
import { listFiles } from '@/modules/automation/api/gfs'
import { getCronTaskName } from '@/modules/automation/utils/cronTaskPresentation'
import { getAutomationToolTitle } from '@/modules/automation/utils/resourcePresentation'
import { makeConfig, makeJob, makeStage, makeTask } from './pipelineDemoModel.js'

const unwrap = response => response?.data?.data ?? response?.data ?? response
const records = response => {
  const body = unwrap(response)
  return ([body, body?.content, body?.records, body?.items].find(Array.isArray) || []).filter(
    row => row && typeof row === 'object'
  )
}
const text = value => (typeof value === 'string' ? value.trim() : '')
const time = value => (typeof value === 'number' ? value : Date.parse(value || '')) || 0
const flowId = row => String(row.id ?? row.flowId ?? '')
const owner = row => text(row.owner ?? row.updatedBy ?? row.createdBy ?? row.creator)
const toolType = kind => {
  const type = text(kind).toLowerCase()
  return type === 'cmd' ? 'command' : type
}

export function normalizeSystemFlows(response) {
  return records(response)
    .filter(row => flowId(row))
    .map(row => ({
      id: `flow:${flowId(row)}`,
      flowId: flowId(row),
      name: text(row.name ?? row.flowName) || '未命名流程',
      description: text(row.description),
      owner: owner(row),
      tags: ['系统流程'],
      icon: 'fa-project-diagram'
    }))
}

function parseObject(value) {
  if (typeof value !== 'string') return value || {}
  try {
    return JSON.parse(value) || {}
  } catch {
    return {}
  }
}

export function normalizeSystemFlowDetail(response) {
  const flow = unwrap(response) || {}
  const steps = Array.isArray(flow.steps) ? flow.steps.filter(Boolean) : []
  const hostCount = Array.isArray(flow.hosts) ? flow.hosts.length : 0
  const environment = hostCount ? `流程目标主机（${hostCount} 台）` : '待选择环境'
  const stages = steps.map((step, index) => {
    const id = `source-step-${index + 1}`
    const name = text(step.name) || `步骤 ${index + 1}`
    const type = ['script', 'command', 'rest'].includes(toolType(step.type))
      ? toolType(step.type)
      : 'script'
    const config = parseObject(step.configJson ?? step.config_json ?? step.config)
    const tasks = Array.isArray(config.tasks) ? config.tasks : []
    const scripts = tasks.flatMap(task => (Array.isArray(task?.scripts) ? task.scripts : []))
    const references = scripts.map(script => text(script?.location ?? script?.path)).filter(Boolean)
    const targets = references.length ? references : [text(step.jobName ?? step.scriptPath) || name]
    const atomCode = type === 'rest' ? 'rest-webhook' : type === 'script' ? 'gfs-script' : 'jao-job'
    return makeStage(
      name,
      [
        makeJob(
          name,
          targets.map((target, taskIndex) =>
            makeTask(atomCode, target === name || targets.length === 1 ? name : target.split('/').pop() || name, target, {
              id: `${id}-task-${taskIndex + 1}`
            })
          ),
          environment,
          { id: `${id}-job` }
        )
      ],
      false,
      { id }
    )
  })
  return {
    description: text(flow.description),
    owner: owner(flow),
    targetEnvironment: hostCount ? environment : '',
    version: stages.length
      ? {
          number: 1,
          savedAt: time(flow.updatedAt ?? flow.updated_at ?? flow.createdAt),
          config: makeConfig(stages)
        }
      : null
  }
}

const statuses = {
  SUCCESS: 'success',
  COMPLETED: 'success',
  FINISHED: 'success',
  DONE: 'success',
  FAILED: 'failed',
  ERROR: 'failed',
  INTERRUPTED: 'failed',
  ABORTED: 'failed',
  CANCELED: 'canceled',
  CANCELLED: 'canceled',
  RUNNING: 'running',
  STARTED: 'running',
  PROCESSING: 'running',
  WAITING: 'queued',
  PENDING: 'queued',
  QUEUED: 'queued'
}

export function normalizeSystemInstances(response) {
  return records(response)
    .flatMap(row => {
      const id = row.id ?? row.instanceId
      if (id === undefined || id === null || id === '') return []
      const rawStatus = String(row.status ?? row.instanceStatus ?? row.runStatus ?? row.state ?? '')
        .trim()
        .toUpperCase()
      return [
        {
          id: String(id),
          name: text(row.name ?? row.instanceName) || String(id),
          status: statuses[rawStatus] || '',
          rawStatus,
          createdAt: time(row.createdAt ?? row.startTime ?? row.created_at),
          updatedAt: time(row.updatedAt ?? row.endTime ?? row.finishedAt ?? row.updated_at),
          createdBy: text(row.createdBy ?? row.creator ?? row.runBy)
        }
      ]
    })
    .sort((first, second) => second.createdAt - first.createdAt)
}

export function normalizeSystemTools(response) {
  return records(response).flatMap(row => {
    const type = toolType(row.type)
    const id = String(row.id ?? row.jobId ?? '')
    const name = getAutomationToolTitle(row, '')
    return id && name && ['script', 'command', 'rest'].includes(type) ? [{ id, name, type }] : []
  })
}

export function normalizeSystemSchedules(response) {
  return records(response).flatMap(row => {
    const expression = text(row.scheduleConf)
    const ids = String(row.jobId ?? '')
      .split(',')
      .map(id => id.trim())
      .filter(Boolean)
    return row.jobType === 'flows' && expression && ids.length
      ? [
          {
            id: String(row.id ?? `${ids.join(',')}:${expression}`),
            ids,
            name: getCronTaskName(row),
            expression,
            enabled: String(row.triggerStatus) === '1'
          }
        ]
      : []
  })
}

export function normalizeSystemCommands(response) {
  return records(response).flatMap(row => {
    const id = String(row.id ?? '')
    const name = text(row.name ?? row.title ?? row.command)
    const command = text(row.command ?? row.content ?? name)
    return id && name ? [{ id, name, command }] : []
  })
}

export function normalizeSystemCacTemplates(response) {
  return records(response).flatMap(row => {
    const id = String(row.id ?? row.templateId ?? '')
    const name = text(row.name ?? row.templateName ?? row.title)
    return id && name ? [{ id, name }] : []
  })
}

export function normalizeGfsScripts(response) {
  const list = Array.isArray(response) ? response : records(response)
  return list
    .filter(item => item && !item.directory && (item.path || item.name))
    .slice(0, 50)
    .map(item => ({
      path: item.path || item.name,
      name: item.name || item.path,
      status: item._statusText || item.onlineStatus || ''
    }))
}

export function usePipelineDemoSources() {
  const flows = ref([])
  const tools = ref([])
  const schedules = ref([])
  const commands = ref([])
  const cacTemplates = ref([])
  const gfsScripts = ref([])
  const details = shallowReactive(new Map())
  const instanceLists = shallowReactive(new Map())
  const pending = new Map()
  const canRead = canAccessMenuCode(permission => authService.hasPermission(permission), 'jao')
  const canReadCmd = canAccessMenuCode(permission => authService.hasPermission(permission), 'cmd')
  const canReadGfs = canAccessMenuCode(permission => authService.hasPermission(permission), 'gfs')
  const loading = ref(false)
  const sourceFailures = ref([])

  async function loadSources() {
    if (!canRead || loading.value) return
    loading.value = true
    const sources = [
      {
        name: '流程',
        read: fetchFlows,
        update: response => {
          flows.value = normalizeSystemFlows(response)
        }
      },
      {
        name: '运维工具',
        read: () => appTableList({ appletCode: '' }),
        update: response => {
          tools.value = normalizeSystemTools(response)
        }
      },
      {
        name: '定时任务',
        read: fetchCronJobs,
        update: response => {
          schedules.value = normalizeSystemSchedules(response)
        }
      },
      {
        name: 'CAC 巡检模板',
        read: fetchCacJobs,
        optional: true,
        update: response => {
          cacTemplates.value = normalizeSystemCacTemplates(response)
        }
      }
    ]
    if (canReadCmd) {
      sources.push({
        name: '已审批命令',
        read: findAllApproveCommand,
        optional: true,
        update: response => {
          commands.value = normalizeSystemCommands(response)
        }
      })
    }
    if (canReadGfs) {
      sources.push({
        name: 'GFS 脚本库',
        read: () => listFiles('$tnt', '', 'git'),
        optional: true,
        update: response => {
          gfsScripts.value = normalizeGfsScripts(response)
        }
      })
    }
    const results = await Promise.allSettled(
      sources.map(async source => source.update(await source.read()))
    )
    sourceFailures.value = sources
      .filter((source, index) => !source.optional && results[index].status === 'rejected')
      .map(source => source.name)
    loading.value = false
  }

  function loadFlow(id, refresh = false) {
    if (!canRead || !id) return Promise.resolve()
    if (pending.has(id)) return pending.get(id)
    const work = []
    if (refresh || !details.has(id)) {
      work.push(
        Promise.resolve()
          .then(() => fetchFlowDetail(encodeURIComponent(id)))
          .then(response => {
            details.set(id, normalizeSystemFlowDetail(response))
          })
      )
    }
    if (refresh || !instanceLists.has(id)) {
      work.push(
        Promise.resolve()
          .then(() => fetchFlowInstances(encodeURIComponent(id)))
          .then(response => {
            instanceLists.set(id, normalizeSystemInstances(response))
          })
      )
    }
    const task = Promise.allSettled(work).finally(() => pending.delete(id))
    pending.set(id, task)
    return task
  }

  return {
    flows,
    tools,
    schedules,
    commands,
    cacTemplates,
    gfsScripts,
    details,
    instanceLists,
    canRead,
    loading,
    sourceFailures,
    loadSources,
    loadFlow
  }
}
