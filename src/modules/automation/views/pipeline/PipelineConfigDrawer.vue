<!-- eslint-disable vue/no-mutating-props -->
<template>
  <Transition name="bk-side-slide">
    <component
      :is="inline ? 'aside' : ElDrawer"
      v-if="inline ? visible && Boolean(selectionType) : true"
      v-bind="shellBindProps"
    >
    <div v-if="selectionType" class="bk-drawer-shell">
      <!-- 抽屉顶部栏 -->
      <div class="bk-drawer-header">
        <div class="bk-drawer-title-bar">
          <div class="bk-drawer-title-main">
            <span class="bk-drawer-kind">{{ headingPrefix }}</span>
            <el-input
              v-if="editableNameTarget && !isFixedTask"
              v-model.trim="editableNameTarget.name"
              size="small"
              class="bk-inline-title-input"
              maxlength="60"
            />
            <strong v-else>{{ staticHeading }}</strong>
          </div>
          <small class="bk-drawer-path">{{ breadcrumbPath }}</small>
        </div>

        <div class="bk-drawer-header__actions">
          <el-button
            text
            circle
            size="small"
            :title="t('pipelineEditor.collapseConfig')"
            @click="emit('update:visible', false)"
          >
            <i class="fas fa-times" aria-hidden="true" />
          </el-button>
        </div>
      </div>

      <!-- 抽屉内容主体（精简版：聚焦阶段、作业与插件核心配置） -->
      <div class="bk-drawer-body">
        <!-- 1. Stage 配置 & 准入审核 -->
        <template v-if="selectionType === 'stage' || selectionType === 'checkin'">
          <div class="bk-collapse-section">
            <header class="bk-collapse-head">
              <span>{{ t('pipelineEditor.stageDetails') }}</span>
              <el-button
                size="small"
                type="primary"
                plain
                :title="t('pipelineEditor.saveStageAsComponent')"
                @click="emit('save-as-plugin', { kind: 'stage', stage })"
              >
                <i class="fas fa-bookmark" style="margin-right: 4px" aria-hidden="true" />
                {{ t('pipelineEditor.saveAsComponent') }}
              </el-button>
            </header>
            <div class="bk-collapse-body">
              <el-form label-position="top" size="small" require-asterisk-position="right" @submit.prevent>
                <el-form-item :label="t('pipelineEditor.stageName')" required>
                  <el-input v-model.trim="stage.name" maxlength="40" />
                </el-form-item>
                <div class="bk-two-col">
                  <el-form-item :label="t('pipelineEditor.runWhen')">
                    <el-select v-model="stageRunIf" style="width: 100%">
                      <el-option :label="t('pipelineEditor.onUpstreamSuccess')" value="success" />
                      <el-option :label="t('pipelineEditor.alwaysRun')" value="always" />
                    </el-select>
                  </el-form-item>
                  <el-form-item :label="t('pipelineEditor.conditionExpression')">
                    <template #label>
                      <span class="bk-label-row">
                        <span>{{ t('pipelineEditor.conditionExpression') }}</span>
                        <PipelineVariablePicker
                          :config="config"
                          :stage-id="stage?.id"
                          @select="token => (stage.when = appendVariableToken(stage.when, token))"
                        />
                      </span>
                    </template>
                    <el-input v-model.trim="stage.when" :placeholder="t('pipelineEditor.conditionExample', { example: '${env} == prod' })" />
                  </el-form-item>
                </div>
              </el-form>
            </div>
          </div>

          <div class="bk-collapse-section">
            <header class="bk-collapse-head">
              <span>{{ t('pipelineEditor.stageApproval') }}</span>
              <el-tag size="small" :type="stage.checkIn.mode === 'manual' ? 'warning' : 'info'" effect="plain">
                {{ t(stage.checkIn.mode === 'manual' ? 'pipelineEditor.manualApproval' : 'pipelineEditor.autoApprove') }}
              </el-tag>
            </header>
            <div class="bk-collapse-body">
              <el-form label-position="top" size="small" require-asterisk-position="right" @submit.prevent>
                <el-form-item :label="t('pipelineEditor.approvalMode')">
                  <el-radio-group v-model="stage.checkIn.mode" @change="syncStageApproval">
                    <el-radio value="auto">{{ t('pipelineEditor.autoApprove') }}</el-radio>
                    <el-radio value="manual">{{ t('pipelineEditor.manualApproval') }}</el-radio>
                  </el-radio-group>
                </el-form-item>

                <template v-if="stage.checkIn.mode === 'manual'">
                  <el-form-item :label="t('pipelineEditor.reviewers')" required>
                    <el-select
                      v-model="stageReviewers"
                      multiple
                      filterable
                      allow-create
                      default-first-option
                      :placeholder="t('pipelineEditor.selectReviewers')"
                      style="width: 100%"
                    >
                      <el-option v-for="u in presetReviewers" :key="u" :label="u" :value="u" />
                    </el-select>
                  </el-form-item>
                  <el-form-item :label="t('pipelineEditor.reviewInstructions')">
                    <template #label>
                      <span class="bk-label-row">
                        <span>{{ t('pipelineEditor.reviewInstructions') }}</span>
                        <PipelineVariablePicker
                          :config="config"
                          :stage-id="stage?.id"
                          @select="token => (stage.checkIn.description = appendVariableToken(stage.checkIn.description, token))"
                        />
                      </span>
                    </template>
                    <el-input
                      v-model="stage.checkIn.description"
                      type="textarea"
                      :rows="2"
                      :placeholder="t('pipelineEditor.reviewInstructionsPlaceholder')"
                    />
                  </el-form-item>
                  <div class="bk-two-col">
                    <el-form-item :label="t('pipelineEditor.approvalTimeout')">
                      <el-input-number
                        v-model="stage.checkIn.timeoutMinutes"
                        :min="1"
                        :max="10080"
                      />
                    </el-form-item>
                    <el-form-item :label="t('pipelineEditor.timeoutAction')">
                      <el-select v-model="stage.checkIn.timeoutAction" style="width: 100%">
                        <el-option :label="t('pipelineEditor.rejectOnTimeout')" value="REJECT" />
                        <el-option :label="t('pipelineEditor.approveOnTimeout')" value="APPROVE" />
                      </el-select>
                    </el-form-item>
                  </div>
                </template>
              </el-form>
            </div>
          </div>
        </template>

        <!-- 2. Job 配置面板 -->
        <template v-else-if="selectionType === 'job'">
          <div class="bk-collapse-section">
            <header class="bk-collapse-head">
              <span>{{ t('pipelineEditor.jobDetails') }}</span>
              <el-button
                size="small"
                type="primary"
                plain
                :title="t('pipelineEditor.saveJobAsComponent')"
                @click="emit('save-as-plugin', { kind: 'job', job })"
              >
                <i class="fas fa-bookmark" style="margin-right: 4px" aria-hidden="true" />
                {{ t('pipelineEditor.saveAsComponent') }}
              </el-button>
            </header>
            <div class="bk-collapse-body">
              <el-form label-position="top" size="small" require-asterisk-position="right" @submit.prevent>
                <el-form-item :label="t('pipelineEditor.jobName')" required>
                  <el-input v-model.trim="job.name" maxlength="50" />
                </el-form-item>
                <el-form-item :label="t('pipelineEditor.jobKey')">
                  <el-input :model-value="jobApiKey" readonly />
                </el-form-item>
                <el-form-item :label="t('pipelineEditor.targetHosts')" :required="currentJobHostReq.required">
                  <AcmDeviceSelector
                    v-model="jobDevices"
                    ci-types="[auto]"
                    mcheck-type="map"
                    :options="jobDeviceSelectorOptions"
                  />
                </el-form-item>
                <div v-if="currentJobMissingHosts" class="bk-required-alert">
                  <i class="fas fa-exclamation-circle" aria-hidden="true" />
                  <span>{{ t('pipelineEditor.chooseJobHostsHint', { reason: currentJobHostReq.reason }) }}</span>
                </div>
                <el-form-item :label="t('pipelineEditor.hostReferences')">
                  <template #label>
                    <span class="bk-label-row">
                      <span>{{ t('pipelineEditor.hostReferences') }}</span>
                      <PipelineVariablePicker
                        :config="config"
                        :stage-id="stage?.id"
                        :job-id="job?.id"
                        @select="token => (jobHostVarsText = appendVariableToken(jobHostVarsText, token, ','))"
                      />
                    </span>
                  </template>
                  <el-input
                    v-model.trim="jobHostVarsText"
                    :placeholder="t('pipelineEditor.hostReferenceExample', { example: '${hosts}' })"
                  />
                </el-form-item>
                <el-form-item :label="t('pipelineEditor.conditionExpression')">
                  <template #label>
                    <span class="bk-label-row">
                      <span>{{ t('pipelineEditor.conditionExpression') }}</span>
                      <PipelineVariablePicker
                        :config="config"
                        :stage-id="stage?.id"
                        :job-id="job?.id"
                        @select="token => (job.when = appendVariableToken(job.when, token))"
                      />
                    </span>
                  </template>
                  <el-input v-model.trim="job.when" :placeholder="t('pipelineEditor.conditionExample', { example: '${env} == prod' })" />
                </el-form-item>
              </el-form>
            </div>
          </div>
        </template>

        <!-- 3. Task 插件配置面板 -->
        <template v-else-if="selectionType === 'task'">
          <div class="bk-collapse-section">
            <header class="bk-collapse-head">
              <span>{{ t('pipelineEditor.pluginSettings') }}</span>
              <el-button
                size="small"
                type="primary"
                plain
                :title="t('pipelineEditor.saveTaskAsComponent')"
                @click="emit('save-as-plugin', { kind: 'task', task })"
              >
                <i class="fas fa-bookmark" style="margin-right: 4px" aria-hidden="true" />
                {{ t('pipelineEditor.saveAsComponent') }}
              </el-button>
            </header>
            <div class="bk-collapse-body">
              <div class="bk-atom-selected-bar">
                <span class="bk-atom-badge" :style="{ background: currentAtom?.color || '#409eff' }">
                  <i :class="['fas', currentAtom?.icon || 'fa-cog']" aria-hidden="true" />
                </span>
                <div class="bk-atom-selected-info">
                  <strong>{{ currentAtom?.name || task.atomCode }}</strong>
                </div>
                <el-button
                  v-if="!isFixedTask"
                  type="primary"
                  size="small"
                  @click="emit('reselect-atom', task)"
                >
                  {{ t('pipelineEditor.chooseAnother') }}
                </el-button>
                <el-tag v-else size="small" type="info">{{ t('pipelineEditor.locked') }}</el-tag>
              </div>

              <div v-if="currentTaskIssues.length" class="bk-required-alert" style="margin-top: 10px">
                <i class="fas fa-exclamation-circle" aria-hidden="true" />
                <span>{{ t('pipelineEditor.requiredFieldsMissing', { issues: currentTaskIssues.join(t('pipelineEditor.issueSeparator')) }) }}</span>
              </div>

              <el-form label-position="top" size="small" require-asterisk-position="right" style="margin-top: 12px" @submit.prevent>
                <el-form-item v-if="isPatchBusinessJob" :label="t('pipelineEditor.runPosition')">
                  <el-select
                    :model-value="inferredTaskPosition"
                    style="width: 100%"
                    @change="val => emit('change-task-position', val)"
                  >
                    <el-option :label="t('pipelineEditor.beforeUpgrade')" value="before" />
                    <el-option :label="t('pipelineEditor.beforeReboot')" value="between" />
                    <el-option :label="t('pipelineEditor.afterReboot')" value="after" />
                  </el-select>
                </el-form-item>

                <!-- 插件专属输入参数表单 -->
                <template v-if="task.atomCode === 'jao-job'">
                  <el-form-item :label="t('pipelineEditor.jaoTool')" required>
                    <div class="bk-tool-select-row">
                      <el-select
                        :model-value="task.params.toolId"
                        filterable
                        allow-create
                        :placeholder="t('pipelineEditor.jaoToolPlaceholder')"
                        style="flex: 1; min-width: 0"
                        @change="onSelectJaoTool"
                      >
                        <el-option
                          v-for="tool in systemTools"
                          :key="tool.id"
                          :label="tool.name"
                          :value="tool.id"
                        />
                      </el-select>
                      <el-button
                        type="primary"
                        plain
                        class="bk-tool-create-btn"
                        @click="openCreateJob"
                      >
                        <i class="fas fa-plus" style="margin-right: 4px" aria-hidden="true" />
                        {{ t('pipelineEditor.createTool') }}
                      </el-button>
                    </div>
                    <el-alert
                      v-if="createdJaoJobHint"
                      :title="createdJaoJobHint"
                      type="warning"
                      show-icon
                      closable
                      style="margin-top: 6px; width: 100%"
                      @close="createdJaoJobHint = ''"
                    />
                  </el-form-item>
                  <el-form-item :label="t('pipelineEditor.hostParameterName')">
                    <el-select
                      v-model="task.params.hostsParam"
                      clearable
                      filterable
                      allow-create
                      default-first-option
                      :loading="loadingJaoJobParams"
                      :placeholder="t('pipelineEditor.chooseHostParameter')"
                      style="width: 100%"
                    >
                      <el-option
                        v-for="p in selectedJaoJobParams"
                        :key="p.name"
                        :label="parameterOptionLabel(p)"
                        :value="p.name"
                      />
                    </el-select>
                    <div
                      v-if="task.params.hostsParam && currentJobHostsEmpty"
                      class="bk-required-alert"
                      style="margin-top: 6px"
                    >
                      <i class="fas fa-exclamation-triangle" aria-hidden="true" />
                      <span>{{ t('pipelineEditor.missingHostParameterTargets') }}</span>
                    </div>
                  </el-form-item>

                  <template v-if="nonHostJaoParams.length">
                    <el-form-item
                      v-for="p in nonHostJaoParams"
                      :key="p.name"
                      :label="p.label || p.name"
                    >
                      <template #label>
                        <span class="bk-label-row">
                          <span>{{ p.label || p.name }}</span>
                          <PipelineVariablePicker
                            :config="config"
                            :stage-id="stage?.id"
                            :job-id="job?.id"
                            :task-id="task?.id"
                            @select="token => (task.params.jobParams[p.name] = appendVariableToken(task.params.jobParams[p.name], token))"
                          />
                        </span>
                      </template>
                      <el-input
                        v-model="task.params.jobParams[p.name]"
                        :type="p.secret ? 'password' : 'text'"
                        :show-password="Boolean(p.secret)"
                        :placeholder="p.description || t('pipelineEditor.supportsPipelineVariable', { variable: '${key}' })"
                      />
                    </el-form-item>
                  </template>
                  <div v-else-if="task.params.toolId && !loadingJaoJobParams" class="bk-jao-no-params">
                    {{ t('pipelineEditor.noCustomJobParams') }}
                  </div>
                </template>

                <template v-else-if="task.atomCode === 'gfs-script'">
                  <el-form-item :label="t('pipelineEditor.gfsScriptPath')" required>
                    <el-input
                      v-model.trim="gfsScriptPath"
                      clearable
                      :placeholder="t('pipelineEditor.scriptPathPlaceholder')"
                    >
                      <template #append>
                        <el-button @click="openGfsFileSelector">
                          <i class="fas fa-folder-open" style="margin-right: 4px" aria-hidden="true" />
                          {{ t('pipelineEditor.selectScript') }}
                        </el-button>
                      </template>
                    </el-input>
                    <div
                      v-if="currentJobHostsEmpty"
                      class="bk-required-alert"
                      style="margin-top: 6px"
                    >
                      <i class="fas fa-exclamation-triangle" aria-hidden="true" />
                      <span>{{ t('pipelineEditor.missingGfsTargets') }}</span>
                    </div>
                  </el-form-item>
                  <div class="bk-two-col">
                    <el-form-item :label="t('pipelineEditor.scriptType')">
                      <el-select v-model="task.params.scriptType" style="width: 100%">
                        <el-option :label="t('pipelineEditor.scriptOrCommand')" value="adhoc" />
                        <el-option :label="t('pipelineEditor.ansiblePlaybook')" value="playbook" />
                      </el-select>
                    </el-form-item>
                    <el-form-item :label="t('pipelineEditor.scriptArguments')">
                      <template #label>
                        <span class="bk-label-row">
                          <span>{{ t('pipelineEditor.scriptArguments') }}</span>
                          <PipelineVariablePicker
                            :config="config"
                            :stage-id="stage?.id"
                            :job-id="job?.id"
                            :task-id="task?.id"
                            @select="token => (task.params.argline = appendVariableToken(task.params.argline, token))"
                          />
                        </span>
                      </template>
                      <el-input v-model="task.params.argline" :placeholder="t('pipelineEditor.scriptArgumentsPlaceholder', { variable: '${key}', output: '${jobKey.taskKey.KEY}' })" />
                    </el-form-item>
                  </div>
                  <p v-if="task.params.scriptType === 'adhoc'" class="bk-script-variable-hint">
                    <I18nT keypath="pipelineEditor.gfsExecutorVariableNotice" :i18n="i18n.global">
                      <template #variable><code v-pre>${key}</code></template>
                    </I18nT>
                  </p>
                </template>

                <template v-else-if="task.atomCode === 'wait-window'">
                  <el-form-item :label="t('pipelineEditor.waitDuration')" required>
                    <el-input-number v-model="task.flowControl.waitBeforeSec" :min="1" :max="86400" />
                  </el-form-item>
                </template>

                <template v-else-if="task.atomCode === 'cmd-exec'">
                  <el-form-item :label="t('pipelineEditor.commandSyntax')" required>
                    <el-select
                      v-model="cmdTypeValue"
                      style="width: 100%"
                      :placeholder="t('pipelineEditor.selectCommandSyntax')"
                    >
                      <el-option
                        v-for="item in COMMAND_TYPES"
                        :key="item.value"
                        :label="item.label"
                        :value="item.value"
                      />
                    </el-select>
                  </el-form-item>
                  <el-form-item :label="t('pipelineEditor.commandBody')" required>
                    <template #label>
                      <span class="bk-label-row">
                        <span>{{ t('pipelineEditor.commandBody') }}</span>
                        <PipelineVariablePicker
                          :config="config"
                          :stage-id="stage?.id"
                          :job-id="job?.id"
                          :task-id="task?.id"
                          @select="insertCommandVariable"
                        />
                      </span>
                    </template>
                    <div class="bk-cmd-editor">
                      <div class="bk-cmd-editor__lines" aria-hidden="true">
                        <span v-for="n in cmdLineCount" :key="n">{{ n }}</span>
                      </div>
                      <textarea
                        ref="cmdTextareaRef"
                        v-model="cmdContentValue"
                        class="bk-cmd-editor__textarea"
                        spellcheck="false"
                        :placeholder="t('pipelineEditor.commandPlaceholder', { variable: '${key}', output: '::set-output name=KEY::VALUE' })"
                      />
                    </div>
                    <div class="bk-cmd-editor__hint">
                      <I18nT
                        tag="span"
                        keypath="pipelineEditor.commandLineCountHint"
                        :i18n="i18n.global"
                        :plural="cmdLineCount"
                      >
                        <template #count>{{ cmdLineCount }}</template>
                        <template #variable><code v-pre>${key}</code></template>
                        <template #undefined><code v-pre>${xxx}</code></template>
                      </I18nT>
                    </div>
                    <div
                      v-if="currentJobHostsEmpty"
                      class="bk-required-alert"
                      style="margin-top: 6px; width: 100%"
                    >
                      <i class="fas fa-exclamation-triangle" aria-hidden="true" />
                      <span>{{ t('pipelineEditor.missingCommandTargets') }}</span>
                    </div>
                  </el-form-item>
                </template>

                <template v-else-if="task.atomCode === 'cac-audit'">
                  <el-form-item :label="t('pipelineEditor.cacTemplate')" required>
                    <el-select
                      v-model="task.target"
                      filterable
                      allow-create
                      default-first-option
                      style="width: 100%"
                    >
                      <el-option
                        v-for="tpl in cacTemplates"
                        :key="tpl.id"
                        :label="tpl.name"
                        :value="tpl.name"
                      />
                      <el-option :label="t('pipelineEditor.linuxBaseline')" value="Linux 等保安全基线检查" />
                    </el-select>
                  </el-form-item>
                </template>

                <template v-else-if="task.atomCode === 'service-probe'">
                  <el-form-item :label="t('pipelineEditor.probeScope')" required>
                    <el-radio-group v-model="probeScopeValue" data-field="probe-scope">
                      <el-radio value="single">{{ t('pipelineEditor.probeScopeSingle') }}</el-radio>
                      <el-radio value="business">{{ t('pipelineEditor.probeScopeBusiness') }}</el-radio>
                    </el-radio-group>
                  </el-form-item>

                  <template v-if="probeScopeValue === 'business'">
                    <el-form-item :label="t('pipelineEditor.probeBusiness')" required>
                      <template #label>
                        <span class="bk-label-row">
                          <span>{{ t('pipelineEditor.probeBusiness') }}</span>
                          <PipelineVariablePicker
                            :config="config"
                            :stage-id="stage?.id"
                            :job-id="job?.id"
                            :task-id="task?.id"
                            @select="token => (probeBusinessValue = token)"
                          />
                        </span>
                      </template>
                      <div class="bk-biz-select-row">
                        <el-select
                          v-model="probeBusinessValue"
                          data-field="probe-business"
                          filterable
                          allow-create
                          default-first-option
                          clearable
                          :loading="businessListLoading"
                          :placeholder="t('pipelineEditor.probeBusinessPlaceholder', { variable: '${business}' })"
                          style="flex: 1"
                          @change="handleProbeBusinessChange"
                        >
                          <el-option
                            v-for="item in businessList"
                            :key="item.business"
                            :label="item.business"
                            :value="item.business"
                          >
                            <div class="bk-biz-option">
                              <span>{{ item.business }}</span>
                              <span class="bk-biz-option-meta">
                                {{ t('asset.hostCount', { count: item.assetCount ?? 0 }) }}
                                <template v-if="!item.configured"> · {{ t('asset.businessUnconfigured') }}</template>
                                <template v-else-if="!item.probe"> · {{ t('asset.businessNoProbe') }}</template>
                                <template v-else-if="!item.restart || item.restart.type === 'none'"> · {{ t('asset.businessNoRestart') }}</template>
                              </span>
                            </div>
                          </el-option>
                        </el-select>
                        <el-button
                          :loading="businessListLoading"
                          :title="t('common.refresh')"
                          @click="loadBusinessList(true)"
                        >
                          <i class="fas fa-sync-alt" aria-hidden="true" />
                        </el-button>
                      </div>
                    </el-form-item>

                    <el-form-item :label="t('pipelineEditor.probeBusinessRestart')">
                      <template #label>
                        <span class="bk-label-row">
                          <span>{{ t('pipelineEditor.probeBusinessRestart') }}</span>
                          <PipelineVariablePicker
                            data-field="probe-restart-var-picker"
                            :config="config"
                            :stage-id="stage?.id"
                            :job-id="job?.id"
                            :task-id="task?.id"
                            :disabled="selectedBusinessCannotRestart"
                            @select="token => { if (!selectedBusinessCannotRestart) probeBusinessRestartValue = token }"
                          />
                        </span>
                      </template>
                      <div v-if="isProbeRestartVar" class="bk-biz-restart-var-row">
                        <el-input
                          v-model.trim="probeBusinessRestartValue"
                          data-field="probe-restart-var"
                          :disabled="selectedBusinessCannotRestart"
                          :placeholder="t('pipelineEditor.probeRestartVarPlaceholder', { variable: '${restart}' })"
                          style="flex: 1"
                        />
                        <el-button size="small" @click="probeBusinessRestartValue = false">
                          {{ t('pipelineEditor.probeRestartUseSwitch') }}
                        </el-button>
                      </div>
                      <div v-else class="bk-biz-restart-switch-row">
                        <el-switch
                          v-model="probeBusinessRestartBool"
                          data-field="probe-restart-switch"
                          :disabled="selectedBusinessCannotRestart && !probeBusinessRestartBool"
                          :active-text="t('pipelineEditor.probeRestartOn')"
                          :inactive-text="t('pipelineEditor.probeRestartOff')"
                        />
                      </div>
                      <p v-if="selectedBusinessCapabilityHint" class="bk-field-hint">
                        {{ selectedBusinessCapabilityHint }}
                      </p>
                    </el-form-item>

                    <p class="bk-script-variable-hint">
                      {{ t('pipelineEditor.probeBusinessDynamicHint') }}
                    </p>

                    <!-- 业务展开预览（只读，不写入编排） -->
                    <div class="bk-biz-preview-box">
                      <div class="bk-biz-preview-header">
                        <span class="bk-biz-preview-title">
                          {{ t('pipelineEditor.probeBusinessPreviewTitle') }}
                        </span>
                        <el-button
                          v-if="canPreviewBusiness"
                          link
                          type="primary"
                          size="small"
                          :loading="businessPreviewLoading"
                          @click="loadBusinessPreview"
                        >
                          {{ t('pipelineEditor.probeBusinessRefreshPreview') }}
                        </el-button>
                      </div>

                      <div v-if="!probeBusinessValue" class="bk-biz-preview-empty">
                        {{ t('pipelineEditor.probeBusinessSelectForPreview') }}
                      </div>
                      <el-alert
                        v-else-if="hasBusinessVariableRef"
                        type="info"
                        :closable="false"
                        show-icon
                        :title="t('pipelineEditor.probeBusinessVarPreviewHint')"
                      />
                      <div v-else-if="businessPreviewLoading" class="bk-biz-preview-loading">
                        {{ t('pipelineEditor.probeBusinessPreviewLoading') }}
                      </div>
                      <el-alert
                        v-else-if="businessPreviewError"
                        type="error"
                        :closable="false"
                        show-icon
                        :title="businessPreviewError"
                      />
                      <template v-else-if="businessPreview">
                        <div class="bk-biz-preview-meta">
                          <div class="bk-biz-preview-meta-row">
                            <span class="bk-biz-preview-meta-label">{{ t('pipelineEditor.probeBusinessPreviewProbe') }}</span>
                            <span class="bk-biz-preview-meta-value">
                              {{ businessPreview.probe ? formatProbeSummary(businessPreview.probe) : t('pipelineEditor.probeBusinessRestartOnly') }}
                            </span>
                          </div>
                          <div class="bk-biz-preview-meta-row">
                            <span class="bk-biz-preview-meta-label">{{ t('pipelineEditor.probeBusinessPreviewRestart') }}</span>
                            <span class="bk-biz-preview-meta-value">
                              {{ businessPreview.withRestart ? formatRestartSummary(businessPreview.restart) : t('asset.businessNoRestart') }}
                            </span>
                          </div>
                          <div class="bk-biz-preview-meta-row">
                            <span class="bk-biz-preview-meta-label">{{ t('pipelineEditor.probeBusinessPreviewAssets') }}</span>
                            <span class="bk-biz-preview-meta-value">
                              {{ t('pipelineEditor.probeBusinessPreviewAssetCounts', {
                                executable: businessPreview.count ?? (businessPreview.items?.length || 0),
                                skipped: businessPreview.skipped?.length || 0
                              }) }}
                            </span>
                          </div>
                        </div>

                        <p v-if="businessPreviewTimeoutHint" class="bk-biz-preview-timeout-hint">
                          {{ businessPreviewTimeoutHint }}
                        </p>

                        <div v-if="businessPreview.items?.length" class="bk-biz-preview-section">
                          <div class="bk-biz-preview-subtitle">
                            {{ t('pipelineEditor.probeBusinessExecutableList', { count: businessPreview.items.length }) }}
                          </div>
                          <div class="bk-biz-preview-list">
                            <div
                              v-for="(item, idx) in businessPreview.items"
                              :key="item.ciId || `${item.ip}-${idx}`"
                              class="bk-biz-preview-item"
                            >
                              <div class="bk-biz-preview-item-main">
                                <span class="bk-biz-preview-seq">#{{ idx + 1 }}</span>
                                <span class="bk-biz-preview-ip">{{ item.ip }}</span>
                                <span class="bk-biz-preview-name">{{ item.name }}</span>
                                <el-tag size="small" type="info" effect="plain">{{ item.ciType }}</el-tag>
                              </div>
                              <div v-if="item.target || item.port" class="bk-biz-preview-item-target">
                                {{ item.target || `:${item.port}` }}
                              </div>
                            </div>
                          </div>
                        </div>

                        <div v-if="businessPreview.skipped?.length" class="bk-biz-preview-section">
                          <div class="bk-biz-preview-subtitle bk-biz-preview-subtitle--skipped">
                            {{ t('pipelineEditor.probeBusinessSkippedList', { count: businessPreview.skipped.length }) }}
                          </div>
                          <div class="bk-biz-preview-list">
                            <div
                              v-for="(item, idx) in businessPreview.skipped"
                              :key="item.ciId || `skip-${idx}`"
                              class="bk-biz-preview-item bk-biz-preview-item--skipped"
                            >
                              <div class="bk-biz-preview-item-main">
                                <span class="bk-biz-preview-ip">{{ item.ip || item.ciId || '-' }}</span>
                                <span v-if="item.name" class="bk-biz-preview-name">{{ item.name }}</span>
                              </div>
                              <div class="bk-biz-preview-skip-reason">
                                {{ item.reason }}
                              </div>
                            </div>
                          </div>
                        </div>
                      </template>
                    </div>
                  </template>

                  <template v-else>
                  <el-form-item :label="t('pipelineEditor.probeMode')" required>
                    <el-radio-group v-model="probeTypeValue">
                      <el-radio value="http">HTTP / HTTPS</el-radio>
                      <el-radio value="tcp">{{ t('pipelineEditor.tcpPort') }}</el-radio>
                      <el-radio value="host">{{ t('pipelineEditor.hostReachability') }}</el-radio>
                    </el-radio-group>
                    <p v-if="probeTypeValue === 'host'" class="bk-field-hint">
                      {{ t('pipelineEditor.probeHostHint') }}
                    </p>
                  </el-form-item>
                  <el-form-item
                    :label="t(probeTypeValue === 'http' ? 'pipelineEditor.applicationUrl' : 'pipelineEditor.hostnameOrIp')"
                    required
                  >
                    <template #label>
                      <span class="bk-label-row">
                        <span>{{ t(probeTypeValue === 'http' ? 'pipelineEditor.applicationUrl' : 'pipelineEditor.hostnameOrIp') }}</span>
                        <PipelineVariablePicker
                          :config="config"
                          :stage-id="stage?.id"
                          :job-id="job?.id"
                          :task-id="task?.id"
                          @select="token => (probeTargetValue = appendVariableToken(probeTargetValue, token))"
                        />
                      </span>
                    </template>
                    <el-input
                      v-model.trim="probeTargetValue"
                      clearable
                      :placeholder="probeTypeValue === 'http' ? t('pipelineEditor.probeUrlPlaceholder', { variable: '${host}' }) : t('pipelineEditor.probeHostPlaceholder', { variable: '${host}' })"
                    >
                      <template v-if="probeTypeValue !== 'http'" #append>
                        <el-button class="bk-probe-device-btn" @click="openProbeDeviceSelector">
                          <i class="fas fa-server" style="margin-right: 4px" aria-hidden="true" />
                          {{ t('pipelineEditor.selectDevice') }}
                        </el-button>
                      </template>
                    </el-input>
                  </el-form-item>
                  <div v-if="probeTypeValue === 'tcp'" class="bk-two-col">
                    <el-form-item :label="t('pipelineEditor.tcpPort')" required>
                      <template #label>
                        <span class="bk-label-row">
                          <span>{{ t('pipelineEditor.tcpPort') }}</span>
                          <PipelineVariablePicker
                            :config="config"
                            :stage-id="stage?.id"
                            :job-id="job?.id"
                            :task-id="task?.id"
                            @select="token => (probePortValue = token)"
                          />
                        </span>
                      </template>
                      <el-input
                        v-model.trim="probePortValue"
                        data-field="probe-port"
                        :placeholder="t('pipelineEditor.probePortPlaceholder', { variable: '${port}' })"
                      />
                    </el-form-item>
                    <el-form-item :label="t('pipelineEditor.timeoutSeconds')">
                      <template #label>
                        <span class="bk-label-row">
                          <span>{{ t('pipelineEditor.timeoutSeconds') }}</span>
                          <PipelineVariablePicker
                            :config="config"
                            :stage-id="stage?.id"
                            :job-id="job?.id"
                            :task-id="task?.id"
                            @select="token => (probeTimeoutValue = token)"
                          />
                        </span>
                      </template>
                      <el-input
                        v-model.trim="probeTimeoutValue"
                        data-field="probe-timeout"
                        :placeholder="t('pipelineEditor.probeTimeoutPlaceholder', { variable: '${timeout}' })"
                      />
                    </el-form-item>
                  </div>
                  <div v-else-if="probeTypeValue === 'http'" class="bk-two-col">
                    <el-form-item :label="t('pipelineEditor.expectedStatusCode')">
                      <template #label>
                        <span class="bk-label-with-tip">
                          <span>{{ t('pipelineEditor.expectedStatusCode') }}</span>
                          <ElTooltip
                            :visible="expectStatusTipHover || expectStatusTipPinned"
                            :content="t('pipelineEditor.expectStatusPlaceholder')"
                            :enterable="false"
                            placement="top"
                          >
                            <button
                              type="button"
                              class="bk-label-tip-btn"
                              :aria-label="t('pipelineEditor.expectStatusPlaceholder')"
                              @mouseenter="expectStatusTipHover = true"
                              @mouseleave="expectStatusTipHover = false"
                              @click.stop.prevent="toggleExpectStatusTip"
                              @blur="closeExpectStatusTip"
                            >
                              <i class="fas fa-question-circle" aria-hidden="true" />
                            </button>
                          </ElTooltip>
                        </span>
                      </template>
                      <el-input v-model.trim="probeExpectStatusValue" />
                    </el-form-item>
                    <el-form-item :label="t('pipelineEditor.timeoutSeconds')">
                      <template #label>
                        <span class="bk-label-row">
                          <span>{{ t('pipelineEditor.timeoutSeconds') }}</span>
                          <PipelineVariablePicker
                            :config="config"
                            :stage-id="stage?.id"
                            :job-id="job?.id"
                            :task-id="task?.id"
                            @select="token => (probeTimeoutValue = token)"
                          />
                        </span>
                      </template>
                      <el-input
                        v-model.trim="probeTimeoutValue"
                        data-field="probe-timeout"
                        :placeholder="t('pipelineEditor.probeTimeoutPlaceholder', { variable: '${timeout}' })"
                      />
                    </el-form-item>
                  </div>
                  <el-form-item v-else :label="t('pipelineEditor.timeoutSeconds')">
                    <template #label>
                      <span class="bk-label-row">
                        <span>{{ t('pipelineEditor.timeoutSeconds') }}</span>
                        <PipelineVariablePicker
                          :config="config"
                          :stage-id="stage?.id"
                          :job-id="job?.id"
                          :task-id="task?.id"
                          @select="token => (probeTimeoutValue = token)"
                        />
                      </span>
                    </template>
                    <el-input
                      v-model.trim="probeTimeoutValue"
                      data-field="probe-timeout"
                      :placeholder="t('pipelineEditor.probeTimeoutPlaceholder', { variable: '${timeout}' })"
                    />
                  </el-form-item>
                  <div class="bk-two-col">
                    <el-form-item :label="t('pipelineEditor.probeRetries')">
                      <template #label>
                        <span class="bk-label-row">
                          <span>{{ t('pipelineEditor.probeRetries') }}</span>
                          <PipelineVariablePicker
                            :config="config"
                            :stage-id="stage?.id"
                            :job-id="job?.id"
                            :task-id="task?.id"
                            @select="token => (probeRetriesValue = token)"
                          />
                        </span>
                      </template>
                      <el-input
                        v-model.trim="probeRetriesValue"
                        data-field="probe-retries"
                        :placeholder="t('pipelineEditor.probeRetriesPlaceholder', { variable: '${retries}' })"
                      />
                    </el-form-item>
                    <el-form-item :label="t('pipelineEditor.probeInterval')">
                      <template #label>
                        <span class="bk-label-row">
                          <span>{{ t('pipelineEditor.probeInterval') }}</span>
                          <PipelineVariablePicker
                            :config="config"
                            :stage-id="stage?.id"
                            :job-id="job?.id"
                            :task-id="task?.id"
                            @select="token => (probeIntervalValue = token)"
                          />
                        </span>
                      </template>
                      <el-input
                        v-model.trim="probeIntervalValue"
                        data-field="probe-interval"
                        :placeholder="t('pipelineEditor.probeIntervalPlaceholder', { variable: '${interval}' })"
                      />
                    </el-form-item>
                  </div>
                  <p class="bk-script-variable-hint">
                    {{ t('pipelineEditor.probeIntervalHint') }}
                  </p>
                  </template>
                  <div
                    v-if="currentJobHostsEmpty"
                    class="bk-required-alert"
                    style="margin-top: 6px; width: 100%"
                  >
                    <i class="fas fa-exclamation-triangle" aria-hidden="true" />
                    <span>{{ t('pipelineEditor.missingProbeTargets') }}</span>
                  </div>
                </template>

                <template v-else-if="task.atomCode === 'rest-webhook'">
                  <div class="bk-two-col">
                    <el-form-item :label="t('pipelineEditor.requestMethod')">
                      <el-select v-model="task.params.method" style="width: 100%">
                        <el-option label="GET" value="GET" />
                        <el-option label="POST" value="POST" />
                        <el-option label="PUT" value="PUT" />
                      </el-select>
                    </el-form-item>
                    <el-form-item :label="t('pipelineEditor.expectedStatusCode')">
                      <el-input v-model="task.params.expectStatus" placeholder="200,204" />
                    </el-form-item>
                  </div>
                  <el-form-item :label="t('pipelineEditor.endpointUrl')" required>
                    <el-input v-model.trim="task.target" @input="val => (task.params.url = val)" />
                  </el-form-item>
                </template>

                <template v-else-if="task.atomCode === 'patch-upgrade-bundle'">
                  <div class="bk-bundle-cmds">
                    <div class="bk-bundle-cmd-row">
                      <span class="bk-bundle-cmd-index">1</span>
                      <div class="bk-bundle-cmd-content">
                        <code>yum -y update</code>
                        <span class="bk-bundle-cmd-note">{{ t('pipelineEditor.upgradePackagesNote') }}</span>
                      </div>
                    </div>
                    <div class="bk-bundle-cmd-row">
                      <span class="bk-bundle-cmd-index">2</span>
                      <div class="bk-bundle-cmd-content">
                        <code>reboot</code>
                        <span class="bk-bundle-cmd-note">{{ t('pipelineEditor.rebootAndReconnectNote') }}</span>
                      </div>
                    </div>
                  </div>
                  <el-form-item :label="t('pipelineEditor.reconnectTimeout')">
                    <template #label>
                      <span class="bk-label-row">
                        <span>{{ t('pipelineEditor.reconnectTimeout') }}</span>
                        <PipelineVariablePicker
                          :config="config"
                          :stage-id="stage?.id"
                          :job-id="job?.id"
                          :task-id="task?.id"
                          @select="token => (patchWaitTimeoutValue = token)"
                        />
                      </span>
                    </template>
                    <el-input
                      v-model.trim="patchWaitTimeoutValue"
                      data-field="patch-wait-timeout"
                      :placeholder="t('pipelineEditor.reconnectTimeoutPlaceholder', { variable: '${wait_sec}' })"
                    />
                    <p class="bk-field-hint">
                      {{ t('pipelineEditor.patchUpgradeTimeoutHint') }}
                    </p>
                  </el-form-item>
                  <div
                    v-if="currentJobHostsEmpty"
                    class="bk-required-alert"
                    style="margin-top: 6px; width: 100%"
                  >
                    <i class="fas fa-exclamation-triangle" aria-hidden="true" />
                    <span>{{ t('pipelineEditor.missingPatchUpgradeTargets') }}</span>
                  </div>
                </template>

                <template v-else-if="task.atomCode === 'patch-install' || task.atomCode === 'patch-rollback'">
                  <el-form-item :label="t('pipelineEditor.packageManager')">
                    <el-select v-model="task.params.packageManager" style="width: 100%">
                      <el-option :label="t('pipelineEditor.detectPackageManager')" value="auto" />
                      <el-option :label="t('pipelineEditor.forceYum')" value="yum" />
                      <el-option :label="t('pipelineEditor.forceDnf')" value="dnf" />
                    </el-select>
                  </el-form-item>
                  <div class="bk-check-grid" style="margin-bottom: 10px">
                    <el-checkbox v-model="task.params.backupRpmDb">
                      {{ t('pipelineEditor.backupRpmDatabase') }}
                    </el-checkbox>
                    <el-checkbox
                      v-if="task.atomCode === 'patch-install'"
                      v-model="task.params.securityOnly"
                    >
                      {{ t('pipelineEditor.securityUpdatesOnly') }}
                    </el-checkbox>
                  </div>
                </template>

                <template v-else-if="task.atomCode === 'system-reboot'">
                  <el-form-item :label="t('pipelineEditor.reconnectTimeout')">
                    <el-input-number v-model="task.params.waitTimeoutSec" :min="30" :max="1800" />
                  </el-form-item>
                  <div class="bk-check-grid" style="margin-bottom: 10px">
                    <el-checkbox v-model="task.params.waitReconnect">
                      {{ t('pipelineEditor.waitForAgent') }}
                    </el-checkbox>
                    <el-checkbox v-model="task.params.verifyKernel">
                      {{ t('pipelineEditor.verifyKernel') }}
                    </el-checkbox>
                  </div>
                </template>

                <template v-else>
                  <el-form-item :label="t('pipelineEditor.targetOrDescription')" required>
                    <el-input v-model.trim="task.target" :disabled="isFixedTask" />
                  </el-form-item>
                </template>

              </el-form>
            </div>
          </div>

          <!-- 流程控制、等待执行与失败重试（全量对齐后端 Task 字段） -->
          <div class="bk-collapse-section">
            <header class="bk-collapse-head">
              <span>{{ t('pipelineEditor.executionControl') }}</span>
            </header>
            <div class="bk-collapse-body">
              <el-form label-position="top" size="small" require-asterisk-position="right" @submit.prevent>
                <div class="bk-two-col">
                  <el-form-item :label="t('pipelineEditor.runWhen')">
                    <el-select v-model="taskRunIf" style="width: 100%">
                      <el-option :label="t('pipelineEditor.afterSuccess')" value="success" />
                      <el-option :label="t('pipelineEditor.afterFailure')" value="failure" />
                      <el-option :label="t('pipelineEditor.alwaysRun')" value="always" />
                    </el-select>
                  </el-form-item>
                  <el-form-item :label="t('pipelineEditor.timeoutMinutes')">
                    <el-input-number
                      v-model="task.flowControl.timeoutMinutes"
                      :min="0"
                      :max="1440"
                      :placeholder="t('pipelineEditor.unlimitedPlaceholder')"
                    />
                  </el-form-item>
                </div>

                <el-form-item :label="t('pipelineEditor.conditionExpression')">
                  <template #label>
                    <span class="bk-label-row">
                      <span>{{ t('pipelineEditor.conditionExpression') }}</span>
                      <PipelineVariablePicker
                        :config="config"
                        :stage-id="stage?.id"
                        :job-id="job?.id"
                        :task-id="task?.id"
                        @select="token => (task.when = appendVariableToken(task.when, token))"
                      />
                    </span>
                  </template>
                  <el-input
                    v-model.trim="task.when"
                    :placeholder="t('pipelineEditor.taskConditionPlaceholder', { example: '${env} == prod', or: '||' })"
                  />
                </el-form-item>

                <el-form-item v-if="task.atomCode !== 'wait-window'" :label="t('pipelineEditor.waitBeforeExecution')">
                  <el-input-number v-model="task.flowControl.waitBeforeSec" :min="0" :max="86400" />
                </el-form-item>

                <div class="bk-check-grid" style="margin-bottom: 10px">
                  <el-checkbox v-model="task.flowControl.continueOnError">
                    {{ t('pipelineEditor.continueOnFailure') }}
                  </el-checkbox>
                  <el-checkbox
                    v-model="task.flowControl.retryOnFail"
                    @change="val => { if (val && (!task.flowControl.retryCount || task.flowControl.retryCount < 1 || task.flowControl.retryCount > 5)) task.flowControl.retryCount = 1 }"
                  >
                    {{ t('pipelineEditor.retryOnFailure') }}
                  </el-checkbox>
                </div>

                <template v-if="task.flowControl.retryOnFail">
                  <div class="bk-two-col">
                    <el-form-item :label="t('pipelineEditor.retryCount')" required>
                      <el-input-number
                        v-model="task.flowControl.retryCount"
                        :min="1"
                        :max="5"
                        :step="1"
                        step-strictly
                        placeholder="1-5"
                      />
                    </el-form-item>
                    <el-form-item :label="t('pipelineEditor.retryInterval')">
                      <el-input-number v-model="task.flowControl.retryIntervalSec" :min="0" :max="86400" />
                    </el-form-item>
                  </div>

                  <div class="bk-retry-preview-pill">
                    <i class="fas fa-clock" aria-hidden="true" />
                    <span>
                      {{ t('pipelineEditor.retryTiming', { wait: task.flowControl.waitBeforeSec || 0, interval: computedRetryWaitSec }) }}
                    </span>
                  </div>
                </template>
              </el-form>
            </div>
          </div>

          <!-- 变量与步骤输出引用说明（对齐后端语法） -->
          <div class="bk-collapse-section">
            <header class="bk-collapse-head">
              <span>{{ t('pipelineEditor.variableSyntaxReference') }}</span>
            </header>
            <div class="bk-collapse-body">
              <div class="bk-io-syntax-guide">
                <I18nT tag="div" keypath="pipelineEditor.variableReferenceExample" :i18n="i18n.global">
                  <template #variable><code v-pre>${key}</code></template>
                  <template #fileName><code v-pre>${key.name}</code></template>
                  <template #ansibleFileName><code v-pre>{{ key_name }}</code></template>
                  <template #ansibleFileLookup><code v-pre>{{ vars['key.name'] }}</code></template>
                </I18nT>
                <I18nT tag="div" keypath="pipelineEditor.stepOutputExample" :i18n="i18n.global">
                  <template #output><code v-pre>::set-output name=KEY::VALUE</code></template>
                </I18nT>
                <I18nT tag="div" keypath="pipelineEditor.downstreamOutputExample" :i18n="i18n.global">
                  <template #simple><code v-pre>${KEY}</code></template>
                  <template #qualified><code v-pre>${jobKey.taskKey.KEY}</code></template>
                </I18nT>
              </div>
              <el-form-item v-if="taskOutputReference" :label="t('pipelineEditor.qualifiedOutput')" style="margin: 8px 0 0">
                <el-input :model-value="taskOutputReference" :aria-label="t('pipelineEditor.qualifiedOutput')" readonly />
              </el-form-item>
            </div>
          </div>
        </template>
      </div>

      <!-- 底部操作栏 -->
      <footer v-if="selectionType !== 'trigger'" class="bk-drawer-footer">
        <div class="bk-drawer-footer__left">
          <template v-if="selectionType === 'task' && !isFixedTask">
            <el-button size="small" :disabled="taskIndex <= 0" @click="emit('move-task', -1)">{{ t('pipelineEditor.moveUp') }}</el-button>
            <el-button
              size="small"
              :disabled="taskIndex >= (job?.tasks?.length || 1) - 1"
              @click="emit('move-task', 1)"
            >
              {{ t('pipelineEditor.moveDown') }}
            </el-button>
          </template>
          <span v-else-if="selectionType === 'task' && isFixedTask" class="bk-fixed-order-tip">
            {{ t('pipelineEditor.fixedStep') }}
          </span>
          <template v-else-if="selectionType === 'job'">
            <el-button size="small" @click="emit('copy-job', job.id)">{{ t('pipelineEditor.copyJob') }}</el-button>
          </template>
        </div>

        <div class="bk-drawer-footer__right">
          <el-button
            v-if="canRemove"
            size="small"
            type="danger"
            plain
            @click="emit('remove-selected')"
          >
            {{ t('pipelineEditor.deleteSelection', { kind: headingPrefix }) }}
          </el-button>
          <el-button size="small" @click="emit('update:visible', false)">{{ t('pipelineEditor.collapse') }}</el-button>
        </div>
      </footer>
    </div>
    </component>
  </Transition>

  <Teleport to="body">
    <FileSelectorDialog
      v-model="gfsSelectorVisible"
      :multiple-select="false"
      :init-dir="gfsSelectorInitDir"
      :pre-selected="gfsSelectorPreSelected"
      show-pipeline-refs
      allow-create-script
      @confirm="handleGfsFileSelected"
    />
    <CreateJobDialog
      v-if="createJobVisible"
      v-model="createJobVisible"
      job-type="script"
      @success="handleJaoJobCreated"
    />
    <AcmDeviceSelectorDialog
      v-if="probeDeviceSelectorVisible"
      v-model="probeDeviceSelectorVisible"
      ci-types="[auto]"
      :options="probeDeviceSelectorOptions"
      :allow-empty="false"
      @confirm="handleProbeDeviceSelected"
    />
  </Teleport>
</template>

<script setup>
/* eslint-disable vue/no-mutating-props */
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { ElDrawer, ElTooltip } from 'element-plus'
import 'element-plus/theme-chalk/el-popper.css'
import 'element-plus/theme-chalk/el-tooltip.css'
import { I18nT } from 'vue-i18n'
import { i18n, t } from '@/core/i18n'
import { getJobDetail } from '@/modules/automation/api/jao'
import { unwrapPipelineData } from '@/modules/automation/api/pipeline'
import { businessApi } from '@/modules/asset/api'
import {
  extractBusinessErrorMessage,
  formatProbeSummary,
  formatRestartSummary
} from '@/modules/asset/utils/businessRules'
import AcmDeviceSelector from '@/modules/automation/components/job/schedule/components/AcmDeviceSelector.vue'
import FileSelectorDialog from '@/modules/automation/components/job/JobListView/FileSelectorDialog.vue'
import PipelineVariablePicker from './PipelineVariablePicker.vue'
import { ATOM_MAP, COMMAND_TYPES } from './pipelineConstants.js'
import { pipelineApiKey } from './pipelineApiAdapter.js'
import {
  businessHasNoRestart,
  computeRetryWaitSec,
  containsPipelineVariableRef,
  findProbeBusiness,
  formatBusinessProbeTarget,
  getEffectiveJobHosts,
  getGfsScriptFileName,
  getGfsScriptPath,
  getStageReviewerNames,
  getTaskValidationIssues,
  isBusinessProbeTask,
  jobRequiresHosts,
  normalizeBusinessRestartValue,
  stageRunsAfterFailure
} from './pipelineModel.js'
import {
  formatJobHostsSummary,
  getHostAssetType,
  getHostDisplayLabel,
  registerHostEntries
} from './usePipelineHostLabels.js'

const CreateJobDialog = defineAsyncComponent(() =>
  import('@/modules/automation/components/job/JobListView/CreateJobDialog.vue').then(module => module.default)
)
const AcmDeviceSelectorDialog = defineAsyncComponent(() =>
  import('@/modules/automation/components/job/schedule/components/AcmDeviceSelectorDialog.vue').then(module => module.default)
)

const props = defineProps({
  visible: { type: Boolean, default: false },
  inline: { type: Boolean, default: false },
  hasVariablesTab: { type: Boolean, default: false },
  config: { type: Object, required: true },
  selectionType: { type: String, default: '' }, // 'trigger' | 'stage' | 'checkin' | 'job' | 'task'
  stage: { type: Object, default: null },
  job: { type: Object, default: null },
  task: { type: Object, default: null },
  systemTools: { type: Array, default: () => [] },
  reloadTools: { type: Function, default: null },
  cacTemplates: { type: Array, default: () => [] },
  gfsScripts: { type: Array, default: () => [] },
  hostOptions: { type: Array, default: () => [] }
})

const emit = defineEmits([
  'update:visible',
  'open-variables-tab',
  'reselect-atom',
  'move-task',
  'change-task-position',
  'copy-job',
  'remove-selected',
  'save-as-plugin',
  'business-list-loaded'
])

const shellBindProps = computed(() =>
  props.inline
    ? { class: 'bk-config-inline-panel' }
    : {
        modelValue: props.visible,
        size: '540px',
        withHeader: false,
        appendToBody: true,
        class: 'bk-config-drawer',
        'onUpdate:modelValue': val => emit('update:visible', val)
      }
)

const presetReviewers = ['admin', 'ops-lead', 'sec-admin', 'app-owner']

const isFixedTask = computed(() => props.selectionType === 'task' && Boolean(props.task?.fixed))

const currentJobHostReq = computed(() => jobRequiresHosts(props.job))
const currentJobHostsEmpty = computed(() => getEffectiveJobHosts(props.job).length === 0)
const currentJobMissingHosts = computed(
  () => currentJobHostReq.value.required && currentJobHostsEmpty.value
)
const currentTaskIssues = computed(() =>
  props.selectionType === 'task' ? getTaskValidationIssues(props.task) : []
)

const editableNameTarget = computed(() => {
  if (props.selectionType === 'stage') return props.stage
  if (props.selectionType === 'job') return props.job
  if (props.selectionType === 'task') return props.task
  return null
})

const selectionLabelKeys = {
  trigger: 'pipelineEditor.trigger',
  stage: 'pipelineEditor.stage',
  checkin: 'pipelineEditor.checkIn',
  job: 'pipelineEditor.job',
  task: 'pipelineEditor.plugin'
}
const headingPrefix = computed(() => t(selectionLabelKeys[props.selectionType] || 'pipelineEditor.configuration'))

const staticHeading = computed(() => {
  if (props.selectionType === 'checkin') {
    return t('pipelineEditor.approvalForStage', { stage: props.stage?.name || t('pipelineEditor.stage') })
  }
  if (props.selectionType === 'trigger') return t('pipelineEditor.triggerConfiguration')
  return props.task?.name || t('pipelineEditor.stepConfiguration')
})

const breadcrumbPath = computed(() => {
  if (props.selectionType === 'trigger') return t('pipelineEditor.triggerBreadcrumb')
  return [props.stage?.name, props.job?.name, props.task?.name].filter(Boolean).join(' / ')
})

function parameterOptionLabel(parameter) {
  const label = parameter.label || (parameter.type === 'host' ? t('pipelineEditor.hostParameter') : '')
  return label ? t('pipelineEditor.parameterOption', { name: parameter.name, label }) : parameter.name
}

const currentAtom = computed(() => ATOM_MAP[props.task?.atomCode] || null)

const taskIndex = computed(() => (props.job?.tasks || []).indexOf(props.task))

const isPatchBusinessJob = computed(() =>
  Boolean(
    props.config?.patchMode &&
      !isFixedTask.value &&
      (props.stage?.role === 'business' || props.stage?.id === 'patch-business')
  )
)

const inferredTaskPosition = computed(() => {
  if (!props.job || !props.task) return 'after'
  const tasks = props.job.tasks || []
  const patchIdx = tasks.findIndex(
    item => item.fixed && (item.atomCode === 'patch-install' || item.atomCode === 'patch-rollback' || String(item.id || '').endsWith('-patch'))
  )
  const restartIdx = tasks.findIndex(
    item => item.fixed && (item.atomCode === 'system-reboot' || String(item.id || '').endsWith('-restart'))
  )
  if (patchIdx >= 0 && taskIndex.value >= 0 && taskIndex.value < patchIdx) return 'before'
  if (restartIdx >= 0 && taskIndex.value >= 0 && taskIndex.value < restartIdx) return 'between'
  if (patchIdx >= 0 || restartIdx >= 0) return 'after'
  return props.task.position || 'after'
})

const canRemove = computed(() => {
  if (props.selectionType === 'task') return !isFixedTask.value && (props.job?.tasks?.length || 0) > 1
  if (props.selectionType === 'job') return (props.stage?.jobs?.length || 0) > 1
  if (props.selectionType === 'stage') return (props.config?.stages?.length || 0) > 1
  return false
})

function syncStageApproval(mode) {
  if (!props.stage) return
  props.stage.approval = mode === 'manual'
  props.stage._manualReviewEdited = true
}

const stageReviewers = computed({
  get: () => getStageReviewerNames(props.stage),
  set(names) {
    props.stage.checkIn.reviewers = names
    const firstStep = props.stage.checkIn.steps?.[0]
    if (firstStep) firstStep.reviewers = [...names]
  }
})

function siblingApiKey(siblings, selectedId, type) {
  const usedKeys = new Set()
  for (const sibling of siblings || []) {
    const key = pipelineApiKey(sibling, type, usedKeys)
    if (sibling.id === selectedId) return key
  }
  return ''
}

const jobApiKey = computed(() => siblingApiKey(props.stage?.jobs, props.job?.id, 'job'))
const taskApiKey = computed(() => siblingApiKey(props.job?.tasks, props.task?.id, 'task'))
const taskOutputReference = computed(() =>
  jobApiKey.value && taskApiKey.value ? `\${${jobApiKey.value}.${taskApiKey.value}.KEY}` : ''
)

const jaoJobParamsCache = new Map()
const loadingJaoJobParams = ref(false)
const selectedJaoJobParams = ref([])
const activeJaoTask = computed(() =>
  props.visible && props.selectionType === 'task' && props.task?.atomCode === 'jao-job' ? props.task : null
)
const activeJaoToolId = computed(() => String(activeJaoTask.value?.params?.toolId ?? '').trim())

const nonHostJaoParams = computed(() => {
  const hostParamName = String(props.task?.params?.hostsParam || '').trim()
  return selectedJaoJobParams.value.filter(
    p => p && p.name && p.type !== 'host' && p.name !== hostParamName
  )
})

function fetchJaoJobParams(id) {
  if (!jaoJobParamsCache.has(id)) {
    jaoJobParamsCache.set(id, getJobDetail(id).then(res => {
      const params = unwrapPipelineData(res)?.params
      return Array.isArray(params) ? params.filter(p => p?.name) : []
    }).catch(() => {
      jaoJobParamsCache.delete(id)
      return []
    }))
  }
  return jaoJobParamsCache.get(id)
}

function fillJaoJobParamDefaults(taskParams, params) {
  const { hostsParam, jobParams } = taskParams
  for (const p of params) {
    if (p.type !== 'host' && p.name !== hostsParam && !(p.name in jobParams)) {
      jobParams[p.name] = String(p.defaultValue ?? '')
    }
  }
}

watch(
  [activeJaoTask, activeJaoToolId],
  async ([task, toolId], _, onCleanup) => {
    selectedJaoJobParams.value = []
    loadingJaoJobParams.value = Boolean(task && toolId)
    if (!task || !toolId) return

    let obsolete = false
    onCleanup(() => { obsolete = true })
    const taskParams = task.params
    if (!taskParams.jobParams || typeof taskParams.jobParams !== 'object' || Array.isArray(taskParams.jobParams)) {
      taskParams.jobParams = {}
    }
    const params = await fetchJaoJobParams(toolId)
    if (obsolete || task !== activeJaoTask.value || toolId !== activeJaoToolId.value || taskParams !== task.params) return

    loadingJaoJobParams.value = false
    selectedJaoJobParams.value = params
    fillJaoJobParamDefaults(taskParams, params)
  },
  { immediate: true }
)

function onSelectJaoTool(toolId, knownTitle = '') {
  const task = activeJaoTask.value
  if (!task) return
  const id = String(toolId ?? '').trim()
  const toolName = knownTitle || props.systemTools.find(item => item.id === id)?.name || ''
  const prevToolId = activeJaoToolId.value
  const prevToolName =
    task.params?.toolName ||
    props.systemTools.find(item => item.id === prevToolId)?.name ||
    ''
  const taskParams = task.params

  task.toolId = id
  task.target = toolName || id
  taskParams.toolName = toolName
  if (toolName) {
    const curName = String(task.name || '').trim()
    const isAutoToolName =
      !curName ||
      curName === 'JAO 运维工具作业' ||
      curName === 'JAO operations job' ||
      curName === prevToolName ||
      curName === prevToolId ||
      props.systemTools.some(item => item.name === curName)
    if (isAutoToolName) task.name = toolName
  }

  if (id === prevToolId) return
  taskParams.toolId = id
  taskParams.hostsParam = ''
  taskParams.jobParams = {}
  taskParams.args = ''
  if (!id) return

  const jobParams = taskParams.jobParams
  void fetchJaoJobParams(id).then(params => {
    if (task.atomCode !== 'jao-job' || task.params !== taskParams || taskParams.toolId !== id || taskParams.jobParams !== jobParams) return

    if (!taskParams.hostsParam) {
      const hostParam = params.find(p => p.type === 'host') || params.find(p => p.name === 'hosts')
      taskParams.hostsParam = hostParam?.name || ''
    }
    fillJaoJobParamDefaults(taskParams, params)
  })
}

const createJobVisible = ref(false)
const createdJaoJobNotice = ref(null)
const createdJaoJobHint = computed(() => {
  const notice = createdJaoJobNotice.value
  if (!notice) return ''
  return t(notice.key, { name: notice.name || t('pipelineEditor.newToolPlaceholder') })
})
let creatingJaoForTask = null

watch(activeJaoTask, () => {
  createdJaoJobNotice.value = null
})

function openCreateJob() {
  creatingJaoForTask = { task: activeJaoTask.value, toolId: activeJaoToolId.value }
  createJobVisible.value = true
}

function handleJaoJobCreated(createdJob) {
  void props.reloadTools?.()
  const context = creatingJaoForTask
  creatingJaoForTask = null
  if (!context?.task || context.task !== activeJaoTask.value || context.toolId !== activeJaoToolId.value) return

  const id = String(createdJob?.id ?? '').trim()
  const title = String(createdJob?.title ?? '').trim()
  const name = title || id
  if (!id) {
    createdJaoJobNotice.value = { key: 'pipelineEditor.newToolMissingId', name }
    return
  }

  onSelectJaoTool(id, title)
  const requiresApproval = createdJob?.needApprove || createdJob?.needReview
  createdJaoJobNotice.value = {
    key: requiresApproval ? 'pipelineEditor.newToolAwaitingApproval' : 'pipelineEditor.newToolLinked',
    name
  }
}

const cmdTypeValue = computed({
  get() {
    const raw = String(props.task?.params?.commandType || 'shell').trim().toLowerCase()
    return ['shell', 'powershell', 'cmd', 'python'].includes(raw) ? raw : 'shell'
  },
  set(val) {
    if (!props.task) return
    if (!props.task.params) props.task.params = {}
    props.task.params.commandType = val || 'shell'
  }
})

const cmdContentValue = computed({
  get() {
    return String(props.task?.params?.command ?? props.task?.params?.script ?? '')
  },
  set(val) {
    if (!props.task) return
    if (!props.task.params) props.task.params = {}
    const text = String(val ?? '')
    props.task.params.command = text
    const firstLine = text.split(/\r?\n/).find(line => line.trim())?.trim() || ''
    props.task.target = firstLine.slice(0, 80)
  }
})

const cmdLineCount = computed(() => Math.max(1, cmdContentValue.value.split('\n').length))

const gfsSelectorVisible = ref(false)
const gfsScriptPath = computed({
  get: () => getGfsScriptPath(props.task),
  set: updateGfsScriptPath
})

const gfsSelectorInitDir = computed(() => {
  const raw = gfsScriptPath.value
  if (!raw || raw.startsWith('${') || !raw.includes('/')) return ''
  return raw.split('/').slice(0, -1).join('/')
})

const gfsSelectorPreSelected = computed(() => {
  const path = gfsScriptPath.value
  if (!path || path.startsWith('${')) return []
  return [{ path, name: getGfsScriptFileName(path) }]
})

function updateGfsScriptPath(value) {
  const task = props.task
  if (task?.atomCode !== 'gfs-script') return

  const previousPath = getGfsScriptPath(task)
  const path = String(value ?? '').trim()
  const name = String(task.name || '').trim()
  const defaultName = ATOM_MAP['gfs-script'].name
  if (
    !name ||
    name === defaultName ||
    name === 'GFS 脚本库执行' ||
    name === 'GFS script' ||
    name === previousPath ||
    name === getGfsScriptFileName(previousPath)
  ) {
    task.name = getGfsScriptFileName(path) || defaultName
  }

  if (!task.params) task.params = {}
  task.target = path
  task.params.scriptPath = path
  task.params.location = path
  task.params.scriptType = /\.ya?ml$/i.test(path) ? 'playbook' : 'adhoc'
}

function openGfsFileSelector() {
  gfsSelectorVisible.value = true
}

function handleGfsFileSelected(files) {
  const file = Array.isArray(files) ? files[0] : null
  if (file?.path) updateGfsScriptPath(file.path)
}

const computedRetryWaitSec = computed(() =>
  computeRetryWaitSec(props.task?.flowControl || {})
)

const stageRunIf = computed({
  get() {
    return stageRunsAfterFailure(props.stage) ? 'always' : 'success'
  },
  set(val) {
    if (!props.stage) return
    if (!props.stage.flowControl) props.stage.flowControl = {}
    if (val !== 'always') {
      props.stage.isFinally = false
      props.stage.isFinal = false
    }
    props.stage.flowControl.runCondition = val === 'always' ? 'ALWAYS' : 'AFTER_SUCCESS'
  }
})

const taskRunIf = computed({
  get() {
    const cond = props.task?.flowControl?.runCondition
    if (cond === 'PRE_TASK_FAILED_ONLY' || cond === 'failure') return 'failure'
    if (cond === 'PRE_TASK_FAILED_BUT_CANCEL' || cond === 'PRE_TASK_FAILED_EVEN_CANCEL' || cond === 'always') {
      return 'always'
    }
    return 'success'
  },
  set(val) {
    if (!props.task) return
    if (!props.task.flowControl) props.task.flowControl = {}
    if (val === 'failure') props.task.flowControl.runCondition = 'PRE_TASK_FAILED_ONLY'
    else if (val === 'always') props.task.flowControl.runCondition = 'PRE_TASK_FAILED_BUT_CANCEL'
    else props.task.flowControl.runCondition = 'PRE_TASK_SUCCESS'
  }
})

function updateJobHosts(job, hosts) {
  const clearingHosts = Array.isArray(job.hosts) && job.hosts.length > 0 && hosts.length === 0
  job.hosts = hosts
  if (clearingHosts) {
    job.environment = job.envType === 'agentless' ? '无编译环境' : '未指定主机'
    return
  }
  job.environment = formatJobHostsSummary(job, { localized: false })
}

const jobDevices = computed({
  get() {
    const hosts = Array.isArray(props.job?.hosts) ? props.job.hosts : []
    return hosts
      .filter(h => !(typeof h === 'string' && h.trim().startsWith('${')))
      .map(h => {
        const key = typeof h === 'object' && h ? String(h.key || h.id || h.hostId || h.value || '') : String(h)
        const isTagKey = key.startsWith('#')
        const isTag = isTagKey || (typeof h === 'object' && h?.runType === 'tag')
        const rawValue = isTagKey ? key : getHostDisplayLabel(h, { localized: false }) || key
        const value = isTag && rawValue.startsWith('#') ? rawValue.slice(1) : rawValue
        const assetType = getHostAssetType(h)
        const runType = (typeof h === 'object' && h?.runType) || (isTag ? 'tag' : '')
        return typeof h === 'object' && h
          ? { ...h, key, value, ...(runType ? { runType } : {}), ...(assetType ? { assetType } : {}) }
          : { key, value, ...(runType ? { runType } : {}), ...(assetType ? { assetType } : {}) }
      })
  },
  set(selected) {
    if (!props.job) return
    const nextSelected = Array.isArray(selected) ? selected : []
    registerHostEntries(nextSelected)
    const existingVars = (Array.isArray(props.job.hosts) ? props.job.hosts : []).filter(
      h => typeof h === 'string' && h.trim().startsWith('${')
    )
    updateJobHosts(props.job, [...nextSelected, ...existingVars])
  }
})

const jobHostVarsText = computed({
  get() {
    const hosts = Array.isArray(props.job?.hosts) ? props.job.hosts : []
    return hosts
      .filter(h => typeof h === 'string' && h.trim().startsWith('${'))
      .join(', ')
  },
  set(text) {
    if (!props.job) return
    const varEntries = String(text || '')
      .split(/[,，]/)
      .map(s => s.trim())
      .filter(Boolean)
    const nonVars = (Array.isArray(props.job.hosts) ? props.job.hosts : []).filter(
      h => !(typeof h === 'string' && h.trim().startsWith('${'))
    )
    updateJobHosts(props.job, [...nonVars, ...varEntries])
  }
})

const probeScopeValue = computed({
  get() {
    return isBusinessProbeTask(props.task) ? 'business' : 'single'
  },
  set(scope) {
    if (!props.task) return
    if (!props.task.params) props.task.params = {}
    if (scope === 'business') {
      // 从单目标切到按业务时清掉单目标参数，避免无效字段残留
      delete props.task.params.probeType
      delete props.task.params.target
      delete props.task.params.port
      delete props.task.params.expectStatus
      delete props.task.params.timeout
      delete props.task.params.retries
      delete props.task.params.interval
      delete props.task.patchType
      delete props.task.port
      delete props.task.timeout
      props.task.params.probeScope = 'business'
      props.task.params.business = String(props.task.params.business ?? '').trim()
      props.task.params.restart = normalizeBusinessRestartValue(props.task.params.restart)
      props.task.target = formatBusinessProbeTarget(props.task.params)
    } else {
      delete props.task.params.business
      delete props.task.params.restart
      props.task.params.probeScope = 'single'
      props.task.params.probeType = 'http'
      props.task.params.target = ''
      props.task.params.port = 443
      props.task.params.expectStatus = ''
      props.task.params.timeout = 10
      props.task.params.retries = 2
      props.task.params.interval = 10
      props.task.target = ''
    }
  }
})

const probeBusinessValue = computed({
  get() {
    return String(props.task?.params?.business ?? '')
  },
  set(val) {
    if (!props.task) return
    if (!props.task.params) props.task.params = {}
    const text = String(val ?? '').trim()
    props.task.params.probeScope = 'business'
    props.task.params.business = text
    props.task.target = formatBusinessProbeTarget(props.task.params)
  }
})

const probeBusinessRestartValue = computed({
  get() {
    return normalizeBusinessRestartValue(props.task?.params?.restart)
  },
  set(val) {
    if (!props.task) return
    if (!props.task.params) props.task.params = {}
    props.task.params.probeScope = 'business'
    props.task.params.restart = normalizeBusinessRestartValue(val)
    props.task.target = formatBusinessProbeTarget(props.task.params)
  }
})

const isProbeRestartVar = computed(() => containsPipelineVariableRef(probeBusinessRestartValue.value))

const probeBusinessRestartBool = computed({
  get() {
    return probeBusinessRestartValue.value === true
  },
  set(val) {
    if (val && selectedBusinessCannotRestart.value) return
    probeBusinessRestartValue.value = Boolean(val)
  }
})

const businessList = ref([])
const businessListLoaded = ref(false)
const businessListLoading = ref(false)
const businessPreview = ref(null)
const businessPreviewLoading = ref(false)
const businessPreviewError = ref('')
let businessPreviewRequestId = 0

async function loadBusinessList(force = false) {
  if (businessListLoading.value) return
  if (businessListLoaded.value && !force) return
  businessListLoading.value = true
  try {
    const list = await businessApi.listBusinesses()
    businessList.value = Array.isArray(list) ? list : []
    businessListLoaded.value = true
    emit('business-list-loaded', businessList.value)
  } catch (error) {
    console.error('加载业务列表失败:', error)
  } finally {
    businessListLoading.value = false
  }
}

const selectedBusinessRecord = computed(() => findProbeBusiness(businessList.value, probeBusinessValue.value))
const selectedBusinessCannotRestart = computed(() => businessHasNoRestart(selectedBusinessRecord.value))

function handleProbeBusinessChange() {
  // 仅向更安全方向收敛：切到明确未配置重启方式的业务时自动关闭重启，绝不自动开启重启
  if (selectedBusinessCannotRestart.value && probeBusinessRestartValue.value === true) {
    probeBusinessRestartValue.value = false
  }
}

const selectedBusinessCapabilityHint = computed(() => {
  const biz = selectedBusinessRecord.value
  if (!biz) return ''
  const hasProbe = Boolean(biz.probe && biz.probe.type)
  if (selectedBusinessCannotRestart.value) {
    return t(hasProbe ? 'pipelineEditor.probeBusinessOnlyProbeHint' : 'pipelineEditor.probeBusinessNoProbeNoRestartHint')
  }
  if (!hasProbe && biz.restart?.type) return t('pipelineEditor.probeBusinessOnlyRestartHint')
  return ''
})

const hasBusinessVariableRef = computed(
  () => containsPipelineVariableRef(probeBusinessValue.value) || isProbeRestartVar.value
)

const canPreviewBusiness = computed(
  () =>
    props.visible &&
    props.selectionType === 'task' &&
    props.task?.atomCode === 'service-probe' &&
    probeScopeValue.value === 'business' &&
    Boolean(probeBusinessValue.value.trim()) &&
    !hasBusinessVariableRef.value
)

const businessPreviewTimeoutHint = computed(() => {
  const preview = businessPreview.value
  if (!preview) return ''
  const count = Number(preview.count ?? preview.items?.length ?? 0)
  if (count <= 0) return ''
  const withRestart = Boolean(preview.withRestart)
  const batchSize = Math.max(1, Number(preview.restart?.batchSize ?? 1) || 1)
  // 仅探活（restart=false）按文档从执行机逐台探活，按 count 台累加；重启按 batchSize 滚动分批
  const batches = withRestart ? Math.ceil(count / batchSize) : count
  const probeSec = preview.probe
    ? (() => {
        const timeout = Math.max(1, Number(preview.probe.timeout ?? 10) || 10)
        const retries = Math.max(0, Number(preview.probe.retries ?? 2) || 0)
        const interval = Math.max(1, Number(preview.probe.interval ?? 10) || 10)
        return (retries + 1) * timeout + retries * interval
      })()
    : 0
  const configuredTimeout = Number(props.task?.flowControl?.timeoutMinutes ?? 30)
  if (withRestart && preview.restart?.type !== 'reboot') {
    const restartHint = t('pipelineEditor.probeBusinessRestartDurationUnknown')
    if (!probeSec) return restartHint
    const estimated = Math.ceil((batches * probeSec) / 60)
    const budgetKey = configuredTimeout > 0 && configuredTimeout <= estimated
      ? 'pipelineEditor.probeBusinessProbeBudgetWarning'
      : 'pipelineEditor.probeBusinessProbeBudget'
    return `${t(budgetKey, { estimated, current: configuredTimeout })} ${restartHint}`
  }
  const restartSec = withRestart ? (Number(preview.restart?.rebootTimeout ?? 600) || 600) : 0
  const estimatedMinutes = Math.max(1, Math.ceil((batches * (restartSec + probeSec)) / 60))
  if (configuredTimeout > 0 && configuredTimeout < estimatedMinutes) {
    return t('pipelineEditor.probeBusinessTimeoutWarning', {
      estimated: estimatedMinutes,
      current: configuredTimeout
    })
  }
  if (withRestart) {
    return t('pipelineEditor.probeBusinessTimeoutAdvice', { estimated: estimatedMinutes })
  }
  return ''
})

async function loadBusinessPreview() {
  if (!canPreviewBusiness.value) {
    businessPreviewRequestId += 1
    businessPreview.value = null
    businessPreviewError.value = ''
    businessPreviewLoading.value = false
    return
  }

  const reqId = ++businessPreviewRequestId
  businessPreviewLoading.value = true
  businessPreviewError.value = ''
  try {
    const data = await businessApi.getBusinessTemplate({
      business: probeBusinessValue.value.trim(),
      restart: probeBusinessRestartValue.value === true
    })
    if (reqId !== businessPreviewRequestId) return
    businessPreview.value = data || null
  } catch (error) {
    if (reqId !== businessPreviewRequestId) return
    businessPreview.value = null
    businessPreviewError.value = extractBusinessErrorMessage(
      error,
      t('pipelineEditor.probeBusinessPreviewFailed')
    )
  } finally {
    if (reqId === businessPreviewRequestId) {
      businessPreviewLoading.value = false
    }
  }
}

watch(
  [
    () => props.visible,
    () => props.selectionType,
    () => props.task?.atomCode,
    probeScopeValue
  ],
  ([visible, selectionType, atomCode, scope]) => {
    if (visible && selectionType === 'task' && atomCode === 'service-probe' && scope === 'business') {
      loadBusinessList()
    }
  },
  { immediate: true }
)

watch(
  [canPreviewBusiness, probeBusinessValue, probeBusinessRestartValue],
  () => {
    loadBusinessPreview()
  },
  { immediate: true }
)

const probeTypeValue = computed({
  get() {
    const raw = String(props.task?.params?.probeType || props.task?.patchType || 'http').trim().toLowerCase()
    return ['http', 'tcp', 'host'].includes(raw) ? raw : 'http'
  },
  set(probeType) {
    if (!props.task) return
    if (!props.task.params) props.task.params = {}
    const normalized = ['http', 'tcp', 'host'].includes(probeType) ? probeType : 'http'
    props.task.params.probeType = normalized
    props.task.patchType = normalized
    if (normalized === 'tcp' && !(props.task.params.port ?? props.task.port)) {
      props.task.params.port = 443
      props.task.port = 443
    }
  }
})

const probeTargetValue = computed({
  get() {
    return String(props.task?.params?.target ?? props.task?.target ?? '')
  },
  set(val) {
    if (!props.task) return
    if (!props.task.params) props.task.params = {}
    const text = String(val ?? '')
    props.task.params.target = text
    props.task.target = text
  }
})

const cmdTextareaRef = ref(null)

function appendVariableToken(current, token, separator = '') {
  const base = String(current ?? '')
  if (!base) return token
  if (separator) {
    const trimmed = base.trim()
    return trimmed.endsWith(separator) ? `${trimmed}${token}` : `${trimmed}${separator}${token}`
  }
  return `${base}${token}`
}

function insertCommandVariable(token) {
  const textarea = cmdTextareaRef.value
  const current = String(cmdContentValue.value ?? '')
  if (textarea && typeof textarea.selectionStart === 'number') {
    const start = textarea.selectionStart
    const end = typeof textarea.selectionEnd === 'number' ? textarea.selectionEnd : start
    cmdContentValue.value = `${current.slice(0, start)}${token}${current.slice(end)}`
    const nextPos = start + token.length
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        textarea.focus?.()
        textarea.setSelectionRange?.(nextPos, nextPos)
      })
    }
    return
  }
  cmdContentValue.value = appendVariableToken(current, token)
}

function formatNumericOrVariableValue(raw) {
  return raw === '' || raw === null || raw === undefined ? '' : String(raw)
}

function parseNumericOrVariableInput(val) {
  const text = String(val ?? '').trim()
  if (text === '') return ''
  if (containsPipelineVariableRef(text)) return text
  if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text)
  return text
}

const probePortValue = computed({
  get() {
    return formatNumericOrVariableValue(props.task?.params?.port ?? props.task?.port)
  },
  set(val) {
    if (!props.task) return
    if (!props.task.params) props.task.params = {}
    const parsed = parseNumericOrVariableInput(val)
    const next = parsed === '' ? undefined : parsed
    props.task.params.port = next
    props.task.port = next
  }
})

const probeExpectStatusValue = computed({
  get() {
    return String(props.task?.params?.expectStatus ?? '')
  },
  set(val) {
    if (!props.task) return
    if (!props.task.params) props.task.params = {}
    props.task.params.expectStatus = String(val ?? '')
  }
})

const probeTimeoutValue = computed({
  get() {
    return formatNumericOrVariableValue(props.task?.params?.timeout ?? props.task?.timeout)
  },
  set(val) {
    if (!props.task) return
    if (!props.task.params) props.task.params = {}
    const next = parseNumericOrVariableInput(val)
    props.task.params.timeout = next
    props.task.timeout = next
  }
})

const probeRetriesValue = computed({
  get() {
    return formatNumericOrVariableValue(props.task?.params?.retries)
  },
  set(val) {
    if (!props.task) return
    if (!props.task.params) props.task.params = {}
    props.task.params.retries = parseNumericOrVariableInput(val)
  }
})

const probeIntervalValue = computed({
  get() {
    return formatNumericOrVariableValue(props.task?.params?.interval)
  },
  set(val) {
    if (!props.task) return
    if (!props.task.params) props.task.params = {}
    props.task.params.interval = parseNumericOrVariableInput(val)
  }
})

const probeDeviceSelectorVisible = ref(false)
const expectStatusTipHover = ref(false)
const expectStatusTipPinned = ref(false)

function toggleExpectStatusTip() {
  if (expectStatusTipPinned.value) {
    closeExpectStatusTip()
  } else {
    expectStatusTipPinned.value = true
  }
}

function closeExpectStatusTip() {
  expectStatusTipPinned.value = false
  expectStatusTipHover.value = false
}

watch(
  [() => props.visible, () => props.selectionType, () => props.task, probeTypeValue],
  closeExpectStatusTip
)

const jobDeviceSelectorOptions = {
  selectMode: 'host,tag',
  defaultCiType: 'linux'
}

const probeDeviceSelectorOptions = {
  selectMode: 'host,recently',
  selector: 'single'
}

function openProbeDeviceSelector() {
  probeDeviceSelectorVisible.value = true
}

function handleProbeDeviceSelected(selectedHosts) {
  const first = Array.isArray(selectedHosts) ? selectedHosts[0] : null
  if (!first) return
  const hostTarget = typeof first === 'string'
    ? first.trim()
    : String(first.value || first.IP || first.ip || first.hostname || first.key || '').trim()
  if (hostTarget) {
    probeTargetValue.value = hostTarget
  }
}

const patchWaitTimeoutValue = computed({
  get() {
    return formatNumericOrVariableValue(props.task?.params?.waitTimeoutSec)
  },
  set(val) {
    if (!props.task) return
    if (!props.task.params) props.task.params = {}
    props.task.params.waitTimeoutSec = parseNumericOrVariableInput(val)
  }
})
</script>

<style scoped lang="scss">
.bk-config-inline-panel {
  position: relative;
  z-index: 6;
  width: 440px;
  flex-shrink: 0;
  border: 1px solid var(--el-border-color-light);
  border-left-color: var(--el-border-color);
  border-radius: 8px;
  background: var(--el-bg-color);
  box-shadow:
    -8px 0 24px -6px rgba(15, 23, 42, 0.12),
    -2px 0 6px -1px rgba(15, 23, 42, 0.06);
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;

  > .bk-drawer-shell {
    min-width: 438px;
  }
}

.bk-side-slide-enter-active,
.bk-side-slide-leave-active {
  transition:
    width 0.24s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.2s ease,
    transform 0.24s cubic-bezier(0.22, 1, 0.36, 1),
    margin-left 0.24s cubic-bezier(0.22, 1, 0.36, 1);
}

.bk-side-slide-enter-from,
.bk-side-slide-leave-to {
  width: 0;
  opacity: 0;
  transform: translateX(24px);
  margin-left: -12px;
  border-width: 0;
}

.bk-drawer-shell {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--el-bg-color-page);

  :deep(.el-input-number) {
    width: 180px;
    height: 30px !important;
    line-height: 28px !important;

    .el-input__wrapper {
      padding-left: 36px !important;
      padding-right: 36px !important;
    }

    .el-input__inner {
      text-align: center !important;
      height: 28px !important;
      line-height: 28px !important;
    }

    .el-input-number__decrease,
    .el-input-number__increase {
      width: 30px;
      height: 28px !important;
      line-height: 28px !important;
      top: 1px;
    }
  }

  :deep(.el-checkbox) {
    height: auto;
    align-items: flex-start;
    white-space: normal;
    line-height: 1.45;
  }

  :deep(.el-checkbox__input) {
    margin-top: 2px;
  }

  :deep(.el-checkbox__label) {
    white-space: normal;
    word-break: break-word;
    line-height: 1.45;
  }
}

.bk-drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: var(--el-bg-color);
  flex-shrink: 0;
}

.bk-drawer-title-bar {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.bk-drawer-title-main {
  display: flex;
  align-items: center;
  gap: 8px;

  strong {
    font-size: 14px;
    color: var(--el-text-color-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.bk-drawer-kind {
  padding: 2px 7px;
  border-radius: 4px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-size: 11px;
  font-weight: 600;
  flex-shrink: 0;
}

.bk-inline-title-input {
  max-width: 220px;
}

.bk-drawer-path {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  white-space: normal;
  word-break: break-word;
}

.bk-collapse-head__actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.bk-var-edit-card {
  padding: 8px 10px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-fill-color-lighter);
  margin-bottom: 8px;

  &:last-child {
    margin-bottom: 0;
  }
}

.bk-var-edit-meta {
  display: flex;
  align-items: center;
  gap: 10px;

  .el-input {
    flex: 1;
  }
}

.bk-drawer-header__actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.bk-var-btn {
  padding: 4px 8px;
}

.bk-var-popover__title {
  font-size: 12px;
  color: var(--el-text-color-regular);
  margin-bottom: 8px;
}

.bk-var-list {
  max-height: 280px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.bk-var-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-fill-color-lighter);
  cursor: pointer;
  text-align: left;

  code {
    font-size: 11px;
    color: var(--el-color-primary);
  }

  span {
    font-size: 11px;
    color: var(--el-text-color-regular);
  }

  &:hover {
    border-color: var(--el-color-primary-light-5);
    background: var(--el-color-primary-light-9);
  }
}

.bk-drawer-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.bk-collapse-section {
  flex-shrink: 0;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-bg-color);
  overflow: hidden;
}

.bk-bundle-cmds {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  margin-bottom: 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-fill-color-lighter);
}

.bk-bundle-cmd-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 12px;

  & + .bk-bundle-cmd-row {
    padding-top: 8px;
    border-top: 1px dashed var(--el-border-color-lighter);
  }

  code {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    white-space: nowrap;
    padding: 2px 8px;
    border-radius: 4px;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color-lighter);
    font-family: Consolas, 'Courier New', monospace;
    font-size: 12px;
    line-height: 1.45;
    color: var(--el-text-color-primary);
  }

  &.is-muted {
    opacity: 0.55;

    code {
      text-decoration: line-through;
    }
  }
}

.bk-bundle-cmd-index {
  width: 18px;
  height: 18px;
  margin-top: 2px;
  border-radius: 50%;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-size: 11px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.bk-bundle-cmd-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.bk-bundle-cmd-note {
  font-size: 12px;
  line-height: 1.45;
  color: var(--el-text-color-secondary);
}

.bk-collapse-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  background: var(--el-fill-color-lighter);
  border-bottom: 1px solid var(--el-border-color-lighter);
  color: var(--el-text-color-primary);
  font-size: 13px;
  font-weight: 600;

  > span {
    display: inline-flex;
    align-items: center;
    gap: 8px;

    &::before {
      content: '';
      width: 3px;
      height: 14px;
      border-radius: 2px;
      background: var(--el-color-primary);
      flex-shrink: 0;
    }
  }

  .bk-head-check {
    color: var(--el-text-color-primary);
    :deep(.el-checkbox__label) {
      color: var(--el-text-color-primary);
      font-size: 12px;
      font-weight: 400;
    }
  }
}

.bk-collapse-body {
  padding: 14px;
}

.bk-trigger-mini-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;

  & + & {
    margin-top: 6px;
  }
}

.bk-trigger-mini-card__info {
  display: flex;
  flex-direction: column;
  gap: 2px;

  strong {
    font-size: 12px;
    color: var(--el-text-color-primary);
  }

  small {
    font-size: 11px;
    color: var(--el-text-color-secondary);
  }
}

.bk-var-mini-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  border-bottom: 1px dashed var(--el-border-color-lighter);
  font-size: 12px;

  code {
    color: var(--el-color-primary);
  }

  span {
    flex: 1;
    color: var(--el-text-color-regular);
  }
}

.bk-empty-hint {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.bk-sub-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.bk-review-steps {
  margin-bottom: 12px;
}

.bk-review-step-card {
  padding: 10px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 6px;
  background: var(--el-fill-color-lighter);
  margin-bottom: 8px;
}

.bk-review-step-card__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-regular);
}

.bk-kv-row {
  display: grid;
  grid-template-columns: 1fr 1fr auto;
  gap: 6px;
  align-items: center;
  margin-bottom: 6px;
}

.bk-field-help {
  display: block;
  margin-top: 4px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.bk-atom-selected-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px;
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: 6px;
  background: var(--el-color-primary-light-9);
}

.bk-atom-badge {
  width: 30px;
  height: 30px;
  border-radius: 6px;
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.bk-atom-selected-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;

  strong {
    font-size: 13px;
    color: var(--el-text-color-primary);
  }

  small {
    font-size: 11px;
    color: var(--el-text-color-regular);
    line-height: 1.4;
  }
}

.bk-two-col {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;

  :deep(.el-input-number) {
    width: 100%;
  }
}

.bk-label-with-tip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.bk-label-tip-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  // The global form label style disables pointer events on descendants.
  pointer-events: auto;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--el-text-color-secondary);
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
  transition: color 0.15s ease;

  &:hover,
  &:focus-visible {
    color: var(--el-color-primary);
  }
}

.bk-check-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;

  :deep(.el-checkbox) {
    margin-right: 0;
    height: auto;
  }
}

.bk-drawer-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 14px;
  border-top: 1px solid var(--el-border-color-lighter);
  background: var(--el-bg-color);
  flex-shrink: 0;
}

.bk-drawer-footer__left,
.bk-drawer-footer__right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.bk-fixed-order-tip,
.bk-live-sync-hint {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  white-space: nowrap;
}

.bk-upload-box {
  width: 100%;
}

.bk-upload-native {
  display: none;
}

.bk-upload-file-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: 6px;
  background: var(--el-color-primary-light-9);
  font-size: 12px;

  i {
    color: var(--el-color-primary);
  }

  small {
    color: var(--el-text-color-secondary);
    flex-shrink: 0;
  }
}

.bk-upload-file-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
  color: var(--el-text-color-primary);
}

.bk-retry-preview-pill {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 6px;
  background: var(--el-fill-color-lighter);
  border: 1px solid var(--el-border-color-lighter);
  font-size: 12px;
  color: var(--el-text-color-regular);

  i {
    color: var(--el-color-primary);
  }
}

.bk-io-input-row {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
}

.bk-tool-select-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.bk-tool-create-btn {
  flex-shrink: 0;
}

.bk-cmd-editor {
  display: flex;
  width: 100%;
  min-height: 168px;
  max-height: 320px;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  overflow: hidden;
  background: var(--el-bg-color);

  &:focus-within {
    border-color: var(--el-color-primary);
  }
}

.bk-cmd-editor__lines {
  display: flex;
  flex-direction: column;
  min-width: 34px;
  padding: 8px 6px;
  background: var(--el-fill-color-lighter);
  border-right: 1px solid var(--el-border-color-lighter);
  color: var(--el-text-color-placeholder);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 20px;
  text-align: right;
  user-select: none;
  overflow: hidden;
}

.bk-cmd-editor__textarea {
  flex: 1;
  min-width: 0;
  min-height: 168px;
  padding: 8px 10px;
  border: none;
  outline: none;
  resize: vertical;
  background: transparent;
  color: var(--el-text-color-primary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 20px;
}

.bk-field-hint,
.bk-script-variable-hint,
.bk-cmd-editor__hint {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  line-height: 1.5;

  code {
    padding: 1px 4px;
    border-radius: 3px;
    background: var(--el-fill-color-light);
    font-size: 11px;
  }
}

.bk-field-hint {
  width: 100%;
  margin: 4px 0 0;
}

.bk-script-variable-hint {
  margin: 0 0 12px;
}

.bk-cmd-editor__hint {
  margin-top: 4px;
}

.bk-jao-no-params {
  padding: 6px 10px;
  border-radius: 6px;
  background: var(--el-fill-color-lighter);
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.bk-label-row {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;

  > span:first-child {
    min-width: 0;
  }
}

:deep(.el-form--label-top .el-form-item__label) {
  display: flex;
  align-items: center;
  width: 100%;
  min-height: 24px;
  margin-bottom: 6px;
  line-height: 22px !important;
}

:deep(.el-form--label-top .el-form-item.is-required:not(.is-no-asterisk).asterisk-right > .el-form-item__label:has(.bk-label-row)::after),
:deep(.el-form--label-top .el-form-item.is-required:not(.is-no-asterisk).asterisk-right > .el-form-item__label-wrap > .el-form-item__label:has(.bk-label-row)::after) {
  content: none;
  display: none;
}

:deep(.el-form--label-top .el-form-item.is-required:not(.is-no-asterisk).asterisk-right > .el-form-item__label .bk-label-row > span:first-child::after),
:deep(.el-form--label-top .el-form-item.is-required:not(.is-no-asterisk).asterisk-right > .el-form-item__label-wrap > .el-form-item__label .bk-label-row > span:first-child::after) {
  content: '*';
  color: var(--el-color-danger);
  margin-left: 4px;
}

.bk-required-alert {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-bottom: 10px;
  padding: 7px 10px;
  border-radius: 6px;
  border: 1px solid var(--el-color-danger-light-5);
  background: var(--el-color-danger-light-9);
  color: var(--el-color-danger);
  font-size: 12px;
  line-height: 1.45;

  i {
    margin-top: 2px;
    flex-shrink: 0;
  }
}

.bk-biz-select-row,
.bk-biz-restart-var-row,
.bk-biz-restart-switch-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.bk-biz-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.bk-biz-option-meta {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.bk-biz-preview-box {
  margin-top: 8px;
  padding: 12px;
  border-radius: 6px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
}

.bk-biz-preview-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.bk-biz-preview-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.bk-biz-preview-empty,
.bk-biz-preview-loading {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  padding: 6px 0;
}

.bk-biz-preview-meta {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  margin-bottom: 8px;
}

.bk-biz-preview-meta-row {
  display: flex;
  gap: 8px;
  line-height: 1.5;
}

.bk-biz-preview-meta-label {
  flex: none;
  color: var(--el-text-color-secondary);
  min-width: 64px;
}

.bk-biz-preview-meta-value {
  color: var(--el-text-color-primary);
  word-break: break-all;
}

.bk-biz-preview-timeout-hint {
  margin: 4px 0 8px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-color-warning-dark-2, #b88230);
}

.bk-biz-preview-section {
  margin-top: 8px;
}

.bk-biz-preview-subtitle {
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-regular);
  margin-bottom: 6px;

  &--skipped {
    color: var(--el-text-color-secondary);
  }
}

.bk-biz-preview-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 220px;
  overflow-y: auto;
}

.bk-biz-preview-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 8px;
  border-radius: 4px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-extra-light);
  font-size: 12px;

  &--skipped {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-secondary);
    opacity: 0.85;
  }
}

.bk-biz-preview-item-main {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.bk-biz-preview-seq {
  color: var(--el-text-color-secondary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

.bk-biz-preview-ip {
  font-weight: 500;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

.bk-biz-preview-name {
  color: var(--el-text-color-secondary);
}

.bk-biz-preview-item-target {
  font-size: 11px;
  color: var(--el-text-color-secondary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  word-break: break-all;
}

.bk-biz-preview-skip-reason {
  font-size: 11px;
  color: var(--el-text-color-placeholder);
}
</style>
