<template>
  <div class="ops-page-layout ops-page-layout--page-scroll yum-repo-page">
    <YumRepoOverviewSection
      :overview-data="overviewData"
      :loading="overviewLoading"
      v-model:selected-repo-id="selectedRepoId"
    />

    <el-tabs v-model="activeTab" class="yum-repo-tabs">
      <el-tab-pane label="仓库管理" name="repos">
        <YumRepoSourceTable
          :configs="configList"
          :sources="sourceList"
          :loading="loadingConfigs || batchCollecting"
          :collecting-config-id="collectingConfigId"
          :batch-collecting="batchCollecting"
          @refresh="handleRefresh"
          @collect="handleCollect"
          @collect-all="handleCollectAll"
          @open-packages="openPackagesTab"
          @open-compare="openCompareTab"
          @created="handleConfigCreated"
          @updated="handleConfigUpdated"
        />
      </el-tab-pane>

      <el-tab-pane label="采集与清单" name="packages" lazy>
        <YumRepoPackagesPanel
          :active="activeTab === 'packages'"
          :configs="configList"
          :repos="sourceList"
          v-model:selected-repo-id="selectedRepoId"
        />
      </el-tab-pane>

      <el-tab-pane label="补丁比对" name="compare" lazy>
        <YumRepoComparePanel
          :active="activeTab === 'compare'"
          :configs="configList"
          :repos="sourceList"
          :overview-data="overviewData"
          v-model:selected-repo-id="selectedRepoId"
          @refresh-overview="handleOverviewRefresh"
        />
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import YumRepoComparePanel from '../components/YumRepoComparePanel.vue'
import YumRepoOverviewSection from '../components/YumRepoOverviewSection.vue'
import YumRepoPackagesPanel from '../components/YumRepoPackagesPanel.vue'
import YumRepoSourceTable from '../components/YumRepoSourceTable.vue'
import { yumRepoApi } from '../api'
import {
  buildCollectedYumRepoSources,
  getCollectStatusValue,
  isCollectRunning,
  isYumRepoCollectSucceeded,
  normalizeYumConfigRecord,
  resolveYumConfigId,
  unwrapResponse
} from '../utils'

// 后端采集超过 30 分钟仍未结束会按 FAILED 返回，前端轮询稍微多等一会儿
const COLLECT_POLL_MAX_DURATION = 31 * 60 * 1000

// 前 1 分钟每 3s，5 分钟内每 10s，之后每 30s
function getCollectPollDelay(elapsed) {
  if (elapsed < 60 * 1000) return 3000
  if (elapsed < 5 * 60 * 1000) return 10000
  return 30000
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

const activeTab = ref('repos')
const loadingConfigs = ref(false)
const collectingConfigId = ref('')
const batchCollecting = ref(false)
const configList = ref([])
const sourceList = ref([])
const overviewLoading = ref(false)
const overviewData = ref(null)
const selectedConfigId = ref('')
const selectedRepoId = ref('')
let collectAllPollTimer = null
let disposed = false

function hasRunningConfig() {
  return configList.value.some(item => isCollectRunning(item))
}

function stopCollectAllPolling() {
  if (collectAllPollTimer) {
    clearTimeout(collectAllPollTimer)
    collectAllPollTimer = null
  }
}

function scheduleCollectAllPolling(startedAt = Date.now()) {
  stopCollectAllPolling()
  if (disposed || !hasRunningConfig()) return

  const elapsed = Date.now() - startedAt
  if (elapsed >= COLLECT_POLL_MAX_DURATION) {
    ElMessage.warning('仍有仓库在采集中，请稍后手动刷新')
    return
  }

  collectAllPollTimer = setTimeout(async () => {
    collectAllPollTimer = null
    try {
      const nextList = await fetchConfigList()
      if (disposed) return
      configList.value = nextList
      syncSelectedConfigId(selectedConfigId.value)
      syncSourceList(selectedRepoId.value)
      if (!hasRunningConfig()) {
        await loadOverview({ silent: true })
        return
      }
    } catch {
      // 网络抖动时继续下一轮
    }
    scheduleCollectAllPolling(startedAt)
  }, getCollectPollDelay(elapsed))
}

function isConfigCollectSucceeded(config) {
  return isYumRepoCollectSucceeded(normalizeYumConfigRecord(config))
}

async function fetchConfigList() {
  const response = await yumRepoApi.getConfigList()
  const data = unwrapResponse(response)
  return (Array.isArray(data) ? data : []).map(item => normalizeYumConfigRecord(item))
}

async function loadOverview(options = {}) {
  overviewLoading.value = !options.silent
  try {
    const response = await yumRepoApi.getCompareOverview()
    overviewData.value = unwrapResponse(response)
  } catch (error) {
    if (!options.silent) {
      console.error('加载 Yum 仓库补丁比对总览失败:', error)
      ElMessage.error('加载 Yum 仓库补丁比对总览失败')
    }
  } finally {
    overviewLoading.value = false
  }
}

function syncSelectedConfigId(preferredId = '') {
  const nextSelectedId = String(preferredId || selectedConfigId.value || '').trim()
  const hasCurrent = configList.value.some(item => resolveYumConfigId(item) === nextSelectedId)
  selectedConfigId.value = hasCurrent ? nextSelectedId : resolveYumConfigId(configList.value[0])
}

function syncSelectedRepoId(preferredId = '') {
  const nextSelectedId = String(
    preferredId || selectedRepoId.value || selectedConfigId.value || ''
  ).trim()
  const hasCurrent = configList.value.some(item => resolveYumConfigId(item) === nextSelectedId)
  selectedRepoId.value = hasCurrent ? nextSelectedId : resolveYumConfigId(configList.value[0])
}

function syncSourceList(preferredId = '') {
  sourceList.value = buildCollectedYumRepoSources(configList.value)
  syncSelectedRepoId(preferredId)
}

async function loadConfigs(preferredConfigId = '', preferredRepoId = '') {
  loadingConfigs.value = true
  try {
    configList.value = await fetchConfigList()
    syncSelectedConfigId(preferredConfigId)
    syncSourceList(preferredRepoId)
    await loadOverview({ silent: true })
  } catch (error) {
    console.error('加载 Yum 源配置失败:', error)
    ElMessage.error('加载 Yum 源配置失败')
    sourceList.value = []
  } finally {
    loadingConfigs.value = false
  }
}

async function handleRefresh() {
  await loadConfigs(selectedConfigId.value, selectedRepoId.value)
}

async function handleConfigCreated(newConfig) {
  await loadConfigs()
  await handleCollect(newConfig)
}

async function handleConfigUpdated(payload) {
  const nextConfig = payload?.config || null
  const configId = resolveYumConfigId(nextConfig)

  if (!payload?.baseurlChanged) {
    await loadConfigs(configId || selectedConfigId.value, selectedRepoId.value)
    return
  }

  await loadConfigs(configId)
  await handleCollect(nextConfig)
}

async function handleOverviewRefresh() {
  await loadOverview({ silent: true })
}

async function handleCollect(config) {
  const configId = resolveYumConfigId(config)
  if (!configId) return

  collectingConfigId.value = configId
  selectedConfigId.value = configId

  // 记下提交前的采集时间，用来排除轮询读到上一轮的结果
  const previousConfig =
    configList.value.find(item => resolveYumConfigId(item) === configId) || config
  const previousCollectAt = String(normalizeYumConfigRecord(previousConfig).lastCollectAt || '')

  try {
    const response = await yumRepoApi.collectPackages({ dcDataId: configId })
    const data = unwrapResponse(response) || {}
    selectedRepoId.value = configId

    ElMessage.info(data?.message || '采集任务已提交，正在等待采集完成…')

    await pollCollectThenCompare(configId, previousCollectAt)
  } catch (error) {
    if (disposed) return
    console.error('触发 Yum 仓库采集失败:', error)
    ElMessage.error('触发 Yum 仓库采集失败')
    await loadConfigs(configId, selectedRepoId.value)
  } finally {
    collectingConfigId.value = ''
  }
}

async function pollCollectThenCompare(configId, previousCollectAt = '') {
  const startedAt = Date.now()
  let observedRunning = false

  while (Date.now() - startedAt < COLLECT_POLL_MAX_DURATION) {
    await sleep(getCollectPollDelay(Date.now() - startedAt))
    if (disposed) return

    let currentConfig = null
    try {
      const configs = await fetchConfigList()
      if (disposed) return
      // 顺便刷新列表，让表格里的状态跟着变
      configList.value = configs
      syncSelectedConfigId(selectedConfigId.value)
      syncSourceList(selectedRepoId.value)
      currentConfig = configs.find(item => resolveYumConfigId(item) === configId) || null
    } catch {
      continue
    }

    if (!currentConfig) {
      continue
    }

    if (isCollectRunning(currentConfig)) {
      observedRunning = true
      continue
    }

    const cs = getCollectStatusValue(currentConfig)
    if (cs === 'NOT_COLLECTED' || cs === 'UNCOLLECTED') continue

    // 没见过 RUNNING 且采集时间没变，说明读到的还是上一轮的结果
    const currentCollectAt = String(currentConfig.lastCollectAt || '')
    if (!observedRunning && currentCollectAt === previousCollectAt) continue

    if (cs === 'SUCCESS' || cs === 'SUCCEEDED') {
      try {
        const compareResp = await yumRepoApi.compareScannedPatches({ dcDataId: configId })
        const compareData = unwrapResponse(compareResp)
        if (disposed) return
        if (compareData?.success === false) {
          const bizMsg = String(compareData?.message || '').trim()
          ElMessage.warning(`采集成功，但补丁比对失败：${bizMsg || '请手动执行比对'}`)
          await loadConfigs(configId, configId)
          return
        }
      } catch (err) {
        if (disposed) return
        console.error('触发补丁比对失败:', err)
        const errMsg = String(err?.response?.data?.message || err?.message || '').trim()
        ElMessage.warning(`采集成功，但补丁比对触发失败：${errMsg || '请手动执行比对'}`)
        await loadConfigs(configId, configId)
        return
      }
      await loadConfigs(configId, configId)
      ElMessage.success('采集完成，已自动继续比对并刷新列表')
      return
    }

    if (cs === 'FAILED') {
      const errMsg = String(currentConfig.lastErrorMessage || currentConfig.errorMessage || '').trim()
      ElMessage.error(`采集失败${errMsg ? `：${errMsg}` : '，请检查仓库地址是否可访问'}`)
      await loadConfigs(configId, configId)
      return
    }
  }

  if (disposed) return
  ElMessage.warning('采集等待超时，请稍后手动刷新')
  await loadConfigs(configId, configId)
}

async function handleCollectAll() {
  if (configList.value.length === 0) {
    ElMessage.warning('当前没有可采集的 YUM 源配置')
    return
  }

  batchCollecting.value = true

  try {
    const response = await yumRepoApi.collectAllPackages()
    const data = unwrapResponse(response) || {}
    await loadConfigs(selectedConfigId.value, selectedRepoId.value)
    scheduleCollectAllPolling()

    const successCount = Number(data.successCount || 0)
    const failCount = Number(data.failCount || 0)

    if (successCount > 0) {
      ElMessage.success(
        failCount > 0
          ? `已提交采集：成功 ${successCount} 条，失败 ${failCount} 条`
          : `已提交采集：共 ${successCount} 条`
      )
      return
    }

    ElMessage.warning(
      failCount > 0 ? `提交采集失败：共 ${failCount} 条失败` : '未提交任何采集任务'
    )
  } catch (error) {
    console.error('触发全部 Yum 仓库采集失败:', error)
    ElMessage.error('触发全部 Yum 仓库采集失败')
  } finally {
    batchCollecting.value = false
  }
}

function openPackagesTab(config) {
  const configId = resolveYumConfigId(config)
  selectedConfigId.value = configId

  if (!configId || !normalizeYumConfigRecord(config).sourceIds.length) {
    ElMessage.warning('该配置尚未触发采集，请先执行采集')
    return
  }

  selectedRepoId.value = configId
  activeTab.value = 'packages'
}

function openCompareTab(config) {
  const configId = resolveYumConfigId(config)
  selectedConfigId.value = configId
  if (!isConfigCollectSucceeded(config)) {
    ElMessage.warning('该配置暂无采集成功的数据，请先完成一次采集后再比对')
    return
  }

  if (!configId) {
    ElMessage.warning('该配置尚未生成可比对仓库，请先执行采集')
    return
  }

  selectedRepoId.value = configId
  activeTab.value = 'compare'
}

onMounted(async () => {
  await loadConfigs()
  scheduleCollectAllPolling()
})

onBeforeUnmount(() => {
  disposed = true
  stopCollectAllPolling()
})
</script>

<style scoped lang="scss">
.yum-repo-page {
  gap: 12px;
}

.yum-repo-tabs {
  :deep(.el-tabs__content),
  :deep(.el-tab-pane) {
    overflow: visible;
  }
}
</style>
