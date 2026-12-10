<template>
  <Teleport to="body" :disabled="!isFullscreen">
    <div class="bk-run-detail" :class="{ 'is-fullscreen': isFullscreen }">
      <!-- 1. 顶部概览卡片（合并顶栏操作与单行构建概要） -->
      <section class="bk-run-overview">
        <header class="bk-run-topbar" :class="{ 'is-collapsed': summaryCollapsed }">
          <div class="bk-run-topbar__left">
            <strong v-if="isFullscreen && run.pipelineName" class="bk-run-fullscreen-name">
              <i class="fas fa-project-diagram" aria-hidden="true" />
              {{ run.pipelineName }}
            </strong>
            <el-tag :type="statusTagType(run.status)" size="small" effect="dark">
            <i :class="['fas', statusMeta(run.status).icon]" style="margin-right: 4px" aria-hidden="true" />
            {{ statusMeta(run.status).label }}
          </el-tag>
          <strong class="bk-build-title">
            {{ run.buildAlias || `#${run.number}` }}
            <span v-if="run.buildAlias && run.buildAlias !== `#${run.number}`" class="bk-build-seq">
              (#{{ run.number }})
            </span>
          </strong>
          <el-tag v-if="run.executor?.startsWith('patch-')" size="small" type="primary" effect="plain">
            {{ t('pipelineRun.detail.patchBuild') }}
          </el-tag>
        </div>

        <div class="bk-run-topbar__right">
          <el-button
            size="small"
            class="bk-run-vars-btn"
            @click="openRuntimeVarsDialog"
          >
            <i class="fas fa-sliders-h" style="margin-right: 4px" aria-hidden="true" />
            {{ t('pipelineRun.detail.runtimeVarsWithCount', { count: totalRuntimeVarCount }) }}
          </el-button>
          <el-button
            size="small"
            text
            class="bk-summary-toggle-btn"
            @click="summaryCollapsed = !summaryCollapsed"
          >
            {{ t(summaryCollapsed ? 'pipelineRun.detail.expandSummary' : 'pipelineRun.detail.collapseSummary') }}
            <i
              class="fas"
              :class="summaryCollapsed ? 'fa-chevron-down' : 'fa-chevron-up'"
              style="margin-left: 4px"
              aria-hidden="true"
            />
          </el-button>
          <el-button
            v-if="isFullscreen"
            type="primary"
            size="small"
            @click="emit('back-editor')"
          >
            <i class="fas fa-arrow-left" style="margin-right: 5px" aria-hidden="true" />
            {{ t('pipelineRun.detail.backToEditor') }}
          </el-button>
          <el-button
            size="small"
            :title="t(isFullscreen ? 'pipelineRun.detail.exitFullscreenTitle' : 'pipelineRun.detail.fullscreenTitle')"
            @click="toggleFullscreen"
          >
            <i
              class="fas"
              :class="isFullscreen ? 'fa-compress' : 'fa-expand'"
              style="margin-right: 5px"
              aria-hidden="true"
            />
            {{ t(isFullscreen ? 'pipelineRun.detail.exitFullscreen' : 'pipelineRun.detail.fullscreen') }}
          </el-button>
          <el-button v-if="active" size="small" type="danger" plain @click="emit('cancel')">
            {{ t('pipelineRun.detail.cancelBuild') }}
          </el-button>
          <template v-else>
            <el-button
              v-if="run.status === 'failed'"
              size="small"
              type="warning"
              plain
              @click="emit('restart', true)"
            >
              <i class="fas fa-redo" style="margin-right: 4px" aria-hidden="true" />
              {{ t('pipelineRun.detail.retryFailed') }}
            </el-button>
            <el-button size="small" @click="emit('restart', false)">
              <i class="fas fa-sync-alt" style="margin-right: 4px" aria-hidden="true" />
              {{ t('pipelineRun.detail.rebuild') }}
            </el-button>
          </template>
        </div>
      </header>

      <div v-if="!summaryCollapsed" class="bk-summary-strip">
        <span class="bk-summary-item">
          <span class="bk-summary-label">{{ t('pipelineRun.detail.targetHostsLabel') }}</span>
          <span class="bk-summary-val" :title="getHostEnvironmentLabel(run.params?.environment)">
            {{ getHostEnvironmentLabel(run.params?.environment) || t('pipelineRun.hosts.defaultGroup') }}
          </span>
        </span>
        <span class="bk-summary-divider" />
        <span class="bk-summary-item">
          <span class="bk-summary-label">{{ t('pipelineRun.detail.versionLabel') }}</span>
          <span class="bk-summary-val">v{{ run.version }}</span>
        </span>
        <span class="bk-summary-divider" />
        <span class="bk-summary-item">
          <span class="bk-summary-label">{{ t('pipelineRun.detail.triggerLabel') }}</span>
          <span class="bk-summary-val">
            {{ run.triggerUser || 'admin' }} · {{ TRIGGERS[run.trigger]?.label || run.trigger }} ({{ formatFullTime(run.createdAt) }})
          </span>
        </span>
        <span class="bk-summary-divider" />
        <span class="bk-summary-item">
          <span class="bk-summary-label">{{ t('pipelineRun.detail.totalElapsedLabel') }}</span>
          <span class="bk-summary-val">{{ t('pipelineRun.detail.elapsedAttempt', { duration: elapsed, attempt: run.attempts.length }) }}</span>
        </span>
        <span class="bk-summary-divider" />
        <span class="bk-summary-item bk-summary-item--remark">
          <span class="bk-summary-label">{{ t('pipelineRun.detail.remarkLabel') }}</span>
          <span class="bk-summary-val">{{ run.remark || run.params?.note || t('pipelineRun.detail.noRemark') }}</span>
        </span>
      </div>
    </section>

      <!-- Stage 人工审核横幅（REVIEWING 状态激活） -->
      <section v-if="run.status === 'approval' && currentApprovalStage" class="bk-review-banner">
        <div class="bk-review-banner__main">
          <div class="bk-review-banner__title">
            <i class="fas fa-user-check" aria-hidden="true" />
            <strong>{{ t('pipelineRun.detail.approvalStage', { stage: currentApprovalStage.name }) }}</strong>
            <el-tag size="small" type="warning" effect="plain">
              {{ approvalTimeoutText }}
            </el-tag>
          </div>
          <p>{{ approvalDescription }}</p>
        </div>
      <div v-if="reviewableStageId" class="bk-review-banner__actions">
        <el-button size="small" type="danger" plain @click="openReviewDialog('reject')">{{ t('pipelineRun.detail.rejectBuild') }}</el-button>
        <el-button size="small" type="warning" @click="openReviewDialog('approve')">{{ t('pipelineRun.detail.approveStage') }}</el-button>
      </div>
      <div v-else-if="currentReviewers.length" class="bk-review-banner__actions">
        <el-tag size="small" type="info" effect="plain">
          {{ t('pipelineRun.detail.assignedReviewers', { reviewers: currentReviewers.join(', ') }) }}
        </el-tag>
      </div>
    </section>

    <!-- 审核驳回 / 超时驳回原因横幅 -->
    <section
      v-for="item in rejectedReviewStages"
      :key="item.id"
      class="bk-reject-banner"
    >
      <div class="bk-reject-banner__title">
        <i class="fas fa-user-times" aria-hidden="true" />
        <strong>
          {{ t(item.isTimeout ? 'pipelineRun.detail.autoRejectedStage' : 'pipelineRun.detail.rejectedStage', { stage: item.name }) }}
        </strong>
        <el-tag size="small" type="danger" effect="plain">
          {{ t('pipelineRun.detail.reviewer', { name: item.operator || t(item.isTimeout ? 'pipelineRun.detail.system' : 'pipelineRun.detail.unknown') }) }}
        </el-tag>
        <span v-if="item.time" class="bk-reject-banner__time">{{ formatFullTime(item.time) }}</span>
      </div>
      <p v-if="item.comment" class="bk-reject-banner__comment">{{ t('pipelineRun.detail.rejectionComment', { comment: item.comment }) }}</p>
    </section>

    <!-- 3. 构建执行详情（对齐接口文档，移除非标准「执行报告」Tab） -->
    <section class="bk-detail-tabs-card bk-detail-tabs-card--single">
          <div class="bk-detail-toolbar">
            <div class="bk-detail-timeline">
              <span class="bk-attempt-pill">
                {{ t('pipelineRun.detail.attemptStatus', { attempt: run.attempts.length, total: run.attempts.length, status: statusMeta(run.status).label }) }}
              </span>
              <span class="bk-time-node">
                <i>○</i> {{ t('pipelineRun.detail.triggeredAt', { time: formatTime(run.createdAt) }) }}
              </span>
              <span class="bk-time-sep">—</span>
              <span class="bk-time-node">
                <i>○</i> {{ t('pipelineRun.detail.startedAt', { time: formatTime(run.startedAt) }) }}
              </span>
              <span class="bk-time-sep">—</span>
              <span class="bk-time-node">
                <i>○</i> {{ t('pipelineRun.detail.endedAt', { time: run.endedAt ? formatTime(run.endedAt) : (active ? t('pipelineRun.detail.inProgress') : '—') }) }}
              </span>
              <span class="bk-duration-chip">{{ t('pipelineRun.detail.duration', { duration: elapsed }) }}</span>
            </div>

            <div class="bk-detail-tools">
              <el-radio-group v-model="canvasViewMode" size="small">
                <el-radio-button value="ui">{{ t('pipelineRun.detail.uiMode') }}</el-radio-button>
                <el-radio-button value="code">{{ t('pipelineRun.detail.codeMode') }}</el-radio-button>
              </el-radio-group>
              <el-checkbox v-model="hideSkipped" size="small">{{ t('pipelineRun.detail.hideSkipped') }}</el-checkbox>
              <el-button size="small" type="primary" plain :loading="downloadingLogs" @click="downloadLogs">
                <i v-show="!downloadingLogs" class="fas fa-download" style="margin-right: 4px" aria-hidden="true" />
                {{ t(run.isRemote && active ? 'pipelineRun.detail.downloadCurrentLogs' : 'pipelineRun.detail.downloadAllLogs') }}
              </el-button>
            </div>
          </div>

          <!-- 实时运行态画布 / JSON Code 视图 -->
          <PipelineCanvas
            v-if="canvasViewMode === 'ui'"
            :config="run.snapshot"
            mode="run"
            :run="run"
            :selected-type="selectedTask ? 'task' : ''"
            :selected-id="selectedTask?.id || ''"
            :focused-task-id="focusedErrorTaskId"
            :hide-skipped="hideSkipped"
            :reviewable-stage-id="reviewableStageId"
            @select-task="onSelectRunTask"
            @approve-stage="openReviewDialog('both')"
            @retry-stage="emit('restart', true)"
            @retry-task="emit('retry-task', $event)"
          />
          <pre v-else class="bk-json-view">{{ JSON.stringify(run.snapshot, null, 2) }}</pre>

          <!-- 终端风格分步日志查看面板 -->
          <div
            v-if="selectedTask"
            ref="logPanelRef"
            class="bk-log-panel"
            :class="{ 'is-highlighted': logPanelHighlighted }"
            :style="lockedLogPanelMinHeight ? { minHeight: `${lockedLogPanelMinHeight}px` } : undefined"
          >
            <header class="bk-log-panel__head">
              <div class="bk-log-panel__title">
                <span class="bk-log-dot" :style="{ background: statusMeta(taskStatus(run, selectedTask)).color }" />
                <strong>{{ selectedTask.name }}</strong>
                <el-tag :type="statusTagType(taskStatus(run, selectedTask))" size="small" effect="plain">
                  {{ statusMeta(taskStatus(run, selectedTask)).label }}
                </el-tag>
                <el-tag
                  v-if="Number(run.states?.[selectedTask.id]?.attempt || 0) > 1"
                  :type="taskStatus(run, selectedTask) === 'failed' ? 'danger' : 'warning'"
                  size="small"
                  effect="plain"
                >
                  {{ t('pipelineRun.detail.retryCount', { count: Number(run.states[selectedTask.id].attempt) - 1, total: run.states[selectedTask.id].attempt }) }}
                </el-tag>
                <el-tag
                  v-else-if="selectedTask.flowControl?.retryOnFail"
                  type="info"
                  size="small"
                  effect="plain"
                >
                  {{ t('pipelineRun.detail.retryLimit', { count: selectedTask.flowControl.retryCount || 1 }) }}
                </el-tag>
                <el-tag
                  v-if="Number(selectedTask.flowControl?.waitBeforeSec || 0) > 0"
                  type="info"
                  size="small"
                  effect="plain"
                >
                  {{ t('pipelineRun.detail.waitSeconds', { seconds: selectedTask.flowControl.waitBeforeSec }) }}
                </el-tag>
                <small>{{ selectedTaskTarget }}</small>
              </div>
              <div class="bk-log-panel__actions">
                <el-input
                  v-model.trim="logKeyword"
                  size="small"
                  clearable
                  :placeholder="t('pipelineRun.detail.filterLog')"
                  style="width: 180px"
                />
                <el-button size="small" text type="primary" @click="selectedTaskId = ''">{{ t('pipelineRun.detail.collapseLog') }}</el-button>
                <el-dropdown
                  v-if="selectedTaskReportRunIds.length > 1"
                  trigger="click"
                  :disabled="downloadingStepReport"
                  @command="handleDownloadStepReport"
                >
                  <el-button size="small" type="primary" plain :loading="downloadingStepReport">
                    {{ t('automation.records.downloadReport') }}
                    <i class="fas fa-chevron-down" style="margin-left: 4px" aria-hidden="true" />
                  </el-button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item v-for="runId in selectedTaskReportRunIds" :key="runId" :command="runId">
                        {{ runId }}
                      </el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
                <el-button
                  v-else-if="selectedTaskReportRunIds.length === 1"
                  size="small"
                  type="primary"
                  plain
                  :loading="downloadingStepReport"
                  @click="handleDownloadStepReport(selectedTaskReportRunIds[0])"
                >
                  <i v-show="!downloadingStepReport" class="fas fa-file-excel" style="margin-right: 4px" aria-hidden="true" />
                  {{ t('automation.records.downloadReport') }}
                </el-button>
              </div>
            </header>
            <div v-if="selectedTaskOutputs.length" :key="selectedTask.id" class="bk-task-outputs-strip">
              <span class="bk-task-outputs-label">{{ t('pipelineRun.detail.stepOutputs') }}</span>
              <el-tag
                v-for="out in selectedTaskOutputs"
                :key="out.key"
                size="small"
                type="success"
                effect="plain"
                disable-transitions
              >
                {{ out.key }}={{ out.value }}
              </el-tag>
            </div>
            <div v-if="selectedTaskHostResults.length" class="bk-task-host-results">
              <el-table :data="selectedTaskHostResults" size="small" max-height="160">
                <el-table-column prop="host" :label="t('pipelineRun.detail.targetHosts')" min-width="140" show-overflow-tooltip />
                <el-table-column prop="status" :label="t('pipelineRun.detail.status')" width="100" />
                <el-table-column prop="message" :label="t('pipelineRun.detail.executionSummary')" min-width="200" show-overflow-tooltip />
              </el-table>
            </div>
            <div ref="logTerminalRef" class="bk-log-terminal">
              <div
                v-for="(line, lIdx) in filteredLogLines"
                :key="lIdx"
                class="bk-log-line"
                :class="logLineClass(line)"
              >
                <span class="bk-log-ln">{{ lIdx + 1 }}</span>
                <span class="bk-log-txt">{{ line }}</span>
              </div>
            </div>
          </div>

          <!-- 底部可折叠 Errors 定位抽屉（蓝盾标志性功能） -->
          <section v-if="errors.length" class="bk-errors-drawer">
            <header class="bk-errors-drawer__head" @click="errorsCollapsed = !errorsCollapsed">
              <div class="bk-errors-drawer__left">
                <strong>{{ t('pipelineRun.detail.errors') }}</strong>
                <span class="bk-error-count">{{ errors.length }}</span>
              </div>
              <i class="fas" :class="errorsCollapsed ? 'fa-chevron-up' : 'fa-chevron-down'" aria-hidden="true" />
              <span class="bk-errors-drawer__tip">{{ t('pipelineRun.detail.errorTip') }}</span>
            </header>
            <el-table
              v-if="!errorsCollapsed"
              :data="errors"
              size="small"
              row-key="id"
              :row-class-name="errorRowClassName"
              @row-click="focusErrorTask"
            >
              <el-table-column prop="name" :label="t('pipelineRun.detail.errorLocation')" width="240" show-overflow-tooltip />
              <el-table-column :label="t('pipelineRun.detail.errorMessage')" min-width="360">
                <template #default="{ row }">
                  <span class="bk-err-msg">{{ formatTaskErrorMessage(run.states[row.id]?.error) }}</span>
                </template>
              </el-table-column>
              <el-table-column :label="t('pipelineRun.detail.actions')" width="100" align="center" header-align="center">
                <template #default="{ row }">
                  <span v-if="selectedTaskId === row.id" class="bk-err-viewing">
                    {{ t('pipelineRun.detail.viewingLogs') }}
                  </span>
                  <el-button
                    v-else
                    type="primary"
                    link
                    size="small"
                    style="padding: 0"
                    @click.stop="focusErrorTask(row)"
                  >
                    {{ t('pipelineRun.detail.viewLogs') }}
                  </el-button>
                </template>
              </el-table-column>
            </el-table>
          </section>
    </section>

    <!-- 人工审核确认弹窗 -->
    <el-dialog
      v-model="reviewDialogVisible"
      :title="reviewDialogTitle"
      width="480px"
      append-to-body
    >
      <el-form label-position="top" size="small">
        <el-form-item :label="t('pipelineRun.detail.approvalDescription')">
          <p class="bk-review-desc">{{ approvalDescription }}</p>
        </el-form-item>
        <el-form-item :label="t(reviewDialogMode === 'reject' ? 'pipelineRun.detail.rejectionReason' : 'pipelineRun.detail.approvalComment')">
          <el-input
            v-model.trim="reviewComment"
            type="textarea"
            :rows="2"
            :placeholder="t(reviewDialogMode === 'reject' ? 'pipelineRun.detail.enterRejectionReason' : 'pipelineRun.detail.enterApprovalComment')"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="reviewDialogVisible = false">{{ t('pipelineRun.detail.cancel') }}</el-button>
        <el-button
          v-if="reviewDialogMode === 'reject' || reviewDialogMode === 'both'"
          type="danger"
          :plain="reviewDialogMode === 'both'"
          @click="submitReview(false)"
        >
          {{ t(reviewDialogMode === 'reject' ? 'pipelineRun.detail.confirmRejection' : 'pipelineRun.detail.rejectBuild') }}
        </el-button>
        <el-button
          v-if="reviewDialogMode === 'approve' || reviewDialogMode === 'both'"
          type="primary"
          @click="submitReview(true)"
        >
          {{ t('pipelineRun.detail.confirmApproval') }}
        </el-button>
      </template>
      </el-dialog>

      <!-- 运行变量与步骤输出总览弹窗 -->
      <el-dialog
        v-model="varsDialogVisible"
        :title="t('pipelineRun.detail.runtimeVarsTitle')"
        width="780px"
        append-to-body
      >
        <div class="bk-run-vars-dialog">
          <div class="bk-run-vars-toolbar">
            <el-input
              v-model.trim="varsKeyword"
              size="small"
              clearable
              :placeholder="t('pipelineRun.detail.searchRuntimeVars')"
              style="max-width: 280px"
            />
            <span class="bk-run-vars-summary">
              {{ t('pipelineRun.detail.runtimeVarsCountSummary', { count: totalRuntimeVarCount }) }}
            </span>
          </div>

          <div v-if="!hasFilteredRuntimeVars" class="bk-run-vars-empty">
            {{ t('pipelineRun.detail.noRuntimeVars') }}
          </div>

          <template v-else>
            <section v-if="filteredDefinedVars.length" class="bk-run-vars-section">
              <h4 class="bk-run-vars-section__title">
                {{ t('pipelineRun.detail.pipelineVariablesSection', { count: filteredDefinedVars.length }) }}
              </h4>
              <table class="bk-run-vars-table">
                <thead>
                  <tr>
                    <th style="width: 34%">{{ t('pipelineRun.detail.varNameCol') }}</th>
                    <th>{{ t('pipelineRun.detail.varValueCol') }}</th>
                    <th style="width: 68px">{{ t('pipelineRun.detail.actions') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in filteredDefinedVars" :key="item.key">
                    <td>
                      <div class="bk-run-var-key-cell">
                        <code>{{ item.key }}</code>
                        <span v-if="item.label && item.label !== item.key" class="bk-run-var-label">{{ item.label }}</span>
                        <span v-if="item.secret" class="bk-run-var-badge bk-run-var-badge--secret">{{ t('pipelineRun.detail.secretBadge') }}</span>
                        <span v-if="!item.editable" class="bk-run-var-badge">{{ t('pipelineRun.detail.readonlyBadge') }}</span>
                      </div>
                    </td>
                    <td>
                      <span class="bk-run-var-value" :title="item.displayValue">{{ item.displayValue }}</span>
                    </td>
                    <td>
                      <el-button
                        v-if="!item.secret && item.copyValue"
                        type="primary"
                        link
                        size="small"
                        @click="copyRuntimeVarValue(item.copyValue, $event.currentTarget)"
                      >
                        {{ t('pipelineRun.detail.copyValue') }}
                      </el-button>
                      <span v-else class="bk-run-var-muted">—</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </section>

            <section v-if="filteredStepOutputs.length" class="bk-run-vars-section">
              <h4 class="bk-run-vars-section__title">
                {{ t('pipelineRun.detail.stepOutputsSection', { count: filteredStepOutputs.length }) }}
              </h4>
              <table class="bk-run-vars-table">
                <thead>
                  <tr>
                    <th style="width: 36%">{{ t('pipelineRun.detail.outputKeyCol') }}</th>
                    <th>{{ t('pipelineRun.detail.varValueCol') }}</th>
                    <th style="width: 68px">{{ t('pipelineRun.detail.actions') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in filteredStepOutputs" :key="item.id">
                    <td>
                      <div class="bk-run-var-key-cell">
                        <code>{{ item.key }}</code>
                        <span class="bk-run-var-label" :title="item.source">{{ item.source }}</span>
                      </div>
                      <div class="bk-run-var-ref">
                        <code>{{ item.reference }}</code>
                      </div>
                    </td>
                    <td>
                      <span class="bk-run-var-value" :title="item.value">{{ item.value || '—' }}</span>
                    </td>
                    <td>
                      <el-button
                        v-if="item.value"
                        type="primary"
                        link
                        size="small"
                        @click="copyRuntimeVarValue(item.value, $event.currentTarget)"
                      >
                        {{ t('pipelineRun.detail.copyValue') }}
                      </el-button>
                      <span v-else class="bk-run-var-muted">—</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </section>
          </template>
        </div>
        <template #footer>
          <el-button size="small" type="primary" @click="varsDialogVisible = false">
            {{ t('pipelineRun.detail.closeDialog') }}
          </el-button>
        </template>
      </el-dialog>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { t } from '@/core/i18n'
import { isHiddenPipelineVariableType } from '@/modules/automation/utils/pipelineVariableVisibility.js'
import { downloadRunReport, extractBlobErrorMessage } from '@/modules/automation/utils/reportDownload'
import PipelineCanvas from './PipelineCanvas.vue'
import { copyPipelineText } from './pipelineClipboard.js'
import {
  ACTIVE_STATUSES,
  containsPipelineVariableRef,
  formatBusinessProbeTarget,
  formatDuration,
  formatFullTime,
  formatTaskErrorMessage,
  formatTime,
  getApprovalTimeoutMs,
  getRunErrors,
  isBusinessProbeTask,
  resolveElapsedMs,
  runTasks,
  statusMeta,
  statusTagType,
  taskLog,
  taskStatus,
  TRIGGERS
} from './pipelineModel.js'
import { usePipelineTaskLogs } from './usePipelineTaskLogs.js'
import {
  getHostDisplayLabel,
  getHostEnvironmentLabel,
  resolveHostIds
} from './usePipelineHostLabels.js'

const props = defineProps({
  run: { type: Object, required: true },
  now: { type: Number, required: true },
  currentUser: { type: String, default: '' },
  fullscreen: { type: Boolean, default: false }
})
const emit = defineEmits(['approve', 'cancel', 'restart', 'retry-task', 'back-editor', 'update:fullscreen'])

const isFullscreen = ref(Boolean(props.fullscreen))
let prevBodyOverflow = ''

watch(
  () => props.fullscreen,
  val => {
    if (isFullscreen.value !== Boolean(val)) {
      isFullscreen.value = Boolean(val)
      setBodyOverflow(isFullscreen.value)
    }
  }
)

function setBodyOverflow(lock) {
  if (typeof document === 'undefined' || !document.body) return
  if (lock) {
    if (document.body.style.overflow !== 'hidden') {
      prevBodyOverflow = document.body.style.overflow
    }
    document.body.style.overflow = 'hidden'
  } else {
    document.body.style.overflow = prevBodyOverflow
  }
}

function toggleFullscreen() {
  isFullscreen.value = !isFullscreen.value
  emit('update:fullscreen', isFullscreen.value)
  setBodyOverflow(isFullscreen.value)
}

function handleKeydown(event) {
  if (event.key === 'Escape' && isFullscreen.value) {
    isFullscreen.value = false
    emit('update:fullscreen', false)
    setBodyOverflow(false)
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  if (isFullscreen.value) setBodyOverflow(true)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
  if (logHighlightTimer) clearTimeout(logHighlightTimer)
  if (logHeightLockTimer) clearTimeout(logHeightLockTimer)
  if (isFullscreen.value) setBodyOverflow(false)
})

const canvasViewMode = ref('ui')
const hideSkipped = ref(false)
const summaryCollapsed = ref(false)
const errorsCollapsed = ref(false)
const selectedTaskId = ref('')
const focusedErrorTaskId = ref('')
const logKeyword = ref('')
const logPanelRef = ref(null)
const logTerminalRef = ref(null)
const logPanelHighlighted = ref(false)
const lockedLogPanelMinHeight = ref(0)
let logHighlightTimer = null
let logHeightLockTimer = null

const reviewDialogVisible = ref(false)
const reviewDialogMode = ref('both') // 'approve' | 'reject' | 'both'
const reviewComment = ref('')
const reviewParamDraft = ref([])

const varsDialogVisible = ref(false)
const varsKeyword = ref('')

const rawRuntimeVars = computed(() => {
  if (props.run?.vars && typeof props.run.vars === 'object' && Object.keys(props.run.vars).length) {
    return props.run.vars
  }
  if (props.run?.runtimeVars && typeof props.run.runtimeVars === 'object') {
    return props.run.runtimeVars
  }
  return {}
})

const snapshotVariables = computed(() => {
  const fromSnapshot = props.run?.snapshot?.variables
  if (Array.isArray(fromSnapshot) && fromSnapshot.length) return fromSnapshot
  const fromConfig = props.run?.config?.variables
  return Array.isArray(fromConfig) ? fromConfig : []
})

function splitHostIds(raw) {
  return String(raw ?? '')
    .replaceAll('，', ',')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)
}

const definedVariableRows = computed(() => {
  const vars = rawRuntimeVars.value
  return snapshotVariables.value
    .filter(v => v && String(v.key || '').trim() && !isHiddenPipelineVariableType(v.type))
    .map(v => {
      const key = String(v.key).trim()
      const secret = Boolean(v.secret)
      const type = String(v.type || 'string').trim().toLowerCase()
      const editable = v.isParam !== undefined ? Boolean(v.isParam) : v.editable !== false
      const hasRuntime = Object.prototype.hasOwnProperty.call(vars, key)
      const rawVal = hasRuntime ? vars[key] : (v.defaultValue ?? v.value ?? '')
      let displayValue = '—'
      let copyValue = ''

      if (secret) {
        displayValue = '******'
      } else if (type === 'hosts') {
        const ids = splitHostIds(rawVal)
        displayValue = ids.length ? ids.map(id => getHostDisplayLabel(id)).join(', ') : '—'
        copyValue = ids.length ? displayValue : ''
      } else if (type === 'boolean') {
        displayValue = rawVal === true || String(rawVal).trim().toLowerCase() === 'true' ? 'true' : 'false'
        copyValue = displayValue
      } else if (type === 'file') {
        const fileName = String(vars[`${key}.name`] ?? '').trim()
        const textVal = String(rawVal ?? '').trim()
        displayValue = fileName ? (textVal && textVal !== fileName ? `${fileName} (${textVal})` : fileName) : (textVal || '—')
        copyValue = textVal || fileName
      } else {
        const textVal = String(rawVal ?? '')
        displayValue = textVal !== '' ? textVal : '—'
        copyValue = textVal
      }

      return {
        key,
        label: String(v.label || '').trim(),
        type,
        secret,
        editable,
        rawValue: rawVal,
        displayValue,
        copyValue
      }
    })
})

const stepOutputRows = computed(() => {
  const stages = Array.isArray(props.run?.stages) && props.run.stages.length
    ? props.run.stages
    : (Array.isArray(props.run?.snapshot?.stages) ? props.run.snapshot.stages : [])
  const rows = []
  stages.forEach(stage => {
    ;(stage?.jobs || []).forEach(job => {
      const jobKey = job?.apiKey || job?.id || ''
      ;(job?.tasks || []).forEach(task => {
        const taskKey = task?.apiKey || task?.id || ''
        const outputs =
          (task?.outputs && typeof task.outputs === 'object' && Object.keys(task.outputs).length
            ? task.outputs
            : props.run?.states?.[task?.id]?.outputs) || {}
        Object.entries(outputs).forEach(([outKey, outVal]) => {
          rows.push({
            id: `${jobKey}.${taskKey}.${outKey}`,
            key: outKey,
            reference: `\${${jobKey}.${taskKey}.${outKey}}`,
            source: [stage?.name, job?.name, task?.name].filter(Boolean).join(' / '),
            value: String(outVal ?? '')
          })
        })
      })
    })
  })
  return rows
})

const totalRuntimeVarCount = computed(
  () => definedVariableRows.value.length + stepOutputRows.value.length
)

function matchesVarKeyword(parts) {
  const q = varsKeyword.value.toLowerCase()
  if (!q) return true
  return parts.some(part => String(part ?? '').toLowerCase().includes(q))
}

const filteredDefinedVars = computed(() =>
  definedVariableRows.value.filter(item =>
    matchesVarKeyword([item.key, item.label, item.displayValue])
  )
)

const filteredStepOutputs = computed(() =>
  stepOutputRows.value.filter(item =>
    matchesVarKeyword([item.key, item.reference, item.source, item.value])
  )
)

const hasFilteredRuntimeVars = computed(
  () => filteredDefinedVars.value.length > 0 || filteredStepOutputs.value.length > 0
)

function openRuntimeVarsDialog() {
  varsKeyword.value = ''
  varsDialogVisible.value = true
  const hostIds = definedVariableRows.value
    .filter(item => item.type === 'hosts' && !item.secret)
    .flatMap(item => splitHostIds(item.rawValue))
  if (hostIds.length) void resolveHostIds(hostIds)
}

async function copyRuntimeVarValue(value, trigger) {
  if (await copyPipelineText(value, trigger)) {
    ElMessage.success(t('pipelineRun.detail.copiedValue'))
  } else {
    ElMessage.error(t('automation.file.copyFailed'))
  }
}

const reviewDialogTitle = computed(() => {
  const stageName = currentApprovalStage.value?.name || ''
  if (reviewDialogMode.value === 'approve') return t('pipelineRun.detail.approveStageTitle', { stage: stageName })
  if (reviewDialogMode.value === 'reject') return t('pipelineRun.detail.rejectStageTitle', { stage: stageName })
  return t('pipelineRun.detail.approvalStageTitle', { stage: stageName })
})

const active = computed(() => ACTIVE_STATUSES.includes(props.run.status))
const errors = computed(() => getRunErrors(props.run))
const tasks = computed(() => runTasks(props.run))
const elapsed = computed(() => {
  const ms = resolveElapsedMs(props.run, props.now)
  return ms === null ? '—' : formatDuration(ms)
})

const currentApprovalStage = computed(() => {
  if (props.run.isRemote) {
    return (props.run.stages || []).find(s => s.status === 'approval') || null
  }
  return props.run.snapshot?.stages?.[props.run.stageIndex] || null
})

const rejectedReviewStages = computed(() => {
  const list = Array.isArray(props.run?.stages) ? props.run.stages : []
  return list
    .filter(s => {
      const action = String(s?.approvalState?.action || '').toUpperCase()
      return action === 'REJECT' || (action === 'TIMEOUT' && s.status === 'failed')
    })
    .map(s => ({
      id: s.id,
      name: s.name || s.id,
      isTimeout: String(s.approvalState?.action || '').toUpperCase() === 'TIMEOUT',
      operator: s.approvalState?.operator || '',
      comment: String(s.approvalState?.comment || '').trim(),
      time: Number(s.approvalState?.time || 0)
    }))
})

const approvalDescription = computed(() =>
  currentApprovalStage.value?.approvalState?.description ||
  currentApprovalStage.value?.checkIn?.description ||
  t('pipelineRun.detail.approvalInstructions')
)

const currentReviewers = computed(() => {
  const fromState = currentApprovalStage.value?.approvalState?.reviewers
  if (Array.isArray(fromState) && fromState.length) return fromState
  const fromCfg = currentApprovalStage.value?.checkIn?.reviewers
  return Array.isArray(fromCfg) ? fromCfg : []
})

const reviewableStageId = computed(() => {
  const stageId = currentApprovalStage.value?.id || ''
  if (props.run.status !== 'approval' || !stageId) return ''
  if (!props.run.isRemote) return stageId
  const login = String(props.currentUser || '').trim()
  return login && currentReviewers.value.includes(login) ? stageId : ''
})

watch(reviewableStageId, () => {
  reviewDialogVisible.value = false
})

const approvalTimeoutText = computed(() => {
  const stage = currentApprovalStage.value
  if (!stage) return ''
  let remainMs = 0
  if (props.run.isRemote && stage.approvalState?.deadline) {
    remainMs = Math.max(0, Number(stage.approvalState.deadline) - props.now)
  } else {
    const timeoutMs = getApprovalTimeoutMs(stage)
    const requestedAt = props.run.gateRequestedAt?.[stage.id] || props.run.startedAt || props.run.createdAt || props.now
    remainMs = Math.max(0, timeoutMs - Math.max(0, props.now - requestedAt))
  }
  const action = String(stage.checkIn?.timeoutAction || 'REJECT').toUpperCase()
  const actionLabel = t(action === 'APPROVE' || action === 'AUTO_APPROVE' ? 'pipelineRun.detail.autoApprove' : 'pipelineRun.detail.autoReject')
  return t('pipelineRun.detail.approvalTimeRemaining', { action: actionLabel, duration: formatDuration(remainMs) })
})

const selectedTask = computed(() => {
  if (selectedTaskId.value) {
    return tasks.value.find(t => t.id === selectedTaskId.value) || null
  }
  return null
})

const selectedTaskTarget = computed(() => {
  const task = selectedTask.value
  if (!task) return ''
  if (task.atomCode === 'wait-window') {
    const seconds = task.flowControl?.waitBeforeSec ?? task.params?.delaySeconds
    return seconds == null ? task.target : t('pipeline.defaults.waitTarget', { seconds })
  }
  if (task.atomCode === 'service-probe') {
    if (isBusinessProbeTask(task)) {
      return formatBusinessProbeTarget(task.params)
    }
    const mode = String(task.params?.probeType || 'http').trim().toUpperCase()
    const target = String(task.params?.target || task.target || '').trim()
    if (!target) return ''
    if (mode === 'TCP' && task.params?.port) return `TCP ${target}:${task.params.port}`
    if (mode === 'HOST') return `HOST ${target}:22`
    return `${mode} ${target}`
  }
  if (task.atomCode === 'patch-upgrade-bundle') {
    const rawWait = task.params?.waitTimeoutSec
    if (containsPipelineVariableRef(rawWait)) {
      return t('pipeline.defaults.patchUpgradeTarget', { seconds: String(rawWait).trim() })
    }
    const seconds = Number(rawWait ?? 300)
    return t('pipeline.defaults.patchUpgradeTarget', { seconds: Number.isFinite(seconds) && seconds > 0 ? seconds : 300 })
  }
  return task.target
})

const selectedTaskOutputs = computed(() => {
  const outputs = selectedTask.value?.outputs
  if (!outputs || typeof outputs !== 'object') return []
  return Object.keys(outputs).map(key => ({ key, value: String(outputs[key] ?? '') }))
})

const selectedRemoteTask = computed(() => props.run.isRemote ? selectedTask.value : null)
const selectedTaskReportRunIds = computed(() => {
  const runIds = selectedRemoteTask.value?.runIds
  if (!Array.isArray(runIds)) return []
  return [...new Set(runIds.map(id => String(id ?? '').trim()).filter(Boolean))]
})
const {
  lines: remoteLogLines,
  results: remoteResults,
  isLive,
  downloadTaskLogLines
} = usePipelineTaskLogs(selectedRemoteTask, active)
const selectedTaskHostResults = computed(() => remoteResults.value.flatMap(extractHostResultRows))

function ansibleHostStatus(host, hasHttpStatus = false) {
  if (host.unreachable) return t('pipelineRun.detail.unreachable')
  if (host.ignored) return t('pipelineRun.detail.ignored')
  if (host.failed || (typeof host.rc === 'number' && host.rc !== 0)) return t('pipelineRun.detail.failed')
  if (host.skipped || host.skipping) return t('pipelineRun.detail.skipped')
  if (host.changed) return t('pipelineRun.detail.changed')
  if (host.ok || host.rc === 0) return t('pipelineRun.detail.success')
  if (host.running) return t('pipelineRun.detail.running')
  // The Ansible JSON callback reports successful URI requests as unchanged without an `ok` flag.
  return hasHttpStatus && host.changed === false ? t('pipelineRun.detail.success') : '—'
}

function hostResultRow(item, taskName = '', isAnsible = false) {
  const name = item?.hostKey || item?.host || item?.ip || item?.target || item?.name
  if (!name) return null
  const output = [item.message, item.msg, item.stdout, item.stderr, item.output].find(
    value => typeof value === 'string' && value.trim()
  )
  // Ansible systemd/service 模块的 status 是对象、uri 模块的 status 是 HTTP 数字码，不能直接 String() 当执行状态
  const rawStatus = [item.status, item.result].find(
    value => typeof value === 'string' && value.trim()
  )
  const hasHttpStatus =
    isAnsible &&
    Number.isInteger(item.status) &&
    item.status >= 100 &&
    item.status <= 599 &&
    (!item.action || /(?:^|\.)(?:win_)?uri$/.test(item.action))
  return {
    host: String(name),
    status: rawStatus && !hasHttpStatus ? rawStatus.trim() : ansibleHostStatus(item, hasHttpStatus),
    message: [hasHttpStatus ? `HTTP ${item.status}` : '', taskName, output || '—']
      .filter(Boolean)
      .join(' · ')
      .slice(0, 180)
  }
}

function extractHostResultRows(raw) {
  const batches = [raw, raw?.data, raw?.detail, raw?.hosts].find(Array.isArray) || [raw]
  return batches.flatMap(batch => {
    let artifact = batch?.output ?? batch
    if (typeof artifact === 'string') {
      try {
        artifact = JSON.parse(artifact)
      } catch {
        artifact = null
      }
    }
    if (!Array.isArray(artifact?.plays)) return [hostResultRow(batch)].filter(Boolean)
    return artifact.plays.flatMap(play => {
      if (!Array.isArray(play?.tasks)) return []
      return play.tasks.flatMap(task => {
        const hosts = Array.isArray(task?.hosts)
          ? task.hosts
          : Object.entries(task?.hosts || {}).map(([hostKey, host]) => ({ ...host, hostKey }))
        return hosts.map(host => hostResultRow(host, task?.task?.name, true)).filter(Boolean)
      })
    })
  })
}

const filteredLogLines = computed(() => {
  if (!selectedTask.value) return []
  let lines
  if (props.run.isRemote) {
    const task = selectedTask.value
    const taskLogs = (task.logs || []).map(line =>
      typeof line === 'string' && line.startsWith('[ERROR] ')
        ? `[ERROR] ${formatTaskErrorMessage(line.slice(8))}`
        : line
    )
    lines = [...taskLogs, ...remoteLogLines.value]
    if (!lines.length) {
      if (task.waitUntil && task.waitUntil > props.now) {
        lines = [t('pipelineRun.detail.waitingRemaining', { duration: formatDuration(task.waitUntil - props.now) })]
      } else {
        lines = [t(isLive.value ? 'pipelineRun.detail.waitingLog' : 'pipelineRun.detail.emptyLog')]
      }
    }
  } else {
    lines = taskLog(props.run, selectedTask.value)
  }
  if (!logKeyword.value) return lines
  const needle = logKeyword.value.toLowerCase()
  return lines.filter(line => line.toLowerCase().includes(needle))
})

watch(
  () => errors.value[0]?.id,
  errId => {
    if (errId && !selectedTaskId.value) {
      focusedErrorTaskId.value = errId
      selectedTaskId.value = errId
    }
  },
  { immediate: true }
)

function releaseLogPanelHeightLock() {
  if (logHeightLockTimer) {
    clearTimeout(logHeightLockTimer)
    logHeightLockTimer = null
  }
  lockedLogPanelMinHeight.value = 0
}

function preserveLogPanelHeight() {
  const currentHeight = logPanelRef.value?.offsetHeight || 0
  if (currentHeight <= 0) return
  if (logHeightLockTimer) clearTimeout(logHeightLockTimer)
  // 切换未缓存日志期间保持原面板高度，避免异步拉取返回前的瞬时塌缩造成视口跳动
  lockedLogPanelMinHeight.value = currentHeight
  logHeightLockTimer = setTimeout(() => {
    lockedLogPanelMinHeight.value = 0
    logHeightLockTimer = null
  }, 800)
}

function isLogPanelVisibleInViewport() {
  const el = logPanelRef.value
  if (!el || typeof el.getBoundingClientRect !== 'function') return false
  const rect = el.getBoundingClientRect()
  const viewHeight = window.innerHeight || document.documentElement?.clientHeight || 0
  if (viewHeight <= 0) return false
  return rect.top >= 0 && rect.bottom <= viewHeight
}

watch(
  () => selectedTaskHostResults.value.length,
  len => {
    if (len > 0 && lockedLogPanelMinHeight.value > 0) {
      nextTick(releaseLogPanelHeightLock)
    }
  }
)

watch(selectedTaskId, (nextId, prevId) => {
  if (!nextId) {
    releaseLogPanelHeightLock()
    return
  }
  if (nextId !== prevId) {
    nextTick(() => {
      if (logTerminalRef.value) logTerminalRef.value.scrollTop = 0
    })
  }
})

function onSelectRunTask({ taskId }) {
  if (selectedTaskId.value && taskId && selectedTaskId.value !== taskId) {
    preserveLogPanelHeight()
  }
  selectedTaskId.value = taskId
}

function errorRowClassName({ row }) {
  return row?.id && row.id === selectedTaskId.value ? 'is-viewing-error-row' : ''
}

function pulseLogPanel() {
  if (logHighlightTimer) clearTimeout(logHighlightTimer)
  logPanelHighlighted.value = true
  logHighlightTimer = setTimeout(() => {
    logPanelHighlighted.value = false
    logHighlightTimer = null
  }, 700)
}

function focusErrorTask(task) {
  const wasOpen = Boolean(selectedTaskId.value)
  const alreadyVisible = wasOpen && isLogPanelVisibleInViewport()
  if (wasOpen && selectedTaskId.value !== task.id) {
    preserveLogPanelHeight()
  }
  focusedErrorTaskId.value = task.id
  selectedTaskId.value = task.id
  nextTick(() => {
    if (!alreadyVisible) {
      logPanelRef.value?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
    }
    pulseLogPanel()
  })
}

function openReviewDialog(mode = 'both') {
  if (!reviewableStageId.value) return
  const resolvedMode = mode === true ? 'approve' : mode === false ? 'reject' : (mode || 'both')
  reviewDialogMode.value = resolvedMode
  const params = currentApprovalStage.value?.checkIn?.reviewParams || []
  reviewParamDraft.value = params.map(p => ({ key: p.key, value: p.value }))
  reviewComment.value = resolvedMode === 'approve' ? t('pipelineRun.detail.defaultApprovalComment') : ''
  reviewDialogVisible.value = true
}

function submitReview(approved) {
  if (!reviewDialogVisible.value || !reviewableStageId.value) return
  const reviewParams = {}
  for (const p of reviewParamDraft.value) {
    if (p.key) reviewParams[p.key] = p.value
  }
  emit('approve', {
    approved,
    comment: reviewComment.value || (approved ? t('pipelineRun.detail.approvedComment') : t('pipelineRun.detail.rejectedComment')),
    reviewParams
  })
  reviewDialogVisible.value = false
}

function logLineClass(line) {
  if (line.includes('[ERROR]') || /\[EXIT\]\s*.*[:：]\s*1\s*$/.test(line)) return 'is-err'
  if (line.includes('[OK]')) return 'is-ok'
  if (line.includes('[WARN]') || line.includes('[RETRY]')) return 'is-warn'
  return ''
}

function downloadText(name, content) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const downloadingLogs = ref(false)
const downloadingStepReport = ref(false)

async function handleDownloadStepReport(runId) {
  if (!selectedTaskReportRunIds.value.includes(runId) || downloadingStepReport.value) return
  downloadingStepReport.value = true
  try {
    await downloadRunReport(runId)
    ElMessage.success(t('automation.records.reportDownloadSuccess'))
  } catch (error) {
    const msg = await extractBlobErrorMessage(error, t('automation.records.reportDownloadFailed'))
    ElMessage.error(msg)
  } finally {
    downloadingStepReport.value = false
  }
}

async function downloadLogs() {
  if (downloadingLogs.value) return
  if (props.run.isRemote) {
    downloadingLogs.value = true
    try {
      const sections = [
        t('pipelineRun.detail.logPipeline', { name: props.run.pipelineName || props.run.pipelineId }),
        t('pipelineRun.detail.logBuild', { number: props.run.number, status: statusMeta(props.run.status).label })
      ]
      for (const stage of props.run.stages || []) {
        for (const job of stage.jobs || []) {
          for (const task of job.tasks || []) {
            const lines = [`=== [${stage.name} / ${job.name} / ${task.name}] (${statusMeta(task.status).label}) ===`]
            if (task.error) lines.push(`[ERROR] ${formatTaskErrorMessage(task.error)}`)
            if (task.outputs && Object.keys(task.outputs).length) {
              Object.keys(task.outputs).forEach(k => lines.push(`[OUTPUT] ${k}=${task.outputs[k]}`))
            }
            const taskLogs = await downloadTaskLogLines(task)
            if (!taskLogs.length && lines.length === 1) lines.push(t('pipelineRun.detail.logEmpty'))
            sections.push([...lines, ...taskLogs].join('\n'))
          }
        }
      }
      downloadText(`build-${props.run.number}.log`, sections.join('\n\n'))
    } finally {
      downloadingLogs.value = false
    }
    return
  }
  const logs = tasks.value.map(task => `### ${task.name}\n${taskLog(props.run, task).join('\n')}`)
  downloadText(`build-${props.run.number}.log`, [...(props.run.notes || []), ...logs].join('\n\n'))
}
</script>

<style scoped lang="scss">
.bk-run-detail {
  display: flex;
  flex-direction: column;
  gap: 12px;

  &.is-fullscreen {
    position: fixed;
    top: 0;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 1950;
    width: 100vw;
    height: 100vh;
    padding: 10px 14px;
    box-sizing: border-box;
    background: var(--el-bg-color-page);
    overflow-y: auto;

    .bk-detail-tabs-card {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-height: 0;

      :deep(.bk-canvas-wrapper) {
        max-height: calc(100vh - 250px);
      }
    }
  }
}

.bk-run-fullscreen-name {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding-right: 10px;
  margin-right: 2px;
  border-right: 1px solid var(--el-border-color-light);
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);

  i {
    color: var(--el-color-primary);
  }
}

.bk-run-overview {
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-bg-color);
  overflow: hidden;
}

.bk-run-topbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--el-border-color-lighter);

  &.is-collapsed {
    border-bottom: none;
  }
}

.bk-run-topbar__left,
.bk-run-topbar__right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.bk-summary-toggle-btn {
  color: var(--el-text-color-secondary);
  font-size: 12px;

  &:hover {
    color: var(--el-color-primary);
  }
}

.bk-random-fail-switch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid var(--el-color-warning-light-5);
  background: var(--el-color-warning-light-9);
  color: var(--el-color-warning-dark-2);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  user-select: none;
  transition: border-color 0.15s ease, background-color 0.15s ease, box-shadow 0.15s ease;

  i {
    font-size: 11px;
    color: var(--el-color-warning);
  }

  &.is-active {
    border-color: var(--el-color-warning);
    background: var(--el-color-warning-light-8);
    box-shadow: 0 0 0 2px var(--el-color-warning-light-9);
    font-weight: 600;
  }
}

.bk-build-title {
  font-size: 15px;
  color: var(--el-text-color-primary);
}

.bk-build-seq {
  color: var(--el-text-color-secondary);
  font-weight: 400;
  font-size: 13px;
}

.bk-summary-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
  padding: 8px 16px;
  background: var(--el-fill-color-lighter);
  font-size: 12px;
  line-height: 1.4;
}

.bk-summary-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.bk-summary-label {
  color: var(--el-text-color-secondary);
  white-space: nowrap;
}

.bk-summary-val {
  color: var(--el-text-color-primary);
  font-weight: 500;
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bk-summary-divider {
  width: 1px;
  height: 12px;
  background: var(--el-border-color);
  flex-shrink: 0;
}

.bk-edit-remark-btn {
  border: none;
  background: transparent;
  color: var(--el-color-primary);
  cursor: pointer;
  font-size: 11px;
  padding: 2px 4px;
  border-radius: 4px;

  &:hover {
    background: var(--el-color-primary-light-9);
  }
}

.bk-review-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border: 1px solid var(--el-color-warning-light-5);
  border-radius: 8px;
  background: var(--el-color-warning-light-9);
}

.bk-review-banner__title {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--el-color-warning-dark-2);
  font-size: 14px;
}

.bk-review-banner__main p {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--el-text-color-regular);
}

.bk-review-banner__actions {
  display: flex;
  gap: 8px;
}

.bk-reject-banner {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 16px;
  border: 1px solid var(--el-color-danger-light-5);
  border-radius: 8px;
  background: var(--el-color-danger-light-9);
}

.bk-reject-banner__title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: var(--el-color-danger);
  font-size: 13px;
}

.bk-reject-banner__time {
  margin-left: auto;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.bk-reject-banner__comment {
  margin: 0;
  padding-left: 20px;
  font-size: 12px;
  color: var(--el-text-color-regular);
}

.bk-detail-tabs-card {
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-bg-color);
  padding: 4px 16px 16px;
  min-width: 0;
  width: 100%;
  box-sizing: border-box;

  &.bk-detail-tabs-card--single {
    padding: 14px 16px 16px;
  }

  :deep(.el-tabs__content),
  :deep(.el-tab-pane) {
    min-width: 0;
  }

  :deep(.bk-canvas-wrapper) {
    max-height: calc(100vh - 340px);
    min-height: 360px;
  }
}

.bk-detail-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}

.bk-detail-timeline,
.bk-detail-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--el-text-color-regular);
}

.bk-attempt-pill {
  padding: 2px 8px;
  border-radius: 4px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-weight: 600;
}

.bk-time-node i {
  font-style: normal;
  color: var(--el-color-primary);
}

.bk-time-sep {
  color: var(--el-border-color);
}

.bk-duration-chip {
  padding: 2px 8px;
  border-radius: 4px;
  background: var(--el-fill-color-light);
  color: var(--el-text-color-primary);
}

.bk-json-view {
  margin: 0;
  padding: 14px;
  border-radius: 6px;
  background: #1e1e1e;
  color: #d4d4d4;
  font-family: Consolas, 'Courier New', monospace;
  font-size: 12px;
  line-height: 1.55;
  min-height: calc(100vh - 280px);
  overflow-x: auto;
  overflow-y: visible;
}

.bk-log-panel {
  margin-top: 12px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  overflow: hidden;
  background: var(--el-bg-color);
  transition: border-color 0.25s ease, box-shadow 0.25s ease;

  &.is-highlighted {
    border-color: var(--el-color-primary);
    box-shadow: 0 0 0 2px var(--el-color-primary-light-8);
  }
}

.bk-log-panel__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 14px;
  background: var(--el-fill-color-light);
  border-bottom: 1px solid var(--el-border-color-lighter);
  color: var(--el-text-color-primary);
}

.bk-log-panel__title {
  display: flex;
  align-items: center;
  gap: 8px;

  small {
    color: var(--el-text-color-secondary);
  }
}

.bk-log-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.bk-log-panel__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.bk-log-terminal {
  background: #1e1e1e;
  color: #d4d4d4;
  font-family: Consolas, 'Courier New', monospace;
  font-size: 13px;
  line-height: 1.6;
  padding: 8px 0;
  height: 300px;
  overflow-y: auto;
}

.bk-log-line {
  display: flex;
  align-items: flex-start;

  &:hover {
    background: rgba(255, 255, 255, 0.04);
  }

  &.is-err {
    background: rgba(241, 76, 76, 0.14);
    color: #f14c4c;
  }
  &.is-ok {
    color: #4ec9b0;
  }
  &.is-warn {
    color: #dcdcaa;
  }
}

.bk-log-ln {
  width: 44px;
  flex-shrink: 0;
  padding: 1px 8px;
  margin-right: 12px;
  text-align: right;
  background: #252526;
  border-right: 1px solid #3c3c3c;
  color: #858585;
  user-select: none;
}

.bk-log-txt {
  padding: 1px 12px 1px 0;
  white-space: pre-wrap;
  word-break: break-word;
}

.bk-errors-drawer {
  margin-top: 12px;
  border: 1px solid var(--el-color-danger-light-5);
  border-radius: 8px;
  background: var(--el-bg-color);
  overflow: hidden;
}

.bk-errors-drawer__head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  background: var(--el-color-danger-light-9);
  cursor: pointer;
}

.bk-errors-drawer__left {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--el-color-danger);
}

.bk-error-count {
  padding: 0 7px;
  border-radius: 10px;
  background: var(--el-color-danger);
  color: #ffffff;
  font-size: 11px;
  font-weight: 600;
}

.bk-errors-drawer__tip {
  margin-left: auto;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.bk-err-msg {
  color: var(--el-color-danger);
}

.bk-err-viewing {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  cursor: default;
}

.bk-errors-drawer :deep(.is-viewing-error-row td.el-table__cell) {
  background: var(--el-fill-color-lighter);
}

.bk-err-ops {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
}

.bk-artifacts-split {
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr);
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  min-height: 280px;
  overflow: hidden;
}

.bk-artifacts-side {
  border-right: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 8px;
}

.bk-artifact-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 10px;
  border-radius: 6px;
  cursor: pointer;
  transition: background-color 0.15s ease;

  strong {
    display: block;
    font-size: 13px;
    color: var(--el-text-color-primary);
  }

  small {
    font-size: 11px;
    color: var(--el-text-color-secondary);
  }

  &:hover {
    background: var(--el-fill-color-light);
  }

  &.is-active {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
    strong {
      color: var(--el-color-primary);
    }
  }
}

.bk-artifacts-preview {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.bk-artifacts-preview__head {
  display: flex;
  align-items: center;
  justify-content: space-between;

  h3 {
    margin: 0;
    font-size: 15px;
    color: var(--el-text-color-primary);
  }

  small {
    color: var(--el-text-color-secondary);
  }
}

.bk-report-kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.bk-kpi-box {
  padding: 10px 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-fill-color-lighter);
  display: flex;
  flex-direction: column;
  gap: 3px;

  span {
    font-size: 11px;
    color: var(--el-text-color-secondary);
  }

  strong {
    font-size: 16px;
    color: var(--el-text-color-primary);
  }
}

.bk-report-content {
  margin: 0;
  padding: 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-fill-color-lighter);
  color: var(--el-text-color-primary);
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
}

.bk-changes-panel,
.bk-params-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;

  h4 {
    margin: 0 0 8px;
    font-size: 13px;
    color: var(--el-text-color-primary);
  }
}

.bk-tag-cloud {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.bk-event-list {
  margin: 0;
  padding-left: 18px;
  font-size: 12px;
  color: var(--el-text-color-regular);
  line-height: 1.7;
}

.bk-review-desc {
  margin: 0;
  padding: 8px 10px;
  background: var(--el-color-warning-light-9);
  border-radius: 6px;
  color: var(--el-color-warning-dark-2);
  font-size: 12px;
}

.bk-task-outputs-strip {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 6px 12px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  font-size: 12px;
}

.bk-task-outputs-label {
  color: var(--el-text-color-secondary);
  font-weight: 500;
}

.bk-task-host-results {
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.bk-run-vars-dialog {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 62vh;
  overflow-y: auto;
}

.bk-run-vars-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.bk-run-vars-summary {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.bk-run-vars-empty {
  padding: 24px 12px;
  text-align: center;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.bk-run-vars-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.bk-run-vars-section__title {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.bk-run-vars-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  font-size: 12px;
  border: 1px solid var(--el-border-color-lighter);

  th,
  td {
    padding: 7px 10px;
    border-bottom: 1px solid var(--el-border-color-lighter);
    text-align: left;
    vertical-align: middle;
  }

  th {
    background: var(--el-fill-color-lighter);
    color: var(--el-text-color-secondary);
    font-weight: 600;
  }

  tbody tr:last-child td {
    border-bottom: none;
  }
}

.bk-run-var-key-cell {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;

  code {
    color: var(--el-color-primary);
    font-size: 12px;
  }
}

.bk-run-var-label {
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.bk-run-var-ref {
  margin-top: 2px;

  code {
    font-size: 11px;
    color: var(--el-text-color-secondary);
  }
}

.bk-run-var-badge {
  display: inline-flex;
  align-items: center;
  padding: 0 5px;
  border-radius: 3px;
  font-size: 10px;
  background: var(--el-fill-color);
  color: var(--el-text-color-secondary);
}

.bk-run-var-badge--secret {
  background: var(--el-color-warning-light-9);
  color: var(--el-color-warning-dark-2);
}

.bk-run-var-value {
  display: block;
  color: var(--el-text-color-primary);
  word-break: break-all;
  white-space: pre-wrap;
}

.bk-run-var-muted {
  color: var(--el-text-color-placeholder);
}

@media (max-width: 900px) {
  .bk-summary-cols,
  .bk-report-kpis,
  .bk-artifacts-split {
    grid-template-columns: 1fr;
  }
}
</style>
