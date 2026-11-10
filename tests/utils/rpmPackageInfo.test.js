import { describe, it, expect } from 'vitest'
import {
  buildRpmChangelogFileUrl,
  buildRpmChangelogFileUrls,
  extractRpmPackageChangelog,
  getRpmChangelogVersionCandidates,
  inferRpmSource,
  normalizePackageDetailSource,
  parseRpmChangelog
} from '../../src/modules/patches/utils/rpmPackageInfo'

describe('rpmPackageInfo - inferRpmSource', () => {
  it('recognizes CentOS for package filters and detail queries', () => {
    expect(inferRpmSource('CentOS', '')).toBe('centos')
    expect(inferRpmSource('', 'CentOS Linux 7')).toBe('centos')
    expect(normalizePackageDetailSource({ source: 'CENTOS' })).toBe('centos')
    expect(normalizePackageDetailSource({ osDistro: 'CentOS Linux 8' })).toBe('centos')
  })

  it('should infer kylin correctly', () => {
    expect(inferRpmSource('KylinSec', '')).toBe('kylin')
    expect(inferRpmSource('', 'KylinOS')).toBe('kylin')
  })

  it('should infer oracle correctly', () => {
    expect(inferRpmSource('Oracle Linux', '')).toBe('oracle')
    expect(inferRpmSource('', 'Oracle')).toBe('oracle')
  })

  it('should infer redhat correctly', () => {
    expect(inferRpmSource('Red Hat', '')).toBe('redhat')
    expect(inferRpmSource('', 'rhel')).toBe('redhat')
    expect(inferRpmSource('RedHat Enterprise', '')).toBe('redhat')
  })

  it('should infer ubuntu correctly', () => {
    expect(inferRpmSource('Ubuntu', '')).toBe('ubuntu')
    expect(inferRpmSource('', 'ubuntu 20.04')).toBe('ubuntu')
  })

  it('should return empty string if no source or distro is matched', () => {
    expect(inferRpmSource('Unknown', 'Unknown Linux')).toBe('')
  })
})

describe('rpmPackageInfo - static changelog', () => {
  const changelog = `* Fri May 10 2024 Denys Vlasenko <dvlasenk@redhat.com> [4.18.0-553.el8]
- cpuhotplug: Fix kABI breakage caused by CPUHP_AP_HYPERV_ONLINE

* Sun Apr 07 2024 Denys Vlasenko <dvlasenk@redhat.com> [4.18.0-552.el8]
- i40e: Enforce software interrupt during busy-poll exit
- i40e: Remove _t suffix from enum type names`

  it('builds a same-origin changelog URL from a normalized source', () => {
    expect(buildRpmChangelogFileUrl('Ubuntu 22.04')).toBe('/KoreOPS/changelog/ubuntu.txt')
    expect(buildRpmChangelogFileUrl('../unknown')).toBe('')
  })

  it('builds RHEL changelog paths from NEVRA, package initial and version', () => {
    const urls = buildRpmChangelogFileUrls({
      source: 'redhat',
      name: 'abrt',
      currentPackage: 'abrt-2.1.11-60.el7.x86_64',
      architecture: 'x86_64'
    })

    expect(urls[0]).toBe('/KoreOPS/changelog/rhel/rhel7_x86/a/abrt.txt')
    expect(urls).toContain('/KoreOPS/changelog/rhel/rhel7_x86/a/abrt-2.1.11-60.txt')
    expect(urls).toContain('/KoreOPS/changelog/rhel/rhel7_x86/a/abrt-2.1.11-60.el7.txt')
  })

  it('falls back to the Red Hat OS version when NEVRA has no el marker', () => {
    expect(
      buildRpmChangelogFileUrls({
        source: 'redhat',
        osVersion: '8.10',
        osArch: 'x86_64',
        name: 'chrony',
        version: '4.5-1'
      })[0]
    ).toBe('/KoreOPS/changelog/rhel/rhel8_x86/c/chrony.txt')
  })

  it('builds Ubuntu changelog paths from OS version, package initial and version', () => {
    const urls = buildRpmChangelogFileUrls({
      source: 'ubuntu',
      osVersion: 'Ubuntu 20.04.6 LTS',
      name: '2048-qt',
      currentPackage: '2048-qt_0.1.6-2build1_amd64.deb',
      architecture: 'amd64'
    })

    expect(urls[0]).toBe('/KoreOPS/changelog/ubuntu/20.04_x86/2/2048-qt.txt')
    expect(urls).toContain('/KoreOPS/changelog/ubuntu/20.04_x86/2/2048-qt-0.1.6-2build1.txt')
  })

  it('keeps outer Ubuntu OS context when package details are nested', () => {
    const urls = buildRpmChangelogFileUrls({
      osDistro: 'ubuntu',
      osVersion: '22.04',
      packageInfo: {
        source: 'ubuntu',
        name: '4pane',
        version: '7.0-1',
        architecture: 'amd64'
      }
    })

    expect(urls[0]).toBe('/KoreOPS/changelog/ubuntu/22.04_x86/4/4pane.txt')
  })

  it('uses the same versioned directory rule for other package sources', () => {
    const urls = buildRpmChangelogFileUrls({
      source: 'kylin',
      os_version: 'V10',
      os_sp_version: 'SP1',
      pkgName: 'audit',
      pkgVersion: '3.0-5.ky10',
      pkgArch: 'x86_64'
    })

    expect(urls[0]).toBe('/KoreOPS/changelog/kylin/kylinV10SP1_x86/a/audit.txt')
    expect(urls).toContain('/KoreOPS/changelog/kylin/kylinV10SP1_x86/a/audit-3.0-5.ky10.txt')
  })

  it.each([
    ['V10', 'SP1.1', 'kylinV10SP1.1_arm'],
    ['V10', 'SP3 2403', 'kylinV10SP3-2403_arm'],
    ['V11', '2503', 'kylinV11-2503_arm'],
    ['V11', 'SP1-2603', 'kylinV11SP1-2603_arm']
  ])('normalizes Kylin %s %s to the server directory', (osVersion, osSpVersion, directory) => {
    const urls = buildRpmChangelogFileUrls({
      source: 'kylin',
      osVersion,
      osSpVersion,
      osArch: 'aarch64',
      name: 'audit',
      version: '3.0-5.ky10'
    })

    expect(urls[0]).toBe(`/KoreOPS/changelog/kylin/${directory}/a/audit.txt`)
  })

  it('uses the complete Kylin distro when the separate SP version is absent', () => {
    const urls = buildRpmChangelogFileUrls({
      source: 'kylin',
      osDistro: 'Kylin Linux Advanced Server V10 SP2',
      osVersion: 'V10',
      architecture: 'x86_64',
      name: 'audit',
      version: '3.0-5.ky10'
    })

    expect(urls[0]).toBe('/KoreOPS/changelog/kylin/kylinV10SP2_x86/a/audit.txt')
  })

  it('does not guess a Kylin directory from an incomplete or conflicting version', () => {
    expect(
      buildRpmChangelogFileUrls({
        source: 'kylin',
        osDistro: 'Kylin V10 SP3',
        osVersion: 'V11',
        architecture: 'x86_64',
        name: 'audit',
        version: '3.0-5.ky10'
      })
    ).toEqual([])
  })

  it('maps Oracle Linux source and major version to oraclelinux/ol{major}', () => {
    const urls = buildRpmChangelogFileUrls({
      source: 'Oracle Linux',
      osVersion: 'Oracle Linux 7.9',
      architecture: 'aarch64',
      name: '389-ds-base',
      version: '1.3.10-1.el7'
    })

    expect(urls[0]).toBe('/KoreOPS/changelog/oraclelinux/ol7_arm/3/389-ds-base.txt')

    expect(
      buildRpmChangelogFileUrls({
        source: 'oracle',
        osVersion: '8.10',
        architecture: 'x86_64',
        name: 'audit',
        version: '3.0-1.el8'
      })[0]
    ).toBe('/KoreOPS/changelog/oraclelinux/ol8_x86/a/audit.txt')
  })

  it('prefers the host architecture for architecture-independent packages', () => {
    const urls = buildRpmChangelogFileUrls({
      osVersion: 'kylinV10SP3-2403',
      osDistro: 'Kylin V10',
      osArch: 'aarch64',
      packageInfo: {
        source: 'kylin',
        name: 'audit-help',
        currentPackage: 'audit-help-3.0-5.ky10.noarch',
        pkgArch: 'noarch'
      }
    })

    expect(urls[0]).toBe('/KoreOPS/changelog/kylin/kylinV10SP3-2403_arm/a/audit-help.txt')
  })

  it('uses a numeric initial and strips module RHEL metadata', () => {
    const detail = {
      source: 'redhat',
      name: '389-ds-base-snmp',
      currentPackage:
        '389-ds-base-snmp-1.4.3.39-26.module+el8.10.0+24681+e3e72ab4.x86_64',
      architecture: 'x86_64'
    }
    const urls = buildRpmChangelogFileUrls(detail)
    const versions = getRpmChangelogVersionCandidates(detail)

    expect(urls[0]).toBe('/KoreOPS/changelog/rhel/rhel8_x86/3/389-ds-base-snmp.txt')
    expect(versions).toContain('1.4.3.39-26')
  })

  it('extracts version-release from RPM package identifiers', () => {
    expect(
      getRpmChangelogVersionCandidates({
        name: 'kernel',
        currentPackage: 'kernel-4.18.0-553.el8.x86_64',
        architecture: 'x86_64'
      })
    ).toContain('4.18.0-553.el8')

    expect(
      getRpmChangelogVersionCandidates({
        name: 'kernel',
        currentPackage: 'kernel-4.18.0-553.el8-x86_64.rpm',
        architecture: 'x86_64'
      })
    ).toContain('4.18.0-553.el8')
  })

  it('returns only the changelog block matching the current package version', () => {
    const result = extractRpmPackageChangelog(changelog, {
      source: 'redhat',
      name: 'kernel',
      currentPackage: 'kernel-4.18.0-553.el8.x86_64',
      architecture: 'x86_64'
    })

    expect(result).toContain('[4.18.0-553.el8]')
    expect(result).toContain('cpuhotplug')
    expect(result).not.toContain('[4.18.0-552.el8]')
  })

  it('matches RPM headers after removing the el distribution suffix', () => {
    const result = extractRpmPackageChangelog(
      `* 2024-06-10 Red Hat Maintainer <maintainer@redhat.com> - 2.1.11-60
- Target release

* 2024-05-01 Red Hat Maintainer <maintainer@redhat.com> - 2.1.11-59
- Previous release`,
      {
        source: 'redhat',
        name: 'abrt',
        currentPackage: 'abrt-2.1.11-60.el7.x86_64',
        architecture: 'x86_64'
      }
    )

    expect(result).toContain('2.1.11-60')
    expect(result).toContain('Target release')
    expect(result).not.toContain('Previous release')
  })

  it('matches RPM headers whose version has no dash separator', () => {
    const detail = {
      source: 'redhat',
      name: 'chrony',
      currentPackage: 'chrony-4.5-1.el8.x86_64',
      version: '4.5-1.el8',
      release: '4.5-1.el8',
      architecture: 'x86_64'
    }
    const result = extractRpmPackageChangelog(
      `* 2024-09-18 Miroslav Lichvar <mlichvar@redhat.com> 4.5-2.el8_10
- Newer release

* 2024-01-10 Miroslav Lichvar <mlichvar@redhat.com> 4.5-1
- Target release

* 2022-07-14 Miroslav Lichvar <mlichvar@redhat.com> 4.2-1
- Previous release`,
      detail
    )
    const parsed = parseRpmChangelog(result)

    expect(getRpmChangelogVersionCandidates(detail)).not.toContain(
      '4.5-1.el8-4.5-1.el8'
    )
    expect(result).toContain('Target release')
    expect(result).not.toContain('Newer release')
    expect(result).not.toContain('Previous release')
    expect(parsed.entries[0].version).toBe('4.5-1')
  })

  it('matches an exact version independently of surrounding header symbols', () => {
    const result = extractRpmPackageChangelog(
      `* 2024-09-18 Maintainer <maintainer@example.com> 【release：4.5-10】
- Different release

* 2024-01-10 Maintainer <maintainer@example.com> 《版本=4.5-1》
- Target release`,
      {
        name: 'chrony',
        currentPackage: 'chrony-4.5-1.el8.x86_64',
        architecture: 'x86_64'
      }
    )

    expect(result).toContain('《版本=4.5-1》')
    expect(result).toContain('Target release')
    expect(result).not.toContain('Different release')
  })

  it('matches a version after an RPM epoch prefix', () => {
    const detail = {
      source: 'redhat',
      name: 'bash-completion',
      version: '2.7-5.el8',
      architecture: 'noarch'
    }
    const result = extractRpmPackageChangelog(
      `* 2019-01-01 Maintainer <maintainer@example.com> - 1:2.7-50
- Different release

* 2018-08-13 Siteshwar Vashisht <svashisht@redhat.com> - 1:2.7-5
- Document how to override default completions
  Resolves: #1575573`,
      detail
    )

    expect(getRpmChangelogVersionCandidates(detail)).toContain('2.7-5')
    expect(result).toContain('1:2.7-5')
    expect(result).toContain('Document how to override default completions')
    expect(result).not.toContain('Different release')
  })

  it('accepts raw package field aliases when building version candidates', () => {
    expect(
      getRpmChangelogVersionCandidates({
        pkgName: 'bash-completion',
        pkgVersion: '2.7-5.el8',
        pkgRelease: '2.7-5.el8',
        pkgArch: 'noarch'
      })
    ).toEqual(['2.7-5.el8', '2.7-5'])
  })

  it('uses a unique relaxed match for an unstructured third-party header prefix', () => {
    const result = extractRpmPackageChangelog(
      `* 2018-08-13 Maintainer <maintainer@example.com> release:2.7-5
- Target release`,
      {
        pkgName: 'bash-completion',
        pkgVersion: '2.7-5.el8',
        pkgArch: 'noarch'
      }
    )

    expect(result).toContain('release:2.7-5')
    expect(result).toContain('Target release')
  })

  it('does not treat the suffix of a longer numeric version as a relaxed match', () => {
    const result = extractRpmPackageChangelog(
      `* 2018-08-13 Maintainer <maintainer@example.com> 12.7-5
- Different release`,
      {
        pkgName: 'bash-completion',
        pkgVersion: '2.7-5.el8',
        pkgArch: 'noarch'
      }
    )

    expect(result).toBe('')
  })

  it('parses bracketed versions for the structured changelog view', () => {
    const parsed = parseRpmChangelog(
      extractRpmPackageChangelog(changelog, { version: '4.18.0-553.el8' })
    )

    expect(parsed.isStructured).toBe(true)
    expect(parsed.entries).toHaveLength(1)
    expect(parsed.entries[0].version).toBe('4.18.0-553.el8')
  })

  it('keeps Debian changelog bullets inside the matched package block', () => {
    const debianChangelog = `linux (6.8.0-31.31) noble; urgency=medium

  * Fix an important issue
  * Update packaging metadata

 -- Ubuntu Kernel Team <kernel-team@lists.ubuntu.com>  Fri, 10 May 2024 10:00:00 +0000

linux (6.8.0-30.30) noble; urgency=medium

  * Previous change`

    const result = extractRpmPackageChangelog(debianChangelog, {
      name: 'linux',
      currentPackage: 'linux_6.8.0-31.31_amd64.deb',
      architecture: 'amd64'
    })

    expect(result).toContain('Fix an important issue')
    expect(result).toContain('Update packaging metadata')
    expect(result).not.toContain('Previous change')
    const parsed = parseRpmChangelog(result)

    expect(parsed.isStructured).toBe(true)
    expect(parsed.entries).toHaveLength(1)
    expect(parsed.entries[0]).toMatchObject({
      headline: 'linux',
      contextText: 'linux · noble · urgency=medium',
      version: '6.8.0-31.31',
      maintainer: 'Ubuntu Kernel Team',
      email: 'kernel-team@lists.ubuntu.com',
      dateText: 'Fri, 10 May 2024 10:00:00 +0000'
    })
    expect(parsed.entries[0].items).toEqual([
      'Fix an important issue',
      'Update packaging metadata'
    ])
  })

  it('keeps nested Debian changelog lines with their parent card item', () => {
    const parsed = parseRpmChangelog(`2048-qt (0.1.6-2build1) focal; urgency=medium

  * d/control:
      - Updated Vcs-Git and Vcs-Browser
  * Added German translation

 -- Matthias Klose <doko@ubuntu.com>  Sun, 22 Mar 2020 16:31:47 +0100`)

    expect(parsed.isStructured).toBe(true)
    expect(parsed.entries[0].contextText).toBe('2048-qt · focal · urgency=medium')
    expect(parsed.entries[0].items).toEqual([
      'd/control:\n- Updated Vcs-Git and Vcs-Browser',
      'Added German translation'
    ])
  })
})
