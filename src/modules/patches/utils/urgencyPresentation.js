import { t } from '@/core/i18n'

const urgencyKeys = new Map([
  ['特急', 'patches.urgency.levels.immediate'],
  ['紧急', 'patches.urgency.levels.urgent'],
  ['普通', 'patches.urgency.levels.standard'],
  ['一般', 'patches.urgency.levels.routine']
])

const networkZoneKeys = new Map([
  ['互联网', 'patches.urgency.zones.internet'],
  ['外联网', 'patches.urgency.zones.extranet'],
  ['内网环境、孤岛环境', 'patches.urgency.zones.internal']
])

const exploitabilityKeys = new Map([
  ['可利用', 'patches.urgency.exploit.exploitable'],
  ['可检测', 'patches.urgency.exploit.detectable'],
  ['尚不可利用', 'patches.urgency.exploit.notExploitable']
])

const riskLevelKeys = new Map([
  ['特高危', 'patches.urgency.risks.critical'],
  ['高危', 'patches.urgency.risks.high'],
  ['中危', 'patches.urgency.risks.medium'],
  ['低危', 'patches.urgency.risks.low']
])

export function getUrgencyLabel(value) {
  const key = urgencyKeys.get(value)
  return key ? t(key) : value
}

export function getNetworkZoneLabel(value) {
  const key = networkZoneKeys.get(value)
  return key ? t(key) : value
}

export function getExploitabilityLabel(value) {
  const key = exploitabilityKeys.get(value)
  return key ? t(key) : value
}

export function getRiskLevelLabel(value) {
  const key = riskLevelKeys.get(value)
  return key ? t(key) : value
}

export function getUrgencyTagType(value) {
  if (value === '特急') return 'danger'
  if (value === '紧急') return 'warning'
  if (value === '普通') return 'primary'
  return 'info'
}
