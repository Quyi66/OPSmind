import { flushPromises, mount } from '@vue/test-utils'
import { ElCheckbox } from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLocale } from '@/core/i18n'
import { previewPipelineBuild } from '@/modules/automation/api/pipeline'
import PipelineRunPreviewDialog from './PipelineRunPreviewDialog.vue'

vi.mock('@/modules/automation/api/pipeline', () => ({
  extractPipelineErrorMessage: (_, fallback) => fallback,
  previewPipelineBuild: vi.fn(),
  unwrapPipelineData: response => response?.data,
  uploadPipelineFile: vi.fn()
}))

let wrapper

function openPreview({ isRemote = false, fixedDatabaseTask = false } = {}) {
  const stages = [
    {
      id: 'deploy',
      name: '部署阶段',
      when: '${env} == prod',
      jobs: [
        {
          id: 'web',
          apiKey: 'web',
          tasks: [
            { id: 'check', apiKey: 'check' },
            { id: 'update', apiKey: 'update' }
          ]
        },
        {
          id: 'db',
          apiKey: 'db',
          tasks: [{ id: 'migrate', apiKey: 'migrate', fixed: fixedDatabaseTask }]
        }
      ]
    }
  ]
  wrapper = mount(PipelineRunPreviewDialog, {
    props: {
      visible: true,
      pipeline: { id: 'pipeline', isRemote, versions: [{ number: 1, config: { stages } }] }
    },
    global: {
      components: { ElCheckbox },
      stubs: {
        'el-alert': true,
        'el-drawer': { template: '<div><slot /><slot name="footer" /></div>' },
        'el-button': { template: '<button><slot /></button>' },
        'el-option': true,
        'el-select': true,
        'el-switch': true,
        'el-tag': { template: '<span><slot /></span>' }
      }
    }
  })
}

function button(label) {
  return wrapper.findAll('button').find(candidate => candidate.text() === label)
}

beforeEach(async () => {
  previewPipelineBuild.mockReset()
  await setLocale('zh-CN', { persist: false })
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.useRealTimers()
})

describe('pipeline run preview selection', () => {
  it('selects every task by default while retaining the server prediction and sends an empty skip list', async () => {
    vi.useFakeTimers()
    previewPipelineBuild.mockResolvedValue({
      data: { stages: [{ key: 'deploy', action: 'SKIP', reason: 'when 不满足' }] }
    })
    openPreview({ isRemote: true })
    await vi.runOnlyPendingTimersAsync()

    const checkboxes = wrapper.findAll('input[type="checkbox"]')
    expect(checkboxes).toHaveLength(6)
    for (const checkbox of checkboxes) {
      expect(checkbox.element.checked).toBe(true)
      expect(checkbox.element.disabled).toBe(false)
    }
    expect(wrapper.text()).toContain('when 不满足')
    expect(wrapper.text()).toContain('将跳过 3')
    expect(previewPipelineBuild).toHaveBeenCalledWith('pipeline', { params: {}, skip: [] })

    await button('执行构建').trigger('click')
    await flushPromises()

    expect(wrapper.emitted('launch')).toEqual([[expect.objectContaining({ skipPaths: [] })]])
  })

  it('uses the latest selection when launching while an earlier preview is still pending', async () => {
    vi.useFakeTimers()
    const earlier = Promise.withResolvers()
    const latest = Promise.withResolvers()
    previewPipelineBuild.mockReturnValueOnce(earlier.promise).mockReturnValueOnce(latest.promise)
    openPreview({ isRemote: true })
    await vi.runOnlyPendingTimersAsync()

    const skipPaths = ['deploy/web/check']
    await wrapper.get('.bk-task-card input[type="checkbox"]').setValue(false)
    await button('执行构建').trigger('click')
    await vi.runOnlyPendingTimersAsync()

    expect(previewPipelineBuild.mock.calls).toEqual([
      ['pipeline', { params: {}, skip: [] }],
      ['pipeline', { params: {}, skip: skipPaths }]
    ])
    expect(wrapper.emitted('launch')).toBeUndefined()

    latest.resolve({ data: { stages: [{ key: 'deploy', action: 'SKIP', reason: 'when 不满足' }] } })
    await flushPromises()
    expect(wrapper.emitted('launch')).toEqual([[expect.objectContaining({ skipPaths })]])
    expect(wrapper.text()).toContain('将跳过 3')

    earlier.resolve({ data: { stages: [{ key: 'deploy', action: 'CONDITIONAL' }] } })
    await flushPromises()
    expect(wrapper.text()).toContain('将跳过 3')
    expect(wrapper.text()).toContain('when 不满足')
  })

  it('updates stage and job checkboxes as individual tasks are deselected and restored', async () => {
    openPreview()
    const stage = wrapper.get('.bk-stage-head input[type="checkbox"]')
    const [web, database] = wrapper.findAll('.bk-job-head input[type="checkbox"]')
    const [check, update, migrate] = wrapper.findAll('.bk-task-card input[type="checkbox"]')

    await check.setValue(false)
    expect(web.element.indeterminate).toBe(true)
    expect(stage.element.indeterminate).toBe(true)
    expect(database.element.checked).toBe(true)

    await update.setValue(false)
    expect(web.element.checked).toBe(false)
    expect(web.element.indeterminate).toBe(false)
    expect(stage.element.indeterminate).toBe(true)

    await migrate.setValue(false)
    expect(stage.element.checked).toBe(false)
    expect(stage.element.indeterminate).toBe(false)
    expect(database.element.checked).toBe(false)
    expect(database.element.indeterminate).toBe(false)

    await check.setValue(true)
    expect(web.element.indeterminate).toBe(true)
    expect(stage.element.indeterminate).toBe(true)
    expect(database.element.checked).toBe(false)

    await button('全选').trigger('click')
    for (const checkbox of [stage, web, database, check, update, migrate]) {
      expect(checkbox.element.checked).toBe(true)
      expect(checkbox.element.indeterminate).toBe(false)
    }

    await web.setValue(false)
    expect(check.element.checked).toBe(false)
    expect(update.element.checked).toBe(false)
    expect(migrate.element.checked).toBe(true)
    await check.setValue(true)
    await button('执行构建').trigger('click')

    expect(wrapper.emitted('launch')).toEqual([
      [
        expect.objectContaining({
          skipPaths: ['deploy/web/update'],
          skippedStepIds: ['update']
        })
      ]
    ])
  })

  it('keeps fixed tasks selected when their parent stage is deselected', async () => {
    openPreview({ fixedDatabaseTask: true })
    const stage = wrapper.get('.bk-stage-head input[type="checkbox"]')
    const [web, database] = wrapper.findAll('.bk-job-head input[type="checkbox"]')
    const [check, update, migrate] = wrapper.findAll('.bk-task-card input[type="checkbox"]')

    expect(database.element.disabled).toBe(true)
    expect(migrate.element.disabled).toBe(true)
    await stage.setValue(false)

    expect(stage.element.indeterminate).toBe(true)
    for (const checkbox of [web, check, update]) expect(checkbox.element.checked).toBe(false)
    for (const checkbox of [database, migrate]) expect(checkbox.element.checked).toBe(true)

    await button('执行构建').trigger('click')
    expect(wrapper.emitted('launch')).toEqual([
      [expect.objectContaining({ skipPaths: ['deploy/web'] })]
    ])
  })
})
