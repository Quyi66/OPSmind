import { t } from '@/core/i18n'
import { normalizeAcmDeviceSelection } from '../components/job/schedule/components/acmDeviceSelector.utils.js'
import { isHiddenPipelineVariableType } from './pipelineVariableVisibility.js'

export function parseCronJobParams(raw) {
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw)
    } catch {
      return {}
    }
  }
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
}

export function createPipelineCronParams(variables, savedParams = {}) {
  return (Array.isArray(variables) ? variables : [])
    .filter(variable => variable?.key && variable.editable !== false && variable.isParam !== false)
    .map(variable => {
      const name = variable.key
      const type = String(variable.type || 'string').toLowerCase()
      const savedValue = Object.prototype.hasOwnProperty.call(savedParams, name) ? savedParams[name] : null
      const value = savedValue ?? variable.defaultValue ?? variable.value ?? ''
      return {
        name,
        label: variable.label || name,
        type: { enum: 'select', textarea: 'text', hosts: 'host' }[type] || type,
        options: Array.isArray(variable.options) ? variable.options : [],
        required: Boolean(variable.required),
        secret: Boolean(variable.secret),
        maskedDefault: savedValue == null && variable.secret && value === '******',
        defaultValue:
          type === 'hosts'
            ? normalizeAcmDeviceSelection(
                typeof value === 'string' ? value.replaceAll('，', ',') : value
              )
            : type === 'boolean'
              ? value === true || String(value).toLowerCase() === 'true'
              : value
      }
    })
}

export function serializePipelineCronParams(parameters) {
  const jobParam = {}
  for (const param of parameters) {
    const value =
      param.type === 'host'
        ? normalizeAcmDeviceSelection(param.defaultValue).map(device => String(device.key))
        : param.defaultValue
    if (param.maskedDefault && value === '******') continue
    const empty = Array.isArray(value)
      ? value.length === 0
      : value == null || String(value).trim() === ''
    if (param.required && empty) {
      const errorKey = isHiddenPipelineVariableType(param.type)
        ? 'pipeline.validation.hiddenVariableRequired'
        : 'automation.schedule.pipelineParamRequired'
      return { error: t(errorKey, { name: param.label }) }
    }
    if (param.type === 'select' && !empty && !param.options.includes(value)) {
      return { error: t('automation.schedule.pipelineParamInvalidOption', { name: param.label }) }
    }
    if (!empty || !['file', 'select'].includes(param.type)) jobParam[param.name] = value
  }
  return { jobParam }
}
