<template>
  <div class="ops-page-layout pipeline-page">
    <!-- ==================== 1. 流水线列表主视图 ==================== -->
    <template v-if="!pipeline">
      <div class="pipeline-shell">
        <!-- 左侧分组导航栏（对齐 JobSchedulePage 扁平侧栏风格） -->
        <aside class="pipeline-side-panel" :aria-label="t('pipelinePage.groupNav')">
          <div class="pipeline-side-header">
            <h3 class="pipeline-side-title">{{ t('pipelinePage.groups') }}</h3>
            <span v-if="remoteStats?.total != null" class="pipeline-side-count">{{ t('pipelinePage.totalCount', { count: remoteStats.total }) }}</span>
          </div>

          <div class="pipeline-side-scroll">
            <button
              type="button"
              class="pipeline-group-item"
              :class="{ active: activeGroup === 'all' }"
              @click="selectGroup('all')"
            >
              <i class="fas fa-th-large" aria-hidden="true" />
              <span>{{ t('pipelinePage.allPipelines') }}</span>
              <em>{{ remoteStats?.total ?? '—' }}</em>
            </button>

            <button
              type="button"
              class="pipeline-group-item"
              :class="{ active: activeGroup === 'starred' }"
              @click="selectGroup('starred')"
            >
              <i class="fas fa-star" aria-hidden="true" />
              <span>{{ t('pipelinePage.favorites') }}</span>
              <em>{{ remoteStats?.favorite ?? '—' }}</em>
            </button>

            <div class="pipeline-side-section">
              <header class="pipeline-side-section__head">
                <span>{{ t('pipelinePage.businessGroups') }}</span>
                <el-button
                  text
                  type="primary"
                  size="small"
                  class="pipeline-side-add-btn"
                  :title="t('pipelinePage.createGroup')"
                  @click="openGroupDialog()"
                >
                  <i class="fas fa-plus" aria-hidden="true" />
                </el-button>
              </header>
              <div
                v-for="group in remoteStats?.groups"
                :key="group.id || group.name"
                class="pipeline-group-row"
              >
                <button
                  type="button"
                  class="pipeline-group-item"
                  :class="{ active: activeGroup === `group:${group.name}` }"
                  @click="selectGroup(`group:${group.name}`)"
                >
                  <i class="fas fa-folder-open" aria-hidden="true" />
                  <span :title="group.name">{{ group.name }}</span>
                  <em>{{ group.count }}</em>
                </button>
                <el-dropdown
                  v-if="group.id"
                  trigger="click"
                  @command="cmd => handleGroupCommand(cmd, group)"
                >
                  <button
                    type="button"
                    class="pipeline-group-more-btn"
                    :title="t('pipelinePage.groupActions')"
                    @click.stop
                  >
                    <i class="fas fa-ellipsis-v" aria-hidden="true" />
                  </button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item command="edit">{{ t('pipelinePage.editGroupOrder') }}</el-dropdown-item>
                      <el-dropdown-item command="delete" divided>{{ t('pipelinePage.deleteGroup') }}</el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </div>
              <span v-if="remoteStats" class="pipeline-side-empty">
                {{ t('pipelinePage.ungroupedCount', { count: remoteStats.ungrouped ?? '—' }) }}
              </span>
            </div>
          </div>

          <div class="pipeline-side-footer">
            <button
              type="button"
              class="pipeline-group-item"
              :class="{ active: activeGroup === 'recycle' }"
              @click="selectGroup('recycle')"
            >
              <i class="fas fa-trash-alt" aria-hidden="true" />
              <span>{{ t('pipelinePage.trash') }}</span>
              <em>{{ remoteStats?.trash ?? '—' }}</em>
            </button>
          </div>
        </aside>

        <!-- 右侧主列表区（对齐系统标准筛选栏 + 操作栏 + 表格 + 分页） -->
        <main class="pipeline-main-panel">
          <el-alert
            v-if="listError"
            type="error"
            :closable="false"
            show-icon
            :title="listError"
          >
            <el-button link type="primary" @click="refreshPipelineList">{{ t('pipelinePage.reload') }}</el-button>
          </el-alert>

          <div class="ops-filter-bar pipeline-filter-bar">
            <el-form inline size="small" @submit.prevent>
              <el-form-item :label="t('pipelinePage.currentGroup')">
                <span class="pipeline-current-group">
                  {{ groupTitle }}
                  <el-tag v-if="currentGroup" size="small" effect="plain" type="info">
                    {{ currentGroup.kind === 'static' ? t('pipelinePage.staticGroup') : t('pipelinePage.dynamicGroup') }}
                  </el-tag>
                </span>
              </el-form-item>
              <el-form-item v-if="remoteMeta.tags.length" :label="t('pipelinePage.tags')">
                <el-select v-model="listTag" clearable style="width: 120px" :placeholder="t('pipelinePage.allTags')">
                  <el-option v-for="t in remoteMeta.tags" :key="t" :label="t" :value="t" />
                </el-select>
              </el-form-item>
              <el-form-item :label="t('pipelinePage.status')">
                <el-select
                  v-model="listStatuses"
                  multiple
                  collapse-tags
                  clearable
                  style="width: 185px"
                  :placeholder="t('pipelinePage.allStatuses')"
                >
                  <el-option :label="t('pipelinePage.running')" value="RUNNING" />
                  <el-option :label="t('pipelinePage.pendingReview')" value="REVIEWING" />
                  <el-option :label="t('pipelinePage.succeeded')" value="SUCCEEDED" />
                  <el-option :label="t('pipelinePage.failed')" value="FAILED" />
                  <el-option :label="t('pipelinePage.canceled')" value="CANCELED" />
                  <el-option :label="t('pipelinePage.neverRun')" value="NONE" />
                </el-select>
              </el-form-item>
              <el-form-item :label="t('pipelinePage.keyword')">
                <el-input
                  v-model.trim="search"
                  clearable
                  style="width: 220px"
                  :placeholder="t('pipelinePage.searchPipelines')"
                  @keyup.enter="searchPipelines"
                  @clear="searchPipelines"
                >
                  <template #prefix><i class="fas fa-search" aria-hidden="true" /></template>
                </el-input>
              </el-form-item>
              <el-form-item>
                <el-button type="primary" size="small" :loading="remote.loadingList.value" @click="searchPipelines">
                  {{ t('pipelinePage.search') }}
                </el-button>
                <el-button size="small" @click="resetFilters">{{ t('pipelinePage.reset') }}</el-button>
              </el-form-item>
            </el-form>
          </div>

          <div class="ops-action-bar">
            <el-button v-if="activeGroup !== 'recycle'" type="primary" size="small" @click="openCreateDialog">
              <i class="fas fa-plus me-1" aria-hidden="true" />
              {{ t('pipelinePage.createPipeline') }}
            </el-button>
            <el-button v-if="activeGroup !== 'recycle'" size="small" @click="triggerJsonImport">
              {{ t('pipelinePage.importJson') }}
            </el-button>
            <el-button
              v-if="activeGroup !== 'recycle'"
              size="small"
              :type="todoReviews.length ? 'warning' : 'default'"
              :plain="todoReviews.length > 0"
              @click="openTodoReviews"
            >
              <i class="fas fa-user-check me-1" aria-hidden="true" />
              {{ t('pipelinePage.reviewInboxCount', { count: todoReviews.length }) }}
            </el-button>
            <el-button size="small" @click="globalLogsDrawerVisible = true">
              <i class="fas fa-history me-1" aria-hidden="true" />
              {{ t('pipelinePage.auditLogs') }}
            </el-button>
            <input
              ref="importInputRef"
              type="file"
              accept=".json,application/json"
              style="display: none"
              @change="handleImportJson"
            />
            <el-button
              v-if="activeGroup !== 'recycle' && selectedPipelineIds.length"
              size="small"
              type="primary"
              plain
              @click="openBatchMoveGroupDialog"
            >
              {{ t('pipelinePage.moveGroupCount', { count: selectedPipelineIds.length }) }}
            </el-button>
            <el-button
              v-if="activeGroup !== 'recycle' && selectedPipelineIds.length"
              size="small"
              type="danger"
              plain
              @click="batchSoftDelete"
            >
              {{ t('pipelinePage.moveTrashCount', { count: selectedPipelineIds.length }) }}
            </el-button>

            <span style="flex: 1" />

            <el-button-group size="small">
              <el-button
                :type="viewMode === 'table' ? 'primary' : 'default'"
                :title="t('pipelinePage.listView')"
                @click="viewMode = 'table'"
              >
                <i class="fas fa-list" aria-hidden="true" />
              </el-button>
              <el-button
                :type="viewMode === 'card' ? 'primary' : 'default'"
                :title="t('pipelinePage.cardView')"
                @click="viewMode = 'card'"
              >
                <i class="fas fa-th-large" aria-hidden="true" />
              </el-button>
            </el-button-group>

            <el-button
              class="toolbar-icon-btn"
              circle
              size="small"
              :loading="remote.loadingList.value"
              :title="t('pipelinePage.refreshPipelines')"
              @click="refreshPipelineList"
            >
              <i v-show="!remote.loadingList.value" class="fas fa-sync-alt" aria-hidden="true" />
            </el-button>
          </div>

          <!-- 回收站模式 -->
          <div v-if="activeGroup === 'recycle'" class="ops-table-wrapper">
            <el-table
              v-loading="remote.loadingList.value"
              :data="pipelineRows"
              size="small"
              max-height="calc(100vh - 280px)"
              :empty-text="t('pipelinePage.trashEmpty')"
            >
              <el-table-column :label="t('pipelinePage.pipelineName')" min-width="220">
                <template #default="{ row }">{{ row.item.name }}</template>
              </el-table-column>
              <el-table-column :label="t('pipelinePage.owner')" width="120">
                <template #default="{ row }">{{ row.item.owner || '—' }}</template>
              </el-table-column>
              <el-table-column :label="t('pipelinePage.deletedAt')" width="160">
                <template #default="{ row }">{{ formatTime(row.item.deletedAt) }}</template>
              </el-table-column>
              <el-table-column :label="t('pipelinePage.actions')" width="160" fixed="right">
                <template #default="{ row }">
                  <div class="pipeline-row-actions">
                    <el-button text type="primary" size="small" @click="restorePipeline(row.item)">{{ t('pipelinePage.restore') }}</el-button>
                    <el-button text type="danger" size="small" @click="permanentDeletePipeline(row.item)">{{ t('pipelinePage.deleteForever') }}</el-button>
                  </div>
                </template>
              </el-table-column>
            </el-table>
          </div>

          <!-- 列表视图 -->
          <div v-else-if="viewMode === 'table'" class="ops-table-wrapper">
            <el-table
              v-loading="remote.loadingList.value"
              :data="pipelineRows"
              row-key="id"
              size="small"
              max-height="calc(100vh - 280px)"
              :empty-text="t('pipelinePage.noMatchingPipelines')"
              @selection-change="onSelectionChange"
            >
              <el-table-column type="selection" width="44" />
              <el-table-column :label="t('pipelinePage.pipelineName')" min-width="180">
                <template #default="{ row }">
                  <div class="pipeline-name-cell">
                    <div class="pipeline-name-top">
                      <button
                        type="button"
                        class="pipeline-star-btn"
                        :class="{ 'is-starred': row.item.starred }"
                        :title="t('pipelinePage.toggleStar')"
                        @click.stop="handleToggleFavorite(row.item)"
                      >
                        <i :class="[row.item.starred ? 'fas' : 'far', 'fa-star']" aria-hidden="true" />
                      </button>
                      <el-button
                        text
                        type="primary"
                        size="small"
                        class="pipeline-name-link"
                        :title="row.item.name"
                        @click="navigate(row.id)"
                      >
                        {{ row.item.name }}
                      </el-button>
                    </div>
                    <div class="pipeline-name-tags">
                      <el-tag
                        size="small"
                        effect="plain"
                        :type="PIPELINE_SCENES[row.item.scene]?.tagType || 'info'"
                      >
                        {{ row.item.flowId ? t('pipelinePage.jaoWorkflow') : (PIPELINE_SCENES[row.item.scene]?.label || t('pipelinePage.generalOperations')) }}
                      </el-tag>
                      <el-tag
                        v-for="tag in (row.item.tags || []).slice(0, 2)"
                        :key="tag"
                        size="small"
                        type="info"
                        effect="plain"
                      >
                        {{ tag }}
                      </el-tag>
                    </div>
                  </div>
                </template>
              </el-table-column>

              <el-table-column :label="t('pipelinePage.status')" width="96">
                <template #default="{ row }">
                  <el-tag
                    :type="row.item.enabled === false ? 'info' : 'success'"
                    size="small"
                    effect="plain"
                  >
                    {{ row.item.enabled === false ? t('pipelinePage.disabled') : t('pipelinePage.enabled') }}
                  </el-tag>
                </template>
              </el-table-column>

              <el-table-column :label="t('pipelinePage.lastRun')" min-width="165">
                <template #default="{ row }">
                  <template v-if="row.latest">
                    <div class="pipeline-latest-build">
                      <span class="pipeline-status-dot" :style="{ background: statusMeta(row.latest.status).color }" />
                      <el-button text type="primary" size="small" @click="navigate(row.id, 'history', row.latest.id)">
                        #{{ row.latest.number }}
                      </el-button>
                      <span>{{ TRIGGERS[row.latest.trigger]?.label || row.latest.trigger }}</span>
                    </div>
                    <small class="pipeline-sub-muted">{{ row.latest.triggerUser || 'admin' }} · {{ statusMeta(row.latest.status).label }}</small>
                  </template>
                  <span v-else class="pipeline-sub-muted">{{ t('pipelinePage.notRun') }}</span>
                </template>
              </el-table-column>

              <el-table-column :label="t('pipelinePage.buildStatus')" width="120">
                <template #default="{ row }">
                  <el-tag v-if="row.latest" :type="statusTagType(row.latest.status)" size="small" effect="plain">
                    {{ statusMeta(row.latest.status).label }}
                  </el-tag>
                  <span v-else class="pipeline-sub-muted">{{ t('pipelinePage.notRun') }}</span>
                </template>
              </el-table-column>

              <el-table-column :label="t('pipelinePage.runTime')" min-width="130">
                <template #default="{ row }">
                  <template v-if="row.latest">
                    <div>{{ formatTime(row.latest.createdAt) }}</div>
                    <small class="pipeline-sub-muted">
                      {{ t('pipelinePage.durationValue', { duration: formatRunElapsed(row.latest) }) }}
                    </small>
                  </template>
                  <span v-else class="pipeline-sub-muted">—</span>
                </template>
              </el-table-column>

              <el-table-column :label="t('pipelinePage.lastModified')" min-width="120">
                <template #default="{ row }">
                  <div>{{ row.item.owner || 'admin' }}</div>
                  <small class="pipeline-sub-muted">{{ formatTime(row.item.updatedAt) }}</small>
                </template>
              </el-table-column>

              <el-table-column :label="t('pipelinePage.actions')" width="140" fixed="right">
                <template #default="{ row }">
                  <div class="pipeline-row-actions">
                    <el-button
                      text
                      type="primary"
                      size="small"
                      :disabled="row.item.enabled === false"
                      @click="openRunPreview(row.item, 'manual')"
                    >
                      {{ t('pipelinePage.run') }}
                    </el-button>
                    <el-button text type="primary" size="small" @click="navigate(row.id, 'editor')">
                      {{ t('pipelinePage.edit') }}
                    </el-button>
                    <el-dropdown trigger="click" @command="cmd => handleRowCommand(cmd, row.item)">
                      <el-button text type="primary" size="small">
                        {{ t('pipelinePage.more') }}
                        <i class="fas fa-chevron-down" style="margin-left: 3px; font-size: 10px" aria-hidden="true" />
                      </el-button>
                      <template #dropdown>
                        <el-dropdown-menu>
                          <el-dropdown-item command="editMeta">{{ t('pipelinePage.editMetadata') }}</el-dropdown-item>
                          <el-dropdown-item v-if="row.item.isRemote" command="toggleEnabled">
                            {{ row.item.enabled === false ? t('pipelinePage.enablePipeline') : t('pipelinePage.disablePipeline') }}
                          </el-dropdown-item>
                          <el-dropdown-item command="copy">{{ t('pipelinePage.copyAs') }}</el-dropdown-item>
                          <el-dropdown-item command="export">{{ t('pipelinePage.exportJson') }}</el-dropdown-item>
                          <el-dropdown-item v-if="!row.item.flowId" command="delete" divided>{{ t('pipelinePage.moveToTrash') }}</el-dropdown-item>
                        </el-dropdown-menu>
                      </template>
                    </el-dropdown>
                  </div>
                </template>
              </el-table-column>
            </el-table>
          </div>

          <!-- 卡片视图 -->
          <div v-else v-loading="remote.loadingList.value" class="pipeline-card-grid">
            <article v-for="row in pipelineRows" :key="row.id" class="pipeline-card">
              <header class="pipeline-card__head">
                <div class="pipeline-name-top">
                  <button
                    type="button"
                    class="pipeline-star-btn"
                    :class="{ 'is-starred': row.item.starred }"
                    @click="handleToggleFavorite(row.item)"
                  >
                    <i :class="[row.item.starred ? 'fas' : 'far', 'fa-star']" aria-hidden="true" />
                  </button>
                  <el-button text type="primary" class="pipeline-card__name" @click="navigate(row.id)">
                    {{ row.item.name }}
                  </el-button>
                </div>
                <div style="display: flex; align-items: center; gap: 6px; flex-shrink: 0">
                  <el-tag
                    size="small"
                    effect="plain"
                    :type="row.item.enabled === false ? 'info' : 'success'"
                  >
                    {{ row.item.enabled === false ? t('pipelinePage.disabled') : t('pipelinePage.enabled') }}
                  </el-tag>
                  <el-tag
                    size="small"
                    effect="plain"
                    :type="PIPELINE_SCENES[row.item.scene]?.tagType || 'info'"
                  >
                    {{ PIPELINE_SCENES[row.item.scene]?.label || t('pipelinePage.generalOperations') }}
                  </el-tag>
                </div>
              </header>
              <p class="pipeline-card__desc">{{ row.item.description || t('pipelinePage.noDescription') }}</p>
              <div class="pipeline-card__progress">
                <PipelineStageProgress v-if="row.latest" :run="row.latest" />
                <span v-else class="pipeline-sub-muted">{{ t('pipelinePage.buildNotRun') }}</span>
              </div>
              <footer class="pipeline-card__foot">
                <span class="pipeline-sub-muted">{{ row.item.owner || 'admin' }} · v{{ row.item.remoteVersion }}</span>
                <div class="pipeline-row-actions">
                  <el-button size="small" @click="navigate(row.id, 'editor')">{{ t('pipelinePage.edit') }}</el-button>
                  <el-button
                    type="primary"
                    size="small"
                    :disabled="row.item.enabled === false"
                    @click="openRunPreview(row.item, 'manual')"
                  >
                    {{ t('pipelinePage.run') }}
                  </el-button>
                </div>
              </footer>
            </article>
            <el-empty v-if="!pipelineRows.length" :description="t('pipelinePage.noMatchingPipelines')" :image-size="68" />
          </div>

          <!-- 标准分页栏 -->
          <div class="ops-pagination-wrapper">
            <el-pagination
              v-model:current-page="pagination.page"
              v-model:page-size="pagination.pageSize"
              :page-sizes="[10, 20, 50]"
              :total="remote.remotePipelineTotal.value"
              layout="total, sizes, prev, pager, next, jumper"
              size="small"
              background
            />
          </div>
        </main>
      </div>
    </template>

    <!-- ==================== 2. 流水线详情 / 编排 / 构建详情视图 ==================== -->
    <template v-else>
      <header class="pipeline-detail-topbar">
        <div class="pipeline-detail-breadcrumb">
          <el-button text type="primary" size="small" @click="navigate()">
            <i class="fas fa-arrow-left me-1" aria-hidden="true" />
            {{ groupTitle }}
          </el-button>
          <span class="pipeline-sep">/</span>
          <el-select
            :model-value="pipeline.id"
            size="small"
            filterable
            :loading="loadingPipelineOptions"
            style="width: 240px"
            @visible-change="loadPipelineOptions"
            @change="navigate($event, activeTab)"
          >
            <el-option v-for="p in pipelineOptions" :key="p.id" :label="p.name" :value="p.id" />
          </el-select>
          <template v-if="run">
            <span class="pipeline-sep">/</span>
            <span class="pipeline-crumb-current">{{ t('pipelinePage.buildDetails', { number: run.number }) }}</span>
          </template>
        </div>

        <div class="pipeline-detail-ops">
          <el-button v-if="run" size="small" @click="navigate(pipeline.id, runReturnTab)">
            <i class="fas fa-arrow-left me-1" aria-hidden="true" />
            {{ t(runReturnTab === 'logs' ? 'pipelinePage.backToAuditLogs' : 'pipelinePage.backToBuildHistory') }}
          </el-button>
          <el-button v-if="run" type="primary" size="small" @click="navigate(pipeline.id, 'editor')">{{ t('pipelinePage.editPipeline') }}</el-button>
          <el-button
            v-if="!run"
            type="primary"
            size="small"
            :disabled="!manualEnabled(pipeline)"
            @click="openRunPreview(pipeline, 'manual')"
          >
            <i class="fas fa-play me-1" aria-hidden="true" />
            {{ t('pipelinePage.run') }}
          </el-button>
        </div>
      </header>

      <!-- 构建详情页 -->
      <PipelineRunDetail
        v-if="run"
        :key="run.id"
        v-model:fullscreen="workspaceFullscreen"
        :run="run"
        :now="now"
        :current-user="currentLogin"
        @approve="handleApproveRun(run, $event)"
        @cancel="handleCancelRun(run)"
        @restart="handleRestartRun(run, $event)"
        @retry-task="retryFailedTask(run, $event, Date.now(), currentLogin)"
        @back-editor="navigate(pipeline.id, 'editor')"
      />

      <!-- 流水线子页面（执行历史 / 编排流水线） -->
      <template v-else>
        <el-tabs :model-value="activeTab" class="pipeline-main-tabs" @tab-change="navigate(pipeline.id, $event)">
          <el-tab-pane :label="t('pipelinePage.runHistory')" name="history" />
          <el-tab-pane :label="t('pipelinePage.editPipelineWorkflow')" name="editor" />
          <el-tab-pane :label="t('pipelinePage.auditLogs')" name="logs" />
        </el-tabs>

        <section v-if="activeTab === 'history'" class="pipeline-history-section">
          <template v-if="pipeline.flowId">
            <div class="pipeline-sub-bar">
              <h3>{{ t('pipelinePage.jaoRunHistory') }}</h3>
              <el-button size="small" :loading="flowLoading" @click="refreshSelectedFlow">{{ t('pipelinePage.refresh') }}</el-button>
            </div>
            <el-table
              v-loading="flowLoading"
              :data="flowHistory || []"
              size="small"
              :empty-text="t('pipelinePage.noWorkflowRuns')"
            >
              <el-table-column prop="name" :label="t('pipelinePage.instanceName')" min-width="200" />
              <el-table-column :label="t('pipelinePage.status')" width="110">
                <template #default="{ row }">
                  <el-tag :type="statusTagType(row.status)" size="small" effect="plain">
                    {{ statusMeta(row.status).label }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column prop="createdBy" :label="t('pipelinePage.runBy')" width="120" />
              <el-table-column :label="t('pipelinePage.startTime')" width="160">
                <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
              </el-table-column>
              <el-table-column :label="t('pipelinePage.actions')" width="100">
                <template #default="{ row }">
                  <el-button text type="primary" size="small" @click="viewSystemInstance(row.id)">{{ t('pipelinePage.viewDetails') }}</el-button>
                </template>
              </el-table-column>
            </el-table>
          </template>

          <div class="pipeline-sub-bar">
            <h3>{{ t('pipelinePage.buildHistoryCount', { count: historyTotal }) }}</h3>
            <div class="pipeline-history-filters">
              <el-select
                v-model="historyStatus"
                size="small"
                style="width: 130px"
                :placeholder="t('pipelinePage.allStatuses')"
                @change="onHistoryStatusChange"
              >
                <el-option :label="t('pipelinePage.allStatuses')" value="" />
                <el-option v-for="st in runStatuses" :key="st" :label="statusMeta(st).label" :value="st" />
              </el-select>
            </div>
          </div>

          <el-table :data="filteredRuns" row-key="id" size="small" :empty-text="t('pipelinePage.noBuilds')">
            <el-table-column :label="t('pipelinePage.buildNumber')" min-width="190">
              <template #default="{ row }">
                <el-button text type="primary" size="small" @click="navigate(pipeline.id, 'history', row.id)">
                  <span class="pipeline-status-dot" :style="{ background: statusMeta(row.status).color }" />
                  #{{ row.number }}
                  <template v-if="row.buildAlias && row.buildAlias !== `#${row.number}` && row.buildAlias !== String(row.number)">
                    · {{ row.buildAlias }}
                  </template>
                </el-button>
              </template>
            </el-table-column>
            <el-table-column :label="t('pipelinePage.status')" width="110">
              <template #default="{ row }">
                <el-tag :type="statusTagType(row.status)" size="small" effect="plain">
                  {{ statusMeta(row.status).label }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column :label="t('pipelinePage.trigger')" min-width="140">
              <template #default="{ row }">
                {{ TRIGGERS[row.trigger]?.label || row.trigger }} ({{ row.triggerUser || 'admin' }})
              </template>
            </el-table-column>
            <el-table-column :label="t('pipelinePage.workflowVersion')" width="90">
              <template #default="{ row }">v{{ row.version }}</template>
            </el-table-column>
            <el-table-column :label="t('pipelinePage.startedAt')" width="140">
              <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
            </el-table-column>
            <el-table-column :label="t('pipelinePage.duration')" width="100">
              <template #default="{ row }">
                {{ formatRunElapsed(row) }}
              </template>
            </el-table-column>
            <el-table-column :label="t('pipelinePage.remark')" min-width="150" show-overflow-tooltip>
              <template #default="{ row }">{{ row.remark || row.params?.note || '—' }}</template>
            </el-table-column>
          </el-table>
          <div v-if="historyTotal > 0" class="ops-pagination-wrapper" style="margin-top: 12px">
            <el-pagination
              v-model:current-page="historyPagination.page"
              v-model:page-size="historyPagination.size"
              :page-sizes="[10, 20, 50]"
              :total="historyTotal"
              layout="total, sizes, prev, pager, next"
              background
              @current-change="loadCurrentPipelineBuilds"
              @size-change="onHistoryPageSizeChange"
            />
          </div>
        </section>

        <section v-else-if="activeTab === 'logs'" class="pipeline-history-section">
          <PipelineAuditLogs
            :pipeline-id="pipeline.id"
            :opening-target="openingLogTarget"
            @open-target="openLogTarget"
          />
        </section>

        <PipelineEditor
          v-else-if="pipeline.versions.length"
          :key="pipeline.id"
          v-model:fullscreen="workspaceFullscreen"
          :pipeline="pipeline"
          :mode="activeTab"
          :custom-plugins="mergedCustomPlugins"
          :system-tools="systemTools"
          :reload-tools="reloadTools"
          :system-schedules="flowSchedules"
          :cac-templates="cacTemplates"
          :gfs-scripts="gfsScripts"
          @save="saveVersion"
          @try-trigger="handleEditorTryTrigger"
          @duplicate="duplicatePipeline(pipeline, $event)"
          @export-json="exportPipelineJson(pipeline, $event)"
          @rollback-version="handleRollbackVersion"
          @save-custom-plugin="saveCustomPlugin"
          @edit-custom-plugin="editCustomPlugin"
          @delete-custom-plugin="deleteCustomPlugin"
        />
      </template>
    </template>

    <!-- 新建 / 编辑流水线信息 / 分组弹窗 -->
    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="520px" append-to-body>
      <el-form
        :model="form"
        label-width="116px"
        size="small"
        require-asterisk-position="right"
        @submit.prevent="submitDialog"
      >
        <template v-if="dialogType === 'create' || dialogType === 'editMeta'">
          <el-form-item v-if="dialogType === 'create'" :label="t('pipelinePage.cloneFrom')">
            <el-select
              v-model="form.sourceId"
              clearable
              filterable
              :loading="loadingPipelineOptions"
              :placeholder="t('pipelinePage.clonePlaceholder')"
              style="width: 100%"
              @visible-change="loadPipelineOptions"
            >
              <el-option v-for="item in pipelineOptions" :key="item.id" :label="item.name" :value="item.id" />
            </el-select>
          </el-form-item>
          <el-form-item :label="t('pipelinePage.pipelineName')" required>
            <el-input v-model.trim="form.name" maxlength="60" :placeholder="t('pipelinePage.namePlaceholder')" />
          </el-form-item>
          <el-form-item :label="t('pipelinePage.parentGroup')">
            <el-select
              v-model="form.groupName"
              filterable
              allow-create
              clearable
              default-first-option
              :placeholder="t('pipelinePage.groupPlaceholder')"
              style="width: 100%"
            >
              <el-option v-for="g in remoteGroupNames" :key="g" :label="g" :value="g" />
            </el-select>
          </el-form-item>
          <el-form-item :label="t('pipelinePage.tags')">
            <el-input v-model.trim="form.tags" :placeholder="t('pipelinePage.tagsPlaceholder')" />
          </el-form-item>
          <el-form-item :label="t('pipelinePage.description')">
            <el-input v-model.trim="form.description" type="textarea" :rows="2" />
          </el-form-item>
        </template>

        <template v-else-if="dialogType === 'group'">
          <el-form-item :label="t('pipelinePage.groupName')" required>
            <el-input v-model.trim="form.name" maxlength="64" :placeholder="t('pipelinePage.groupNamePlaceholder')" />
          </el-form-item>
          <el-form-item :label="t('pipelinePage.sortOrder')">
            <el-input-number
              v-model="form.sort"
              size="default"
              :min="0"
              :max="99999"
              style="width: 150px"
            />
            <span style="margin-left: 8px; font-size: 12px; color: var(--el-text-color-secondary)">
              {{ t('pipelinePage.sortHint') }}
            </span>
          </el-form-item>
        </template>

        <template v-else-if="dialogType === 'moveGroup'">
          <el-form-item :label="t('pipelinePage.selectedPipelines')">
            <span>{{ t('pipelinePage.selectedCount', { count: selectedPipelineIds.length }) }}</span>
          </el-form-item>
          <el-form-item :label="t('pipelinePage.targetGroup')">
            <el-select
              v-model="form.groupName"
              filterable
              allow-create
              clearable
              default-first-option
              :placeholder="t('pipelinePage.targetGroupPlaceholder')"
              style="width: 100%"
            >
              <el-option v-for="g in remoteGroupNames" :key="g" :label="g" :value="g" />
            </el-select>
          </el-form-item>
        </template>
      </el-form>

      <el-alert v-if="formError" :title="formError" type="error" :closable="false" show-icon />
      <template #footer>
        <el-button @click="dialogVisible = false">{{ t('pipelinePage.cancel') }}</el-button>
        <el-button v-if="dialogType === 'group' && form.id" type="danger" plain @click="deleteGroup">
          {{ t('pipelinePage.deleteGroup') }}
        </el-button>
        <el-button type="primary" :loading="submittingPipeline" @click="submitDialog">{{ t('pipelinePage.confirm') }}</el-button>
      </template>
    </el-dialog>

    <!-- 执行预览弹窗 -->
    <PipelineRunPreviewDialog
      v-model:visible="previewVisible"
      :pipeline="previewPipeline"
      :trigger="previewTrigger"
      :default-environment="previewDefaultEnv"
      :running-count="activeRunningRuns.length"
      :launching="launchingPreview"
      @launch="launchRunFromPreview"
    />

    <FlowInstanceViewer
      v-if="systemInstanceVisible"
      v-model="systemInstanceVisible"
      :instance-id="systemInstanceId"
    />

    <!-- 我的待审核抽屉（对应 GET /reviews/todo） -->
    <el-drawer v-model="todoDrawerVisible" :title="t('pipelinePage.reviewInbox')" size="560px" append-to-body>
      <el-table :data="todoReviews" size="small" :empty-text="t('pipelinePage.noReviews')">
        <el-table-column :label="t('pipelinePage.pipelineAndBuild')" min-width="180">
          <template #default="{ row }">
            <strong>{{ row.pipelineName }}</strong>
            <span style="margin-left: 6px; color: var(--el-text-color-secondary)">#{{ row.buildNo }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="stageName" :label="t('pipelinePage.stageToReview')" width="120" show-overflow-tooltip />
        <el-table-column :label="t('pipelinePage.deadline')" width="130">
          <template #default="{ row }">{{ formatTime(row.deadline) }}</template>
        </el-table-column>
        <el-table-column :label="t('pipelinePage.actions')" width="84" fixed="right">
          <template #default="{ row }">
            <el-button text type="primary" size="small" @click="goToTodoReview(row)">{{ t('pipelinePage.review') }}</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-drawer>

    <!-- 全局流水线操作记录抽屉（对应 GET /logs） -->
    <el-drawer
      v-model="globalLogsDrawerVisible"
      :title="t('pipelinePage.pipelineAuditLog')"
      size="min(980px, 86vw)"
      destroy-on-close
      append-to-body
    >
      <PipelineAuditLogs
        v-if="globalLogsDrawerVisible"
        :opening-target="openingLogTarget"
        @open-target="openLogTarget"
      />
    </el-drawer>
  </div>
</template>

<script setup>
import { computed, defineAsyncComponent, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useRoute, useRouter } from 'vue-router'
import { authService } from '@/core/auth'
import { t } from '@/core/i18n'
import PipelineEditor from './PipelineEditor.vue'
import PipelineRunDetail from './PipelineRunDetail.vue'
import PipelineStageProgress from './PipelineStageProgress.vue'
import PipelineRunPreviewDialog from './PipelineRunPreviewDialog.vue'
import PipelineAuditLogs from './PipelineAuditLogs.vue'
import { PIPELINE_SCENES } from './pipelineConstants.js'
import {
  ACTIVE_STATUSES,
  approveRun,
  cancelRun,
  clone,
  formatDuration,
  formatTime,
  latestVersion,
  makeConfig,
  makeId,
  makeJob,
  makeStage,
  makeTask,
  newRun,
  normalizePipeline,
  resolveElapsedMs,
  restartRun,
  retryFailedTask,
  statusMeta,
  statusTagType,
  TRIGGERS
} from './pipelineModel.js'
import { usePipelineWorkspace } from './pipelineWorkspace.js'
import { usePipelineSources } from './pipelineSources.js'
import { usePipelineRemote } from './usePipelineRemote.js'
import { extractPipelineErrorMessage, fetchAllPipelines } from '@/modules/automation/api/pipeline'
import './pipeline.css'

const FlowInstanceViewer = defineAsyncComponent(
  () => import('../../components/job/schedule/components/FlowInstanceViewer.vue')
)

const remote = usePipelineRemote()
const remoteMeta = remote.remoteMeta
const remoteStats = remote.remoteStats
const listError = computed(() => remote.lastError.value || remote.statsError.value)
const todoReviews = remote.todoReviews
const todoDrawerVisible = ref(false)
const globalLogsDrawerVisible = ref(false)
const openingLogTarget = ref(false)
let logTargetRequest = 0

const {
  tools: systemTools,
  schedules: systemSchedules,
  cacTemplates,
  gfsScripts,
  details: flowDetails,
  instanceLists,
  loadSources,
  reloadTools,
  loadFlow
} = usePipelineSources()

const route = useRoute()
const router = useRouter()
const currentLogin = authService.getCurrentUser()?.login || 'admin'
const data = usePipelineWorkspace(currentLogin)

const now = ref(Date.now())

function formatRunElapsed(runItem) {
  if (!runItem) return '—'
  const ms = resolveElapsedMs(runItem, now.value)
  return ms === null ? '—' : formatDuration(ms)
}
const search = ref('')
const searchKeyword = ref('')
const listStatuses = ref([])
const listTag = ref('')
const viewMode = ref('table')
const pagination = reactive({ page: 1, pageSize: 20 })
const listRevision = ref(0)
const historyPagination = reactive({ page: 1, size: 20 })
const historyStatus = ref('')
const historyTrigger = ref('')
const dialogVisible = ref(false)
const dialogType = ref('')
const form = ref({})
const formError = ref('')
const submittingPipeline = ref(false)
const flowLoading = ref(false)
const systemInstanceId = ref('')
const systemInstanceVisible = ref(false)
const selectedPipelineIds = ref([])
const importInputRef = ref(null)
const pipelineOptionItems = ref([])
const loadingPipelineOptions = ref(false)

const previewVisible = ref(false)
const launchingPreview = ref(false)
const workspaceFullscreen = ref(false)
const previewPipelineId = ref('')
const previewPipeline = computed(() =>
  findPipeline(previewPipelineId.value)
)
const previewTrigger = ref('manual')
const previewDefaultEnv = ref('')

const runStatuses = ['running', 'approval', 'success', 'failed', 'canceled']
let ticker

const activePipelines = computed(() => remote.remotePipelines.value.filter(p => !p.deletedAt))
const remoteGroupNames = computed(() => [...new Set([
  ...remoteMeta.value.groups,
  ...(remoteStats.value?.groups || []).map(group => group.name)
])])
const mergedCustomPlugins = computed(() => remote.remoteComponents.value || [])

const currentGroup = computed(() => null)
const builtInGroupTitleKeys = {
  all: 'pipelinePage.allPipelines',
  starred: 'pipelinePage.favorites',
  recycle: 'pipelinePage.trash'
}

const activeGroup = computed(() => {
  const q = String(route.query.group || '')
  if (currentGroup.value) return currentGroup.value.id
  if (q.startsWith('group:') && q.length > 6) return q
  if (Object.prototype.hasOwnProperty.call(builtInGroupTitleKeys, q)) return q
  return 'all'
})

const groupTitle = computed(() => {
  if (activeGroup.value.startsWith('group:')) return activeGroup.value.slice(6)
  return currentGroup.value?.name || t(builtInGroupTitleKeys[activeGroup.value] || builtInGroupTitleKeys.all)
})

function findPipeline(id) {
  const row = activePipelines.value.find(item => item.id === id)
  const detail = remote.pipelineDetails.get(id)
  if (detail && (!row || detail.remoteVersion >= row.remoteVersion)) return detail
  return row || null
}

const pipeline = computed(() => {
  const pid = String(route.query.pipeline || '')
  if (!pid) return null
  const hit = findPipeline(pid)
  if (hit) return hit
  if (remote.activeBuildDetail.value && remote.activeBuildDetail.value.pipelineId === pid) {
    return {
      id: pid,
      name: remote.activeBuildDetail.value.pipelineName || pid,
      isRemote: true,
      versions: []
    }
  }
  return null
})

const pipelineOptions = computed(() => {
  const options = new Map(pipelineOptionItems.value.map(item => [item.id, item]))
  for (const { id, name } of activePipelines.value) options.set(id, { id, name })
  if (pipeline.value) {
    const { id, name } = pipeline.value
    options.set(id, { id, name })
  }
  return [...options.values()]
})

const run = computed(() => {
  const runId = route.query.run
  if (!runId) return null
  if (remote.activeBuildDetail.value && remote.activeBuildDetail.value.id === runId) {
    return remote.activeBuildDetail.value
  }
  const remoteList = remote.remoteBuildsByPipeline.value[pipeline.value?.id] || []
  const remoteHit = remoteList.find(item => item.id === runId)
  if (remoteHit) return remoteHit
  return data.value.runs.find(item => item.pipelineId === pipeline.value?.id && item.id === runId)
})
const activeTab = computed(() => {
  if (route.query.view === 'editor') return 'editor'
  if (route.query.view === 'logs') return 'logs'
  return 'history'
})
const runReturnTab = computed(() => (activeTab.value === 'logs' ? 'logs' : 'history'))

watch(
  [globalLogsDrawerVisible, () => route.fullPath],
  () => {
    logTargetRequest += 1
    openingLogTarget.value = false
  },
  { flush: 'sync' }
)

async function openLogTarget({ pipelineId, buildId }) {
  if ((!pipelineId && !buildId) || openingLogTarget.value) return
  const request = ++logTargetRequest
  const fallback = buildId ? t('pipelinePage.buildUnavailable') : t('pipelinePage.pipelineUnavailable')
  openingLogTarget.value = true
  try {
    const detail = buildId
      ? await remote.loadBuildDetail(buildId, { id: pipelineId })
      : await remote.loadPipelineDetail(pipelineId, { reportListError: false })
    if (request !== logTargetRequest) return

    const targetPipelineId = buildId ? detail?.pipelineId : detail?.id
    if (detail?.id !== String(buildId || pipelineId) || !targetPipelineId) {
      throw new Error(fallback)
    }
    if (buildId) remote.activeBuildDetail.value = detail
    globalLogsDrawerVisible.value = false
    navigate(targetPipelineId, buildId ? 'logs' : 'history', buildId ? detail.id : undefined)
  } catch (err) {
    if (request === logTargetRequest) ElMessage.error(extractPipelineErrorMessage(err, fallback))
  } finally {
    if (request === logTargetRequest) openingLogTarget.value = false
  }
}
const flowHistory = computed(() => instanceLists.get(pipeline.value?.flowId))
const flowSchedules = computed(() =>
  systemSchedules.value.filter(schedule => schedule.ids.includes(pipeline.value?.flowId))
)

const pipelineRows = computed(() =>
  remote.remotePipelines.value.map(item => ({
    id: item.id,
    item,
    latest: item.lastBuild
  }))
)

const listQuery = computed(() => {
  const group = activeGroup.value
  return {
    keyword: searchKeyword.value,
    tag: listTag.value,
    status: listStatuses.value.join(','),
    group: group.startsWith('group:') ? group.slice(6) : undefined,
    favorite: group === 'starred' ? true : undefined,
    trash: group === 'recycle' ? true : undefined,
    page: pagination.page,
    size: pagination.pageSize
  }
})

const filteredRuns = computed(() => {
  const pid = pipeline.value?.id
  const sourceRuns = pipeline.value?.isRemote
    ? (remote.remoteBuildsByPipeline.value[pid] || [])
    : data.value.runs.filter(item => item.pipelineId === pid)
  return sourceRuns
    .filter(item => !historyStatus.value || historyStatus.value === item.status)
    .sort((first, second) => second.number - first.number)
})

const historyTotal = computed(() => {
  const pid = pipeline.value?.id
  if (pipeline.value?.isRemote && pid) {
    return remote.remoteBuildsTotalByPipeline.value[pid] ?? filteredRuns.value.length
  }
  return filteredRuns.value.length
})

function loadCurrentPipelineBuilds() {
  if (pipeline.value?.isRemote) {
    void remote.loadPipelineBuilds(pipeline.value, {
      page: historyPagination.page,
      size: historyPagination.size,
      status: historyStatus.value
    })
  }
}

function onHistoryStatusChange() {
  historyPagination.page = 1
  loadCurrentPipelineBuilds()
}

function onHistoryPageSizeChange() {
  historyPagination.page = 1
  loadCurrentPipelineBuilds()
}

const dialogTitle = computed(() => {
  if (dialogType.value === 'editMeta') return t('pipelinePage.editPipelineMetadata')
  if (dialogType.value === 'moveGroup') return t('pipelinePage.batchMoveToGroup')
  if (dialogType.value === 'group') return form.value.id ? t('pipelinePage.editGroup') : t('pipelinePage.createGroup')
  return t('pipelinePage.createPipeline')
})

let editorAssetsLoaded = false

function refreshPipelineSidebar() {
  void Promise.all([remote.loadStats(), remote.loadMeta(), remote.loadTodoReviews()])
}

function refreshPipelineList() {
  listRevision.value += 1
  refreshPipelineSidebar()
}

function searchPipelines() {
  searchKeyword.value = search.value
  pagination.page = 1
  listRevision.value += 1
}

async function loadPipelinePage(query) {
  const total = await remote.loadPipelines(query)
  if (total === null) return
  const lastPage = Math.max(1, Math.ceil(total / query.size))
  if (pagination.page === query.page && query.page > lastPage) pagination.page = lastPage
}

watch(
  [activeGroup, () => listQuery.value.status, listTag, () => pagination.pageSize],
  () => {
    pagination.page = 1
  },
  { flush: 'sync' }
)

watch(
  [listQuery, listRevision, () => route.query.pipeline],
  ([query, , pipelineId]) => {
    if (pipelineId) return
    selectedPipelineIds.value = []
    void loadPipelinePage(query)
  },
  { immediate: true }
)

watch(
  () => `${route.query.pipeline || ''}::${activeTab.value}`,
  () => {
    const pid = String(route.query.pipeline || '')
    const tab = activeTab.value
    historyStatus.value = ''
    historyTrigger.value = ''
    if (tab === 'editor' && !editorAssetsLoaded) {
      editorAssetsLoaded = true
      void loadSources()
      void remote.loadPlugins()
      void remote.loadComponents()
    }
    if (!pid) return
    const loadedBuild = remote.activeBuildDetail.value
    if (loadedBuild?.pipelineId === pid && loadedBuild.id === route.query.run) return
    const current = findPipeline(pid)
    if (!current || current.isRemote) {
      if (!current?.versions?.length || tab === 'editor') {
        void remote.loadPipelineDetail(pid).catch(err => {
          ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.detailsLoadFailed')))
        })
      }
      if (tab === 'history') {
        void remote.loadPipelineBuilds(current || { id: pid })
      }
    }
  },
  { immediate: true }
)

watch(
  () => `${route.query.pipeline || ''}::${route.query.run || ''}`,
  () => {
    const runId = String(route.query.run || '')
    const pid = String(route.query.pipeline || '')
    if (!runId) {
      remote.stopBuildPolling()
      remote.activeBuildDetail.value = null
      return
    }
    const current = findPipeline(pid)
    if (!current || current.isRemote) {
      remote.startBuildPolling(runId, current || { id: pid })
    }
  },
  { immediate: true }
)

onMounted(() => {
  refreshPipelineSidebar()
  ticker = window.setInterval(() => {
    now.value = Date.now()
  }, 1000)
})
onUnmounted(() => {
  logTargetRequest += 1
  window.clearInterval(ticker)
  remote.stopBuildPolling()
})

function resetFilters() {
  search.value = ''
  listStatuses.value = []
  listTag.value = ''
  searchPipelines()
}

async function loadPipelineOptions(visible) {
  if (!visible || loadingPipelineOptions.value) return
  loadingPipelineOptions.value = true
  try {
    pipelineOptionItems.value = (await fetchAllPipelines()).map(({ id, name }) => ({
      id: String(id),
      name
    }))
  } catch (err) {
    ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.optionsLoadFailed')))
  } finally {
    loadingPipelineOptions.value = false
  }
}

async function handleToggleFavorite(item) {
  if (item.isRemote) {
    try {
      const next = await remote.toggleRemoteFavorite(item)
      refreshPipelineList()
      ElMessage.success(next ? t('pipelinePage.starred') : t('pipelinePage.unstarred'))
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.starFailed')))
    }
    return
  }
  item.starred = !item.starred
}

function manualEnabled(item) {
  if (item?.enabled === false) return false
  const cfg = latestVersion(item)?.config
  if (cfg?.settings?.disabled) return false
  if (item?.isRemote) return true
  return cfg?.triggers?.manual?.enabled ?? Boolean(item.flowId)
}

function navigate(id, view = 'history', runId, group = activeGroup.value) {
  const query = {}
  if (group !== 'all') query.group = group
  if (id) query.pipeline = id
  if (id && view !== 'history') query.view = view
  if (id && runId) query.run = runId
  router.push({ name: 'automation-pipelines', query })
}

function selectGroup(group) {
  selectedPipelineIds.value = []
  navigate(undefined, 'history', undefined, group)
}

async function readSelectedFlow(id, refresh = false) {
  flowLoading.value = true
  try {
    await loadFlow(id, refresh)
  } finally {
    if (pipeline.value?.flowId === id) flowLoading.value = false
  }
}

function refreshSelectedFlow() {
  if (pipeline.value?.flowId) void readSelectedFlow(pipeline.value.flowId, true)
}

function viewSystemInstance(id) {
  systemInstanceId.value = id
  systemInstanceVisible.value = true
}

const editingMetaTarget = ref(null)

function openEditMetaDialog(item) {
  if (!item) return
  editingMetaTarget.value = item
  formError.value = ''
  dialogType.value = 'editMeta'
  form.value = {
    sourceId: '',
    purpose: 'general',
    name: item.name || '',
    groupName: item.groupName || '',
    owner: item.owner || currentLogin,
    tags: Array.isArray(item.tags) ? item.tags.join(', ') : '',
    description: item.description || ''
  }
  dialogVisible.value = true
}

function openCreateDialog() {
  formError.value = ''
  dialogType.value = 'create'
  form.value = {
    sourceId: '',
    purpose: 'general',
    name: '',
    groupName: activeGroup.value.startsWith('group:') ? activeGroup.value.slice(6) : '',
    owner: currentLogin,
    tags: '',
    description: ''
  }
  dialogVisible.value = true
}

function openGroupDialog(group = null) {
  formError.value = ''
  dialogType.value = 'group'
  form.value = {
    id: group?.id || '',
    originalName: group?.name || '',
    name: group?.name || '',
    sort: Number(group?.sort ?? 0)
  }
  dialogVisible.value = true
}

function openBatchMoveGroupDialog() {
  if (!selectedPipelineIds.value.length) return
  formError.value = ''
  dialogType.value = 'moveGroup'
  form.value = {
    groupName: activeGroup.value.startsWith('group:') ? activeGroup.value.slice(6) : ''
  }
  dialogVisible.value = true
}

async function confirmDeleteGroup(group) {
  if (!group?.id) return
  try {
    await ElMessageBox.confirm(
      t('pipelinePage.confirmGroupDelete', { name: group.name }),
      t('pipelinePage.deleteGroup'),
      { type: 'warning', confirmButtonText: t('pipelinePage.confirmDelete'), cancelButtonText: t('pipelinePage.cancel') }
    )
    await remote.deleteRemoteGroup(group.id)
    dialogVisible.value = false
    if (activeGroup.value === `group:${group.name}`) {
      selectGroup('all')
    } else {
      refreshPipelineList()
    }
    ElMessage.success(t('pipelinePage.groupDeleted'))
  } catch (err) {
    if (err && err !== 'cancel') {
      ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.groupDeleteFailed')))
    }
  }
}

function handleGroupCommand(cmd, group) {
  if (cmd === 'edit') openGroupDialog(group)
  else if (cmd === 'delete') void confirmDeleteGroup(group)
}

function deleteGroup() {
  if (!form.value.id) return
  void confirmDeleteGroup({ id: form.value.id, name: form.value.originalName || form.value.name })
}

async function submitDialog() {
  if (dialogType.value === 'create') {
    if (submittingPipeline.value) return
    const { sourceId, name, groupName, tags, description } = form.value
    if (!name) {
      formError.value = t('pipelinePage.nameRequired')
      return
    }
    submittingPipeline.value = true
    formError.value = ''
    try {
      let config
      if (sourceId) {
        const version = latestVersion(await remote.loadPipelineDetail(sourceId))
        if (!version?.config) {
          formError.value = t('pipelinePage.noVersionToClone')
          return
        }
        config = clone(version.config)
      } else {
        // 后端校验新建流水线至少包含 1 个 Stage -> 1 个 Job -> 1 个合法 Task（默认用 wait 插件避免强依赖 hosts/jobId）
        config = makeConfig([
          makeStage(t('pipelinePage.defaultStage'), [
            makeJob(
              t('pipelinePage.defaultJob'),
              [
                makeTask('wait-window', t('pipelinePage.defaultWaitStep'), '', {
                  flowControl: { waitBeforeSec: 5 }
                })
              ],
              '',
              { hosts: [] }
            )
          ])
        ])
      }
      const parsedTags = String(tags || '')
        .split(/[,，]/)
        .map(t => t.trim())
        .filter(Boolean)
      const created = await remote.createRemotePipeline({
        name,
        description,
        groupName: groupName || '',
        tags: parsedTags,
        config
      })
      dialogVisible.value = false
      refreshPipelineSidebar()
      navigate(created.id, 'editor', undefined, 'all')
      ElMessage.success(t('pipelinePage.pipelineCreated'))
    } catch (err) {
      formError.value = extractPipelineErrorMessage(err, t('pipelinePage.pipelineCreateFailed'))
    } finally {
      submittingPipeline.value = false
    }
  } else if (dialogType.value === 'editMeta') {
    if (submittingPipeline.value) return
    const target = editingMetaTarget.value
    const { name, groupName, tags, description } = form.value
    if (!name) {
      formError.value = t('pipelinePage.nameRequired')
      return
    }
    const parsedTags = String(tags || '')
      .split(/[,，]/)
      .map(t => t.trim())
      .filter(Boolean)
    submittingPipeline.value = true
    formError.value = ''
    try {
      if (target?.isRemote) {
        await remote.updateRemotePipelineMeta(target, {
          name,
          groupName: groupName || '',
          tags: parsedTags,
          description: description || ''
        })
        refreshPipelineSidebar()
        refreshPipelineList()
      } else if (target) {
        target.name = name
        target.groupName = groupName || ''
        target.tags = parsedTags
        target.description = description || ''
        target.updatedAt = Date.now()
      }
      dialogVisible.value = false
      ElMessage.success(t('pipelinePage.metadataUpdated'))
    } catch (err) {
      formError.value = extractPipelineErrorMessage(err, t('pipelinePage.metadataUpdateFailed'))
    } finally {
      submittingPipeline.value = false
    }
  } else if (dialogType.value === 'group') {
    if (submittingPipeline.value) return
    const name = String(form.value.name || '').trim()
    if (!name) {
      formError.value = t('pipelinePage.groupNameRequired')
      return
    }
    if (name.length > 64) {
      formError.value = t('pipelinePage.groupNameTooLong')
      return
    }
    submittingPipeline.value = true
    formError.value = ''
    try {
      const sort = Number(form.value.sort ?? 0)
      if (form.value.id) {
        const oldName = form.value.originalName || ''
        await remote.updateRemoteGroup(form.value.id, { name, sort })
        dialogVisible.value = false
        if (oldName && activeGroup.value === `group:${oldName}` && oldName !== name) {
          selectGroup(`group:${name}`)
        } else {
          refreshPipelineList()
        }
        ElMessage.success(t('pipelinePage.groupUpdated'))
      } else {
        await remote.createRemoteGroup({ name, sort })
        dialogVisible.value = false
        ElMessage.success(t('pipelinePage.groupCreated'))
      }
    } catch (err) {
      formError.value = extractPipelineErrorMessage(err, t('pipelinePage.groupSaveFailed'))
    } finally {
      submittingPipeline.value = false
    }
  } else if (dialogType.value === 'moveGroup') {
    if (submittingPipeline.value) return
    const ids = [...selectedPipelineIds.value]
    if (!ids.length) {
      dialogVisible.value = false
      return
    }
    submittingPipeline.value = true
    formError.value = ''
    try {
      const groupName = String(form.value.groupName || '').trim()
      const res = await remote.moveRemotePipelinesToGroup({ ids, groupName })
      const moved = Number(res?.moved ?? ids.length)
      dialogVisible.value = false
      selectedPipelineIds.value = []
      refreshPipelineList()
      ElMessage.success(
        groupName
          ? t('pipelinePage.movedIntoGroup', { count: moved, name: groupName })
          : t('pipelinePage.movedOutOfGroup', { count: moved })
      )
    } catch (err) {
      formError.value = extractPipelineErrorMessage(err, t('pipelinePage.groupMoveFailed'))
    } finally {
      submittingPipeline.value = false
    }
  }
}

async function openRunPreview(item, trigger = 'manual') {
  if (launchingPreview.value) return
  if (item.isRemote && !item.versions?.length) {
    try {
      item = await remote.loadPipelineDetail(item.id)
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.workflowLoadFailed')))
      return
    }
  }
  if (item.flowId && !item.versions.length) {
    await loadFlow(item.flowId)
    item = findPipeline(item.id) || item
  }
  const cfg = latestVersion(item)?.config
  if (!cfg || !cfg.stages?.length) {
    ElMessage.info(t('pipelinePage.noStagesBeforeRun'))
    return
  }
  if (item.enabled === false || cfg.settings?.disabled) {
    ElMessage.warning(t('pipelinePage.enableBeforeRun'))
    return
  }
  previewPipelineId.value = item.id
  previewTrigger.value = trigger
  previewDefaultEnv.value = flowDetails.get(item.flowId)?.targetEnvironment || ''
  previewVisible.value = true
}

async function handleEditorTryTrigger(payload) {
  const trigger = typeof payload === 'string' ? payload : (payload?.trigger || 'manual')
  let targetPipeline = pipeline.value
  if (payload && typeof payload === 'object' && payload.config) {
    const saved = await saveVersion(payload.config)
    if (!saved) return
    targetPipeline = saved
  }
  if (targetPipeline) {
    await openRunPreview(targetPipeline, trigger)
  }
}

const activeRunningRuns = computed(() =>
  (data.value.runs || []).filter(r => ACTIVE_STATUSES.includes(r.status))
)

async function confirmConcurrentLaunch(conflictNames, conflictCount, pipelineName, customHint = '') {
  const hint = customHint || t('pipelinePage.parallelConflictHint', { count: conflictCount, names: conflictNames })
  const phrase = t('pipelinePage.parallelPhrase')
  await ElMessageBox.prompt(
    t('pipelinePage.parallelPrompt', { hint, phrase, name: pipelineName }),
    t('pipelinePage.parallelTitle'),
    {
      type: 'warning',
      confirmButtonText: t('pipelinePage.confirmParallel'),
      cancelButtonText: t('pipelinePage.cancel'),
      inputPlaceholder: t('pipelinePage.parallelInputPlaceholder', { phrase }),
      inputValidator: val =>
        String(val || '').trim() === phrase
          ? true
          : t('pipelinePage.parallelInvalidPhrase', { phrase })
    }
  )
}

async function launchRunFromPreview(payload) {
  const item = previewPipeline.value
  if (!item || launchingPreview.value) return
  launchingPreview.value = true
  try {
    await submitPreviewRun(item, payload)
  } finally {
    launchingPreview.value = false
  }
}

async function submitPreviewRun(item, payload) {
  if (item.isRemote) {
    const buildPayload = {
      params: payload.customParams || {},
      remark: payload.note || '',
      skip: payload.skipPaths
    }
    try {
      let result = await remote.launchRemoteBuild(item, buildPayload, {
        trigger: payload.trigger,
        confirm: false
      })
      if (!result.ok && result.conflict) {
        const list = result.conflict.conflicts || []
        const names = list
          .slice(0, 3)
          .map(c => {
            const tag = c.samePipeline ? t('pipelinePage.samePipeline') : t('pipelinePage.sharedHosts')
            return t('pipelinePage.conflictBuild', { name: c.pipelineName || item.name, number: c.buildNo || '', tag })
          })
          .join(t('common.listSeparator'))
        const more = list.length > 3 ? t('pipelinePage.conflictBuildCount', { count: list.length }) : ''
        try {
          await confirmConcurrentLaunch(
            `${names}${more}`,
            list.length || 1,
            item.name,
            result.conflict.message && names
              ? t('pipelinePage.conflictBackendWithNames', { message: result.conflict.message, names: `${names}${more}` })
              : result.conflict.message
          )
        } catch {
          return
        }
        result = await remote.launchRemoteBuild(item, buildPayload, {
          trigger: payload.trigger,
          confirm: true
        })
      }
      if (result.ok && result.build) {
        previewVisible.value = false
        ElMessage.success(t('pipelinePage.buildStarted', { number: result.build.number }))
        navigate(item.id, 'history', result.build.id)
      } else if (result.conflict) {
        ElMessage.error(result.conflict.message || t('pipelinePage.stillInConflict'))
      }
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.buildStartFailed')))
    }
    return
  }

  // 本地构建沿用接口文档 3.2 的冲突二次确认流程。
  const targetEnv = String(payload.environment || '').trim()
  const conflicts = activeRunningRuns.value.filter(r => {
    const samePipeline = r.pipelineId === item.id
    const sharedEnv = Boolean(targetEnv && String(r.params?.environment || '').trim() === targetEnv)
    return samePipeline || sharedEnv
  })
  if (conflicts.length > 0) {
    const names = conflicts
      .slice(0, 3)
      .map(r => {
        const tag = r.pipelineId === item.id ? t('pipelinePage.samePipeline') : t('pipelinePage.environmentOverlap')
        return t('pipelinePage.conflictBuild', { name: r.pipelineName, number: r.number, tag })
      })
      .join(t('common.listSeparator'))
    const more = conflicts.length > 3 ? t('pipelinePage.conflictBuildCount', { count: conflicts.length }) : ''
    try {
      await confirmConcurrentLaunch(`${names}${more}`, conflicts.length, item.name)
    } catch {
      return
    }
  }
  const nextNumber = data.value.runs.reduce(
    (latest, run) => run.pipelineId === item.id ? Math.max(latest, run.number) : latest,
    item.lastBuild?.number || 0
  ) + 1
  const build = newRun(item, nextNumber, payload.trigger, {
    ...payload,
    triggerUser: currentLogin
  })
  data.value.runs.unshift(build)
  previewVisible.value = false
  navigate(item.id, 'history', build.id)
}

async function handleApproveRun(targetRun, decision) {
  if (targetRun?.isRemote) {
    const reviewingStage = (targetRun.stages || []).find(s => s.status === 'approval')
    if (!reviewingStage) return
    const action = decision?.approved === false || decision === false ? 'REJECT' : 'APPROVE'
    const comment = typeof decision === 'object' ? (decision.comment || decision.reason || '') : ''
    try {
      await remote.reviewRemoteStage(
        targetRun.id,
        reviewingStage.apiKey || reviewingStage.id,
        { action, comment },
        pipeline.value
      )
      ElMessage.success(action === 'APPROVE' ? t('pipelinePage.reviewApproved') : t('pipelinePage.reviewRejected'))
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.reviewSubmitFailed')))
    }
    return
  }
  approveRun(targetRun, decision)
}

async function handleCancelRun(targetRun) {
  if (targetRun?.isRemote) {
    try {
      await remote.cancelRemoteBuild(targetRun.id, pipeline.value)
      ElMessage.success(t('pipelinePage.buildCanceled'))
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.buildCancelFailed')))
    }
    return
  }
  cancelRun(targetRun)
}

async function handleRestartRun(targetRun, fromFailed) {
  if (targetRun?.isRemote) {
    if (fromFailed && targetRun.status === 'failed') {
      try {
        await remote.retryRemoteBuild(targetRun.id, pipeline.value)
        ElMessage.success(t('pipelinePage.retryStarted'))
      } catch (err) {
        ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.buildRetryFailed')))
      }
      return
    }
    // 非失败构建点击「重新构建」时，打开执行预览发起一次全新构建
    if (pipeline.value) {
      await openRunPreview(pipeline.value, 'manual')
    }
    return
  }
  restartRun(targetRun, fromFailed, Date.now(), currentLogin)
}

async function saveVersion(config) {
  const item = pipeline.value
  if (item?.isRemote) {
    try {
      const updated = await remote.saveRemotePipeline(item, config)
      ElMessage.success(t('pipelinePage.workflowSaved', { version: updated.remoteVersion || latestVersion(updated)?.number || 1 }))
      return updated
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.pipelineSaveFailed')))
      return null
    }
  }
  const number = (latestVersion(item)?.number || 0) + 1
  const version = { number, savedAt: Date.now(), config }
  if (item.flowId) {
    data.value.flowEdits[item.id] = { versions: [...item.versions, version] }
  } else {
    item.versions.push(version)
    item.updatedAt = Date.now()
  }
  ElMessage.success(t('pipelinePage.workflowSaved', { version: number }))
  return item
}

async function saveCustomPlugin(plugin) {
  if (remote.remoteAvailable.value) {
    try {
      await remote.saveRemoteComponent(plugin)
      ElMessage.success(t('pipelinePage.componentSaved', { name: plugin.name }))
      return
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.componentSaveFailed')))
      return
    }
  }
  if (!Array.isArray(data.value.customPlugins)) data.value.customPlugins = []
  const targetName = String(plugin?.name || '').trim().toLowerCase()
  if (
    !targetName ||
    data.value.customPlugins.some(item => String(item?.name || '').trim().toLowerCase() === targetName)
  ) {
    ElMessage.warning(t('pipelinePage.componentAlreadyExists', { name: plugin?.name || '' }))
    return
  }
  data.value.customPlugins.unshift(plugin)
  ElMessage.success(t('pipelinePage.customComponentSaved', { name: plugin.name }))
}

async function openTodoReviews() {
  todoDrawerVisible.value = true
  void remote.loadTodoReviews()
}

async function goToTodoReview(item) {
  if (!item?.buildId) return
  try {
    let targetPipelineId = item.pipelineId
    if (!targetPipelineId) {
      const detail = await remote.loadBuildDetail(item.buildId)
      targetPipelineId = detail?.pipelineId || ''
    }
    if (!targetPipelineId) {
      const matched = activePipelines.value.find(p => p.name === item.pipelineName)
      targetPipelineId = matched?.id || ''
    }
    if (!targetPipelineId) {
      ElMessage.warning(t('pipelinePage.reviewPipelineUnavailable'))
      return
    }
    todoDrawerVisible.value = false
    navigate(targetPipelineId, 'history', item.buildId)
  } catch (err) {
    ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.reviewOpenFailed')))
  }
}

async function handleRollbackVersion(versionNumber) {
  const item = pipeline.value
  if (!item?.isRemote) return
  try {
    const updated = await remote.rollbackRemoteVersion(item.id, versionNumber)
    ElMessage.success(t('pipelinePage.rolledBack', { version: versionNumber, newVersion: updated?.remoteVersion || versionNumber }))
  } catch (err) {
    ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.rollbackFailed')))
  }
}

async function editCustomPlugin(plugin) {
  if (!plugin) return
  try {
    const { value } = await ElMessageBox.prompt(t('pipelinePage.newComponentName'), t('pipelinePage.renameComponent'), {
      inputValue: plugin.name,
      inputValidator: val => (String(val || '').trim() ? true : t('pipelinePage.componentNameRequired'))
    })
    const nextName = String(value || '').trim()
    if (!nextName || nextName === plugin.name) return
    if (plugin.isRemote) {
      await remote.updateRemoteComponent(plugin, { name: nextName })
      ElMessage.success(t('pipelinePage.componentRenamed'))
      return
    }
    plugin.name = nextName
    ElMessage.success(t('pipelinePage.componentRenamed'))
  } catch (err) {
    if (err && err !== 'cancel') {
      ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.componentUpdateFailed')))
    }
  }
}

async function deleteCustomPlugin(pluginId) {
  const remoteHit = (remote.remoteComponents.value || []).find(c => c.id === pluginId || c.remoteId === pluginId)
  if (remoteHit) {
    try {
      await remote.deleteRemoteComponent(remoteHit.remoteId || remoteHit.id)
      ElMessage.success(t('pipelinePage.componentDeleted'))
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.componentDeleteFailed')))
    }
    return
  }
  if (!Array.isArray(data.value.customPlugins)) return
  data.value.customPlugins = data.value.customPlugins.filter(item => item.id !== pluginId)
  ElMessage.success(t('pipelinePage.customPluginDeleted'))
}

async function duplicatePipeline(item, configSnapshot) {
  if (item?.isRemote) {
    try {
      const copy = await remote.copyRemotePipeline(item.id, `${item.name}_copy`)
      refreshPipelineSidebar()
      navigate(copy.id, 'editor')
      ElMessage.success(t('pipelinePage.duplicated', { name: copy.name }))
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.duplicateFailed')))
    }
    return
  }
  const copy = normalizePipeline({
    id: makeId('pipe'),
    name: `${item.name}_copy`,
    owner: currentLogin,
    scene: item.scene || 'general',
    description: item.description,
    tags: [...(item.tags || [])],
    icon: item.icon || 'fa-stream',
    versions: [{ number: 1, savedAt: Date.now(), config: clone(configSnapshot || latestVersion(item).config) }]
  })
  data.value.pipelines.unshift(copy)
  navigate(copy.id, 'editor')
  ElMessage.success(t('pipelinePage.duplicated', { name: copy.name }))
}

function exportPipelineJson(item, configSnapshot) {
  const payload = {
    name: item.name,
    scene: item.scene,
    groupName: item.groupName || '',
    description: item.description,
    tags: item.tags,
    config: configSnapshot || latestVersion(item)?.config
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${item.name}.bkci.json`
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function triggerJsonImport() {
  importInputRef.value?.click()
}

async function handleImportJson(event) {
  const file = event.target.files?.[0]
  if (!file) return
  try {
    const parsed = JSON.parse(await file.text())
    const isApiModel = Boolean(parsed?.model && Array.isArray(parsed.model.stages))
    const isRawModel = Boolean(!parsed?.config && !parsed?.model && Array.isArray(parsed?.stages) && parsed.stages[0]?.jobs?.[0]?.tasks?.[0]?.plugin)
    const rawModel = isApiModel ? parsed.model : (isRawModel ? parsed : null)
    const importedConfig = !rawModel ? parsed?.config : null
    if (!rawModel?.stages?.length && !importedConfig?.stages?.length) {
      throw new Error(t('pipelinePage.invalidJson'))
    }
    const importName = t('pipelinePage.importedName', { name: parsed.name || file.name.replace(/\.json$/i, '') })
    const importTags = Array.isArray(parsed.tags) ? parsed.tags : [t('pipelinePage.importedTag')]

    const created = await remote.createRemotePipeline({
      name: importName,
      description: parsed.description || t('pipelinePage.importedDescription'),
      groupName: parsed.groupName || '',
      tags: importTags,
      config: importedConfig,
      rawModel
    })
    refreshPipelineSidebar()
    ElMessage.success(t('pipelinePage.importedPipeline', { name: created.name }))
    navigate(created.id, 'editor')
  } catch (err) {
    ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.importFailed')))
  } finally {
    event.target.value = ''
  }
}

function onSelectionChange(rows) {
  selectedPipelineIds.value = rows.map(r => r.id)
}

async function batchSoftDelete() {
  const selected = [...selectedPipelineIds.value]
  const remoteTargets = activePipelines.value.filter(p => p.isRemote && selected.includes(p.id))
  if (!remoteTargets.length) return
  try {
    await ElMessageBox.confirm(
      t('pipelinePage.confirmBatchMoveTrash', { count: remoteTargets.length }),
      t('pipelinePage.batchMoveTrash'),
      { type: 'warning', confirmButtonText: t('pipelinePage.confirmMoveTrash'), cancelButtonText: t('pipelinePage.cancel') }
    )
  } catch {
    return
  }
  const cronCleanup = { succeeded: 0, failed: 0, lookupFailed: false }
  let deletedTotal = 0
  for (const item of remoteTargets) {
    try {
      await remote.deleteRemotePipeline(item.id, { force: false })
      deletedTotal += 1
      const cleaned = await remote.cleanupPipelineCronJobs(item.id)
      cronCleanup.succeeded += cleaned.succeeded
      cronCleanup.failed += cleaned.failed
      cronCleanup.lookupFailed ||= cleaned.lookupFailed
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.deleteNamedPipelineFailed', { name: item.name })))
    }
  }
  if (deletedTotal > 0) {
    selectedPipelineIds.value = []
    refreshPipelineList()
    ElMessage.success(
      cronCleanup.succeeded > 0
        ? t('pipelinePage.batchMovedWithSchedules', { count: deletedTotal, scheduleCount: cronCleanup.succeeded })
        : t('pipelinePage.batchMovedToTrash', { count: deletedTotal })
    )
    reportCronCleanupProblems(cronCleanup)
  }
}

function reportCronCleanupProblems({ failed, lookupFailed }, action = 'stop') {
  const problems = []
  if (lookupFailed) problems.push(t('pipelinePage.cronLookupFailed'))
  if (failed) {
    const key = action === 'delete' ? 'pipelinePage.cronDeleteFailed' : 'pipelinePage.cronStopFailed'
    problems.push(t(key, { count: failed }))
  }
  if (problems.length) {
    ElMessage.warning(t('pipelinePage.cronCleanupWarning', { problems: problems.join(t('common.listSeparator')) }))
  }
}

async function restorePipeline(item) {
  if (item.isRemote) {
    try {
      await remote.restoreRemotePipeline(item.id)
      refreshPipelineList()
      ElMessage.success(t('pipelinePage.pipelineRestored', { name: item.name }))
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.pipelineRestoreFailed')))
    }
    return
  }
  item.deletedAt = 0
  ElMessage.success(t('pipelinePage.pipelineRestored', { name: item.name }))
}

async function permanentDeletePipeline(item) {
  if (item.isRemote) {
    try {
      const crons = await remote.findPipelineCronJobs(item.id).catch(() => null)
      const cronNotice = crons?.length
        ? t('pipelinePage.cronCleanupCountAfterDelete', { count: crons.length })
        : crons ? '' : t('pipelinePage.cronCleanupAfterDelete')
      await ElMessageBox.confirm(
        t('pipelinePage.confirmPipelineDeleteForever', { notice: cronNotice, name: item.name }),
        t('pipelinePage.deleteForever'),
        { type: 'warning' }
      )
      await remote.deleteRemotePipeline(item.id, { force: true })
      const cleaned = await remote.cleanupPipelineCronJobs(item.id, { mode: 'delete', knownCrons: crons })
      refreshPipelineList()
      ElMessage.success(
        cleaned.succeeded > 0
          ? t('pipelinePage.pipelineDeletedWithSchedules', { count: cleaned.succeeded })
          : t('pipelinePage.pipelineDeletedForever')
      )
      reportCronCleanupProblems(cleaned, 'delete')
    } catch (err) {
      if (err !== 'cancel' && err !== 'close') {
        ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.pipelineDeleteForeverFailed')))
      }
    }
    return
  }
  data.value.pipelines = data.value.pipelines.filter(p => p.id !== item.id)
  ElMessage.success(t('pipelinePage.pipelineDeletedForever'))
}

async function handleRowCommand(cmd, item) {
  if (cmd === 'copy') void duplicatePipeline(item)
  else if (cmd === 'export') {
    try {
      const current = findPipeline(item.id) || item
      const target = current.isRemote && !current.versions.length
        ? await remote.loadPipelineDetail(item.id)
        : current
      exportPipelineJson(target)
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.exportFailed')))
    }
  } else if (cmd === 'toggleEnabled' && item.isRemote) {
    try {
      const next = item.enabled === false
      await remote.toggleRemoteEnabled(item, next)
      if (!next) {
        const cleaned = await remote.cleanupPipelineCronJobs(item.id)
        ElMessage.success(
          cleaned.succeeded > 0
            ? t('pipelinePage.pipelineDisabledWithSchedules', { count: cleaned.succeeded })
            : t('pipelinePage.pipelineDisabled')
        )
        reportCronCleanupProblems(cleaned)
      } else {
        ElMessage.success(t('pipelinePage.pipelineEnabled'))
      }
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.toggleEnabledFailed')))
    }
  } else if (cmd === 'delete') {
    if (item.isRemote) {
      try {
        await remote.deleteRemotePipeline(item.id, { force: false })
        const cleaned = await remote.cleanupPipelineCronJobs(item.id)
        refreshPipelineList()
        ElMessage.success(
          cleaned.succeeded > 0
            ? t('pipelinePage.pipelineMovedWithSchedules', { count: cleaned.succeeded })
            : t('pipelinePage.pipelineMovedToTrash')
        )
        reportCronCleanupProblems(cleaned)
      } catch (err) {
        ElMessage.error(extractPipelineErrorMessage(err, t('pipelinePage.moveTrashFailed')))
      }
      return
    }
    item.deletedAt = Date.now()
    ElMessage.success(t('pipelinePage.pipelineMovedToTrash'))
  } else if (cmd === 'editMeta' || cmd === 'rename') {
    openEditMetaDialog(item)
  }
}
</script>

<style scoped lang="scss">
.pipeline-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
  color: var(--el-text-color-primary);
}

.pipeline-shell {
  display: flex;
  flex: 1;
  gap: 20px;
  min-height: 0;
}

.pipeline-side-panel {
  display: flex;
  flex: 0 0 236px;
  flex-direction: column;
  min-width: 0;
  padding-right: 16px;
  border-right: 1px solid var(--el-border-color-light);
}

.pipeline-side-header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.pipeline-side-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.pipeline-side-count {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.pipeline-side-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 10px 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.pipeline-side-section {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.pipeline-side-section__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-secondary);
}

.pipeline-side-add-btn {
  padding: 2px 5px;
  height: auto;
}

.pipeline-group-row {
  display: flex;
  align-items: center;
  gap: 2px;
  width: 100%;

  > .pipeline-group-item {
    flex: 1;
    width: auto;
  }

  .pipeline-group-more-btn {
    flex-shrink: 0;
    width: 22px;
    height: 24px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--el-text-color-secondary);
    font-size: 11px;
    cursor: pointer;
    opacity: 0;
    transition: opacity 0.15s ease, background-color 0.15s ease, color 0.15s ease;

    &:hover {
      background: var(--el-fill-color);
      color: var(--el-color-primary);
    }
  }

  &:hover .pipeline-group-more-btn,
  &:focus-within .pipeline-group-more-btn {
    opacity: 1;
  }
}

.pipeline-group-item {
  position: relative;
  width: 100%;
  flex-shrink: 0;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--el-text-color-regular);
  font-size: 13px;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.2s, border-color 0.2s;

  &::before {
    content: '';
    position: absolute;
    left: -1px;
    top: 8px;
    bottom: 8px;
    width: 2px;
    border-radius: 2px;
    background: transparent;
  }

  i {
    width: 14px;
    text-align: center;
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }

  span {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  em {
    font-style: normal;
    font-size: 11px;
    color: var(--el-text-color-secondary);
    padding: 0 6px;
    border-radius: 10px;
    background: var(--el-fill-color-light);
    font-variant-numeric: tabular-nums;
  }

  &:hover {
    background: var(--el-fill-color-light);
  }

  &.active {
    border-color: var(--el-color-primary-light-7);
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
    font-weight: 500;

    &::before {
      background: var(--el-color-primary);
    }

    i {
      color: var(--el-color-primary);
    }

    em {
      background: var(--el-bg-color);
      color: var(--el-color-primary);
    }
  }
}

.pipeline-group-edit {
  flex-shrink: 0;
  color: var(--el-text-color-secondary);
}

.pipeline-side-footer {
  padding-top: 8px;
  border-top: 1px solid var(--el-border-color-lighter);
}

.pipeline-main-panel {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pipeline-filter-bar {
  :deep(.el-form) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
  }

  :deep(.el-form-item) {
    display: inline-flex;
    align-items: center;
    margin-right: 0;
    margin-bottom: 0;
  }

  :deep(.el-form-item__label) {
    display: inline-flex;
    align-items: center;
    height: auto;
    line-height: 1;
    padding-right: 8px;
  }

  :deep(.el-form-item__content) {
    display: inline-flex;
    align-items: center;
    line-height: 1;
  }
}

.pipeline-current-group {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
  color: var(--el-text-color-primary);
}

.pipeline-name-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: flex-start;
  width: 100%;
  min-width: 0;
}

.pipeline-name-top {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  max-width: 100%;
  min-width: 0;
}

.pipeline-name-link {
  flex: 1;
  min-width: 0;
  max-width: 100%;
  padding: 0;
  height: auto;
  font-weight: 500;
  justify-content: flex-start;
  overflow: hidden;

  :deep(> span) {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.pipeline-name-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding-left: 22px;
}

.pipeline-star-btn {
  border: none;
  background: transparent;
  color: var(--el-text-color-placeholder);
  cursor: pointer;
  padding: 0;
  width: 16px;
  flex-shrink: 0;

  &.is-starred {
    color: var(--el-color-warning);
  }
}

.pipeline-latest-build {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
}

.pipeline-status-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  margin-right: 4px;
}

.pipeline-sub-muted {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.pipeline-row-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  :deep(.el-button.is-text) {
    padding: 4px 6px;
  }
}

.pipeline-card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
  gap: 12px;
}

.pipeline-card {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  padding: 14px;
  background: var(--el-bg-color);
  display: flex;
  flex-direction: column;
  gap: 10px;

  &:hover {
    border-color: var(--el-color-primary-light-5);
  }
}

.pipeline-card__head,
.pipeline-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.pipeline-card__name {
  padding: 0;
  font-size: 14px;
  font-weight: 600;
}

.pipeline-card__desc {
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  line-height: 1.5;
  min-height: 36px;
}

.pipeline-detail-topbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--el-border-color-light);
}

.pipeline-detail-breadcrumb,
.pipeline-detail-ops {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.pipeline-sep {
  color: var(--el-text-color-placeholder);
}

.pipeline-crumb-current {
  font-size: 13px;
  font-weight: 500;
  color: var(--el-text-color-regular);
}

.pipeline-main-tabs {
  :deep(.el-tabs__header) {
    margin: 0;
  }
}

.pipeline-history-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.pipeline-sub-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;

  h3 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }
}

.pipeline-history-filters {
  display: flex;
  gap: 8px;
}

.me-1 {
  margin-right: 4px;
}

.pipeline-side-empty {
  padding: 6px 8px;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}

@media (max-width: 960px) {
  .pipeline-shell {
    flex-direction: column;
  }

  .pipeline-side-panel {
    flex: none;
    padding-right: 0;
    padding-bottom: 12px;
    border-right: none;
    border-bottom: 1px solid var(--el-border-color-light);
  }
}
</style>
