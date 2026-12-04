<template>
  <div class="bk-canvas-wrapper" :class="{ 'is-compact': compact, [`is-mode-${mode}`]: true }">
    <div class="bk-canvas-scroll">
      <TransitionGroup name="bk-dnd-move" tag="div" class="bk-canvas-track">
        <!-- Stage-1: Trigger 触发阶段（可由 showTriggerStage 控制） -->
        <div
          v-if="mode !== 'run' && showTriggerStage"
          key="__stage-trigger"
          class="bk-stage-col bk-stage-col--trigger"
        >
          <div class="bk-stage-card is-trigger">
            <header class="bk-stage-head">
              <div class="bk-stage-title-wrap">
                <span class="bk-stage-badge">{{ t('pipelineRun.canvas.triggerStage') }}</span>
                <strong class="bk-stage-title">{{ t('pipelineRun.canvas.triggersAndInputs') }}</strong>
              </div>
              <span class="bk-stage-meta-tag">{{ t('pipelineRun.canvas.enabledCount', { count: enabledTriggers.length }) }}</span>
            </header>

            <div class="bk-stage-jobs">
              <div class="bk-job-card">
                <button
                  type="button"
                  class="bk-job-head"
                  :class="{ 'is-selected': selectedType === 'trigger' }"
                  @click="emit('select-trigger')"
                >
                  <span class="bk-job-num">1-1</span>
                  <span class="bk-job-name">{{ t('pipelineRun.canvas.trigger') }}</span>
                  <span class="bk-job-env-icon" :title="t('pipelineRun.canvas.triggersAndGlobalInputs')">
                    <i class="fas fa-bolt" aria-hidden="true" />
                  </span>
                </button>

                <div class="bk-task-rail">
                  <button
                    v-for="item in visibleTriggerCards"
                    :key="item.key"
                    type="button"
                    class="bk-task-card"
                    :class="{ 'is-disabled': !item.enabled, 'is-selected': selectedType === 'trigger' }"
                    @click="emit('select-trigger', item.key)"
                  >
                    <span class="bk-task-dot" />
                    <span class="bk-task-icon" :style="{ color: item.enabled ? 'var(--el-color-primary)' : 'var(--el-text-color-placeholder)' }">
                      <i :class="['fas', item.icon]" aria-hidden="true" />
                    </span>
                    <span class="bk-task-body">
                      <strong>{{ item.label }}</strong>
                      <small>{{ item.summary }}</small>
                    </span>
                    <el-tag size="small" :type="item.enabled ? 'success' : 'info'" effect="plain">
                      {{ t(item.enabled ? 'pipelineRun.canvas.enabled' : 'pipelineRun.canvas.disabled') }}
                    </el-tag>
                  </button>

                  <button
                    type="button"
                    class="bk-task-card"
                    @click="emit('select-variables')"
                  >
                    <span class="bk-task-dot" />
                    <span class="bk-task-icon" style="color: var(--el-color-primary)">
                      <i class="fas fa-sliders-h" aria-hidden="true" />
                    </span>
                    <span class="bk-task-body">
                      <strong>{{ t('pipelineRun.canvas.triggersAndVariables') }}</strong>
                      <small>{{ t('pipelineRun.canvas.triggerVariableCount', { triggers: enabledTriggers.length, variables: variableCount }) }}</small>
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div v-if="mode === 'edit'" class="bk-stage-connector">
            <span class="bk-conn-line" />
            <button
              type="button"
              class="bk-conn-plus"
              :title="t('pipelineRun.canvas.insertStage')"
              @click="emit('insert-stage', 0)"
            >
              <i class="fas fa-plus" aria-hidden="true" />
            </button>
            <span class="bk-conn-line" />
          </div>
          <div v-else class="bk-stage-connector bk-stage-connector--readonly">
            <span class="bk-conn-line" />
            <span class="bk-conn-arrow" />
          </div>
        </div>

        <!-- 业务/执行 Stage 列 -->
        <template v-for="(stage, sIndex) in stages">
          <div
            v-if="!hideSkipped || getStageState(sIndex) !== 'skipped'"
            :key="stage.id"
            class="bk-stage-col"
            :class="{ 'is-finally': stage.isFinally }"
          >
            <div
              class="bk-stage-card"
              :class="[
                `is-state-${getStageState(sIndex)}`,
                {
                  'is-selected': selectedType === 'stage' && selectedId === stage.id,
                  'is-dimmed': isStageDimmed(sIndex),
                  'is-predicted-skip': isPredictedSkip(stage),
                  'is-dragging': dragState.kind === 'stage' && draggingVisualId === stage.id,
                  'is-drop-left': dropTarget.kind === 'stage' && dropTarget.stageId === stage.id && !dropTarget.after,
                  'is-drop-right': dropTarget.kind === 'stage' && dropTarget.stageId === stage.id && dropTarget.after,
                  'is-just-dropped': lastDroppedId === stage.id
                }
              ]"
              @dragenter="onStageDragOver($event, stage, sIndex)"
              @dragover="onStageDragOver($event, stage, sIndex)"
              @drop="onStageDrop($event, stage, sIndex)"
            >
              <!-- Stage 头部（内置准入闪电徽标 + 拖拽手柄） -->
              <header
                class="bk-stage-head"
                :class="{ 'is-clickable': mode === 'edit', 'is-draggable': mode === 'edit' && !stage.isFinally }"
                :draggable="mode === 'edit' && !stage.isFinally"
                @dragstart="onStageDragStart($event, stage, sIndex)"
                @dragend="resetDragState"
                @click="mode === 'edit' && emit('select-stage', stage.id)"
                @contextmenu.prevent="mode === 'edit' && emit('save-as-plugin', { kind: 'stage', stage })"
              >
                <div class="bk-stage-title-wrap">
                  <span
                    v-if="mode === 'edit' && !stage.isFinally"
                    class="bk-drag-handle"
                    :title="t('pipelineRun.canvas.reorderStage')"
                  >
                    <i class="fas fa-grip-vertical" aria-hidden="true" />
                  </span>
                  <button
                    type="button"
                    draggable="false"
                    class="bk-checkin-bolt"
                    :class="checkInClasses(stage, sIndex)"
                    :title="checkInTitle(stage, sIndex)"
                    :disabled="previewLocked"
                    @click.stop="handleCheckInClick(stage, sIndex)"
                  >
                    <i class="fas fa-bolt" aria-hidden="true" />
                  </button>
                  <span v-if="stage.isFinally" class="bk-stage-final-tag">{{ t('pipelineRun.canvas.finalStage') }}</span>
                  <span v-else-if="stageRunsAfterFailure(stage)" class="bk-stage-final-tag">{{ t('pipelineRun.canvas.alwaysRun') }}</span>
                  <strong class="bk-stage-title" :title="stage.name">
                    {{ stage.name || t('pipelineRun.canvas.unnamedStageNumber', { number: sIndex + 2 }) }}
                  </strong>
                  <span v-if="stage.fastKill" class="bk-stage-mini-badge" :title="t('pipelineRun.canvas.fastKillEnabled')">
                    FastKill
                  </span>
                </div>

                <div class="bk-stage-head-right">
                  <template v-if="mode === 'edit'">
                    <button
                      v-if="sIndex > 0 && !stage.isFinally"
                      type="button"
                      draggable="false"
                      class="bk-icon-btn"
                      :title="t('pipelineRun.canvas.moveStageLeft')"
                      @click.stop="emit('move-stage', { index: sIndex, direction: -1 })"
                    >
                      <i class="fas fa-chevron-left" aria-hidden="true" />
                    </button>
                    <button
                      v-if="sIndex < stages.length - 1 && !stage.isFinally && !stages[sIndex + 1]?.isFinally"
                      type="button"
                      draggable="false"
                      class="bk-icon-btn"
                      :title="t('pipelineRun.canvas.moveStageRight')"
                      @click.stop="emit('move-stage', { index: sIndex, direction: 1 })"
                    >
                      <i class="fas fa-chevron-right" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      draggable="false"
                      class="bk-icon-btn"
                      :title="t('pipelineRun.canvas.saveReusable')"
                      @click.stop="emit('save-as-plugin', { kind: 'stage', stage })"
                    >
                      <i class="far fa-bookmark" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      draggable="false"
                      class="bk-icon-btn"
                      :title="t('pipelineRun.canvas.copyStage')"
                      @click.stop="emit('copy-stage', stage.id)"
                    >
                      <i class="far fa-copy" aria-hidden="true" />
                    </button>
                    <button
                      v-if="stages.length > 1"
                      type="button"
                      draggable="false"
                      class="bk-icon-btn is-danger"
                      :title="t('pipelineRun.canvas.removeStage')"
                      @click.stop="emit('remove-stage', stage.id)"
                    >
                      <i class="far fa-trash-alt" aria-hidden="true" />
                    </button>
                  </template>
                  <template v-else-if="mode === 'preview'">
                    <el-tag
                      v-if="previewDecision(stage)"
                      size="small"
                      effect="plain"
                      :type="previewDecision(stage).tone"
                      :title="previewReason(stage)"
                    >
                      {{ previewDecision(stage).label }}
                    </el-tag>
                    <el-checkbox
                      :disabled="previewLocked || !scopeSelection(stage).hasOptionalTasks"
                      :model-value="scopeSelection(stage).checked"
                      :indeterminate="scopeSelection(stage).indeterminate"
                      :aria-label="stage.name"
                      @change="updateSkippedPath(pipelineNodePath(stage), !$event)"
                    />
                  </template>
                  <template v-else-if="mode === 'run'">
                    <span class="bk-stage-run-status" :class="`is-${getStageState(sIndex)}`">
                      <i :class="['fas', statusIcon(getStageState(sIndex))]" aria-hidden="true" />
                    </span>
                    <el-button
                      v-if="reviewableStageId === stage.id && getStageState(sIndex) === 'approval'"
                      type="warning"
                      size="small"
                      @click.stop="emit('approve-stage', stage)"
                    >
                      {{ t('pipelineRun.canvas.goToApproval') }}
                    </el-button>
                  </template>
                </div>
              </header>

              <!-- 预览模式跳过原因提示 -->
              <div
                v-if="isPredictedSkip(stage) && previewReason(stage)"
                class="bk-preview-reason-bar"
                :title="previewReason(stage)"
              >
                <i class="fas fa-info-circle" aria-hidden="true" />
                <span>{{ previewReason(stage) }}</span>
              </div>

              <!-- 人工审核提示标签条 -->
              <div
                v-if="stage.checkIn?.mode === 'manual' || stage.approval || getStageReviewState(stage, sIndex)"
                class="bk-stage-review-bar"
                :class="stageReviewBarClass(stage, sIndex)"
                :title="stageReviewTooltip(stage, sIndex)"
                @click.stop="handleCheckInClick(stage, sIndex)"
              >
                <i
                  class="fas"
                  :class="stageReviewIcon(stage, sIndex)"
                  aria-hidden="true"
                />
                <span class="bk-stage-review-bar__text">{{ stageReviewLabel(stage, sIndex) }}</span>
              </div>

              <!-- 同 Stage 内并行 Job 列表 -->
              <TransitionGroup
                name="bk-dnd-move"
                tag="div"
                class="bk-stage-jobs"
                :class="{ 'is-drop-inside': dropTarget.kind === 'job' && dropTarget.stageId === stage.id && !dropTarget.jobId }"
                @dragenter="onJobListDragOver($event, stage)"
                @dragover="onJobListDragOver($event, stage)"
                @drop="onJobListDrop($event, stage)"
              >
                <div
                  v-for="(job, jIndex) in stage.jobs"
                  :key="job.id"
                  class="bk-job-card"
                  :class="[
                    `is-state-${getJobState(job)}`,
                    {
                      'is-disabled': job.flowControl?.enabled === false,
                      'is-invalid': mode === 'edit' && getJobValidationIssues(job).length > 0,
                      'is-dragging': dragState.kind === 'job' && draggingVisualId === job.id,
                      'is-drop-top': dropTarget.kind === 'job' && dropTarget.jobId === job.id && !dropTarget.after,
                      'is-drop-bottom': dropTarget.kind === 'job' && dropTarget.jobId === job.id && dropTarget.after,
                      'is-just-dropped': lastDroppedId === job.id
                    }
                  ]"
                  @dragenter="onJobDragOver($event, stage, job)"
                  @dragover="onJobDragOver($event, stage, job)"
                  @drop="onJobDrop($event, stage, job)"
                >
                  <!-- Job 柔和工程风格头部（使用 div 避免原生 button 拦截 HTML5 拖拽） -->
                  <div
                    :role="mode === 'preview' ? undefined : 'button'"
                    :tabindex="mode === 'preview' ? undefined : 0"
                    class="bk-job-head"
                    :class="[
                      `is-state-${getJobState(job)}`,
                      {
                        'is-selected': selectedType === 'job' && selectedId === job.id,
                        'is-draggable': mode === 'edit'
                      }
                    ]"
                    :draggable="mode === 'edit'"
                    @dragstart="onJobDragStart($event, stage, job)"
                    @dragend="resetDragState"
                    @click="mode !== 'preview' && emit('select-job', { stageId: stage.id, jobId: job.id })"
                    @keydown.enter.self.prevent="mode !== 'preview' && emit('select-job', { stageId: stage.id, jobId: job.id })"
                    @contextmenu.prevent="mode === 'edit' && emit('save-as-plugin', { kind: 'job', job })"
                  >
                    <span
                      v-if="mode === 'edit'"
                      class="bk-drag-handle"
                      :title="t('pipelineRun.canvas.reorderJob')"
                    >
                      <i class="fas fa-grip-vertical" aria-hidden="true" />
                    </span>
                    <span class="bk-job-num">
                      <i
                        v-if="job.matrix?.enabled"
                        class="fas fa-th bk-job-matrix-corner"
                        :title="t('pipelineRun.canvas.matrixEnabled')"
                        aria-hidden="true"
                      />
                      {{ (mode === 'run' || !showTriggerStage ? sIndex + 1 : sIndex + 2) }}-{{ jIndex + 1 }}
                    </span>

                    <span v-if="mode === 'run'" class="bk-job-run-icon" :class="`is-${getJobState(job)}`">
                      <i :class="['fas', statusIcon(getJobState(job))]" aria-hidden="true" />
                    </span>

                    <span class="bk-job-name" :title="job.name">{{ job.name || t('pipelineRun.canvas.unnamedJob') }}</span>

                    <span class="bk-job-badges">
                      <el-tag
                        v-if="previewDecision(stage, job) && !isPredictedSkip(stage)"
                        size="small"
                        effect="plain"
                        :type="previewDecision(stage, job).tone"
                        :title="previewReason(stage, job)"
                      >
                        {{ previewDecision(stage, job).label }}
                      </el-tag>
                      <el-checkbox
                        v-if="mode === 'preview'"
                        :disabled="previewLocked || !scopeSelection(stage, job).hasOptionalTasks"
                        :model-value="scopeSelection(stage, job).checked"
                        :indeterminate="scopeSelection(stage, job).indeterminate"
                        size="small"
                        :aria-label="job.name"
                        :title="t('pipelineRun.canvas.toggleJobSkipped')"
                        @click.stop
                        @change="updateSkippedPath(pipelineNodePath(stage, job), !$event)"
                      />
                      <button
                        v-if="mode === 'edit'"
                        type="button"
                        draggable="false"
                        class="bk-icon-btn"
                        :title="t('pipelineRun.canvas.saveJobReusable')"
                        @click.stop="emit('save-as-plugin', { kind: 'job', job })"
                      >
                        <i class="far fa-bookmark" aria-hidden="true" />
                      </button>
                      <i
                        v-if="job.mutex?.enabled"
                        class="fas fa-lock"
                        :title="t('pipelineRun.canvas.mutexGroup', { name: job.mutex.name || t('pipelineRun.canvas.unnamed') })"
                        aria-hidden="true"
                      />
                      <span v-if="mode === 'run' && getJobDuration(job)" class="bk-job-duration">
                        {{ getJobDuration(job) }}
                      </span>
                      <span v-if="mode !== 'preview'" class="bk-job-env-icon" :title="envLabel(job)">
                        <i :class="envIcon(job)" aria-hidden="true" />
                      </span>
                    </span>
                  </div>

                  <div
                    v-if="isPredictedSkip(stage, job) && !isPredictedSkip(stage) && previewReason(stage, job)"
                    class="bk-preview-reason-bar bk-preview-reason-bar--job"
                    :title="previewReason(stage, job)"
                  >
                    <i class="fas fa-info-circle" aria-hidden="true" />
                    <span>{{ previewReason(stage, job) }}</span>
                  </div>

                  <div v-if="job.environment && mode !== 'run'" class="bk-job-env-sub">
                    <span>{{ envLabel(job) }}</span>
                    <strong :title="formatJobHostsSummary(job)">{{ formatJobHostsSummary(job) }}</strong>
                  </div>
                  <div
                    v-if="mode === 'edit' && getJobValidationIssues(job).length"
                    class="bk-node-issue-bar"
                    :title="getJobValidationIssues(job).join(t('pipelineRun.canvas.issueSeparator'))"
                    @click.stop="emit('select-job', { stageId: stage.id, jobId: job.id })"
                  >
                    <i class="fas fa-exclamation-circle" aria-hidden="true" />
                    <span>{{ getJobValidationIssues(job)[0] }}</span>
                  </div>

                  <!-- Job 内串行 Task 列表 -->
                  <TransitionGroup
                    name="bk-dnd-move"
                    tag="div"
                    class="bk-task-rail"
                    :class="{ 'is-drop-inside': dropTarget.kind === 'task' && dropTarget.jobId === job.id && !dropTarget.taskId }"
                    @dragenter="onTaskRailDragOver($event, stage, job)"
                    @dragover="onTaskRailDragOver($event, stage, job)"
                    @drop="onTaskRailDrop($event, stage, job)"
                  >
                    <div
                      v-for="task in visibleTasks(job)"
                      :key="task.id"
                      class="bk-task-row"
                      :class="{
                        'is-error-focus': focusedTaskId === task.id,
                        'is-dragging': dragState.kind === 'task' && draggingVisualId === task.id,
                        'is-drop-top': dropTarget.kind === 'task' && dropTarget.taskId === task.id && !dropTarget.after,
                        'is-drop-bottom': dropTarget.kind === 'task' && dropTarget.taskId === task.id && dropTarget.after,
                        'is-just-dropped': lastDroppedId === task.id
                      }"
                      @dragenter="onTaskDragOver($event, stage, job, task)"
                      @dragover="onTaskDragOver($event, stage, job, task)"
                      @drop="onTaskDrop($event, stage, job, task)"
                    >
                        <span v-if="focusedTaskId === task.id" class="bk-error-pointer" :title="t('pipelineRun.canvas.currentError')">
                          <i class="fas fa-arrow-right" aria-hidden="true" />
                        </span>
                        <div
                          :role="mode === 'preview' ? undefined : 'button'"
                          :tabindex="mode === 'preview' ? undefined : 0"
                          class="bk-task-card"
                          :class="[
                            `is-state-${getTaskState(task)}`,
                            {
                              'is-selected': selectedType === 'task' && selectedId === task.id,
                              'is-disabled': task.flowControl?.enabled === false,
                              'is-invalid': mode === 'edit' && getTaskValidationIssues(task).length > 0,
                              'is-skipped': mode === 'preview' && isStepSkipped(stage, job, task),
                              'is-draggable': mode === 'edit'
                            }
                          ]"
                          :draggable="mode === 'edit'"
                          @contextmenu.prevent="mode === 'edit' && emit('save-as-plugin', { kind: 'task', task })"
                          @dragstart="onTaskDragStart($event, stage, job, task)"
                          @dragend="resetDragState"
                          @click="mode !== 'preview' && emit('select-task', { stageId: stage.id, jobId: job.id, taskId: task.id })"
                          @keydown.enter.self.prevent="mode !== 'preview' && emit('select-task', { stageId: stage.id, jobId: job.id, taskId: task.id })"
                        >
                          <span class="bk-task-dot" />
                          <span
                            v-if="mode === 'edit'"
                            class="bk-drag-handle bk-drag-handle--task"
                            :title="t('pipelineRun.canvas.reorderStep')"
                          >
                            <i class="fas fa-grip-vertical" aria-hidden="true" />
                          </span>
                          <span
                            class="bk-task-icon"
                            :style="{ color: taskIconColor(task) }"
                          >
                            <i
                              v-if="mode === 'run'"
                              :class="['fas', statusIcon(getTaskState(task))]"
                              aria-hidden="true"
                            />
                            <i v-else :class="['fas', atomIcon(task)]" aria-hidden="true" />
                          </span>

                          <span class="bk-task-body">
                            <strong>
                              {{ task.name || t('pipelineRun.canvas.unnamedStep') }}
                              <i
                                v-if="task.fixed"
                                class="fas fa-lock bk-fixed-lock"
                                :title="t('pipelineRun.canvas.requiredStep')"
                                aria-hidden="true"
                              />
                            </strong>
                            <small
                              v-if="mode === 'edit' && hasDistinctGfsScriptPath(task)"
                              class="bk-task-script-path"
                              :title="getGfsScriptPath(task)"
                            >
                              {{ t('pipelineRun.canvas.scriptPath', { path: getGfsScriptPath(task) }) }}
                            </small>
                            <span v-if="taskControlFlags(task).length && mode === 'edit'" class="bk-task-flags">
                              <span v-for="flag in taskControlFlags(task)" :key="flag" class="bk-flag-pill">
                                {{ flag }}
                              </span>
                            </span>
                            <span v-else-if="mode === 'run' && taskRunFlags(task).length" class="bk-task-flags">
                              <span
                                v-for="flag in taskRunFlags(task)"
                                :key="flag.label"
                                class="bk-flag-pill"
                                :class="flag.tone ? `is-${flag.tone}` : ''"
                                :title="flag.title || flag.label"
                              >
                                {{ flag.label }}
                              </span>
                            </span>
                            <span
                              v-if="mode === 'edit' && getTaskValidationIssues(task).length"
                              class="bk-task-issue-tip"
                              :title="getTaskValidationIssues(task).join(t('pipelineRun.canvas.issueSeparator'))"
                            >
                              <i class="fas fa-exclamation-circle" aria-hidden="true" />
                              {{ getTaskValidationIssues(task)[0] }}
                            </span>
                          </span>

                          <span v-if="mode === 'run'" class="bk-task-run-right">
                            <span v-if="getTaskDuration(task)" class="bk-task-time">
                              {{ getTaskDuration(task) }}
                            </span>
                            <el-button
                              v-if="getTaskState(task) === 'failed'"
                              type="primary"
                              link
                              size="small"
                              @click.stop="emit('select-task', { stageId: stage.id, jobId: job.id, taskId: task.id })"
                            >
                              {{ t('pipelineRun.canvas.logs') }}
                            </el-button>
                          </span>

                          <span v-else-if="mode === 'preview'" class="bk-task-check" @click.stop>
                            <el-tag
                              v-if="previewDecision(stage, job, task) && !isPredictedSkip(stage) && !isPredictedSkip(stage, job)"
                              size="small"
                              effect="plain"
                              :type="previewDecision(stage, job, task).tone"
                              :title="previewReason(stage, job, task)"
                            >
                              {{ previewDecision(stage, job, task).label }}
                            </el-tag>
                            <el-checkbox
                              :disabled="previewLocked || Boolean(task.fixed)"
                              :model-value="!isStepSkipped(stage, job, task)"
                              :aria-label="task.name"
                              @change="updateSkippedPath(pipelineNodePath(stage, job, task), !$event)"
                            />
                          </span>

                          <button
                            v-else-if="mode === 'edit'"
                            type="button"
                            draggable="false"
                            class="bk-task-save-btn"
                            :title="t('pipelineRun.canvas.saveReusable')"
                            @click.stop="emit('save-as-plugin', { kind: 'task', task })"
                          >
                            <i class="far fa-bookmark" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                    <!-- POST 阶段折叠展示 -->
                    <div v-if="postActions(job).length" key="__post-block" class="bk-post-block">
                      <button
                        type="button"
                        class="bk-post-toggle"
                        @click="togglePost(job.id)"
                      >
                        <i
                          class="fas"
                          :class="expandedPosts[job.id] ? 'fa-chevron-up' : 'fa-chevron-down'"
                          aria-hidden="true"
                        />
                        <span>{{ t('pipelineRun.canvas.postCount', { count: postActions(job).length }) }}</span>
                      </button>
                      <div v-if="expandedPosts[job.id]" class="bk-post-list">
                        <div v-for="item in postActions(job)" :key="item.id" class="bk-post-item">
                          <i class="fas fa-broom" aria-hidden="true" />
                          <span>{{ t('pipelineRun.canvas.postAction', { action: item.label }) }}</span>
                        </div>
                      </div>
                    </div>

                    <!-- 编辑态末尾新增 Task 圆钮 -->
                    <div v-if="mode === 'edit'" key="__add-task" class="bk-add-task-wrap">
                      <button
                        type="button"
                        class="bk-add-task-btn"
                        :title="t('pipelineRun.canvas.addStep')"
                        @click.stop="emit('add-task', { stageId: stage.id, jobId: job.id })"
                      >
                        <i class="fas fa-plus" aria-hidden="true" />
                      </button>
                    </div>
                  </TransitionGroup>
                </div>

                <button
                  v-if="mode === 'edit'"
                  key="__add-job"
                  type="button"
                  class="bk-add-job-btn"
                  :class="{ 'is-drop-atom': dropTarget.kind === 'new-job' && dropTarget.stageId === stage.id }"
                  @click.stop="emit('add-job', stage.id)"
                  @dragenter="onNewJobDragOver($event, stage)"
                  @dragover="onNewJobDragOver($event, stage)"
                  @drop="onNewJobDrop($event, stage)"
                >
                  <i class="fas fa-plus" aria-hidden="true" />
                  {{ t(dropTarget.kind === 'new-job' && dropTarget.stageId === stage.id ? 'pipelineRun.canvas.createParallelJob' : 'pipelineRun.canvas.addParallelJob') }}
                </button>
              </TransitionGroup>
            </div>

            <!-- Stage 间连线（支持点击 + 号或直接拖入插件卡片插入新阶段） -->
            <div
              v-if="mode === 'edit' && !stage.isFinally"
              class="bk-stage-connector"
              :class="{ 'is-drop-atom': dropTarget.kind === 'insert-stage' && dropTarget.stageIndex === sIndex + 1 }"
              @dragenter="onInsertStageDragOver($event, sIndex + 1)"
              @dragover="onInsertStageDragOver($event, sIndex + 1)"
              @drop="onInsertStageDrop($event, sIndex + 1)"
            >
              <span class="bk-conn-line" />
              <button
                type="button"
                class="bk-conn-plus"
                :title="t('pipelineRun.canvas.insertStageByDrop')"
                @click="emit('insert-stage', sIndex + 1)"
              >
                <i class="fas fa-plus" aria-hidden="true" />
              </button>
              <span class="bk-conn-line" />
            </div>
            <div
              v-else-if="sIndex < stages.length - 1"
              class="bk-stage-connector bk-stage-connector--readonly"
            >
              <span class="bk-conn-line" />
              <span class="bk-conn-arrow" />
            </div>
          </div>
        </template>

        <!-- 画布末尾：新增 Stage / Final 阶段 -->
        <div v-if="mode === 'edit'" key="__stage-end" class="bk-stage-col bk-stage-col--end">
          <div class="bk-end-actions">
            <div
              role="button"
              tabindex="0"
              class="bk-add-stage-box"
              :class="{ 'is-drop-atom': dropTarget.kind === 'new-stage' }"
              @click="emit('add-stage', false)"
              @keydown.enter.prevent="emit('add-stage', false)"
              @dragenter="onNewStageDragOver($event)"
              @dragover="onNewStageDragOver($event)"
              @drop="onNewStageDrop($event)"
            >
              <span class="bk-add-stage-circle"><i class="fas fa-plus" aria-hidden="true" /></span>
              <strong>{{ t(dropTarget.kind === 'new-stage' ? 'pipelineRun.canvas.createStage' : 'pipelineRun.canvas.addStage') }}</strong>
              <small>{{ t(draggingAtom ? 'pipelineRun.canvas.newStageByDrop' : 'pipelineRun.canvas.sequentialStage') }}</small>
            </div>
            <button
              v-if="!distinctFinalStage || !hasFinallyStage"
              type="button"
              class="bk-add-stage-box is-final"
              @click="emit('add-stage', true)"
            >
              <span class="bk-add-stage-circle"><i class="fas fa-flag-checkered" aria-hidden="true" /></span>
              <strong>{{ t(distinctFinalStage ? 'pipelineRun.canvas.addFinalStage' : 'pipelineRun.canvas.addAlwaysRunStage') }}</strong>
              <small>{{ t(distinctFinalStage ? 'pipelineRun.canvas.finalStageDescription' : 'pipelineRun.canvas.alwaysRunDescription') }}</small>
            </button>
          </div>
        </div>
      </TransitionGroup>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { t } from '@/core/i18n'
import { ATOM_MAP, JOB_ENVIRONMENTS } from './pipelineConstants.js'
import { isPipelineNodeSkipped, pipelineNodePath, setPipelineSkipPath } from './pipelineApiAdapter.js'
import { formatJobHostsSummary, resolveConfigHosts } from './usePipelineHostLabels.js'
import {
  formatClockDuration,
  getGfsScriptFileName,
  getGfsScriptPath,
  getJobValidationIssues,
  getStageReviewerNames,
  getTaskValidationIssues,
  isInFlightStatus,
  jobStatus,
  resolveElapsedMs,
  stageRunsAfterFailure,
  stageStatus,
  statusIcon,
  taskStatus,
  TRIGGERS
} from './pipelineModel.js'

const props = defineProps({
  config: { type: Object, required: true },
  mode: { type: String, default: 'edit' }, // 'edit' | 'preview' | 'run'
  run: { type: Object, default: null },
  selectedType: { type: String, default: '' },
  selectedId: { type: String, default: '' },
  focusedTaskId: { type: String, default: '' },
  skippedTaskPaths: { type: Array, default: () => [] },
  previewDecisions: { type: Object, default: () => ({}) },
  previewReasons: { type: Object, default: () => ({}) },
  previewLocked: { type: Boolean, default: false },
  distinctFinalStage: { type: Boolean, default: true },
  reviewableStageId: { type: String, default: '' },
  hideSkipped: { type: Boolean, default: false },
  showTriggerStage: { type: Boolean, default: true },
  compact: { type: Boolean, default: false },
  draggingAtom: { type: Object, default: null }
})

const emit = defineEmits([
  'select-trigger',
  'select-variables',
  'select-stage',
  'select-checkin',
  'select-job',
  'select-task',
  'add-stage',
  'insert-stage',
  'copy-stage',
  'move-stage',
  'remove-stage',
  'add-job',
  'add-task',
  'approve-stage',
  'retry-stage',
  'retry-task',
  'drop-node',
  'drop-atom',
  'save-as-plugin',
  'update:skippedTaskPaths'
])

const decisionLabels = computed(() => ({
  RUN: { label: t('pipelineRun.canvas.run'), tone: 'success' },
  SKIP: { label: t('pipelineRun.canvas.skip'), tone: 'info' },
  PREDICTED_SKIP: { label: t('pipelineRun.canvas.predictedSkip'), tone: 'warning' },
  CONDITIONAL: { label: t('pipelineRun.canvas.conditional'), tone: 'warning' }
}))
const nowTick = ref(Date.now())
let waitCountdownTimer = null

const hasActiveTimer = computed(() => {
  if (props.mode !== 'run') return false
  if (isInFlightStatus(props.run?.status)) return true
  const states = props.run?.states || {}
  return Object.values(states).some(st => Number(st?.waitUntil || 0) > nowTick.value)
})

watch(
  hasActiveTimer,
  active => {
    if (waitCountdownTimer) {
      window.clearInterval(waitCountdownTimer)
      waitCountdownTimer = null
    }
    if (active) {
      nowTick.value = Date.now()
      waitCountdownTimer = window.setInterval(() => {
        nowTick.value = Date.now()
      }, 1000)
    }
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  if (waitCountdownTimer) {
    window.clearInterval(waitCountdownTimer)
    waitCountdownTimer = null
  }
})

watch(
  () => props.config,
  cfg => {
    if (cfg) void resolveConfigHosts(cfg)
  },
  { immediate: true }
)
const expandedPosts = reactive({})
const lastDroppedId = ref('')
const draggingVisualId = ref('')
let dropFlashTimer = null
let dragVisualRaf = 0
const dragState = reactive({
  kind: '',
  stageId: '',
  stageIndex: -1,
  jobId: '',
  taskId: ''
})
const dropTarget = reactive({
  kind: '',
  stageId: '',
  stageIndex: -1,
  jobId: '',
  taskId: '',
  after: false
})

function markJustDropped(id) {
  if (!id) return
  lastDroppedId.value = id
  window.clearTimeout(dropFlashTimer)
  dropFlashTimer = window.setTimeout(() => {
    lastDroppedId.value = ''
  }, 560)
}

function scheduleDraggingVisual(id) {
  window.cancelAnimationFrame(dragVisualRaf)
  dragVisualRaf = window.requestAnimationFrame(() => {
    draggingVisualId.value = id
  })
}

onBeforeUnmount(() => {
  window.clearTimeout(dropFlashTimer)
  window.cancelAnimationFrame(dragVisualRaf)
})

watch(
  () => props.draggingAtom,
  atom => {
    if (!atom && !dragState.kind) {
      resetDragState()
    }
  }
)

function resetDragState() {
  window.cancelAnimationFrame(dragVisualRaf)
  draggingVisualId.value = ''
  dragState.kind = ''
  dragState.stageId = ''
  dragState.stageIndex = -1
  dragState.jobId = ''
  dragState.taskId = ''
  dropTarget.kind = ''
  dropTarget.stageId = ''
  dropTarget.stageIndex = -1
  dropTarget.jobId = ''
  dropTarget.taskId = ''
  dropTarget.after = false
}

function onStageDragStart(event, stage, index) {
  if (props.mode !== 'edit' || stage.isFinally) return
  event.stopPropagation()
  dragState.kind = 'stage'
  dragState.stageId = stage.id
  dragState.stageIndex = index
  scheduleDraggingVisual(stage.id)
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', stage.id)
  }
}

function onStageDragOver(event, stage, index) {
  if (props.mode !== 'edit' || dragState.kind !== 'stage' || stage.isFinally || dragState.stageId === stage.id) return
  event.preventDefault()
  event.stopPropagation()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  const rect = event.currentTarget.getBoundingClientRect()
  dropTarget.kind = 'stage'
  dropTarget.stageId = stage.id
  dropTarget.stageIndex = index
  dropTarget.jobId = ''
  dropTarget.taskId = ''
  dropTarget.after = event.clientX > rect.left + rect.width / 2
}

function onStageDrop(event, stage, index) {
  if (props.mode !== 'edit' || dragState.kind !== 'stage' || stage.isFinally) return
  event.preventDefault()
  event.stopPropagation()
  if (dragState.stageIndex !== index) {
    markJustDropped(dragState.stageId)
    emit('drop-node', {
      kind: 'stage',
      fromIndex: dragState.stageIndex,
      toIndex: index,
      after: dropTarget.after
    })
  }
  resetDragState()
}

function onJobDragStart(event, stage, job) {
  if (props.mode !== 'edit') return
  event.stopPropagation()
  dragState.kind = 'job'
  dragState.stageId = stage.id
  dragState.jobId = job.id
  scheduleDraggingVisual(job.id)
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', job.id)
  }
}

function onJobDragOver(event, stage, job) {
  if (props.mode !== 'edit') return
  if (props.draggingAtom) {
    event.preventDefault()
    event.stopPropagation()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    dropTarget.kind = 'task'
    dropTarget.stageId = stage.id
    dropTarget.jobId = job.id
    dropTarget.taskId = ''
    dropTarget.after = true
    return
  }
  if (dragState.kind !== 'job' || dragState.jobId === job.id) return
  if (dragState.stageId !== stage.id && stage.isFinally) return
  event.preventDefault()
  event.stopPropagation()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  const rect = event.currentTarget.getBoundingClientRect()
  dropTarget.kind = 'job'
  dropTarget.stageId = stage.id
  dropTarget.jobId = job.id
  dropTarget.taskId = ''
  dropTarget.after = event.clientY > rect.top + rect.height / 2
}

function onJobDrop(event, stage, job) {
  if (props.mode !== 'edit') return
  if (props.draggingAtom) {
    event.preventDefault()
    event.stopPropagation()
    emit('drop-atom', {
      atom: props.draggingAtom,
      stageId: stage.id,
      jobId: job.id,
      taskId: '',
      after: true
    })
    resetDragState()
    return
  }
  if (dragState.kind !== 'job') return
  event.preventDefault()
  event.stopPropagation()
  if (dragState.jobId !== job.id) {
    markJustDropped(dragState.jobId)
    emit('drop-node', {
      kind: 'job',
      fromStageId: dragState.stageId,
      fromJobId: dragState.jobId,
      toStageId: stage.id,
      toJobId: job.id,
      after: dropTarget.after
    })
  }
  resetDragState()
}

function onJobListDragOver(event, stage) {
  if (props.mode !== 'edit' || dragState.kind !== 'job') return
  if (dragState.stageId !== stage.id && stage.isFinally) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  dropTarget.kind = 'job'
  dropTarget.stageId = stage.id
  dropTarget.jobId = ''
  dropTarget.taskId = ''
  dropTarget.after = true
}

function onJobListDrop(event, stage) {
  if (props.mode !== 'edit' || dragState.kind !== 'job') return
  event.preventDefault()
  if (dragState.stageId !== stage.id || stage.jobs.length > 1) {
    markJustDropped(dragState.jobId)
    emit('drop-node', {
      kind: 'job',
      fromStageId: dragState.stageId,
      fromJobId: dragState.jobId,
      toStageId: stage.id,
      toJobId: '',
      after: true
    })
  }
  resetDragState()
}

function onTaskDragStart(event, stage, job, task) {
  if (props.mode !== 'edit') return
  event.stopPropagation()
  dragState.kind = 'task'
  dragState.stageId = stage.id
  dragState.jobId = job.id
  dragState.taskId = task.id
  scheduleDraggingVisual(task.id)
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', task.id)
  }
}

function onTaskDragOver(event, stage, job, task) {
  const isExternalAtom = Boolean(props.draggingAtom)
  if (props.mode !== 'edit') return
  if (!isExternalAtom && (dragState.kind !== 'task' || dragState.taskId === task.id)) return
  event.preventDefault()
  event.stopPropagation()
  if (event.dataTransfer) event.dataTransfer.dropEffect = isExternalAtom ? 'copy' : 'move'
  const rect = event.currentTarget.getBoundingClientRect()
  dropTarget.kind = 'task'
  dropTarget.stageId = stage.id
  dropTarget.jobId = job.id
  dropTarget.taskId = task.id
  dropTarget.after = event.clientY > rect.top + rect.height / 2
}

function onTaskDrop(event, stage, job, task) {
  if (props.mode !== 'edit') return
  if (props.draggingAtom) {
    event.preventDefault()
    event.stopPropagation()
    emit('drop-atom', {
      atom: props.draggingAtom,
      stageId: stage.id,
      jobId: job.id,
      taskId: task.id,
      after: dropTarget.after
    })
    resetDragState()
    return
  }
  if (dragState.kind !== 'task') return
  event.preventDefault()
  event.stopPropagation()
  if (dragState.taskId !== task.id) {
    markJustDropped(dragState.taskId)
    emit('drop-node', {
      kind: 'task',
      fromStageId: dragState.stageId,
      fromJobId: dragState.jobId,
      fromTaskId: dragState.taskId,
      toStageId: stage.id,
      toJobId: job.id,
      toTaskId: task.id,
      after: dropTarget.after
    })
  }
  resetDragState()
}

function onTaskRailDragOver(event, stage, job) {
  const isExternalAtom = Boolean(props.draggingAtom)
  if (props.mode !== 'edit' || (!isExternalAtom && dragState.kind !== 'task')) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = isExternalAtom ? 'copy' : 'move'
  dropTarget.kind = 'task'
  dropTarget.stageId = stage.id
  dropTarget.jobId = job.id
  dropTarget.taskId = ''
  dropTarget.after = true
}

function onTaskRailDrop(event, stage, job) {
  if (props.mode !== 'edit') return
  if (props.draggingAtom) {
    event.preventDefault()
    emit('drop-atom', {
      atom: props.draggingAtom,
      stageId: stage.id,
      jobId: job.id,
      taskId: '',
      after: true
    })
    resetDragState()
    return
  }
  if (dragState.kind !== 'task') return
  event.preventDefault()
  markJustDropped(dragState.taskId)
  emit('drop-node', {
    kind: 'task',
    fromStageId: dragState.stageId,
    fromJobId: dragState.jobId,
    fromTaskId: dragState.taskId,
    toStageId: stage.id,
    toJobId: job.id,
    toTaskId: '',
    after: true
  })
  resetDragState()
}

function onNewStageDragOver(event) {
  if (props.mode !== 'edit' || !props.draggingAtom) return
  event.preventDefault()
  event.stopPropagation()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  dropTarget.kind = 'new-stage'
  dropTarget.stageId = ''
  dropTarget.jobId = ''
  dropTarget.taskId = ''
}

function onNewStageDrop(event) {
  if (props.mode !== 'edit' || !props.draggingAtom) return
  event.preventDefault()
  event.stopPropagation()
  emit('drop-atom', {
    atom: props.draggingAtom,
    createStage: true
  })
  resetDragState()
}

function onInsertStageDragOver(event, insertIndex) {
  if (props.mode !== 'edit' || !props.draggingAtom) return
  event.preventDefault()
  event.stopPropagation()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  dropTarget.kind = 'insert-stage'
  dropTarget.stageIndex = insertIndex
  dropTarget.stageId = ''
  dropTarget.jobId = ''
  dropTarget.taskId = ''
}

function onInsertStageDrop(event, insertIndex) {
  if (props.mode !== 'edit' || !props.draggingAtom) return
  event.preventDefault()
  event.stopPropagation()
  emit('drop-atom', {
    atom: props.draggingAtom,
    insertStageIndex: insertIndex
  })
  resetDragState()
}

function onNewJobDragOver(event, stage) {
  if (props.mode !== 'edit' || !props.draggingAtom) return
  event.preventDefault()
  event.stopPropagation()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  dropTarget.kind = 'new-job'
  dropTarget.stageId = stage.id
  dropTarget.jobId = ''
  dropTarget.taskId = ''
}

function onNewJobDrop(event, stage) {
  if (props.mode !== 'edit' || !props.draggingAtom) return
  event.preventDefault()
  event.stopPropagation()
  emit('drop-atom', {
    atom: props.draggingAtom,
    stageId: stage.id,
    createJob: true
  })
  resetDragState()
}
const stages = computed(() => props.config?.stages || [])
const hasFinallyStage = computed(() => stages.value.some(s => s.isFinally))
const variableCount = computed(() => (props.config?.variables || []).length)

const triggerCards = computed(() => {
  const triggers = props.config?.triggers || {}
  return Object.keys(TRIGGERS)
    .filter(key => triggers[key])
    .map(key => {
      const cfg = triggers[key]
      let summary = TRIGGERS[key].label
      if (key === 'cron') {
        summary = cfg.ruleType === 'basic'
          ? t('pipelineRun.canvas.weekly', { days: cfg.weekDays?.join(',') || '*', time: cfg.time || '02:00' })
          : cfg.expression || '0 2 * * *'
      } else if (key === 'webhook') {
        summary = `${cfg.eventType || 'PUSH'} · ${cfg.branch || 'main'}`
      } else if (key === 'manual') {
        summary = t('pipelineRun.canvas.manualSummary')
      } else if (key === 'patchWizard') {
        summary = t('pipelineRun.canvas.patchWizardSummary')
      }
      return {
        key,
        label: TRIGGERS[key].label,
        icon: TRIGGERS[key].icon,
        enabled: Boolean(cfg.enabled),
        summary
      }
    })
})

const enabledTriggers = computed(() => triggerCards.value.filter(item => item.enabled))
const visibleTriggerCards = computed(() =>
  enabledTriggers.value.length ? enabledTriggers.value : triggerCards.value.slice(0, 1)
)

function getStageState(index) {
  if (props.mode !== 'run' || !props.run) return 'edit'
  return stageStatus(props.run, index)
}

function getJobState(job) {
  if (props.mode !== 'run' || !props.run) return 'edit'
  return jobStatus(props.run, job)
}

function getTaskState(task) {
  if (props.mode !== 'run' || !props.run) return 'edit'
  return taskStatus(props.run, task)
}

function isStageDimmed(index) {
  if (props.mode !== 'run' || !props.run) return false
  if ((props.run.attempts?.length || 1) <= 1) return false
  return index < props.run.stageIndex && getStageState(index) === 'success'
}

function visibleTasks(job) {
  const tasks = job.tasks || []
  if (props.mode !== 'run' || !props.hideSkipped) return tasks
  return tasks.filter(task => getTaskState(task) !== 'skipped')
}

function checkInClasses(stage, sIndex) {
  const manual = stage.checkIn?.mode === 'manual' || stage.approval
  if (props.mode === 'run') {
    const state = getStageState(sIndex)
    if (state === 'approval') return 'is-waiting'
    if (props.run?.gates?.[stage.id] || state === 'success') return 'is-passed'
    if (state === 'review_abort' || state === 'failed') return 'is-failed'
    return manual ? 'is-manual' : 'is-auto'
  }
  return manual ? 'is-manual' : 'is-auto'
}

function checkInTitle(stage, sIndex) {
  const manual = stage.checkIn?.mode === 'manual' || stage.approval
  if (props.mode === 'run' && getStageState(sIndex) === 'approval') {
    return t(props.reviewableStageId === stage.id ? 'pipelineRun.canvas.approveStage' : 'pipelineRun.canvas.waitingForApproval')
  }
  return t(manual ? 'pipelineRun.canvas.manualApprovalSetup' : 'pipelineRun.canvas.automaticApprovalSetup')
}

function handleCheckInClick(stage, sIndex) {
  if (props.mode === 'run' && props.reviewableStageId === stage.id && getStageState(sIndex) === 'approval') {
    emit('approve-stage', stage)
    return
  }
  if (props.mode === 'edit') {
    emit('select-checkin', stage.id)
  }
}

function reviewerSummary(stage) {
  return getStageReviewerNames(stage).join(', ')
}

function envLabel(job) {
  return JOB_ENVIRONMENTS[job.envType]?.shortLabel || t('pipelineRun.canvas.linuxHosts')
}

function envIcon(job) {
  return JOB_ENVIRONMENTS[job.envType]?.icon || 'fas fa-server'
}

function atomIcon(task) {
  return ATOM_MAP[task.atomCode]?.icon || 'fa-cog'
}

function hasDistinctGfsScriptPath(task) {
  if (task.atomCode !== 'gfs-script') return false
  const path = getGfsScriptPath(task)
  return Boolean(path && path !== task.name && getGfsScriptFileName(path) !== task.name)
}

function taskIconColor(task) {
  if (props.mode === 'run') {
    const st = getTaskState(task)
    if (st === 'success') return 'var(--el-color-success)'
    if (st === 'failed' || st === 'review_abort') return 'var(--el-color-danger)'
    if (st === 'running') return 'var(--el-color-primary)'
    return 'var(--el-text-color-placeholder)'
  }
  return ATOM_MAP[task.atomCode]?.color || 'var(--el-color-primary)'
}

function getStageReviewState(stage, sIndex) {
  return stage?.approvalState || props.run?.stages?.[sIndex]?.approvalState || null
}

function getStageReviewOutcome(stage, sIndex) {
  if (props.mode !== 'run') return 'config'
  const st = getStageState(sIndex)
  if (st === 'approval') return 'waiting'
  const rev = getStageReviewState(stage, sIndex)
  const action = String(rev?.action || '').toUpperCase()
  if (action === 'REJECT') return 'rejected'
  if (action === 'TIMEOUT') return st === 'failed' ? 'timeout-rejected' : 'timeout-approved'
  if (action === 'APPROVE' || props.run?.gates?.[stage.id]) return 'approved'
  return 'config'
}

function stageReviewBarClass(stage, sIndex) {
  const outcome = getStageReviewOutcome(stage, sIndex)
  return {
    'is-waiting': outcome === 'waiting',
    'is-rejected': outcome === 'rejected' || outcome === 'timeout-rejected',
    'is-approved': outcome === 'approved' || outcome === 'timeout-approved'
  }
}

function stageReviewIcon(stage, sIndex) {
  const outcome = getStageReviewOutcome(stage, sIndex)
  if (outcome === 'rejected' || outcome === 'timeout-rejected') return 'fa-user-times'
  if (outcome === 'approved' || outcome === 'timeout-approved') return 'fa-check-circle'
  return 'fa-user-check'
}

function stageReviewLabel(stage, sIndex) {
  const outcome = getStageReviewOutcome(stage, sIndex)
  const rev = getStageReviewState(stage, sIndex)
  const operator = rev?.operator ? String(rev.operator) : ''
  const comment = rev?.comment ? String(rev.comment).trim() : ''
  if (outcome === 'waiting') {
    return t('pipelineRun.canvas.waitingReviewers', { reviewers: reviewerSummary(stage) })
  }
  if (outcome === 'rejected') {
    const who = operator ? ` (${operator})` : ''
    return comment
      ? t('pipelineRun.canvas.reviewRejectedWithComment', { reviewer: who, comment })
      : t('pipelineRun.canvas.reviewRejected', { reviewer: who })
  }
  if (outcome === 'timeout-rejected') {
    return t('pipelineRun.canvas.timeoutRejected')
  }
  if (outcome === 'timeout-approved') {
    return t('pipelineRun.canvas.timeoutApproved')
  }
  if (outcome === 'approved') {
    return operator ? t('pipelineRun.canvas.reviewApprovedBy', { reviewer: operator }) : t('pipelineRun.canvas.reviewApproved')
  }
  return t('pipelineRun.canvas.reviewLevels', { count: stage.checkIn?.steps?.length || 1 })
}

function stageReviewTooltip(stage, sIndex) {
  const rev = getStageReviewState(stage, sIndex)
  if (!rev?.action) return stageReviewLabel(stage, sIndex)
  const parts = [stageReviewLabel(stage, sIndex)]
  if (rev.operator && !parts[0].includes(rev.operator)) parts.push(t('pipelineRun.canvas.reviewer', { name: rev.operator }))
  if (rev.comment && !parts[0].includes(rev.comment)) parts.push(t('pipelineRun.canvas.comment', { comment: rev.comment }))
  return parts.join(' | ')
}

function taskControlFlags(task) {
  const flags = []
  if (task.flowControl?.enabled === false) flags.push(t('pipelineRun.canvas.stepDisabled'))
  if (Number(task.flowControl?.waitBeforeSec || 0) > 0) flags.push(t('pipelineRun.canvas.waitSeconds', { seconds: task.flowControl.waitBeforeSec }))
  if (task.flowControl?.continueOnError) flags.push(t('pipelineRun.canvas.continueOnError'))
  if (task.flowControl?.retryOnFail) flags.push(t('pipelineRun.canvas.retryCount', { count: task.flowControl.retryCount || 1 }))
  if (task.params?.inputParam) flags.push(t('pipelineRun.canvas.referencesInput'))
  if (task.flowControl?.runCondition && task.flowControl.runCondition !== 'PRE_TASK_SUCCESS') {
    flags.push(t('pipelineRun.canvas.conditionalExecution'))
  }
  return flags
}

function taskRunFlags(task) {
  const flags = []
  const state = props.run?.states?.[task.id] || {}
  const st = getTaskState(task)
  const isActive = ['running', 'preparing', 'dependent_waiting', 'queued'].includes(st)

  const waitUntil = Number(state.waitUntil || 0)
  const waitSec = Number(task.flowControl?.waitBeforeSec ?? task.params?.delaySeconds ?? 0)
  if (waitUntil > nowTick.value && isActive) {
    const remainSec = Math.max(1, Math.ceil((waitUntil - nowTick.value) / 1000))
    flags.push({
      label: t('pipelineRun.canvas.waitingSeconds', { seconds: remainSec }),
      tone: 'warning',
      title: t('pipelineRun.canvas.waitingSecondsHint', { seconds: remainSec })
    })
  } else if (waitSec > 0) {
    flags.push({
      label: t('pipelineRun.canvas.waitSeconds', { seconds: waitSec }),
      tone: 'info',
      title: task.atomCode === 'wait-window' ? t('pipelineRun.canvas.waitOnly', { seconds: waitSec }) : t('pipelineRun.canvas.waitBeforeRun', { seconds: waitSec })
    })
  }

  const attempt = Number(state.attempt || 0)
  const maxRetries = task.flowControl?.retryOnFail ? Number(task.flowControl.retryCount || 0) : 0
  const retried = attempt > 1 ? attempt - 1 : 0
  if (retried > 0) {
    if (isActive) {
      flags.push({
        label: maxRetries > 0 ? t('pipelineRun.canvas.retryInProgressWithLimit', { count: retried, limit: maxRetries }) : t('pipelineRun.canvas.retryInProgress', { count: retried }),
        tone: 'warning',
        title: t('pipelineRun.canvas.retryInProgressHint', { attempt, count: retried })
      })
    } else {
      flags.push({
        label: t('pipelineRun.canvas.retried', { count: retried }),
        tone: st === 'failed' ? 'danger' : 'warning',
        title: maxRetries > 0
          ? t('pipelineRun.canvas.retriedHintWithLimit', { attempt, count: retried, limit: maxRetries })
          : t('pipelineRun.canvas.retriedHint', { attempt, count: retried })
      })
    }
  } else if (maxRetries > 0) {
    flags.push({
      label: t('pipelineRun.canvas.retryCount', { count: maxRetries }),
      tone: 'info',
      title: t('pipelineRun.canvas.retryLimitHint', { count: maxRetries })
    })
  }

  if (task.flowControl?.continueOnError) {
    flags.push({ label: t('pipelineRun.canvas.continueOnError'), tone: 'info', title: t('pipelineRun.canvas.continueOnErrorHint') })
  }

  return flags
}

function getTaskDuration(task) {
  const state = props.run?.states?.[task.id]
  const startedAt = Number(state?.startedAt || task?.startedAt || 0)
  const endedAt = Number(state?.endedAt || task?.endedAt || 0)
  const ms = resolveElapsedMs({ startedAt, endedAt, status: getTaskState(task) }, nowTick.value)
  return ms === null ? '' : formatClockDuration(ms)
}

function getJobDuration(job) {
  const status = getJobState(job)
  const jobStart = Number(job?.startedAt || 0)
  const jobEnd = Number(job?.endedAt || 0)
  if (jobStart) {
    const ms = resolveElapsedMs({ startedAt: jobStart, endedAt: jobEnd, status }, nowTick.value)
    return ms === null ? '' : formatClockDuration(ms)
  }
  const taskTimes = (job?.tasks || [])
    .map(t => ({
      startedAt: Number(props.run?.states?.[t.id]?.startedAt || t?.startedAt || 0),
      endedAt: Number(props.run?.states?.[t.id]?.endedAt || t?.endedAt || 0)
    }))
    .filter(item => item.startedAt > 0)
  if (!taskTimes.length) return ''
  const minStart = Math.min(...taskTimes.map(item => item.startedAt))
  const endedValues = taskTimes.map(item => item.endedAt).filter(end => end > 0)
  const derivedEnd = endedValues.length === taskTimes.length ? Math.max(...endedValues) : 0
  const ms = resolveElapsedMs({ startedAt: minStart, endedAt: derivedEnd, status }, nowTick.value)
  return ms === null ? '' : formatClockDuration(ms)
}

function postActions(job) {
  return (job.tasks || [])
    .filter(task => String(task.postAction || '').trim())
    .map(task => ({ id: task.id, label: task.postAction }))
}

function togglePost(jobId) {
  expandedPosts[jobId] = !expandedPosts[jobId]
}

function isPredictedSkip(...nodes) {
  return previewAction(...nodes) === 'PREDICTED_SKIP'
}

function previewDecision(...nodes) {
  return decisionLabels.value[previewAction(...nodes)]
}

function previewAction(...nodes) {
  if (props.mode !== 'preview') return undefined
  const path = pipelineNodePath(...nodes)
  if (isPipelineNodeSkipped(props.skippedTaskPaths, path)) return 'SKIP'
  const action = props.previewDecisions[path]
  return action === 'SKIP' ? 'PREDICTED_SKIP' : action
}

function previewReason(...nodes) {
  return props.mode === 'preview' ? (props.previewReasons[pipelineNodePath(...nodes)] || '') : ''
}

function isStepSkipped(stage, job, task) {
  return isPipelineNodeSkipped(props.skippedTaskPaths, pipelineNodePath(stage, job, task))
}

function updateSkippedPath(path, skip) {
  if (props.previewLocked) return
  emit('update:skippedTaskPaths', setPipelineSkipPath(props.config, props.skippedTaskPaths, path, skip))
}

// 勾选状态只反映本次手动跳过的任务。
const previewScopeSelections = computed(() => {
  const selections = new Map()
  for (const stage of stages.value) {
    const stageTasks = []
    for (const job of stage.jobs || []) {
      const jobTasks = (job.tasks || []).map(task => ({
        checked: !isStepSkipped(stage, job, task),
        fixed: task.fixed
      }))
      selections.set(pipelineNodePath(stage, job), summarizeSelection(jobTasks))
      stageTasks.push(...jobTasks)
    }
    selections.set(pipelineNodePath(stage), summarizeSelection(stageTasks))
  }
  return selections
})

function summarizeSelection(tasks) {
  const checkedCount = tasks.filter(task => task.checked).length
  return {
    checked: checkedCount > 0 && checkedCount === tasks.length,
    indeterminate: checkedCount > 0 && checkedCount < tasks.length,
    hasOptionalTasks: tasks.some(task => !task.fixed)
  }
}

function scopeSelection(...nodes) {
  return previewScopeSelections.value.get(pipelineNodePath(...nodes))
}
</script>

<style scoped lang="scss">
.bk-canvas-wrapper {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  background: var(--el-bg-color-page);
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  min-height: 260px;
  display: flex;
  flex-direction: column;
  overflow: hidden;

  &.is-compact {
    min-height: 220px;
  }
}

.bk-canvas-scroll {
  flex: 1;
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  overflow-x: auto;
  overflow-y: auto;
  padding: 16px;
}

.bk-canvas-track {
  display: flex;
  align-items: flex-start;
  min-width: max-content;
}

.bk-stage-col {
  display: flex;
  align-items: flex-start;
}

.bk-stage-card {
  position: relative;
  width: 288px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  padding: 0 10px 12px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
  transition: border-color 0.2s, box-shadow 0.2s;

  &.is-selected {
    border-color: var(--el-color-primary);
    box-shadow: 0 0 0 2px var(--el-color-primary-light-8);
  }

  &.is-dimmed {
    opacity: 0.65;
  }

  &.is-state-success {
    border-color: var(--el-color-success-light-5);
  }

  &.is-state-failed,
  &.is-state-review_abort {
    border-color: var(--el-color-danger-light-5);
  }

  &.is-state-approval {
    border-color: var(--el-color-warning);
  }

  &.is-state-running {
    border-color: var(--el-color-primary-light-5);
  }
}

.is-compact .bk-stage-card {
  width: 268px;
}

.is-mode-preview .bk-stage-card {
  width: 340px;

  &.is-predicted-skip {
    border-style: dashed;
    border-color: var(--el-color-warning-light-5);
  }
}

.bk-stage-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 42px;
  margin: 0 -10px 10px;
  padding: 8px 12px;
  background: var(--el-fill-color-lighter);
  border-bottom: 1px solid var(--el-border-color-lighter);
  border-radius: 8px 8px 0 0;

  &.is-clickable {
    cursor: pointer;
    &:hover {
      background: var(--el-fill-color-light);
    }
  }
}

.bk-stage-card.is-state-success .bk-stage-head {
  background: var(--el-color-success-light-9);
  border-bottom-color: var(--el-color-success-light-7);
}

.bk-stage-card.is-state-failed .bk-stage-head,
.bk-stage-card.is-state-review_abort .bk-stage-head {
  background: var(--el-color-danger-light-9);
  border-bottom-color: var(--el-color-danger-light-7);
}

.bk-stage-card.is-state-approval .bk-stage-head {
  background: var(--el-color-warning-light-9);
  border-bottom-color: var(--el-color-warning-light-7);
}

.bk-stage-card.is-state-running .bk-stage-head {
  background: var(--el-color-primary-light-9);
  border-bottom-color: var(--el-color-primary-light-7);
}

.bk-stage-title-wrap {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  flex: 1;
}

.bk-checkin-bolt {
  width: 22px;
  height: 22px;
  border-radius: 5px;
  border: 1px solid var(--el-border-color);
  background: var(--el-bg-color);
  color: var(--el-text-color-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  flex-shrink: 0;
  cursor: pointer;
  transition: all 0.2s;

  &.is-manual {
    border-color: var(--el-color-warning-light-5);
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning);
  }

  &.is-waiting {
    border-color: var(--el-color-warning);
    background: var(--el-color-warning);
    color: #ffffff;
    box-shadow: 0 0 0 3px var(--el-color-warning-light-7);
  }

  &.is-passed {
    border-color: var(--el-color-success-light-5);
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
  }

  &.is-failed {
    border-color: var(--el-color-danger-light-5);
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
}

.bk-stage-badge,
.bk-stage-final-tag,
.bk-stage-mini-badge {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
}

.bk-stage-badge {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  border: 1px solid var(--el-color-primary-light-7);
}

.bk-stage-final-tag {
  background: var(--el-fill-color);
  color: var(--el-text-color-primary);
  border: 1px solid var(--el-border-color);
}

.bk-stage-mini-badge {
  background: var(--el-color-warning-light-9);
  color: var(--el-color-warning);
}

.bk-stage-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bk-stage-meta-tag {
  font-size: 11px;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  padding: 1px 6px;
  border-radius: 4px;
  white-space: nowrap;
}

.bk-stage-head-right {
  display: flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
}

.is-mode-preview .bk-stage-head-right {
  gap: 6px;

  :deep(.el-checkbox) {
    height: auto;
    margin-right: 0;
  }
}

.bk-icon-btn {
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;

  &:hover {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }

  &.is-danger:hover {
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
}

.bk-stage-run-status {
  font-size: 14px;
  &.is-success,
  &.is-stage_success {
    color: var(--el-color-success);
  }
  &.is-failed,
  &.is-review_abort {
    color: var(--el-color-danger);
  }
  &.is-running,
  &.is-preparing {
    color: var(--el-color-primary);
  }
  &.is-approval {
    color: var(--el-color-warning);
  }
  &.is-skipped,
  &.is-pending,
  &.is-canceled {
    color: var(--el-text-color-placeholder);
  }
}

.bk-stage-review-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
  padding: 6px 10px;
  border-radius: 6px;
  background: var(--el-color-warning-light-9);
  border: 1px solid var(--el-color-warning-light-5);
  color: var(--el-color-warning-dark-2, #b88230);
  font-size: 12px;
  cursor: pointer;

  i {
    flex-shrink: 0;
  }

  .bk-stage-review-bar__text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &.is-waiting {
    border-color: var(--el-color-warning);
    font-weight: 600;
  }

  &.is-rejected {
    background: var(--el-color-danger-light-9);
    border-color: var(--el-color-danger-light-5);
    color: var(--el-color-danger);
    font-weight: 600;
  }

  &.is-approved {
    background: var(--el-color-success-light-9);
    border-color: var(--el-color-success-light-5);
    color: var(--el-color-success);
  }
}

.bk-stage-jobs {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.bk-job-card {
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  overflow: hidden;

  &.is-disabled {
    opacity: 0.6;
  }

  &.is-state-success {
    border-color: var(--el-color-success-light-5);
  }

  &.is-state-failed {
    border-color: var(--el-color-danger-light-5);
  }

  &.is-state-running {
    border-color: var(--el-color-primary-light-5);
  }
}

.bk-job-head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 36px;
  padding: 6px 10px;
  border: none;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-light);
  color: var(--el-text-color-primary);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.2s;

  &:hover {
    background: var(--el-fill-color);
  }

  &.is-selected {
    background: var(--el-color-primary-light-9);
    box-shadow: inset 3px 0 0 var(--el-color-primary);
  }

  &.is-state-success {
    background: var(--el-color-success-light-9);
    box-shadow: inset 3px 0 0 var(--el-color-success);
    .bk-job-num {
      background: var(--el-color-success-light-8);
      color: var(--el-color-success);
      border-color: var(--el-color-success-light-5);
    }
  }

  &.is-state-failed {
    background: var(--el-color-danger-light-9);
    box-shadow: inset 3px 0 0 var(--el-color-danger);
    .bk-job-num {
      background: var(--el-color-danger-light-8);
      color: var(--el-color-danger);
      border-color: var(--el-color-danger-light-5);
    }
  }

  &.is-state-running,
  &.is-state-preparing {
    background: var(--el-color-primary-light-9);
    box-shadow: inset 3px 0 0 var(--el-color-primary);
  }

  &.is-state-dependent_waiting,
  &.is-state-approval {
    background: var(--el-color-warning-light-9);
    box-shadow: inset 3px 0 0 var(--el-color-warning);
    .bk-job-num {
      background: var(--el-color-warning-light-8);
      color: var(--el-color-warning);
      border-color: var(--el-color-warning-light-5);
    }
  }

  &.is-state-skipped,
  &.is-state-canceled {
    background: var(--el-fill-color-lighter);
    color: var(--el-text-color-secondary);
  }
}

.bk-job-num {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 30px;
  height: 22px;
  padding: 0 6px;
  border-radius: 4px;
  background: var(--el-color-primary-light-9);
  border: 1px solid var(--el-color-primary-light-7);
  color: var(--el-color-primary);
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.bk-job-matrix-corner {
  margin-right: 3px;
  font-size: 9px;
}

.bk-job-run-icon {
  font-size: 12px;
  &.is-success {
    color: var(--el-color-success);
  }
  &.is-failed {
    color: var(--el-color-danger);
  }
  &.is-running,
  &.is-preparing {
    color: var(--el-color-primary);
  }
  &.is-approval,
  &.is-dependent_waiting {
    color: var(--el-color-warning);
  }
}

.bk-job-name {
  flex: 1;
  min-width: 0;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bk-job-badges {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: 6px;
  color: var(--el-text-color-secondary);
  flex-shrink: 0;
}

.is-mode-preview .bk-job-badges {
  gap: 8px;
  margin-left: 8px;

  :deep(.el-checkbox) {
    height: auto;
    margin-right: 0;
  }
}

.bk-task-check {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-left: 8px;
  flex-shrink: 0;

  :deep(.el-checkbox) {
    height: auto;
    margin-right: 0;
  }
}

.bk-preview-reason-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 10px 8px;
  padding: 5px 8px;
  border-radius: 5px;
  border: 1px solid var(--el-color-warning-light-7);
  background: var(--el-color-warning-light-9);
  color: var(--el-color-warning-dark-2);
  font-size: 11px;
  line-height: 1.4;

  i {
    flex-shrink: 0;
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &--job {
    margin: 0 0 6px;
    border-radius: 0;
    border-left: none;
    border-right: none;
  }
}

.bk-job-duration {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.bk-job-env-icon {
  font-size: 12px;
}

.bk-job-env-sub {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 10px;
  background: var(--el-fill-color-lighter);
  border-bottom: 1px solid var(--el-border-color-extra-light);
  font-size: 11px;
  color: var(--el-text-color-secondary);

  > span {
    flex-shrink: 0;
    min-width: 58px;
    white-space: nowrap;
  }

  strong {
    min-width: 0;
    font-weight: 500;
    color: var(--el-text-color-regular);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.bk-task-rail {
  position: relative;
  padding: 10px 10px 10px 20px;
  display: flex;
  flex-direction: column;
  gap: 7px;

  &::before {
    content: '';
    position: absolute;
    top: 14px;
    bottom: 24px;
    left: 12px;
    width: 1px;
    background: var(--el-border-color-light);
  }
}

.bk-task-row {
  position: relative;
  display: flex;
  align-items: center;
}

.bk-error-pointer {
  position: absolute;
  left: -20px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 2;
  color: var(--el-color-danger);
  font-size: 11px;
  line-height: 1;
}

.bk-task-row.is-error-focus .bk-task-dot {
  opacity: 0;
}

.bk-task-card {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 7px 9px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-bg-color);
  color: var(--el-text-color-primary);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s, background-color 0.15s;

  &:hover {
    border-color: var(--el-color-primary-light-5);
    background: var(--el-fill-color-lighter);

    .bk-task-save-btn {
      opacity: 1;
    }
  }

  &.is-selected {
    border-color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }

  &.is-state-success {
    border-color: var(--el-color-success-light-5);
  }

  &.is-state-failed {
    border-color: var(--el-color-danger-light-5);
    background: var(--el-color-danger-light-9);
  }

  &.is-state-running {
    border-color: var(--el-color-primary-light-5);
    background: var(--el-color-primary-light-9);
  }

  &.is-disabled,
  &.is-skipped {
    opacity: 0.55;
    border-style: dashed;
  }
}

.bk-task-dot {
  position: absolute;
  left: -12px;
  top: 50%;
  width: 7px;
  height: 7px;
  margin-top: -3.5px;
  border-radius: 50%;
  background: var(--el-bg-color);
  border: 1.5px solid var(--el-text-color-placeholder);
}

.bk-task-card.is-selected .bk-task-dot,
.bk-task-card.is-state-running .bk-task-dot {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary);
}

.bk-task-card.is-state-success .bk-task-dot {
  border-color: var(--el-color-success);
  background: var(--el-color-success);
}

.bk-task-card.is-state-failed .bk-task-dot {
  border-color: var(--el-color-danger);
  background: var(--el-color-danger);
}

.bk-task-icon {
  width: 24px;
  height: 24px;
  border-radius: 5px;
  background: var(--el-fill-color-light);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  flex-shrink: 0;
}

.bk-task-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;

  strong {
    font-size: 12px;
    font-weight: 600;
    color: var(--el-text-color-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    font-size: 11px;
    color: var(--el-text-color-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.bk-fixed-lock {
  margin-left: 4px;
  font-size: 10px;
  color: var(--el-color-primary);
}

.bk-task-save-btn {
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--el-text-color-placeholder);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  cursor: pointer;
  flex-shrink: 0;
  opacity: 0;
  transition: opacity 0.15s ease, color 0.15s ease, background-color 0.15s ease;

  &:hover {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    opacity: 1;
  }
}

.bk-task-flags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 2px;
}

.bk-flag-pill {
  padding: 0 5px;
  border-radius: 3px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-size: 10px;
  line-height: 1.5;

  &.is-warning {
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning-dark-2);
  }

  &.is-danger {
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
}

.bk-task-run-right {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;

  :deep(.el-button) {
    padding: 0;
    margin: 0;
    height: auto;
    font-size: 12px;
    line-height: 1.2;
  }
}

.bk-task-fail-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;

  :deep(.el-button) {
    padding: 0;
    margin: 0;
  }
}

.bk-task-time {
  font-size: 11px;
  color: var(--el-text-color-secondary);
  font-variant-numeric: tabular-nums;
}

.bk-post-block {
  border-top: 1px dashed var(--el-border-color-light);
  padding-top: 6px;
}

.bk-post-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: none;
  background: transparent;
  color: var(--el-text-color-secondary);
  font-size: 11px;
  cursor: pointer;
  padding: 2px 4px;

  &:hover {
    color: var(--el-color-primary);
  }
}

.bk-post-list {
  margin-top: 4px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.bk-post-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: 4px;
  background: var(--el-fill-color-light);
  color: var(--el-text-color-regular);
  font-size: 11px;
}

.bk-add-task-wrap {
  display: flex;
  justify-content: center;
  padding-top: 2px;
}

.bk-add-task-btn {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 1px solid var(--el-border-color);
  background: var(--el-bg-color);
  color: var(--el-text-color-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  cursor: pointer;

  &:hover {
    border-color: var(--el-color-primary);
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }
}

.bk-add-job-btn {
  width: 100%;
  padding: 7px 10px;
  border: 1px dashed var(--el-border-color);
  border-radius: 6px;
  background: var(--el-bg-color);
  color: var(--el-text-color-secondary);
  font-size: 12px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;

  &:hover,
  &.is-drop-atom {
    border-color: var(--el-color-primary);
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }

  &.is-drop-atom {
    border-width: 1.5px;
    box-shadow: 0 0 0 2px var(--el-color-primary-light-7);
    font-weight: 600;
  }
}

.bk-stage-connector {
  position: relative;
  display: flex;
  align-items: center;
  height: 42px;
  padding: 0 3px;
  transition: padding 0.16s ease;

  &.is-drop-atom {
    padding: 0 12px;

    .bk-conn-plus {
      border-color: var(--el-color-primary);
      background: var(--el-color-primary);
      color: #ffffff;
      transform: scale(1.22);
      box-shadow: 0 0 0 4px var(--el-color-primary-light-7);
    }

    &::after {
      content: '';
      position: absolute;
      top: 42px;
      bottom: -140px;
      left: 50%;
      width: 3px;
      margin-left: -1.5px;
      border-radius: 3px;
      background: var(--el-color-primary);
      box-shadow: 0 0 8px var(--el-color-primary-light-3);
      pointer-events: none;
    }
  }

  &--readonly {
    padding: 0 2px;
  }
}

.bk-conn-line {
  width: 12px;
  height: 1px;
  background: var(--el-border-color-darker, #c0c4cc);
}

.bk-conn-arrow {
  width: 6px;
  height: 6px;
  border-top: 1.5px solid var(--el-border-color-darker, #c0c4cc);
  border-right: 1.5px solid var(--el-border-color-darker, #c0c4cc);
  transform: rotate(45deg);
  margin-left: -4px;
}

.bk-conn-plus {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 1px solid var(--el-border-color);
  background: var(--el-bg-color);
  color: var(--el-color-primary);
  font-size: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  &:hover {
    border-color: var(--el-color-primary);
    background: var(--el-color-primary);
    color: #ffffff;
  }
}

.bk-end-actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.bk-add-stage-box {
  width: 156px;
  padding: 16px 12px;
  border: 1px dashed var(--el-border-color);
  border-radius: 8px;
  background: var(--el-bg-color);
  color: var(--el-text-color-primary);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition: border-color 0.2s, background-color 0.2s;

  strong {
    font-size: 13px;
  }

  small {
    font-size: 11px;
    color: var(--el-text-color-secondary);
    text-align: center;
  }

  &:hover {
    border-color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    .bk-add-stage-circle {
      background: var(--el-color-primary);
      color: #ffffff;
    }
  }

  &.is-drop-atom {
    border-color: var(--el-color-primary);
    border-width: 1.5px;
    background: var(--el-color-primary-light-9);
    box-shadow: 0 0 0 3px var(--el-color-primary-light-7);
    transform: scale(1.03);
    .bk-add-stage-circle {
      background: var(--el-color-primary);
      color: #ffffff;
    }
  }

  &.is-final:hover {
    border-color: var(--el-text-color-regular);
    background: var(--el-fill-color-light);
    .bk-add-stage-circle {
      background: var(--el-text-color-primary);
      color: var(--el-bg-color);
    }
  }
}

.bk-add-stage-circle {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
}

.bk-drag-handle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--el-text-color-placeholder);
  font-size: 11px;
  cursor: grab;
  flex-shrink: 0;
  opacity: 0.65;
  transition: opacity 0.15s, color 0.15s;

  &:hover {
    opacity: 1;
    color: var(--el-color-primary);
  }

  &:active {
    cursor: grabbing;
  }
}

.bk-drag-handle--task {
  margin-right: -2px;
}

.bk-stage-head.is-draggable,
.bk-job-head.is-draggable,
.bk-task-card.is-draggable {
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: element;

  &:active {
    cursor: grabbing;
  }
}

.bk-job-head,
.bk-task-card {
  box-sizing: border-box;
}

.bk-stage-jobs.is-drop-inside {
  background: var(--el-color-primary-light-9);
  outline: 1.5px dashed var(--el-color-primary-light-3);
  border-radius: 6px;
}

.bk-dnd-move-move {
  transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
}

.bk-stage-card,
.bk-job-card,
.bk-task-row {
  position: relative;
  transition:
    transform 0.2s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.2s ease,
    box-shadow 0.2s ease,
    border-color 0.2s ease;
}

.bk-stage-card.is-dragging,
.bk-job-card.is-dragging,
.bk-task-row.is-dragging {
  opacity: 0.42;
  transform: scale(0.97);
}

.bk-stage-card.is-dragging,
.bk-job-card.is-dragging {
  border-style: dashed;
  border-color: var(--el-color-primary-light-3);
}

.bk-stage-card.is-drop-left {
  transform: translateX(6px);
  box-shadow: -3px 0 0 0 var(--el-color-primary), -6px 0 14px -2px var(--el-color-primary-light-5);
}

.bk-stage-card.is-drop-right {
  transform: translateX(-6px);
  box-shadow: 3px 0 0 0 var(--el-color-primary), 6px 0 14px -2px var(--el-color-primary-light-5);
}

.bk-job-card.is-drop-top,
.bk-task-row.is-drop-top {
  transform: translateY(4px);

  &::before {
    content: '';
    position: absolute;
    left: 4px;
    right: 4px;
    top: -5px;
    height: 3px;
    border-radius: 3px;
    background: var(--el-color-primary);
    box-shadow: 0 0 8px var(--el-color-primary-light-3);
    animation: bk-drop-pulse 0.9s ease-in-out infinite;
    pointer-events: none;
    z-index: 4;
  }
}

.bk-job-card.is-drop-bottom,
.bk-task-row.is-drop-bottom {
  transform: translateY(-4px);

  &::after {
    content: '';
    position: absolute;
    left: 4px;
    right: 4px;
    bottom: -5px;
    height: 3px;
    border-radius: 3px;
    background: var(--el-color-primary);
    box-shadow: 0 0 8px var(--el-color-primary-light-3);
    animation: bk-drop-pulse 0.9s ease-in-out infinite;
    pointer-events: none;
    z-index: 4;
  }
}

.bk-task-rail.is-drop-inside {
  background: var(--el-color-primary-light-9);
  outline: 1.5px dashed var(--el-color-primary-light-3);
  border-radius: 6px;
  transition: background-color 0.2s ease, outline-color 0.2s ease;
}

.bk-stage-card.is-just-dropped,
.bk-job-card.is-just-dropped,
.bk-task-row.is-just-dropped .bk-task-card {
  animation: bk-drop-land 0.55s cubic-bezier(0.22, 1, 0.36, 1);
}

@keyframes bk-drop-pulse {
  0%,
  100% {
    opacity: 0.72;
    transform: scaleX(0.98);
  }
  50% {
    opacity: 1;
    transform: scaleX(1);
  }
}

@keyframes bk-drop-land {
  0% {
    transform: scale(1.025);
    box-shadow: 0 0 0 3px var(--el-color-primary-light-5);
  }
  100% {
    transform: scale(1);
    box-shadow: 0 0 0 0 transparent;
  }
}

.bk-job-card.is-invalid {
  border-color: var(--el-color-danger-light-5);
}

.bk-node-issue-bar {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  background: var(--el-color-danger-light-9);
  border-bottom: 1px solid var(--el-color-danger-light-7);
  color: var(--el-color-danger);
  font-size: 11px;
  line-height: 1.35;
  cursor: pointer;

  i {
    flex-shrink: 0;
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &:hover {
    background: var(--el-color-danger-light-8);
  }
}

.bk-task-card.is-invalid {
  border-color: var(--el-color-danger-light-5);
  background: var(--el-color-danger-light-9);
}

.bk-task-issue-tip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 2px;
  color: var(--el-color-danger);
  font-size: 11px;
  line-height: 1.3;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  i {
    flex-shrink: 0;
  }
}
</style>
