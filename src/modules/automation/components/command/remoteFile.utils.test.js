import { describe, expect, it } from 'vitest'
import {
  formatByteSize,
  formatRemoteFileContent,
  getContentByteSize,
  getParentRemotePath,
  inspectRemoteFileHosts,
  isConcreteRemoteFileHost,
  isWindowsAssetType,
  joinRemotePath,
  matchHistoryHostsByIp,
  parseHistoryHostIps,
  sortDirectoryEntries,
  summarizeFileResults
} from './remoteFile.utils'

describe('remoteFile.utils', () => {
  it('detects mixed Linux and Windows hosts', () => {
    const mixed = inspectRemoteFileHosts([
      { key: '1', value: '192.168.1.10', assetType: 'linux' },
      { key: '2', value: '192.168.1.20', assetType: 'windows' }
    ])
    expect(mixed.mixed).toBe(true)
    expect(mixed.hasUnix).toBe(true)
    expect(mixed.hasWindows).toBe(true)
    expect(mixed.hosts).toHaveLength(2)

    const linuxOnly = inspectRemoteFileHosts([
      { key: '1', value: '192.168.1.10', assetType: 'linux' },
      { key: '2', value: '192.168.1.11', assetType: 'darwin' }
    ])
    expect(linuxOnly.mixed).toBe(false)
    expect(isWindowsAssetType('windows')).toBe(true)
    expect(isWindowsAssetType('win_server')).toBe(true)
    expect(isWindowsAssetType('win32')).toBe(true)
    expect(isWindowsAssetType('darwin')).toBe(false)
    expect(isWindowsAssetType('kylin')).toBe(false)
  })

  it('distinguishes concrete hosts from groups and tags', () => {
    expect(isConcreteRemoteFileHost({ key: 'id-1', value: '10.0.0.1', assetType: 'linux' })).toBe(true)
    expect(isConcreteRemoteFileHost({ key: '#web', value: 'web', assetType: 'linux' })).toBe(false)
    expect(isConcreteRemoteFileHost({ key: '/prod/web', value: 'web', assetType: 'linux', runType: 'group' })).toBe(false)
    expect(isConcreteRemoteFileHost({ key: '/prod/web', value: 'web', assetType: 'linux' })).toBe(false)
    expect(isConcreteRemoteFileHost({ key: '@@', value: '@@(linux)', assetType: 'linux' })).toBe(false)
  })

  it('joins and resolves parent paths for POSIX and Windows paths', () => {
    expect(joinRemotePath('/', 'etc')).toBe('/etc')
    expect(joinRemotePath('/etc/nginx', 'nginx.conf')).toBe('/etc/nginx/nginx.conf')
    expect(joinRemotePath('/etc/nginx/', 'nginx.conf')).toBe('/etc/nginx/nginx.conf')
    expect(joinRemotePath('C:\\Users\\admin', 'app.ini')).toBe('C:\\Users\\admin\\app.ini')
    expect(joinRemotePath('C:\\', 'Windows')).toBe('C:\\Windows')

    expect(getParentRemotePath('/etc/nginx/nginx.conf')).toBe('/etc/nginx')
    expect(getParentRemotePath('/etc')).toBe('/')
    expect(getParentRemotePath('/')).toBe('')
    expect(getParentRemotePath('C:\\Users\\admin')).toBe('C:\\Users')
    expect(getParentRemotePath('C:\\Users')).toBe('C:\\')
    expect(getParentRemotePath('C:\\')).toBe('')
    expect(getParentRemotePath('\\\\server\\share\\folder')).toBe('\\\\server\\share')
    expect(getParentRemotePath('\\\\server\\share\\')).toBe('')
    expect(getParentRemotePath('\\folder', true)).toBe('\\')
  })

  it('preserves literal whitespace and backslashes in POSIX paths', () => {
    expect(joinRemotePath('/etc/service ', '\\config ')).toBe('/etc/service /\\config ')
    expect(joinRemotePath('/etc/dir\\', '  ')).toBe('/etc/dir\\/  ')
    expect(getParentRemotePath('/etc/service /config\\backup ')).toBe('/etc/service ')
    expect(getParentRemotePath('/etc/dir\\/child/')).toBe('/etc/dir\\')
    expect(joinRemotePath('C:\\', 'child', false)).toBe('C:\\/child')
  })

  it('formats only JSON whitespace and preserves the UTF-16 BOM and original tokens', () => {
    const bom = '\uFEFF'
    const content = String.raw`{"id":9007199254740993,"scale":1.00e+4,"zero":-0,"id":9007199254740995,"text":"a  } \"b\" \u0041","items":[{},[]]}`
    const result = formatRemoteFileContent(`${bom}${content}`, 'json')
    const expected = String.raw`{
  "id": 9007199254740993,
  "scale": 1.00e+4,
  "zero": -0,
  "id": 9007199254740995,
  "text": "a  } \"b\" \u0041",
  "items": [
    {},
    []
  ]
}`
    expect(result).toEqual({ formatted: `${bom}${expected}`, supported: true })

    const badJson = formatRemoteFileContent('{bad', 'json')
    expect(badJson.supported).toBe(true)
    expect(badJson.formatted).toBe('{bad')
    expect(badJson.error).toBeTruthy()
  })

  it('keeps whitespace-sensitive markup untouched', () => {
    const xml = '<p>Hello <b>world</b>!</p>'
    const html = '<pre>  keep spaces\n</pre>'
    expect(formatRemoteFileContent(xml, 'xml')).toEqual({ formatted: xml, supported: false })
    expect(formatRemoteFileContent(html, 'html')).toEqual({ formatted: html, supported: false })
  })

  it('computes content byte size and formats human-readable sizes', () => {
    expect(getContentByteSize('abc', 'UTF-8')).toBe(3)
    expect(getContentByteSize('中文', 'UTF-8')).toBe(6)
    expect(getContentByteSize('abc', 'UTF-16LE')).toBe(6)
    expect(getContentByteSize('中'.repeat(400_000), 'GBK')).toBeNull()
    expect(formatByteSize(null)).toBe('-')
    expect(formatByteSize(512)).toBe('512 B')
    expect(formatByteSize(2048)).toBe('2.0 KB')
    expect(formatByteSize(1024 * 1024)).toBe('1.00 MB')
  })

  it('sorts directory entries with directories first and summarizes multi-host file results', () => {
    const sorted = sortDirectoryEntries([
      { name: 'b.conf', dir: false },
      { name: 'zdir', dir: true },
      { name: 'a.conf', dir: false },
      { name: 'adir', dir: true }
    ])
    expect(sorted.map(e => e.name)).toEqual(['adir', 'zdir', 'a.conf', 'b.conf'])

    const summary = summarizeFileResults([
      { host: '10.0.0.1', status: 'OK', md5: 'aaa' },
      { host: '10.0.0.2', status: 'OK', md5: 'bbb' },
      { host: '10.0.0.3', status: 'CHANGED', md5: '' }
    ])
    expect(summary.okFiles).toHaveLength(2)
    expect(summary.changedFiles).toHaveLength(1)
    expect(summary.hasMd5Divergence).toBe(true)
    expect(summary.commonMd5).toBe('')
  })

  it('parses and deduplicates the IPs in the history hosts field', () => {
    expect(parseHistoryHostIps('192.168.1.97')).toEqual(['192.168.1.97'])
    expect(parseHistoryHostIps('192.168.1.144, 192.168.1.97, 192.168.1.97')).toEqual([
      '192.168.1.144',
      '192.168.1.97'
    ])
  })

  it('matches history hosts by exact IP and never treats an asset key as its IP', () => {
    const candidates = [
      { key: 'id-144', value: '192.168.1.144', assetType: 'linux' },
      { key: 'id-97', value: '192.168.1.97', assetType: 'linux' },
      { key: '192.168.1.200', value: '192.168.1.20', assetType: 'linux' },
      { key: '192.168.1.201', assetType: 'linux' }
    ]
    expect(
      matchHistoryHostsByIp(['192.168.1.97', '192.168.1.200', '192.168.1.201'], candidates)
    ).toEqual({
      matched: [{ key: 'id-97', value: '192.168.1.97', assetType: 'linux' }],
      missingIps: ['192.168.1.200', '192.168.1.201'],
      ambiguousIps: []
    })
  })

  it('accepts duplicate rows of the same asset identity', () => {
    const host = { key: 'id-97', value: '192.168.1.97', assetType: 'linux' }
    const duplicate = { ...host, value: ' 192.168.1.97 ', assetType: 'Linux' }
    expect(matchHistoryHostsByIp([host.value, host.value], [host, duplicate])).toEqual({
      matched: [host],
      missingIps: [],
      ambiguousIps: []
    })
  })

  it('reports ambiguous IPs with different asset keys or types', () => {
    const linux = { key: 'id-97', value: '192.168.1.97', assetType: 'linux' }
    const alternatives = [
      { ...linux, key: 'second-id' },
      { ...linux, assetType: 'windows' }
    ]
    for (const alternative of alternatives) {
      expect(matchHistoryHostsByIp([linux.value], [linux, alternative])).toEqual({
        matched: [],
        missingIps: [],
        ambiguousIps: [linux.value]
      })
    }
  })
})
