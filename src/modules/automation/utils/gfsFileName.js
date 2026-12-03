export function isValidGfsFileName(name) {
  const lastDot = name.lastIndexOf('.')
  const baseName = lastDot >= 0 ? name.slice(0, lastDot) : name
  return baseName.length >= 3
}
