import { describe, expect, it } from 'vitest'
import { setLocale, t } from '@/core/i18n'
import {
  BUSINESS_NAME_PATTERN,
  buildBusinessSavePayload,
  isValidExpectStatus,
  isValidRestartServiceName
} from '@/modules/asset/utils/businessRules'

describe('business probe and restart rules', () => {
  it('compiles restart service i18n messages containing escaped @ in both locales', async () => {
    await setLocale('zh-CN', { persist: false })
    expect(t('asset.businessRestartServicePlaceholder')).toContain('app@1.service')
    expect(t('asset.businessRestartServiceHint')).toContain('@ . _ : $ -')
    expect(t('asset.businessRestartServiceFormat')).toContain('@ . _ : $ -')

    await setLocale('en-US', { persist: false })
    expect(t('asset.businessRestartServicePlaceholder')).toContain('app@1.service')
    expect(t('asset.businessRestartServiceHint')).toContain('@ . _ : $ -')
    expect(t('asset.businessRestartServiceFormat')).toContain('@ . _ : $ -')
    await setLocale('zh-CN', { persist: false })
  })

  it('validates business names, HTTP expectStatus, and restart service names', () => {
    expect(BUSINESS_NAME_PATTERN.test('手机银行')).toBe(true)
    expect(BUSINESS_NAME_PATTERN.test('Mobile_Bank 01')).toBe(true)
    expect(BUSINESS_NAME_PATTERN.test('bank-01')).toBe(false)
    expect(BUSINESS_NAME_PATTERN.test('bank\n')).toBe(false)

    expect(isValidExpectStatus('')).toBe(true)
    expect(isValidExpectStatus('200')).toBe(true)
    expect(isValidExpectStatus('200, 204, 302')).toBe(true)
    expect(isValidExpectStatus('200-399')).toBe(false)
    expect(isValidExpectStatus('20')).toBe(false)

    expect(isValidRestartServiceName('tomcat')).toBe(true)
    expect(isValidRestartServiceName('app@1.service')).toBe(true)
    expect(isValidRestartServiceName('Spooler')).toBe(true)
    expect(isValidRestartServiceName('svc$1:main-app_2')).toBe(true)
    expect(isValidRestartServiceName('tomcat; rm -rf /')).toBe(false)
  })

  it('builds clean save payloads dropping fields irrelevant to probe/restart types', () => {
    const created = buildBusinessSavePayload({
      business: '  手机银行  ',
      probeEnabled: true,
      probeType: 'tcp',
      probePort: 8080,
      probePath: '/ignored',
      probeExpectStatus: '200',
      probeTimeout: 10,
      probeRetries: 6,
      probeInterval: null,
      restartType: 'service',
      restartService: 'tomcat',
      restartCommand: 'ignored cmd',
      rebootTimeout: 600,
      batchSize: 2
    })
    expect(created).toEqual({
      business: '手机银行',
      probe: {
        type: 'tcp',
        port: 8080,
        path: null,
        expectStatus: null,
        timeout: 10,
        retries: 6,
        interval: null
      },
      restart: {
        type: 'service',
        service: 'tomcat',
        command: null,
        rebootTimeout: null,
        batchSize: 2
      }
    })
    expect('originalName' in created).toBe(false)

    const renamed = buildBusinessSavePayload(
      {
        business: '手机银行V2',
        probeEnabled: false,
        restartType: 'none'
      },
      '手机银行'
    )
    expect(renamed).toEqual({
      originalName: '手机银行',
      business: '手机银行V2',
      probe: null,
      restart: {
        type: 'none',
        service: null,
        command: null,
        rebootTimeout: null,
        batchSize: null
      }
    })
  })
})
