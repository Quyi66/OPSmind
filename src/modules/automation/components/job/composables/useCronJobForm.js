import { t } from '@/core/i18n'
import { message, messageRef } from '@/core/i18n/feedback'
import { useLocalizedValidation } from '@/core/i18n/validation'

import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import * as jaoApi from '@/modules/automation/api/jao'
import {
  extractPipelineErrorMessage,
  fetchAllPipelines,
  fetchPipelineDetail,
  unwrapPipelineData
} from '@/modules/automation/api/pipeline'
import { ElMessage } from 'element-plus'
import { getAutomationToolTitle } from '@/modules/automation/utils/resourcePresentation'
import {
  createPipelineCronParams,
  parseCronJobParams,
  serializePipelineCronParams
} from '@/modules/automation/utils/pipelineCronParams'

function normalizeHostSelection(value) {
  if (Array.isArray(value)) {
    return value.map(item => normalizeHostItem(item)).filter(Boolean)
  }

  if (typeof value === 'string') {
    const trimmedValue = value.trim()
    if (!trimmedValue) {
      return []
    }

    try {
      const parsedValue = JSON.parse(trimmedValue)
      return normalizeHostSelection(parsedValue)
    } catch {
      return trimmedValue
        .split(',')
        .map(item => normalizeHostItem(item.trim()))
        .filter(Boolean)
    }
  }

  return value ? [normalizeHostItem(value)].filter(Boolean) : []
}

function normalizeHostItem(item) {
  if (!item) {
    return null
  }

  if (typeof item === 'string') {
    return {
      key: item,
      value: item
    }
  }

  if (typeof item !== 'object') {
    const normalizedValue = String(item)
    return {
      key: normalizedValue,
      value: normalizedValue
    }
  }

  return {
    ...item,
    key: item.key || item.id || item.host_key || item.value || '',
    value:
      item.value ||
      item.name ||
      item.hostname ||
      item.ip ||
      item.host_key ||
      item.key ||
      item.id ||
      '',
    assetType: item.assetType || item.ciType || item.asset_type || ''
  }
}

function normalizeParamDefaultValue(param, value) {
  if (param?.type === 'host') {
    return normalizeHostSelection(value)
  }
  return value ?? ''
}

function normalizeCronJobType(jobType) {
  return jobType === 'cac' ? 'audit' : jobType
}

function isAuditJobType(jobType) {
  return normalizeCronJobType(jobType) === 'audit'
}

/**
 * CRON 任务表单管理
 * 处理表单数据、作业列表加载、表单提交等功能
 */
function localizedInitializationError(key) {
  return Object.assign(new Error(t(key)), { i18nKey: key })
}

export function useCronJobForm(props, emit) {
  const formRef = ref(null)
  useLocalizedValidation(formRef)
  const submitting = ref(false)
  const initializing = ref(false)
  const initializationError = messageRef('')
  let initializationId = 0
  const jobList = ref([])
  const multipleJobIds = ref([])
  const isMultipleJobType = ref(false)
  const jobParams = ref([])
  const pipelineParamsLoading = ref(false)
  const pipelineParamsError = ref('')
  const pipelineFileUploading = computed(() => jobParams.value.some(param => param.uploading))
  let pipelineLoadId = 0
  let savedPipeline = null

  const formData = ref({
    jobDesc: '',
    scheduleConf: '',
    triggerStatus: '1',
    jobId: '',
    jobParam: {},
    jobType: '',
    appCode: '', // Hidden compatibility field: keep defaults and edit round trips unchanged.
    logOutput: '1',
    isEncrypt: '1'
  })

  const validateJobSelection = (_, __, callback) => {
    const hasJobId = isMultipleJobType.value
      ? multipleJobIds.value.length > 0
      : !!formData.value.jobId

    if (hasJobId) {
      callback()
      return
    }

    callback(new Error(t('automation.schedule.selectExecutionTool')))
  }

  const formRules = computed(() => ({
    jobDesc: [{ required: true, message: t('automation.schedule.taskDescriptionRequired'), trigger: 'blur' }],
    logOutput: [{ required: true, message: t('automation.schedule.logOutputRequired'), trigger: 'change' }],
    isEncrypt: [{ required: true, message: t('automation.schedule.encryptionRequired'), trigger: 'change' }],
    scheduleConf: [{ required: true, message: t('automation.schedule.cronRequired'), trigger: 'blur' }],
    jobType: [{ required: true, message: t('automation.schedule.selectType'), trigger: 'change' }],
    jobId: [{ validator: validateJobSelection, trigger: 'change' }]
  }))

  /**
   * 表单验证状态
   */
  const isFormValid = computed(() => {
    const hasJobId = isMultipleJobType.value
      ? multipleJobIds.value.length > 0
      : !!formData.value.jobId

    return (
      formData.value.jobDesc &&
      formData.value.logOutput &&
      formData.value.isEncrypt &&
      formData.value.scheduleConf &&
      formData.value.jobType &&
      !pipelineParamsLoading.value &&
      !pipelineParamsError.value &&
      !pipelineFileUploading.value &&
      hasJobId
    )
  })

  /**
   * 重置表单
   */
  function resetForm() {
    savedPipeline = null
    resetPipelineParamsLoad()
    formData.value = {
      jobDesc: '',
      scheduleConf: '',
      triggerStatus: '1',
      jobId: '',
      jobParam: {},
      jobType: '',
      appCode: '',
      logOutput: '1',
      isEncrypt: '1'
    }
    multipleJobIds.value = []
    jobList.value = []
    jobParams.value = []
    isMultipleJobType.value = false
  }

  /**
   * 加载编辑数据
   */
  async function loadEditData(id) {
    const isCurrent = () => props.modelValue && props.editingId === id
    try {
      const response = await jaoApi.fetchCronJobById(id)
      if (!isCurrent()) return
      const cronJob = response.data || response
      const normalizedJobType = normalizeCronJobType(cronJob.jobType)

      // 保存 jobId，因为 handleJobTypeChange 会清空它
      const savedJobId = cronJob.jobId
      const savedParams = parseCronJobParams(cronJob.jobParam)
      savedPipeline = normalizedJobType === 'pipeline'
        ? { id: String(savedJobId), params: savedParams }
        : null

      formData.value = {
        jobDesc: cronJob.jobDesc,
        scheduleConf: cronJob.scheduleConf,
        triggerStatus: cronJob.triggerStatus,
        jobId: '',
        jobParam: savedParams,
        jobType: normalizedJobType,
        appCode: cronJob.appCode || '',
        logOutput: cronJob.logOutput === true ? '0' : '1',
        isEncrypt: cronJob.isEncrypt === true ? '0' : '1'
      }

      // 加载运维工具列表
      await handleJobTypeChange(normalizedJobType, isCurrent)
      if (!isCurrent()) return

      // 处理多选类型和单选类型的 jobId 回显
      const multipleTypes = ['audit', 'cmd', 'flows']
      if (multipleTypes.includes(normalizedJobType)) {
        multipleJobIds.value = savedJobId ? savedJobId.split(',') : []
        formData.value.jobId = savedJobId || ''
      } else {
        formData.value.jobId = savedJobId
      }

      if (normalizedJobType === 'pipeline') {
        if (savedJobId) await loadPipelineParams(savedJobId, isCurrent)
        return
      }

      // 加载参数
      if (Object.keys(savedParams).length) {
        const params = []
        for (const [key, value] of Object.entries(savedParams)) {
          const existingParam = jobParams.value.find(p => p.name === key)
          if (existingParam) {
            existingParam.defaultValue = normalizeParamDefaultValue(existingParam, value)
          } else {
            params.push({
              name: key,
              label: key,
              description: key,
              type: key === 'hosts' ? 'host' : 'string',
              defaultValue: key === 'hosts' ? normalizeHostSelection(value) : value,
              secret: false
            })
          }
        }
        if (params.length > 0) {
          jobParams.value = [...jobParams.value, ...params]
        }
      }

      // 如果是 script/rest 类型，加载参数定义
      if (!multipleTypes.includes(normalizedJobType) && cronJob.jobId) {
        try {
          const jobResponse = await jaoApi.fetchJobById(cronJob.jobId)
          if (!isCurrent()) return
          const job = jobResponse.data || jobResponse
          if (job && job.params) {
            jobParams.value = job.params.map(param => ({
              ...param,
              defaultValue: normalizeParamDefaultValue(
                param,
                savedParams[param.name] ?? param.defaultValue
              )
            }))
          }
        } catch (error) {
          console.warn('获取运维工具参数失败:', error)
        }
      }
    } catch {
      if (isCurrent()) ElMessage.error(t('automation.schedule.detailFailed'))
    }
  }

  function resetPipelineParamsLoad() {
    pipelineLoadId++
    pipelineParamsLoading.value = false
    pipelineParamsError.value = ''
  }

  async function loadPipelineParams(jobId, isCurrent) {
    const loadId = ++pipelineLoadId
    const isLatest = () => loadId === pipelineLoadId && isCurrent()
    jobParams.value = []
    pipelineParamsLoading.value = true
    pipelineParamsError.value = ''
    try {
      const detail = unwrapPipelineData(await fetchPipelineDetail(jobId))
      if (!isLatest()) return null
      if (!detail?.model) throw new Error(t('automation.schedule.loadParamsRetry'))
      const savedParams = savedPipeline?.id === String(jobId) ? savedPipeline.params : {}
      jobParams.value = createPipelineCronParams(detail.model.variables, savedParams)
      return detail
    } catch (error) {
      if (isLatest()) {
        pipelineParamsError.value = extractPipelineErrorMessage(error, t('automation.schedule.loadParamsRetry'))
      }
      return null
    } finally {
      if (isLatest()) pipelineParamsLoading.value = false
    }
  }

  /**
   * 处理运维工具类型变更
   */
  async function handleJobTypeChange(jobType, isCurrent = () => true) {
    const normalizedJobType = normalizeCronJobType(jobType)

    resetPipelineParamsLoad()
    formData.value.jobType = normalizedJobType
    formData.value.jobId = ''
    multipleJobIds.value = []
    jobList.value = []

    const multipleTypes = ['audit', 'cmd', 'flows']
    isMultipleJobType.value = multipleTypes.includes(normalizedJobType)

    // 根据运维工具类型预设参数
    if (isAuditJobType(normalizedJobType)) {
      jobParams.value = [
        {
          name: 'annex_name',
          get label() { return t('automation.schedule.attachmentName') },
          get description() { return t('automation.schedule.attachmentName') },
          type: null,
          defaultValue: '',
          secret: false
        }
      ]
    } else if (normalizedJobType === 'cmd') {
      jobParams.value = [
        {
          name: 'hosts',
          get label() { return t('automation.schedule.host') },
          get description() { return t('automation.schedule.host') },
          type: 'host',
          defaultValue: [],
          secret: false
        }
      ]
    } else {
      jobParams.value = []
    }

    if (!normalizedJobType) return

    let loaded = true
    try {
      let response
      switch (normalizedJobType) {
        case 'script':
        case 'rest':
          response = await jaoApi.fetchJobsByType(normalizedJobType)
          if (!isCurrent()) return false
          jobList.value = response.data || response || []
          break
        case 'audit':
          response = await jaoApi.fetchCacJobs()
          if (!isCurrent()) return false
          jobList.value = response.data || response || []
          break
        case 'cmd':
          response = await jaoApi.fetchCmdJobs()
          if (!isCurrent()) return false
          jobList.value = response.data || response || []
          break
        case 'flows':
          response = await jaoApi.fetchFlowJobs()
          if (!isCurrent()) return false
          jobList.value = response.data || response || []
          break
        case 'pipeline': {
          const list = await fetchAllPipelines()
          if (!isCurrent()) return false
          jobList.value = list.map(p => ({
            ...p,
            id: String(p.id),
            title: p.name || p.id,
            name: p.name || p.id
          }))
          break
        }
      }
    } catch {
      if (isCurrent()) ElMessage.error(t('automation.schedule.listFailed'))
      loaded = false
    }

    await nextTick()
    if (!isCurrent()) return false
    formRef.value?.clearValidate?.('jobId')
    return loaded
  }

  /**
   * 处理运维工具变更
   */
  async function handleJobChange(jobId, isCurrent = () => true) {
    if (!jobId) return

    if (formData.value.jobType === 'pipeline') {
      return loadPipelineParams(jobId, () => isCurrent() && props.modelValue)
    }

    const multipleTypes = ['audit', 'cmd', 'flows']
    if (multipleTypes.includes(formData.value.jobType)) {
      return
    }

    try {
      const response = await jaoApi.fetchJobById(jobId)
      if (!isCurrent()) return null
      const job = response.data || response

      if (job && job.params) {
        jobParams.value = job.params.map(param => ({
          ...param,
          defaultValue: normalizeParamDefaultValue(param, param.defaultValue)
        }))
      }
      return job
    } catch (error) {
      if (isCurrent()) console.warn('获取运维工具参数失败:', error)
      return null
    }
  }

  async function initializeFromJob() {
    const source = props.initialJob && { id: props.initialJob.id, type: props.initialJob.type }
    if (!props.modelValue || props.editingId || !source) return
    const requestId = ++initializationId
    const isCurrent = () =>
      requestId === initializationId &&
      props.modelValue &&
      !props.editingId &&
      props.initialJob?.id === source.id &&
      props.initialJob?.type === source.type
    initializing.value = true
    initializationError.value = ''
    try {
      if (!source.id || !['script', 'rest'].includes(source.type)) {
        throw localizedInitializationError('automation.schedule.unsupportedQuickCreate')
      }
      const loaded = await handleJobTypeChange(source.type, isCurrent)
      if (!isCurrent()) return
      if (!loaded || !Array.isArray(jobList.value)) {
        throw localizedInitializationError('automation.schedule.loadOptionsRetry')
      }
      const selected = jobList.value.find(job => job.id === source.id)
      if (!selected || (selected.type && selected.type !== source.type)) {
        throw localizedInitializationError('automation.schedule.toolNotAvailable')
      }
      if (selected.needApprove || selected.isApproving) {
        throw localizedInitializationError('automation.schedule.approvalRequired')
      }
      const detail = await handleJobChange(selected.id, isCurrent)
      if (!isCurrent()) return
      if (
        !detail ||
        typeof detail !== 'object' ||
        Array.isArray(detail) ||
        (!detail.id && !detail.type && !Array.isArray(detail.params))
      ) {
        throw localizedInitializationError('automation.schedule.loadParamsRetry')
      }
      if (
        (detail.id && detail.id !== selected.id) ||
        (detail.type && detail.type !== source.type)
      ) {
        throw localizedInitializationError('automation.schedule.toolChanged')
      }
      if (detail.needApprove || detail.isApproving) {
        throw localizedInitializationError('automation.schedule.approvalRequired')
      }
      formData.value.jobId = selected.id
    } catch (error) {
      if (isCurrent()) {
        formData.value.jobId = ''
        jobParams.value = []
        initializationError.value = error.i18nKey ? message(error.i18nKey) : error.message || message('automation.schedule.loadToolRetry')
      }
    } finally {
      if (isCurrent()) initializing.value = false
    }
  }

  /**
   * 获取运维工具标签
   */
  function getJobLabel(job) {
    if (!job) return ''

    if (isAuditJobType(formData.value.jobType)) {
      return getAutomationToolTitle({ title: job.templateName }, t('automation.schedule.unnamedInspection'))
    }
    if (formData.value.jobType === 'cmd') {
      return getAutomationToolTitle({ name: job.name }, t('automation.schedule.unnamedCommand'))
    }
    if (formData.value.jobType === 'flows') {
      return getAutomationToolTitle({ name: job.name }, t('automation.schedule.unnamedFlow'))
    }
    return getAutomationToolTitle(job)
  }

  /**
   * 提交表单
   */
  async function handleSubmit() {
    if (submitting.value || initializing.value || initializationError.value) return
    if (pipelineParamsLoading.value || pipelineParamsError.value || pipelineFileUploading.value) return
    if (!formRef.value) return

    // 验证运维工具选择
    if (!isMultipleJobType.value && !formData.value.jobId) {
      ElMessage.warning(t('automation.schedule.selectExecutionTool'))
      return
    }
    if (isMultipleJobType.value && multipleJobIds.value.length === 0) {
      ElMessage.warning(t('automation.schedule.selectExecutionTool'))
      return
    }

    try {
      await formRef.value.validate((valid, fields) => {
        if (fields && fields.jobId) {
          delete fields.jobId
        }
      })
    } catch (error) {
      if (error.jobId && Object.keys(error).length === 1) {
        // 只有 jobId 验证失败，已经在上面手动检查过了
      } else {
        return
      }
    }

    // cmd类型必须填写运行参数
    if (formData.value.jobType === 'cmd') {
      const hostsParam = jobParams.value.find(p => p.name === 'hosts')
      if (!hostsParam || !hostsParam.defaultValue || hostsParam.defaultValue.length === 0) {
        ElMessage.warning(t('automation.schedule.paramsRequired'))
        return
      }
    }

    const isPipeline = formData.value.jobType === 'pipeline'
    const pipelineParams = isPipeline ? serializePipelineCronParams(jobParams.value) : null
    if (pipelineParams?.error) {
      ElMessage.warning(pipelineParams.error)
      return
    }

    submitting.value = true
    try {
      // 处理多选作业ID
      let finalJobId = formData.value.jobId
      if (isMultipleJobType.value && multipleJobIds.value.length > 0) {
        finalJobId = multipleJobIds.value.join(',')
      }

      // 构建jobParam
      const jobParam = pipelineParams?.jobParam || {}
      const multipleTypes = ['audit', 'cmd', 'flows']
      const needParams =
        multipleTypes.includes(formData.value.jobType) ||
        formData.value.jobType === 'script' ||
        formData.value.jobType === 'rest'

      if (
        needParams &&
        (multipleTypes.indexOf(formData.value.jobType) <= -1 ||
          formData.value.jobType === 'cmd' ||
          isAuditJobType(formData.value.jobType))
      ) {
        jobParams.value.forEach(param => {
          jobParam[param.name] =
            param.type === 'host' ? normalizeHostSelection(param.defaultValue) : param.defaultValue
        })
      }

      const payload = {
        ...formData.value,
        jobId: finalJobId,
        logOutput: formData.value.logOutput === '0',
        isEncrypt: formData.value.isEncrypt === '0',
        jobParam
      }

      if (props.editingId) {
        payload.id = props.editingId
        await jaoApi.updateCronJob(payload)
        ElMessage.success(t('automation.schedule.updated'))
      } else {
        await jaoApi.createCronJob(payload)
        ElMessage.success(t('automation.schedule.created'))
      }

      emit('success')
      emit('update:modelValue', false)
    } catch (error) {
      ElMessage.error(error?.message || t('automation.schedule.operationFailed'))
    } finally {
      submitting.value = false
    }
  }

  // 监听编辑ID变化，加载编辑数据
  watch(
    multipleJobIds,
    async newValue => {
      if (!isMultipleJobType.value) {
        return
      }

      formData.value.jobId = newValue.join(',')
      await nextTick()
      formRef.value?.clearValidate?.('jobId')
    },
    { deep: true }
  )

  watch(
    () => props.editingId,
    async newId => {
      if (newId && props.modelValue) {
        await loadEditData(newId)
      }
    },
    { immediate: true }
  )

  // 新建可选地带入当前工具；普通新建和编辑仍沿用原默认值与读取流程。
  watch(
    () => [props.modelValue, props.editingId, props.initialJob?.id, props.initialJob?.type],
    ([visible]) => {
      initializationId++
      if (!visible) resetPipelineParamsLoad()
      initializing.value = false
      initializationError.value = ''
      if (visible && !props.editingId) {
        resetForm()
        if (props.initialJob) void initializeFromJob()
      }
    },
    { immediate: true }
  )

  onBeforeUnmount(() => {
    initializationId++
    resetPipelineParamsLoad()
  })

  return {
    formRef,
    formData,
    formRules,
    submitting,
    initializing,
    initializationError,
    initializeFromJob,
    jobList,
    multipleJobIds,
    isMultipleJobType,
    jobParams,
    pipelineParamsLoading,
    pipelineParamsError,
    isFormValid,
    resetForm,
    loadEditData,
    handleJobTypeChange,
    handleJobChange,
    getJobLabel,
    handleSubmit
  }
}
