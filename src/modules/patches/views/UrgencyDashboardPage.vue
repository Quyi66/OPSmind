<template>
  <div ref="pageScrollRef" class="ops-page-layout ops-page-layout--page-scroll" :class="{ 'urgency-dashboard--english': isEnglish }">
    <!-- 选项卡 -->
    <el-tabs v-model="activeViewTab" class="dashboard-tabs">
      <!-- 标签页一：评估规则与统计 -->
      <el-tab-pane name="dashboard">
        <template #label>
          <i class="fas fa-list-alt me-1"></i>
          {{ t('patches.urgency.dashboardTab') }}
        </template>

        <!-- 4档统计大卡片 -->
        <div class="stats-cards-grid mb-3" v-loading="statsLoading">
          <div
            v-for="card in statCards"
            :key="card.key"
            class="stat-card"
            :class="['stat-card--' + card.type]"
            style="cursor: pointer;"
            @click="handleCardClick(card.key)"
          >
            <div class="stat-card__icon">
              <i :class="card.icon"></i>
            </div>
            <div class="stat-card__content">
              <div class="stat-card__value">{{ formatNumber(statistics[card.key]) }}</div>
              <div class="stat-card__label">{{ t(card.labelKey) }}</div>
              <div class="stat-card__desc">{{ t(card.descriptionKey) }}</div>
            </div>
          </div>
        </div>

        <!-- 规则配置区域 -->
        <div class="ops-section flex-table-container">
          <div class="table-header mb-2">
            <div class="table-title">
              <i class="fas fa-sliders-h text-primary me-2"></i>
              {{ t('patches.urgency.rulesTitle', { count: rules.length }) }}
            </div>
            <div class="rule-header-actions">
              <span class="text-muted fs-7">
                {{ t('patches.urgency.ruleFormula') }}
              </span>
              <el-button
                type="primary"
                size="small"
                :loading="recomputing"
                :disabled="recomputing"
                @click="handleRecomputeAll"
              >
                <el-icon><Refresh /></el-icon>
                {{ recomputing ? t('patches.urgency.recomputing') : t('patches.urgency.recomputeAll') }}
              </el-button>
              <el-button size="small" @click="downloadRuleTemplate">
                <i class="fas fa-download me-1"></i>
                {{ t('patches.urgency.downloadRuleTemplate') }}
              </el-button>
              <el-button type="primary" size="small" @click="openRuleImportDialog">
                <i class="fas fa-file-import me-1"></i>
                {{ t('patches.urgency.importRules') }}
              </el-button>
            </div>
          </div>

          <!-- 评估规则过滤工具栏 -->
          <div
            class="ops-filter-bar mb-2"
            style="
              padding: 8px 12px;
              display: flex;
              align-items: center;
              background: var(--el-fill-color-blank);
              border: 1px solid var(--el-border-color-lighter);
              border-radius: 4px;
            "
          >
            <el-form
              inline
              size="small"
              style="margin-bottom: 0; display: flex; flex-wrap: wrap; gap: 12px; width: 100%"
            >
              <el-form-item :label="t('patches.urgency.networkZone')" style="margin-bottom: 0; margin-right: 0">
                <el-select v-model="filterLocation" :style="{ width: isEnglish ? '220px' : '140px' }" :placeholder="t('common.all')">
                  <el-option value="all" :label="t('common.all')" />
                  <el-option value="互联网" :label="getNetworkZoneLabel('互联网')" />
                  <el-option value="外联网" :label="getNetworkZoneLabel('外联网')" />
                  <el-option value="内网环境、孤岛环境" :label="getNetworkZoneLabel('内网环境、孤岛环境')" />
                </el-select>
              </el-form-item>
              <el-form-item :label="t('patches.urgency.exploitability')" style="margin-bottom: 0; margin-right: 0">
                <el-select v-model="filterExploit" :style="{ width: isEnglish ? '168px' : '120px' }" :placeholder="t('common.all')">
                  <el-option value="all" :label="t('common.all')" />
                  <el-option value="可利用" :label="getExploitabilityLabel('可利用')" />
                  <el-option value="可检测" :label="getExploitabilityLabel('可检测')" />
                  <el-option value="尚不可利用" :label="getExploitabilityLabel('尚不可利用')" />
                </el-select>
              </el-form-item>
              <el-form-item :label="t('patches.urgency.riskLevel')" style="margin-bottom: 0; margin-right: 0">
                <el-select v-model="filterRiskLevel" style="width: 110px" :placeholder="t('common.all')">
                  <el-option value="all" :label="t('common.all')" />
                  <el-option value="特高危" :label="getRiskLevelLabel('特高危')" />
                  <el-option value="高危" :label="getRiskLevelLabel('高危')" />
                  <el-option value="中危" :label="getRiskLevelLabel('中危')" />
                  <el-option value="低危" :label="getRiskLevelLabel('低危')" />
                </el-select>
              </el-form-item>
              <el-form-item :label="t('patches.urgency.assessedUrgency')" style="margin-bottom: 0; margin-right: 0">
                <el-select v-model="filterUrgency" style="width: 110px" :placeholder="t('common.all')">
                  <el-option value="all" :label="t('common.all')" />
                  <el-option value="特急" :label="getUrgencyLabel('特急')" />
                  <el-option value="紧急" :label="getUrgencyLabel('紧急')" />
                  <el-option value="普通" :label="getUrgencyLabel('普通')" />
                  <el-option value="一般" :label="getUrgencyLabel('一般')" />
                </el-select>
              </el-form-item>
              <el-form-item :label="t('patches.urgency.ruleStatus')" style="margin-bottom: 0; margin-right: 0">
                <el-select v-model="filterEnabled" style="width: 110px" :placeholder="t('common.all')">
                  <el-option value="all" :label="t('common.all')" />
                  <el-option value="1" :label="t('patches.urgency.enabled')" />
                  <el-option value="0" :label="t('patches.urgency.disabled')" />
                </el-select>
              </el-form-item>
            </el-form>
          </div>

          <!-- 规则表格 -->
          <div class="ops-table-wrapper" v-loading="rulesLoading">
            <el-table
              class="rules-table natural-height-table"
              :data="filteredRules"
              style="width: 100%"
            >
              <template #empty>
                <el-empty :description="t('patches.urgency.noRules')" />
              </template>
              <el-table-column prop="id" :label="t('patches.urgency.ruleId')" width="90" />
              <el-table-column prop="location" :label="t('patches.urgency.assetNetworkZone')" :min-width="isEnglish ? 196 : 160">
                <template #default="{ row }">
                  <el-tag size="small" effect="plain" type="info">{{ getNetworkZoneLabel(row.location) }}</el-tag>
                </template>
              </el-table-column>
              <el-table-column prop="exploit" :label="t('patches.urgency.cveExploitability')" :width="isEnglish ? 154 : 130">
                <template #default="{ row }">
                  <el-tag
                    v-if="row.exploit"
                    size="small"
                    effect="light"
                    :type="getExploitTagType(row.exploit)"
                  >
                    {{ getExploitabilityLabel(row.exploit) }}
                  </el-tag>
                  <el-tag v-else size="small" effect="plain" type="info">{{ t('patches.urgency.wildcard') }}</el-tag>
                </template>
              </el-table-column>
              <el-table-column prop="riskLevel" :label="t('patches.urgency.cveRiskLevel')" width="130">
                <template #default="{ row }">
                  <el-tag size="small" effect="light" :type="getRiskTagType(row.riskLevel)">
                    {{ getRiskLevelLabel(row.riskLevel) }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column prop="urgency" :label="t('patches.urgency.cveUrgency')" :width="isEnglish ? 168 : 130">
                <template #default="{ row }">
                  <el-tag
                    v-if="row.urgency"
                    size="small"
                    round
                    effect="dark"
                    :type="getUrgencyTagType(row.urgency)"
                  >
                    {{ getUrgencyLabel(row.urgency) }}
                  </el-tag>
                  <span v-else class="text-muted">{{ t('patches.urgency.unmatched') }}</span>
                </template>
              </el-table-column>
              <el-table-column prop="enabled" :label="t('patches.urgency.enabledStatus')" width="110">
                <template #default="{ row }">
                  <el-tag :type="row.enabled === 1 ? 'success' : 'info'" size="small" round>
                    {{ row.enabled === 1 ? t('patches.urgency.enabled') : t('patches.urgency.disabled') }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column prop="updatedBy" :label="t('patches.urgency.updatedBy')" width="120" show-overflow-tooltip>
                <template #default="{ row }">
                  <span class="text-muted">{{ row.updatedBy || t('patches.cve.system') }}</span>
                </template>
              </el-table-column>
              <el-table-column prop="updatedAt" :label="t('patches.urgency.updatedAt')" width="180">
                <template #default="{ row }">
                  <span class="text-muted">{{ formatDateTime(row.updatedAt) }}</span>
                </template>
              </el-table-column>
              <el-table-column :label="t('common.actions')" width="100" fixed="right">
                <template #default="{ row }">
                  <el-button link type="primary" @click="handleEditRule(row)">{{ t('common.edit') }}</el-button>
                </template>
              </el-table-column>
            </el-table>
          </div>
        </div>
      </el-tab-pane>

      <!-- 标签页二：多 CVE 紧急度即时排查 -->
      <el-tab-pane name="lookup">
        <template #label>
          <i class="fas fa-search me-1"></i>
          {{ t('patches.urgency.lookupTab') }}
        </template>

        <!-- 输入区域 -->
        <div class="ops-section mb-2" style="padding: 12px 16px">
          <div class="lookup-input-bar">
            <div class="lookup-input-title mb-2">
              <i class="fas fa-search-plus text-primary me-2"></i>
              {{ t('patches.urgency.lookupInput') }}
            </div>
            <el-input
              v-model="lookupText"
              type="textarea"
              :rows="3"
              :placeholder="t('patches.urgency.lookupPlaceholder')"
              class="mb-2"
            />
            <div class="lookup-actions">
              <el-button type="primary" size="small" :loading="lookupLoading" @click="handleLookup">
                <i class="fas fa-search me-1"></i>
                {{ t('patches.urgency.runLookup') }}
              </el-button>
              <el-button
                type="success"
                size="small"
                :disabled="!lookupResults.length"
                :loading="exportLoading"
                @click="handleExportLookup"
              >
                <i class="fas fa-file-excel me-1"></i>
                {{ t('patches.windows.exportExcel') }}
              </el-button>
              <el-button size="small" @click="handleClearLookup">{{ t('patches.urgency.clearInput') }}</el-button>
            </div>
          </div>
        </div>

        <!-- 结果展示区域 -->
        <div class="ops-section flex-table-container">
          <div class="table-header mb-2">
            <div class="table-title">
              <i class="fas fa-table text-primary me-2"></i>
              {{ t('patches.urgency.lookupResults') }}
              <span v-if="lookupResults.length" class="text-muted fs-7">
                {{ t('patches.urgency.lookupSummary', { matches: lookupResults.length, cves: totalInputCves }) }}
              </span>
            </div>
          </div>

          <!-- 即时排查过滤工具栏 -->
          <div
            class="ops-filter-bar mb-2"
            style="
              padding: 8px 12px;
              display: flex;
              align-items: center;
              background: var(--el-fill-color-blank);
              border: 1px solid var(--el-border-color-lighter);
              border-radius: 4px;
            "
            v-if="lookupResults.length"
          >
            <el-form
              inline
              size="small"
              style="margin-bottom: 0; display: flex; flex-wrap: wrap; gap: 12px; width: 100%"
            >
              <el-form-item :label="t('patches.urgency.keywordMatch')" style="margin-bottom: 0; margin-right: 0">
                <el-input
                  v-model="lookupSearchQuery"
                  :placeholder="t('patches.urgency.searchCvesOrHosts')"
                  clearable
                  style="width: 220px"
                />
              </el-form-item>
              <el-form-item :label="t('patches.urgency.urgency')" style="margin-bottom: 0; margin-right: 0">
                <el-select v-model="lookupUrgencyFilter" style="width: 110px" :placeholder="t('common.all')">
                  <el-option value="all" :label="t('common.all')" />
                  <el-option value="特急" :label="getUrgencyLabel('特急')" />
                  <el-option value="紧急" :label="getUrgencyLabel('紧急')" />
                  <el-option value="普通" :label="getUrgencyLabel('普通')" />
                  <el-option value="一般" :label="getUrgencyLabel('一般')" />
                </el-select>
              </el-form-item>
              <el-form-item :label="t('patches.urgency.location')" style="margin-bottom: 0; margin-right: 0">
                <el-select v-model="lookupLocationFilter" :style="{ width: isEnglish ? '220px' : '140px' }" :placeholder="t('common.all')">
                  <el-option value="all" :label="t('common.all')" />
                  <el-option value="互联网" :label="getNetworkZoneLabel('互联网')" />
                  <el-option value="外联网" :label="getNetworkZoneLabel('外联网')" />
                  <el-option value="内网环境、孤岛环境" :label="getNetworkZoneLabel('内网环境、孤岛环境')" />
                </el-select>
              </el-form-item>
              <el-form-item :label="t('patches.linux.patchStatus')" style="margin-bottom: 0; margin-right: 0">
                <el-select
                  v-model="lookupPatchStatusFilter"
                  style="width: 130px"
                  :placeholder="t('common.all')"
                >
                  <el-option value="all" :label="t('common.all')" />
                  <el-option value="no_repair" :label="getPatchStatusLabel('no_repair')" />
                  <el-option value="is_repair" :label="getPatchStatusLabel('is_repair')" />
                  <el-option value="repairing" :label="t('patches.urgency.repairFilterInProgress')" />
                  <el-option value="repair_faild" :label="getPatchStatusLabel('repair_faild')" />
                </el-select>
              </el-form-item>
            </el-form>
          </div>

          <!-- 结果表格 -->
          <div class="ops-table-wrapper" v-loading="lookupLoading">
            <el-table
              class="lookup-table natural-height-table"
              :data="filteredLookupResults"
              style="width: 100%"
            >
              <el-table-column prop="cveId" :label="t('patches.linux.vulnId')" width="160">
                <template #default="{ row }">
                  <el-link
                    type="primary"
                    underline="never"
                    style="font-weight: 500"
                    @click="showCveDetail(row.cveId)"
                  >
                    {{ row.cveId }}
                  </el-link>
                </template>
              </el-table-column>
              <el-table-column prop="hostKey" :label="t('patches.urgency.hostIp')" width="150">
                <template #default="{ row }">
                  <el-link type="primary" underline="never" @click="goToHostDetail(row)">
                    {{ row.hostKey }}
                  </el-link>
                </template>
              </el-table-column>
              <el-table-column prop="osDistro" :label="t('selection.operatingSystem')" min-width="180" show-overflow-tooltip>
                <template #default="{ row }">
                  {{ row.osDistro }} {{ row.osVersion }} ({{ row.osArch }})
                </template>
              </el-table-column>
              <el-table-column prop="location" :label="t('patches.urgency.location')" min-width="150" show-overflow-tooltip>
                <template #default="{ row }">
                  <el-tag v-if="row.location" size="small" effect="plain" type="info">
                    {{ getNetworkZoneLabel(row.location) }}
                  </el-tag>
                  <span v-else class="text-muted">{{ t('patches.urgency.untagged') }}</span>
                </template>
              </el-table-column>
              <el-table-column prop="riskLevel" :label="t('patches.urgency.riskLevel')" width="100" align="center">
                <template #default="{ row }">
                  <el-tag size="small" effect="light" :type="getRiskTagType(row.riskLevel)">
                    {{ getRiskLevelLabel(row.riskLevel) }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column prop="urgency" :label="t('patches.urgency.cveUrgency')" :width="isEnglish ? 168 : 120" align="center">
                <template #default="{ row }">
                  <el-tag
                    v-if="row.urgency"
                    size="small"
                    round
                    effect="dark"
                    :type="getUrgencyTagType(row.urgency)"
                  >
                    {{ getUrgencyLabel(row.urgency) }}
                  </el-tag>
                  <span v-else class="text-muted">{{ t('patches.urgency.unmatched') }}</span>
                </template>
              </el-table-column>
              <el-table-column prop="cvss" label="CVSS" width="80" align="center">
                <template #default="{ row }">
                  <span :class="{ 'text-danger fw-bold': row.cvss >= 9.0 }">
                    {{ row.cvss || '-' }}
                  </span>
                </template>
              </el-table-column>
              <el-table-column prop="patchId" :label="t('patches.catalog.patchId')" width="160" show-overflow-tooltip>
                <template #default="{ row }">
                  <div v-if="row.patchId" style="display: flex; flex-wrap: wrap; gap: 4px; align-items: center;">
                    <template v-for="(pId, index) in getPatchIds(row.patchId)" :key="pId">
                      <el-link
                        type="primary"
                        underline="never"
                        style="font-weight: 500"
                        @click="showPatchDetail(pId, row.osDistro)"
                      >
                        {{ pId }}
                      </el-link>
                      <span v-if="index < getPatchIds(row.patchId).length - 1" class="text-muted" style="margin-right: 4px;">,</span>
                    </template>
                  </div>
                  <span v-else>-</span>
                </template>
              </el-table-column>
              <el-table-column prop="patchStatus" :label="t('patches.linux.patchStatus')" :width="isEnglish ? 140 : 110" align="center">
                <template #default="{ row }">
                  <el-tag size="small" round :type="getPatchStatusTagType(row.patchStatus)">
                    {{ getPatchStatusLabel(row.patchStatus) }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column
                prop="affectedPkgs"
                :label="t('patches.cve.affectedPackages')"
                min-width="200"
                show-overflow-tooltip
              >
                <template #default="{ row }">
                  <span>{{ row.affectedPkgs || '-' }}</span>
                </template>
              </el-table-column>
              <el-table-column prop="scanDate" :label="t('patches.linux.scanTime')" width="180">
                <template #default="{ row }">
                  <span class="text-muted">{{ formatDateTime(row.scanDate) }}</span>
                </template>
              </el-table-column>
            </el-table>
          </div>
        </div>
      </el-tab-pane>

      <!-- 标签页三：漏洞紧急度明细 -->
      <el-tab-pane name="urgencyList">
        <template #label>
          <i class="fas fa-list me-1"></i>
          {{ t('patches.urgency.detailsTab') }}
        </template>

        <!-- 列表页过滤栏 -->
        <div
          class="ops-filter-bar mb-2"
          style="
            padding: 8px 12px;
            display: flex;
            align-items: center;
            background: var(--el-fill-color-blank);
            border: 1px solid var(--el-border-color-lighter);
            border-radius: 4px;
          "
        >
          <el-form
            inline
            size="small"
            style="margin-bottom: 0; display: flex; flex-wrap: wrap; gap: 12px; width: 100%"
          >
            <el-form-item :label="t('patches.urgency.cveUrgency')" style="margin-bottom: 0; margin-right: 0">
              <el-select v-model="listUrgency" style="width: 110px" @change="handleListUrgencyChange">
                <el-option value="all" :label="t('common.all')" />
                <el-option value="特急" :label="getUrgencyLabel('特急')" />
                <el-option value="紧急" :label="getUrgencyLabel('紧急')" />
                <el-option value="普通" :label="getUrgencyLabel('普通')" />
                <el-option value="一般" :label="getUrgencyLabel('一般')" />
              </el-select>
            </el-form-item>
          </el-form>
        </div>

        <!-- 列表表格 -->
        <div class="ops-section flex-table-container">
          <div class="ops-table-wrapper" v-loading="listLoading">
            <el-table
              class="lookup-table list-table natural-height-table"
              :data="listResults"
              style="width: 100%"
            >
              <el-table-column prop="cveId" :label="t('patches.linux.vulnId')" min-width="160">
                <template #default="{ row }">
                  <el-link
                    type="primary"
                    underline="never"
                    style="font-weight: 500"
                    @click="showCveDetail(row.cveId)"
                  >
                    {{ row.cveId }}
                  </el-link>
                </template>
              </el-table-column>

              <el-table-column prop="hostKey" :label="t('patches.urgency.hostIp')" width="150">
                <template #default="{ row }">
                  <el-link type="primary" underline="never" @click="goToHostDetail(row)">
                    {{ row.hostKey }}
                  </el-link>
                </template>
              </el-table-column>

              <el-table-column prop="osDistro" :label="t('selection.operatingSystem')" min-width="180" show-overflow-tooltip>
                <template #default="{ row }">
                  {{ row.osDistro }} {{ row.osVersion }} ({{ row.osArch }})
                </template>
              </el-table-column>

              <el-table-column prop="location" :label="t('patches.urgency.location')" min-width="150" show-overflow-tooltip>
                <template #default="{ row }">
                  <el-tag v-if="row.location" size="small" effect="plain" type="info">
                    {{ getNetworkZoneLabel(row.location) }}
                  </el-tag>
                  <span v-else class="text-muted">{{ t('patches.urgency.untagged') }}</span>
                </template>
              </el-table-column>

              <el-table-column prop="riskLevel" :label="t('patches.urgency.riskLevel')" width="100" align="center">
                <template #default="{ row }">
                  <el-tag size="small" effect="light" :type="getRiskTagType(row.riskLevel)">
                    {{ getRiskLevelLabel(row.riskLevel) }}
                  </el-tag>
                </template>
              </el-table-column>

              <el-table-column prop="urgency" :label="t('patches.urgency.urgency')" width="120" align="center">
                <template #default="{ row }">
                  <el-tag
                    v-if="row.urgency"
                    size="small"
                    round
                    effect="dark"
                    :type="getUrgencyTagType(row.urgency)"
                  >
                    {{ getUrgencyLabel(row.urgency) }}
                  </el-tag>
                  <span v-else class="text-muted">{{ t('patches.urgency.unmatched') }}</span>
                </template>
              </el-table-column>

              <el-table-column prop="patchStatus" :label="t('patches.linux.patchStatus')" :width="isEnglish ? 140 : 130" align="center">
                <template #default="{ row }">
                  <el-tag size="small" round :type="getPatchStatusTagType(row.patchStatus)">
                    {{ getPatchStatusLabel(row.patchStatus) }}
                  </el-tag>
                </template>
              </el-table-column>

              <el-table-column prop="patchId" :label="t('patches.catalog.patchId')" min-width="180" show-overflow-tooltip>
                <template #default="{ row }">
                  <div v-if="row.patchId" style="display: flex; flex-wrap: wrap; gap: 4px; align-items: center;">
                    <template v-for="(pId, index) in getPatchIds(row.patchId)" :key="pId">
                      <el-link
                        type="primary"
                        underline="never"
                        style="font-weight: 500"
                        @click="showPatchDetail(pId, row.osDistro)"
                      >
                        {{ pId }}
                      </el-link>
                      <span v-if="index < getPatchIds(row.patchId).length - 1" class="text-muted" style="margin-right: 4px;">,</span>
                    </template>
                  </div>
                  <span v-else>-</span>
                </template>
              </el-table-column>

              <el-table-column prop="scanDate" :label="t('patches.linux.scanTime')" width="170">
                <template #default="{ row }">
                  <span class="text-muted">{{ formatDateTime(row.scanDate) }}</span>
                </template>
              </el-table-column>
            </el-table>
          </div>

          <!-- 分页组件 -->
          <div class="pagination-container mt-2" style="display: flex; justify-content: flex-end;">
            <el-pagination
              v-model:current-page="listCurrentPage"
              v-model:page-size="listPageSize"
              :page-sizes="[10, 20, 50, 100, 200]"
              layout="total, sizes, prev, pager, next, jumper"
              :total="listTotal"
              @size-change="handleListSizeChange"
              @current-change="handleListCurrentChange"
            />
          </div>
        </div>
      </el-tab-pane>

      <!-- 标签页四：CVE 文件导入比对 -->
      <el-tab-pane name="cveImport" lazy>
        <template #label>
          <i class="fas fa-file-import me-1"></i>
          {{ t('patches.urgency.importTab') }}
        </template>

        <CveImportPage />
      </el-tab-pane>
    </el-tabs>

    <!-- 全量重算对话框 -->
    <el-dialog
      v-model="recomputeDialogVisible"
      :title="t('patches.urgency.recomputeTitle')"
      width="460px"
      :close-on-click-modal="false"
      :close-on-press-escape="false"
    >
      <div class="recompute-warning mb-3">
        <el-alert
          :title="t('patches.urgency.recomputeWarning')"
          type="warning"
          :description="t('patches.urgency.recomputeDescription', { count: rules.length })"
          :closable="false"
          show-icon
        />
      </div>
      <template #footer>
        <el-button @click="recomputeDialogVisible = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :loading="recomputing" @click="executeRecompute">
          {{ t('patches.urgency.startRecompute') }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 规则导入对话框 -->
    <el-dialog
      v-model="ruleImportDialogVisible"
      :title="t('patches.urgency.importTitle')"
      width="560px"
      destroy-on-close
      @closed="resetRuleImport"
      :close-on-click-modal="false"
      :close-on-press-escape="false"
    >
      <el-alert
        :title="t('patches.urgency.importWarning')"
        :description="t('patches.urgency.importDescription')"
        type="warning"
        :closable="false"
        show-icon
        class="mb-3"
      />
      <el-upload
        ref="ruleUploadRef"
        drag
        action=""
        :auto-upload="false"
        :limit="1"
        accept=".xlsx,.xls"
        :file-list="ruleFileList"
        :on-change="handleRuleFileChange"
        :on-remove="handleRuleFileRemove"
      >
        <i class="fas fa-file-excel rule-upload-icon"></i>
        <div class="el-upload__text">
          {{ t('patches.urgency.dropRuleFile') }}
          <em>{{ t('patches.urgency.chooseFile') }}</em>
        </div>
        <template #tip>
          <div class="el-upload__tip">
            {{ t('patches.urgency.ruleFileHint') }}
          </div>
        </template>
      </el-upload>
      <template #footer>
        <el-button @click="ruleImportDialogVisible = false">{{ t('common.cancel') }}</el-button>
        <el-button
          type="primary"
          :loading="ruleImporting"
          :disabled="!ruleImportFile"
          @click="submitRuleImport"
        >
          {{ t('patches.urgency.confirmReplaceImport') }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 规则编辑对话框 -->
    <el-dialog
      v-model="editDialogVisible"
      :title="t('patches.urgency.editRule')"
      :width="isEnglish ? 'min(560px, calc(100vw - 32px))' : '480px'"
      destroy-on-close
      :close-on-click-modal="false"
      :close-on-press-escape="false"
    >
      <el-form :model="editForm" :label-width="isEnglish ? '156px' : '120px'">
        <el-form-item :label="t('patches.urgency.assetNetworkZone')">
          <el-tag type="info" effect="plain" style="filter: grayscale(100%);">{{ getNetworkZoneLabel(editForm.location) }}</el-tag>
        </el-form-item>
        <el-form-item :label="t('patches.urgency.cveExploitability')">
          <el-tag type="info" effect="plain" style="filter: grayscale(100%);">{{ getExploitabilityLabel(editForm.exploit) }}</el-tag>
        </el-form-item>
        <el-form-item :label="t('patches.urgency.cveRiskLevel')">
          <el-tag type="info" effect="plain" style="filter: grayscale(100%);">{{ getRiskLevelLabel(editForm.riskLevel) }}</el-tag>
        </el-form-item>
        <el-form-item :label="t('patches.urgency.cveUrgency')">
          <el-select v-model="editForm.urgency" style="width: 100%">
            <el-option value="特急" :label="getUrgencyLabel('特急')" />
            <el-option value="紧急" :label="getUrgencyLabel('紧急')" />
            <el-option value="普通" :label="getUrgencyLabel('普通')" />
            <el-option value="一般" :label="getUrgencyLabel('一般')" />
          </el-select>
        </el-form-item>
        <el-form-item :label="t('patches.urgency.enabledStatus')">
          <el-switch
            v-model="editForm.enabled"
            :active-value="1"
            :inactive-value="0"
            :active-text="t('patches.urgency.enable')"
            :inactive-text="t('patches.urgency.disable')"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editDialogVisible = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :loading="saving" @click="saveRule">{{ t('patches.urgency.saveRule') }}</el-button>
      </template>
    </el-dialog>

    <!-- CVE 详情弹窗 -->
    <el-dialog
      v-model="cveDetailVisible"
      :title="t('patches.cve.vulnerabilityDetails')"
      width="90%"
      destroy-on-close
      :close-on-click-modal="true"
    >
      <div
        style="
          max-height: calc(100vh - 200px);
          overflow-y: auto;
          margin: -10px -20px -20px;
          padding: 10px 20px 20px;
        "
      >
        <CveDetail
          :cve-id="selectedCveId"
          :hide-breadcrumb="true"
          :host-back-label="t('patches.urgency.hostBack')"
          host-back-route-name="patches-urgencyDashboard"
          :host-back-route-query="cveDetailHostBackRouteQuery"
        />
      </div>
    </el-dialog>

    <!-- 补丁详情弹窗 -->
    <PatchDetailDialog
      v-model="patchDetailVisible"
      :patch-data="patchDetailData"
      :loading="patchDetailLoading"
      :os-distro="currentPatchOsDistro"
    />
  </div>
</template>

<script setup>
import { currentLocale, t } from '@/core/i18n'
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { formatDateTime } from '@/utils/date'
import { Refresh } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { urgencyApi, patchScanApi } from '../api'
import { downloadUrgencyRuleTemplate } from '../utils/urgencyRuleTemplate'
import CveImportPage from './CveImportPage.vue'
import CveDetail from '../components/cve/details/CveDetail.vue'
import PatchDetailDialog from '../components/host-detail/dialogs/PatchDetailDialog.vue'
import { getExploitabilityLabel, getNetworkZoneLabel, getRiskLevelLabel, getUrgencyLabel, getUrgencyTagType } from '../utils/urgencyPresentation'

const router = useRouter()
const route = useRoute()
const pageScrollRef = ref()
const isEnglish = computed(() => currentLocale.value === 'en-US')

// 标签页状态
const activeViewTab = ref('dashboard') // dashboard | lookup | urgencyList | cveImport

// 看板统计状态
const statsLoading = ref(false)
const statistics = ref({
  特急: 0,
  紧急: 0,
  普通: 0,
  一般: 0,
  未知: 0
})

// 看板统计卡片定义
const statCards = [
  {
    key: '特急',
    labelKey: 'patches.urgency.cards.immediate',
    type: 'danger',
    icon: 'fas fa-radiation text-danger',
    descriptionKey: 'patches.urgency.cards.immediateDescription'
  },
  {
    key: '紧急',
    labelKey: 'patches.urgency.cards.urgent',
    type: 'warning',
    icon: 'fas fa-exclamation-triangle text-warning',
    descriptionKey: 'patches.urgency.cards.urgentDescription'
  },
  {
    key: '普通',
    labelKey: 'patches.urgency.cards.standard',
    type: 'primary',
    icon: 'fas fa-shield-alt text-primary',
    descriptionKey: 'patches.urgency.cards.standardDescription'
  },
  {
    key: '一般',
    labelKey: 'patches.urgency.cards.routine',
    type: 'info',
    icon: 'fas fa-info-circle text-info',
    descriptionKey: 'patches.urgency.cards.routineDescription'
  }
]

// 规则列表状态
const rulesLoading = ref(false)
const rules = ref([])
const ruleImportDialogVisible = ref(false)
const ruleImporting = ref(false)
const ruleUploadRef = ref()
const ruleFileList = ref([])
const ruleImportFile = ref(null)

// 评估规则过滤条件
const filterLocation = ref('all')
const filterExploit = ref('all')
const filterRiskLevel = ref('all')
const filterUrgency = ref('all')
const filterEnabled = ref('all')

// 即时排查过滤条件
const lookupSearchQuery = ref('')
const lookupUrgencyFilter = ref('all')
const lookupLocationFilter = ref('all')
const lookupPatchStatusFilter = ref('all')

// 重算控制
const recomputing = ref(false)
const recomputeDialogVisible = ref(false)
let recomputeStatusTimer = null

// 编辑规则
const editDialogVisible = ref(false)
const saving = ref(false)
const editForm = reactive({
  id: null,
  location: '',
  exploit: '',
  riskLevel: '',
  urgency: '一般',
  enabled: 1
})

// 多 CVE 即时排查工作区状态
const lookupText = ref('')
const lookupLoading = ref(false)
const exportLoading = ref(false)
const lookupResults = ref([])
const totalInputCves = ref(0)

// 漏洞紧急度明细列表状态
const listLoading = ref(false)
const listResults = ref([])
const listTotal = ref(0)
const listCurrentPage = ref(1)
const listPageSize = ref(20)
const listUrgency = ref('all')

// CVE 详情弹窗控制
const cveDetailVisible = ref(false)
const selectedCveId = ref('')
// 点击 CVE 链接时实时快照下来的页面状态，用于主机详情页"返回"时还原
// 不用 computed 是因为 computed 仅依赖响应式状态，DOM 滚动位置无法触发重算
const cveDetailHostBackRouteQuery = ref('')

function showCveDetail(cveId) {
  selectedCveId.value = cveId
  cveDetailHostBackRouteQuery.value = snapshotHostBackRouteQuery()
  cveDetailVisible.value = true
}

// 补丁详情弹窗控制
const patchDetailVisible = ref(false)
const patchDetailLoading = ref(false)
const patchDetailData = ref({})
const currentPatchOsDistro = ref('')

function getPatchIds(patchIdStr) {
  if (!patchIdStr) return []
  return String(patchIdStr)
    .split(/[,;]/)
    .map(s => s.trim())
    .filter(Boolean)
}

async function showPatchDetail(rowOrPatchId, optionalOsDistro = null) {
  let patchId = ''
  let osDistro = ''
  if (typeof rowOrPatchId === 'object' && rowOrPatchId !== null) {
    patchId = rowOrPatchId.patchId
    osDistro = rowOrPatchId.osDistro || ''
  } else {
    patchId = rowOrPatchId
    osDistro = optionalOsDistro || ''
  }

  if (!patchId) return

  patchDetailVisible.value = true
  patchDetailLoading.value = true
  patchDetailData.value = {}
  currentPatchOsDistro.value = osDistro

  try {
    const response = await patchScanApi.getPatchDetail({ patch_id: patchId })
    const records = response?.data?.records || response?.records || []
    if (records.length > 0) {
      patchDetailData.value = records[0]
    } else {
      ElMessage.warning(t('patches.urgency.patchMissing'))
      patchDetailVisible.value = false
    }
  } catch (error) {
    console.error('Failed to load patch detail:', error)
    ElMessage.error(t('patches.urgency.patchReadFailed'))
    patchDetailVisible.value = false
  } finally {
    patchDetailLoading.value = false
  }
}

// 抓取当前页面状态（含页面滚动位置）并序列化为路由 query 字符串
// 在打开 CVE 详情弹窗或跳转主机详情的瞬间调用一次
function snapshotHostBackRouteQuery() {
  const scrollTop = pageScrollRef.value?.scrollTop || 0

  return JSON.stringify({
    activeViewTab: activeViewTab.value,
    filterLocation: filterLocation.value,
    filterExploit: filterExploit.value,
    filterRiskLevel: filterRiskLevel.value,
    filterUrgency: filterUrgency.value,
    filterEnabled: filterEnabled.value,
    lookupText: lookupText.value,
    lookupSearchQuery: lookupSearchQuery.value,
    lookupUrgencyFilter: lookupUrgencyFilter.value,
    lookupLocationFilter: lookupLocationFilter.value,
    lookupPatchStatusFilter: lookupPatchStatusFilter.value,
    listUrgency: listUrgency.value,
    listCurrentPage: listCurrentPage.value,
    listPageSize: listPageSize.value,
    scrollTop
  })
}

// 监听路由参数变化，就地恢复页面状态与滚动条
watch(
  () => route.query,
  async query => {
    if (query.activeViewTab) {
      activeViewTab.value = query.activeViewTab
    } else if (query.view === 'detail' && query.batchId) {
      activeViewTab.value = 'cveImport'
    }
    if (query.filterLocation) filterLocation.value = query.filterLocation
    if (query.filterExploit) filterExploit.value = query.filterExploit
    if (query.filterRiskLevel) filterRiskLevel.value = query.filterRiskLevel
    if (query.filterUrgency) filterUrgency.value = query.filterUrgency
    if (query.filterEnabled) filterEnabled.value = query.filterEnabled

    if (query.lookupText !== undefined) {
      lookupText.value = query.lookupText || ''
    }
    if (query.lookupSearchQuery) lookupSearchQuery.value = query.lookupSearchQuery
    if (query.lookupUrgencyFilter) lookupUrgencyFilter.value = query.lookupUrgencyFilter
    if (query.lookupLocationFilter) lookupLocationFilter.value = query.lookupLocationFilter
    if (query.lookupPatchStatusFilter) lookupPatchStatusFilter.value = query.lookupPatchStatusFilter

    // 漏洞紧急度下钻明细状态恢复
    if (query.listUrgency) listUrgency.value = query.listUrgency
    if (query.listCurrentPage) listCurrentPage.value = Number(query.listCurrentPage)
    if (query.listPageSize) listPageSize.value = Number(query.listPageSize)

    // 如果是即时排查 tab，且输入框有值但 lookupResults 为空，且我们有之前的 lookupText，自动触发一次排查
    if (activeViewTab.value === 'lookup' && lookupText.value && lookupResults.value.length === 0) {
      await handleLookup(true)
    }

    // 如果是漏洞紧急度明细 tab，自动加载数据
    if (activeViewTab.value === 'urgencyList') {
      await fetchUrgencyPageData()
    }

    // 恢复页面滚动位置
    if (query.scrollTop) {
      nextTick(() => {
        setTimeout(() => {
          if (pageScrollRef.value) {
            pageScrollRef.value.scrollTop = Number(query.scrollTop)
          }
        }, 150)
      })
    }
  },
  { immediate: true }
)

// 排序后的规则
const sortedRules = computed(() => {
  if (!rules.value || rules.value.length === 0) return []

  // 排序权重映射
  const riskWeight = { 特高危: 4, 高危: 3, 中危: 2, 低危: 1 }

  return [...rules.value].sort((a, b) => {
    // 1. location 升序
    const locCompare = (a.location || '').localeCompare(b.location || '', 'zh')
    if (locCompare !== 0) return locCompare

    // 2. riskLevel 降序
    const aRisk = riskWeight[a.riskLevel] || 0
    const bRisk = riskWeight[b.riskLevel] || 0
    if (bRisk !== aRisk) return bRisk - aRisk

    // 3. exploit 升序
    return (a.exploit || '').localeCompare(b.exploit || '', 'zh')
  })
})

// 过滤后的规则
const filteredRules = computed(() => {
  let list = sortedRules.value || []
  if (filterLocation.value !== 'all') {
    list = list.filter(item => item.location === filterLocation.value)
  }
  if (filterExploit.value !== 'all') {
    list = list.filter(item => item.exploit === filterExploit.value)
  }
  if (filterRiskLevel.value !== 'all') {
    list = list.filter(item => item.riskLevel === filterRiskLevel.value)
  }
  if (filterUrgency.value !== 'all') {
    list = list.filter(item => item.urgency === filterUrgency.value)
  }
  if (filterEnabled.value !== 'all') {
    const val = Number(filterEnabled.value)
    list = list.filter(item => item.enabled === val)
  }
  return list
})

// 过滤后的即时排查诊断结果
const filteredLookupResults = computed(() => {
  let list = lookupResults.value || []
  if (lookupSearchQuery.value && lookupSearchQuery.value.trim()) {
    const q = lookupSearchQuery.value.trim().toLowerCase()
    list = list.filter(item => {
      const cveMatch = (item.cveId || '').toLowerCase().includes(q)
      const ipMatch = (item.hostKey || '').toLowerCase().includes(q)
      return cveMatch || ipMatch
    })
  }
  if (lookupUrgencyFilter.value !== 'all') {
    list = list.filter(item => item.urgency === lookupUrgencyFilter.value)
  }
  if (lookupLocationFilter.value !== 'all') {
    list = list.filter(item => item.location === lookupLocationFilter.value)
  }
  if (lookupPatchStatusFilter.value !== 'all') {
    list = list.filter(item => item.patchStatus === lookupPatchStatusFilter.value)
  }
  return list
})

// 加载统计信息
async function loadStatistics() {
  statsLoading.value = true
  try {
    const res = await urgencyApi.getStatistics()
    statistics.value = res?.data || res || { 特急: 0, 紧急: 0, 普通: 0, 一般: 0, 未知: 0 }
  } catch (error) {
    console.error('加载紧急度统计失败:', error)
  } finally {
    statsLoading.value = false
  }
}

// 加载评估规则
async function loadRules() {
  rulesLoading.value = true
  try {
    const res = await urgencyApi.getRules()
    rules.value = res?.data || res || []
  } catch (error) {
    console.error('加载规则列表失败:', error)
    ElMessage.error(t('patches.urgency.rulesLoadFailed'))
  } finally {
    rulesLoading.value = false
  }
}

function downloadRuleTemplate() {
  downloadUrgencyRuleTemplate(t('patches.urgency.ruleTemplateFilename'))
}

function openRuleImportDialog() {
  resetRuleImport()
  ruleImportDialogVisible.value = true
}

function handleRuleFileChange(uploadFile, uploadFiles) {
  if (!/\.(xlsx|xls)$/i.test(uploadFile.name || '')) {
    ElMessage.warning(t('patches.urgency.invalidRuleFile'))
    ruleUploadRef.value?.clearFiles()
    ruleFileList.value = []
    ruleImportFile.value = null
    return
  }

  ruleFileList.value = uploadFiles.slice(-1)
  ruleImportFile.value = uploadFile.raw || null
}

function handleRuleFileRemove() {
  ruleFileList.value = []
  ruleImportFile.value = null
}

function resetRuleImport() {
  ruleUploadRef.value?.clearFiles()
  ruleFileList.value = []
  ruleImportFile.value = null
  ruleImporting.value = false
}

async function submitRuleImport() {
  if (!ruleImportFile.value) {
    ElMessage.warning(t('patches.urgency.selectRuleFile'))
    return
  }

  try {
    await ElMessageBox.confirm(
      t('patches.urgency.replaceConfirm', { count: rules.value.length }),
      t('patches.urgency.replaceTitle'),
      {
        closeOnClickModal: false,
        closeOnPressEscape: false,
        confirmButtonText: t('patches.urgency.confirmImport'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
  } catch {
    return
  }

  ruleImporting.value = true
  try {
    const response = await urgencyApi.importRules(ruleImportFile.value)
    const result = response?.data || response || {}
    ruleImportDialogVisible.value = false
    await loadRules()
    ElMessage.success(
      t('patches.urgency.importSuccess', { imported: result.imported || 0, replaced: result.replaced || 0 })
    )
  } catch (error) {
    console.error('导入紧急程度规则失败:', error)
    ElMessage.error(
      error?.response?.data?.error ||
        error?.response?.data?.message ||
        t('patches.urgency.importFailed')
    )
  } finally {
    ruleImporting.value = false
  }
}

// 格式化数字
function formatNumber(val) {
  return typeof val === 'number' ? val.toLocaleString(currentLocale.value) : val || 0
}



// 标签颜色映射
function getExploitTagType(exploit) {
  if (exploit === '可利用') return 'danger'
  if (exploit === '可检测') return 'warning'
  return 'info'
}

// 风险等级颜色映射
function getRiskTagType(riskLevel) {
  if (riskLevel === '特高危' || riskLevel === '严重') return 'danger'
  if (riskLevel === '高危' || riskLevel === '重要') return 'warning'
  if (riskLevel === '中危' || riskLevel === '中等') return 'primary'
  return 'info'
}

const patchStatusLabelKeys = new Map([
  ['no_repair', 'patches.urgency.patchStatuses.notRepaired'],
  ['is_repair', 'patches.urgency.patchStatuses.repaired'],
  ['repairing', 'patches.urgency.patchStatuses.repairing'],
  ['repair_faild', 'patches.urgency.patchStatuses.repairFailed'],
  ['rolling_back', 'patches.urgency.patchStatuses.rollingBack'],
  ['rolling_back_faild', 'patches.urgency.patchStatuses.rollbackFailed'],
  ['rolling_back_success', 'patches.urgency.patchStatuses.rollbackSucceeded'],
  ['is_repair_artificial', 'patches.urgency.patchStatuses.manuallyRepaired']
])

function getPatchStatusLabel(status) {
  const key = patchStatusLabelKeys.get(status)
  return key ? t(key) : status || '-'
}

function getPatchStatusTagType(status) {
  const map = {
    is_repair: 'success',
    no_repair: 'danger',
    repairing: 'warning',
    repair_faild: 'danger',
    rolling_back: 'warning',
    rolling_back_faild: 'danger',
    rolling_back_success: 'success',
    is_repair_artificial: 'info'
  }
  return map[status] || 'info'
}

// 打开全量重算弹窗
function handleRecomputeAll() {
  recomputeDialogVisible.value = true
}

function stopRecomputeStatusPolling() {
  if (recomputeStatusTimer) {
    clearTimeout(recomputeStatusTimer)
    recomputeStatusTimer = null
  }
}

function scheduleRecomputeStatusPolling() {
  stopRecomputeStatusPolling()
  recomputeStatusTimer = setTimeout(() => {
    pollRecomputeStatus({ notifyCompletion: true })
  }, 3000)
}

function refreshUrgencyResults() {
  loadStatistics()
  if (activeViewTab.value === 'urgencyList') {
    fetchUrgencyPageData()
  }
}

async function pollRecomputeStatus({ notifyCompletion = false } = {}) {
  try {
    const res = await urgencyApi.getRecomputeStatus()
    const data = res?.data || res || {}
    recomputing.value = Boolean(data.running)

    if (data.running) {
      scheduleRecomputeStatusPolling()
      return
    }

    stopRecomputeStatusPolling()
    if (!notifyCompletion || !data.startedAt) return

    if (data.error) {
      ElMessage.error(t('patches.urgency.recomputeError', { error: data.error }))
      return
    }

    ElMessage.success(t('patches.urgency.recomputeSuccess', { count: formatNumber(data.changed || 0) }))
    refreshUrgencyResults()
  } catch (error) {
    console.error('获取紧急程度重算进度失败:', error)
    stopRecomputeStatusPolling()
    recomputing.value = false
    if (notifyCompletion) {
      ElMessage.error(t('patches.urgency.recomputeStatusFailed'))
    }
  }
}

// 提交异步全量重算并开始轮询进度
async function executeRecompute() {
  recomputing.value = true
  recomputeDialogVisible.value = false
  try {
    const res = await urgencyApi.recompute()
    const data = res?.data || res || {}
    if (data.accepted === false) {
      ElMessage.warning(data.message || t('patches.urgency.alreadyRecomputing'))
    } else {
      ElMessage.success(data.message || t('patches.urgency.recomputeStarted'))
    }
    scheduleRecomputeStatusPolling()
  } catch (error) {
    console.error('全量重算失败:', error)
    ElMessage.error(t('patches.urgency.recomputeFailed'))
    recomputing.value = false
  }
}

// 编辑规则
function handleEditRule(row) {
  editForm.id = row.id
  editForm.location = row.location
  editForm.exploit = row.exploit
  editForm.riskLevel = row.riskLevel
  editForm.urgency = row.urgency
  editForm.enabled = row.enabled ?? 1
  editDialogVisible.value = true
}

// 保存规则
async function saveRule() {
  saving.value = true
  try {
    await urgencyApi.updateRule(editForm.id, {
      urgency: editForm.urgency,
      enabled: editForm.enabled
    })
    ElMessage.success(t('patches.urgency.saveSuccess'))
    editDialogVisible.value = false
    loadRules()
    // 规则变化可能影响统计，同时更新一下统计卡片
    loadStatistics()
  } catch (error) {
    console.error('保存规则失败:', error)
    ElMessage.error(t('patches.urgency.saveFailed'))
  } finally {
    saving.value = false
  }
}

// 多 CVE 即时诊断排查
async function handleLookup(preventReset = false) {
  if (!lookupText.value || !lookupText.value.trim()) {
    ElMessage.warning(t('patches.urgency.lookupInput'))
    return
  }

  lookupLoading.value = true
  try {
    const res = await urgencyApi.lookupUrgency({
      text: lookupText.value.trim()
    })
    const data = res?.data || res || {}
    lookupResults.value = data.rows || []
    totalInputCves.value = data.totalInput || 0

    // 重置过滤条件，避免之前过滤导致看不到新排查结果
    if (!preventReset) {
      lookupSearchQuery.value = ''
      lookupUrgencyFilter.value = 'all'
      lookupLocationFilter.value = 'all'
      lookupPatchStatusFilter.value = 'all'
    }

    ElMessage.success(t('patches.urgency.lookupSuccess', { count: lookupResults.value.length }))
  } catch (error) {
    console.error('即时排查失败:', error)
    ElMessage.error(t('patches.urgency.lookupFailed'))
  } finally {
    lookupLoading.value = false
  }
}

// 导出即时排查结果为 Excel
async function handleExportLookup() {
  if (!lookupText.value || !lookupText.value.trim()) {
    ElMessage.warning(t('patches.urgency.exportRequiresLookup'))
    return
  }

  exportLoading.value = true
  try {
    ElMessage.info(t('patches.urgency.exportPreparing'))
    const res = await urgencyApi.exportLookupUrgency({
      text: lookupText.value.trim()
    })
    const blob = new Blob([res.data], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${t('patches.urgency.lookupFilename')}_${new Date().toISOString().slice(0, 10)}.xlsx`
    a.click()
    URL.revokeObjectURL(a.href)
    ElMessage.success(t('patches.urgency.exportSuccess'))
  } catch (error) {
    console.error('导出排查报告失败:', error)
    ElMessage.error(t('patches.urgency.exportFailed'))
  } finally {
    exportLoading.value = false
  }
}

// 清空即时排查
function handleClearLookup() {
  lookupText.value = ''
  lookupResults.value = []
  totalInputCves.value = 0
  lookupSearchQuery.value = ''
  lookupUrgencyFilter.value = 'all'
  lookupLocationFilter.value = 'all'
  lookupPatchStatusFilter.value = 'all'
  ElMessage.info(t('patches.urgency.lookupCleared'))
}

// 获取漏洞紧急度明细列表数据
async function fetchUrgencyPageData() {
  listLoading.value = true
  try {
    const res = await urgencyApi.getUrgencyPage({
      urgency: listUrgency.value,
      page: listCurrentPage.value,
      size: listPageSize.value
    })
    const data = res?.data || res || {}
    listResults.value = data.rows || []
    listTotal.value = data.total || 0
  } catch (error) {
    console.error('加载漏洞紧急度明细失败:', error)
    ElMessage.error(t('patches.urgency.detailsLoadFailed'))
  } finally {
    listLoading.value = false
  }
}

function handleListUrgencyChange() {
  listCurrentPage.value = 1
  fetchUrgencyPageData()
}

function handleListSizeChange(val) {
  listPageSize.value = val
  listCurrentPage.value = 1
  fetchUrgencyPageData()
}

function handleListCurrentChange(val) {
  listCurrentPage.value = val
  fetchUrgencyPageData()
}

function handleCardClick(urgencyKey) {
  activeViewTab.value = 'urgencyList'
  listUrgency.value = urgencyKey
  listCurrentPage.value = 1
  fetchUrgencyPageData()
}

// 监听活动 Tab 切换，自动加载明细数据
watch(activeViewTab, (newTab) => {
  if (newTab === 'urgencyList') {
    fetchUrgencyPageData()
  }
})

// 跳转至主机详情页进行管理
function goToHostDetail(row) {
  router.push({
    name: 'patches-hostDetail',
    query: {
      hostId: row.hostId,
      hostKey: row.hostKey,
      patchId: row.patchId,
      fromLabel: t('patches.urgency.hostBack'),
      fromRouteName: 'patches-urgencyDashboard',
      fromRouteQuery: snapshotHostBackRouteQuery()
    }
  })
}

// 全局刷新
function refresh() {
  loadStatistics()
  loadRules()
}

onMounted(() => {
  refresh()
  pollRecomputeStatus()
})

onBeforeUnmount(() => {
  stopRecomputeStatusPolling()
})
</script>

<style scoped lang="scss">
.urgency-dashboard--english .rule-header-actions {
  flex-wrap: wrap;
  gap: 8px;

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.dashboard-tabs {
  display: flex;
  flex-direction: column;
  flex: none;
  min-height: auto;
  margin-bottom: 0 !important;

  :deep(.el-tabs__content) {
    flex: none;
    min-height: auto;
    overflow: visible;

    .el-tab-pane {
      height: auto;
      display: flex;
      flex-direction: column;
    }
  }
}

.stats-cards-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
}

.stat-card {
  display: flex;
  align-items: center;
  padding: 10px 16px;
  border-radius: 8px;
  background: var(--el-fill-color-light);
  border: 1px solid var(--el-border-color-lighter);
  transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
  position: relative;
  overflow: hidden;
  cursor: pointer;

  &::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    width: 4px;
    height: 100%;
    background: transparent;
  }

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 8px 16px rgba(0, 0, 0, 0.06);
  }

  &__icon {
    font-size: 20px;
    margin-right: 12px;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--el-bg-color);
  }

  &__content {
    flex: 1;
  }

  &__value {
    font-size: 22px;
    font-weight: 700;
    line-height: 1;
    color: var(--el-text-color-primary);
  }

  &__label {
    font-size: 13px;
    font-weight: 500;
    margin-top: 4px;
    color: var(--el-text-color-regular);
  }

  &__desc {
    font-size: 11px;
    color: var(--el-text-color-secondary);
    margin-top: 2px;
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
  }

  /* 4档类型高亮 */
  &--danger {
    &::before {
      background: #f53f3f;
    }
    .stat-card__icon {
      background: rgba(245, 63, 63, 0.1);
    }
    .stat-card__value {
      color: #f53f3f;
    }
  }

  &--warning {
    &::before {
      background: #ff7d00;
    }
    .stat-card__icon {
      background: rgba(255, 125, 0, 0.1);
    }
    .stat-card__value {
      color: #ff7d00;
    }
  }

  &--primary {
    &::before {
      background: #165dff;
    }
    .stat-card__icon {
      background: rgba(22, 93, 255, 0.1);
    }
    .stat-card__value {
      color: #165dff;
    }
  }

  &--info {
    &::before {
      background: #86909c;
    }
    .stat-card__icon {
      background: rgba(134, 144, 156, 0.1);
    }
    .stat-card__value {
      color: #86909c;
    }
  }
}

.flex-table-container {
  display: flex;
  flex-direction: column;
  flex: none;
  min-height: auto;
  margin-bottom: 0 !important;
  padding: 12px 16px !important;
}

.detail-workbench {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.table-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.rule-header-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.rule-upload-icon {
  margin: 18px 0 12px;
  color: var(--el-color-success);
  font-size: 42px;
}

.table-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.fs-7 {
  font-size: 12px;
}

.lookup-input-bar {
  display: flex;
  flex-direction: column;
}

.lookup-input-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-regular);
}

.lookup-actions {
  display: flex;
  gap: 10px;
}

@media (max-width: 1200px) {
  .stats-cards-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 768px) {
  .stats-cards-grid {
    grid-template-columns: 1fr;
  }
}
</style>
