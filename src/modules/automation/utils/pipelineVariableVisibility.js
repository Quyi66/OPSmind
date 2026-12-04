// Hidden types stay in saved pipeline models and execution parameters.
export function isHiddenPipelineVariableType(type) {
  const normalizedType = String(type ?? '').trim().toLowerCase()
  return ['host', 'hosts', 'file'].includes(normalizedType)
}
