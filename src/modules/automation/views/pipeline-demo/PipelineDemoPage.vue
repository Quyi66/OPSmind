<template>
  <div class="ops-page-layout pipeline-page">
    <!-- ==================== 1. 流水线列表主视图 ==================== -->
    <template v-if="!pipeline">
      <div class="pipeline-shell">
        <!-- 左侧分组导航栏（对齐 JobSchedulePage 扁平侧栏风格） -->
        <aside class="pipeline-side-panel" aria-label="流水线分组导航">
          <div class="pipeline-side-header">
            <h3 class="pipeline-side-title">流水线分组</h3>
            <span v-if="remoteStats?.total != null" class="pipeline-side-count">共 {{ remoteStats.total }} 条</span>
          </div>

          <div class="pipeline-side-scroll">
            <button
              type="button"
              class="pipeline-group-item"
              :class="{ active: activeGroup === 'all' }"
              @click="selectGroup('all')"
            >
              <i class="fas fa-th-large" aria-hidden="true" />
              <span>全部流水线</span>
              <em>{{ remoteStats?.total ?? '—' }}</em>
            </button>

            <button
              type="button"
              class="pipeline-group-item"
              :class="{ active: activeGroup === 'starred' }"
              @click="selectGroup('starred')"
            >
              <i class="fas fa-star" aria-hidden="true" />
              <span>我收藏的流水线</span>
              <em>{{ remoteStats?.favorite ?? '—' }}</em>
            </button>

            <div class="pipeline-side-section">
              <header class="pipeline-side-section__head">
                <span>业务分组</span>
                <el-button
                  text
                  type="primary"
                  size="small"
                  class="pipeline-side-add-btn"
                  title="新建分组"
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
                    title="分组操作"
                    @click.stop
                  >
                    <i class="fas fa-ellipsis-v" aria-hidden="true" />
                  </button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item command="edit">编辑 / 排序</el-dropdown-item>
                      <el-dropdown-item command="delete" divided>删除分组</el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </div>
              <span v-if="remoteStats" class="pipeline-side-empty">
                未分组 {{ remoteStats.ungrouped ?? '—' }} 条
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
              <span>回收站</span>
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
            <el-button link type="primary" @click="refreshPipelineList">重新加载</el-button>
          </el-alert>

          <div class="ops-filter-bar pipeline-filter-bar">
            <el-form inline size="small" @submit.prevent>
              <el-form-item label="当前分组">
                <span class="pipeline-current-group">
                  {{ groupTitle }}
                  <el-tag v-if="currentGroup" size="small" effect="plain" type="info">
                    {{ currentGroup.kind === 'static' ? '静态' : '动态' }}
                  </el-tag>
                </span>
              </el-form-item>
              <el-form-item v-if="remoteMeta.tags.length" label="标签">
                <el-select v-model="listTag" clearable style="width: 120px" placeholder="全部标签">
                  <el-option v-for="t in remoteMeta.tags" :key="t" :label="t" :value="t" />
                </el-select>
              </el-form-item>
              <el-form-item label="状态">
                <el-select
                  v-model="listStatuses"
                  multiple
                  collapse-tags
                  clearable
                  style="width: 185px"
                  placeholder="全部状态"
                >
                  <el-option label="运行中" value="RUNNING" />
                  <el-option label="待审核" value="REVIEWING" />
                  <el-option label="成功" value="SUCCEEDED" />
                  <el-option label="失败" value="FAILED" />
                  <el-option label="已取消" value="CANCELED" />
                  <el-option label="未运行" value="NONE" />
                </el-select>
              </el-form-item>
              <el-form-item label="关键词">
                <el-input
                  v-model.trim="search"
                  clearable
                  style="width: 220px"
                  placeholder="搜索流水线"
                  @keyup.enter="searchPipelines"
                  @clear="searchPipelines"
                >
                  <template #prefix><i class="fas fa-search" aria-hidden="true" /></template>
                </el-input>
              </el-form-item>
              <el-form-item>
                <el-button type="primary" size="small" :loading="remote.loadingList.value" @click="searchPipelines">
                  查询
                </el-button>
                <el-button size="small" @click="resetFilters">重置</el-button>
              </el-form-item>
            </el-form>
          </div>

          <div class="ops-action-bar">
            <el-button v-if="activeGroup !== 'recycle'" type="primary" size="small" @click="openCreateDialog">
              <i class="fas fa-plus me-1" aria-hidden="true" />
              新建流水线
            </el-button>
            <el-button v-if="activeGroup !== 'recycle'" size="small" @click="triggerJsonImport">
              导入 JSON
            </el-button>
            <el-button
              v-if="activeGroup !== 'recycle'"
              size="small"
              :type="todoReviews.length ? 'warning' : 'default'"
              :plain="todoReviews.length > 0"
              @click="openTodoReviews"
            >
              <i class="fas fa-user-check me-1" aria-hidden="true" />
              我的待审核 ({{ todoReviews.length }})
            </el-button>
            <el-button size="small" @click="globalLogsDrawerVisible = true">
              <i class="fas fa-history me-1" aria-hidden="true" />
              操作记录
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
              移动到分组 ({{ selectedPipelineIds.length }})
            </el-button>
            <el-button
              v-if="activeGroup !== 'recycle' && selectedPipelineIds.length"
              size="small"
              type="danger"
              plain
              @click="batchSoftDelete"
            >
              移入回收站 ({{ selectedPipelineIds.length }})
            </el-button>

            <span style="flex: 1" />

            <el-button-group size="small">
              <el-button
                :type="viewMode === 'table' ? 'primary' : 'default'"
                title="列表视图"
                @click="viewMode = 'table'"
              >
                <i class="fas fa-list" aria-hidden="true" />
              </el-button>
              <el-button
                :type="viewMode === 'card' ? 'primary' : 'default'"
                title="卡片视图"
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
              title="刷新流水线列表"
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
              empty-text="回收站暂无已删除流水线"
            >
              <el-table-column label="流水线名称" min-width="220">
                <template #default="{ row }">{{ row.item.name }}</template>
              </el-table-column>
              <el-table-column label="负责人" width="120">
                <template #default="{ row }">{{ row.item.owner || '—' }}</template>
              </el-table-column>
              <el-table-column label="删除时间" width="160">
                <template #default="{ row }">{{ formatTime(row.item.deletedAt) }}</template>
              </el-table-column>
              <el-table-column label="操作" width="160" fixed="right">
                <template #default="{ row }">
                  <div class="pipeline-row-actions">
                    <el-button text type="primary" size="small" @click="restorePipeline(row.item)">恢复</el-button>
                    <el-button text type="danger" size="small" @click="permanentDeletePipeline(row.item)">彻底删除</el-button>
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
              empty-text="没有符合条件的流水线"
              @selection-change="onSelectionChange"
            >
              <el-table-column type="selection" width="44" />
              <el-table-column label="流水线名称" min-width="180">
                <template #default="{ row }">
                  <div class="pipeline-name-cell">
                    <div class="pipeline-name-top">
                      <button
                        type="button"
                        class="pipeline-star-btn"
                        :class="{ 'is-starred': row.item.starred }"
                        title="收藏/取消收藏"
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
                        {{ row.item.flowId ? 'JAO 流程' : (PIPELINE_SCENES[row.item.scene]?.label || '通用运维') }}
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

              <el-table-column label="状态" width="96">
                <template #default="{ row }">
                  <el-tag
                    :type="row.item.enabled === false ? 'info' : 'success'"
                    size="small"
                    effect="plain"
                  >
                    {{ row.item.enabled === false ? '已停用' : '已启用' }}
                  </el-tag>
                </template>
              </el-table-column>

              <el-table-column label="最近执行" min-width="165">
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
                  <span v-else class="pipeline-sub-muted">未执行</span>
                </template>
              </el-table-column>

              <el-table-column label="构建状态" width="120">
                <template #default="{ row }">
                  <el-tag v-if="row.latest" :type="statusTagType(row.latest.status)" size="small" effect="plain">
                    {{ statusMeta(row.latest.status).label }}
                  </el-tag>
                  <span v-else class="pipeline-sub-muted">未执行</span>
                </template>
              </el-table-column>

              <el-table-column label="执行时间" min-width="130">
                <template #default="{ row }">
                  <template v-if="row.latest">
                    <div>{{ formatTime(row.latest.createdAt) }}</div>
                    <small class="pipeline-sub-muted">
                      耗时 {{ row.latest.startedAt ? formatDuration((row.latest.endedAt || now) - row.latest.startedAt) : '—' }}
                    </small>
                  </template>
                  <span v-else class="pipeline-sub-muted">—</span>
                </template>
              </el-table-column>

              <el-table-column label="最近修改" min-width="120">
                <template #default="{ row }">
                  <div>{{ row.item.owner || 'admin' }}</div>
                  <small class="pipeline-sub-muted">{{ formatTime(row.item.updatedAt) }}</small>
                </template>
              </el-table-column>

              <el-table-column label="操作" width="140" fixed="right">
                <template #default="{ row }">
                  <div class="pipeline-row-actions">
                    <el-button
                      text
                      type="primary"
                      size="small"
                      :disabled="row.item.enabled === false"
                      @click="openRunPreview(row.item, 'manual')"
                    >
                      执行
                    </el-button>
                    <el-button text type="primary" size="small" @click="navigate(row.id, 'editor')">
                      编排
                    </el-button>
                    <el-dropdown trigger="click" @command="cmd => handleRowCommand(cmd, row.item)">
                      <el-button text type="primary" size="small">
                        更多
                        <i class="fas fa-chevron-down" style="margin-left: 3px; font-size: 10px" aria-hidden="true" />
                      </el-button>
                      <template #dropdown>
                        <el-dropdown-menu>
                          <el-dropdown-item command="editMeta">编辑信息</el-dropdown-item>
                          <el-dropdown-item v-if="row.item.isRemote" command="toggleEnabled">
                            {{ row.item.enabled === false ? '启用流水线' : '停用流水线' }}
                          </el-dropdown-item>
                          <el-dropdown-item command="copy">复制为</el-dropdown-item>
                          <el-dropdown-item command="export">导出 JSON</el-dropdown-item>
                          <el-dropdown-item v-if="!row.item.flowId" command="delete" divided>移入回收站</el-dropdown-item>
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
                    {{ row.item.enabled === false ? '已停用' : '已启用' }}
                  </el-tag>
                  <el-tag
                    size="small"
                    effect="plain"
                    :type="PIPELINE_SCENES[row.item.scene]?.tagType || 'info'"
                  >
                    {{ PIPELINE_SCENES[row.item.scene]?.label || '通用运维' }}
                  </el-tag>
                </div>
              </header>
              <p class="pipeline-card__desc">{{ row.item.description || '暂无描述' }}</p>
              <div class="pipeline-card__progress">
                <PipelineStageProgress v-if="row.latest" :run="row.latest" />
                <span v-else class="pipeline-sub-muted">尚未执行构建</span>
              </div>
              <footer class="pipeline-card__foot">
                <span class="pipeline-sub-muted">{{ row.item.owner || 'admin' }} · v{{ row.item.remoteVersion }}</span>
                <div class="pipeline-row-actions">
                  <el-button size="small" @click="navigate(row.id, 'editor')">编排</el-button>
                  <el-button
                    type="primary"
                    size="small"
                    :disabled="row.item.enabled === false"
                    @click="openRunPreview(row.item, 'manual')"
                  >
                    执行
                  </el-button>
                </div>
              </footer>
            </article>
            <el-empty v-if="!pipelineRows.length" description="没有符合条件的流水线" :image-size="68" />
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
            <span class="pipeline-crumb-current">构建详情 #{{ run.number }}</span>
          </template>
        </div>

        <div class="pipeline-detail-ops">
          <el-button v-if="run" size="small" @click="navigate(pipeline.id, 'history')">
            <i class="fas fa-arrow-left me-1" aria-hidden="true" />
            返回构建历史
          </el-button>
          <el-button v-if="run" type="primary" size="small" @click="navigate(pipeline.id, 'editor')">编辑流水线</el-button>
          <el-button
            v-if="!run"
            type="primary"
            size="small"
            :disabled="!manualEnabled(pipeline)"
            @click="openRunPreview(pipeline, 'manual')"
          >
            <i class="fas fa-play me-1" aria-hidden="true" />
            执行
          </el-button>
        </div>
      </header>

      <!-- 构建详情页 -->
      <PipelineDemoRun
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
          <el-tab-pane label="执行历史" name="history" />
          <el-tab-pane label="编排流水线" name="editor" />
          <el-tab-pane label="操作记录" name="logs" />
        </el-tabs>

        <section v-if="activeTab === 'history'" class="pipeline-history-section">
          <template v-if="pipeline.flowId">
            <div class="pipeline-sub-bar">
              <h3>系统 JAO 流程实例记录</h3>
              <el-button size="small" :loading="flowLoading" @click="refreshSelectedFlow">刷新</el-button>
            </div>
            <el-table
              v-loading="flowLoading"
              :data="flowHistory || []"
              size="small"
              empty-text="暂无系统流程实例"
            >
              <el-table-column prop="name" label="实例名称" min-width="200" />
              <el-table-column label="状态" width="110">
                <template #default="{ row }">
                  <el-tag :type="statusTagType(row.status)" size="small" effect="plain">
                    {{ statusMeta(row.status).label }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column prop="createdBy" label="执行人" width="120" />
              <el-table-column label="开始时间" width="160">
                <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
              </el-table-column>
              <el-table-column label="操作" width="100">
                <template #default="{ row }">
                  <el-button text type="primary" size="small" @click="viewSystemInstance(row.id)">查看详情</el-button>
                </template>
              </el-table-column>
            </el-table>
          </template>

          <div class="pipeline-sub-bar">
            <h3>流水线构建历史 ({{ historyTotal }})</h3>
            <div class="pipeline-history-filters">
              <el-select
                v-model="historyStatus"
                size="small"
                style="width: 130px"
                placeholder="全部状态"
                @change="onHistoryStatusChange"
              >
                <el-option label="全部状态" value="" />
                <el-option v-for="st in runStatuses" :key="st" :label="statusMeta(st).label" :value="st" />
              </el-select>
            </div>
          </div>

          <el-table :data="filteredRuns" row-key="id" size="small" empty-text="暂无构建记录">
            <el-table-column label="构建号" min-width="190">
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
            <el-table-column label="状态" width="110">
              <template #default="{ row }">
                <el-tag :type="statusTagType(row.status)" size="small" effect="plain">
                  {{ statusMeta(row.status).label }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="触发方式" min-width="140">
              <template #default="{ row }">
                {{ TRIGGERS[row.trigger]?.label || row.trigger }} ({{ row.triggerUser || 'admin' }})
              </template>
            </el-table-column>
            <el-table-column prop="params.environment" label="目标主机 / 环境" min-width="180" show-overflow-tooltip />
            <el-table-column label="编排版本" width="90">
              <template #default="{ row }">v{{ row.version }}</template>
            </el-table-column>
            <el-table-column label="开始于" width="140">
              <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
            </el-table-column>
            <el-table-column label="耗时" width="100">
              <template #default="{ row }">
                {{ row.startedAt ? formatDuration((row.endedAt || now) - row.startedAt) : '—' }}
              </template>
            </el-table-column>
            <el-table-column label="备注" min-width="150" show-overflow-tooltip>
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

        <PipelineDemoEditor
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
          <el-form-item v-if="dialogType === 'create'" label="克隆自已有">
            <el-select
              v-model="form.sourceId"
              clearable
              filterable
              :loading="loadingPipelineOptions"
              placeholder="可选：克隆已有流水线编排"
              style="width: 100%"
              @visible-change="loadPipelineOptions"
            >
              <el-option v-for="item in pipelineOptions" :key="item.id" :label="item.name" :value="item.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="流水线名称" required>
            <el-input v-model.trim="form.name" maxlength="60" placeholder="请输入流水线名称" />
          </el-form-item>
          <el-form-item label="所属分组">
            <el-select
              v-model="form.groupName"
              filterable
              allow-create
              clearable
              default-first-option
              placeholder="选择已有分组或直接输入新分组名"
              style="width: 100%"
            >
              <el-option v-for="g in remoteGroupNames" :key="g" :label="g" :value="g" />
            </el-select>
          </el-form-item>
          <el-form-item label="标签">
            <el-input v-model.trim="form.tags" placeholder="多个标签用逗号分隔" />
          </el-form-item>
          <el-form-item label="描述">
            <el-input v-model.trim="form.description" type="textarea" :rows="2" />
          </el-form-item>
        </template>

        <template v-else-if="dialogType === 'group'">
          <el-form-item label="分组名称" required>
            <el-input v-model.trim="form.name" maxlength="64" placeholder="请输入分组名称（最多 64 字符）" />
          </el-form-item>
          <el-form-item label="排序值">
            <el-input-number
              v-model="form.sort"
              size="default"
              :min="0"
              :max="99999"
              style="width: 150px"
            />
            <span style="margin-left: 8px; font-size: 12px; color: var(--el-text-color-secondary)">
              数值越小越靠前
            </span>
          </el-form-item>
        </template>

        <template v-else-if="dialogType === 'moveGroup'">
          <el-form-item label="已选流水线">
            <span>{{ selectedPipelineIds.length }} 条</span>
          </el-form-item>
          <el-form-item label="目标分组">
            <el-select
              v-model="form.groupName"
              filterable
              allow-create
              clearable
              default-first-option
              placeholder="选择已有分组、输入新分组名，或留空移出分组"
              style="width: 100%"
            >
              <el-option v-for="g in remoteGroupNames" :key="g" :label="g" :value="g" />
            </el-select>
          </el-form-item>
        </template>
      </el-form>

      <el-alert v-if="formError" :title="formError" type="error" :closable="false" show-icon />
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button v-if="dialogType === 'group' && form.id" type="danger" plain @click="deleteGroup">
          删除分组
        </el-button>
        <el-button type="primary" :loading="submittingPipeline" @click="submitDialog">确定</el-button>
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
    <el-drawer v-model="todoDrawerVisible" title="我的待审核" size="560px" append-to-body>
      <el-table :data="todoReviews" size="small" empty-text="当前暂无待我审核的流水线阶段">
        <el-table-column label="流水线 / 构建" min-width="180">
          <template #default="{ row }">
            <strong>{{ row.pipelineName }}</strong>
            <span style="margin-left: 6px; color: var(--el-text-color-secondary)">#{{ row.buildNo }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="stageName" label="待审阶段" width="120" show-overflow-tooltip />
        <el-table-column label="截止时间" width="130">
          <template #default="{ row }">{{ formatTime(row.deadline) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="84" fixed="right">
          <template #default="{ row }">
            <el-button text type="primary" size="small" @click="goToTodoReview(row)">去审核</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-drawer>

    <!-- 全局流水线操作记录抽屉（对应 GET /logs） -->
    <el-drawer
      v-model="globalLogsDrawerVisible"
      title="流水线操作记录"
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
import PipelineDemoEditor from './PipelineDemoEditor.vue'
import PipelineDemoRun from './PipelineDemoRun.vue'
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
  restartRun,
  retryFailedTask,
  statusMeta,
  statusTagType,
  TRIGGERS
} from './pipelineDemoModel.js'
import { usePipelineWorkspace } from './pipelineWorkspace.js'
import { usePipelineDemoSources } from './pipelineDemoSources.js'
import { usePipelineRemote } from './usePipelineRemote.js'
import { extractPipelineErrorMessage, fetchAllPipelines } from '@/modules/automation/api/pipeline'
import './pipeline-demo.css'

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
} = usePipelineDemoSources()

const route = useRoute()
const router = useRouter()
const currentLogin = authService.getCurrentUser()?.login || 'admin'
const data = usePipelineWorkspace(currentLogin)

const now = ref(Date.now())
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
const builtInGroupTitles = {
  all: '全部流水线',
  starred: '我收藏的流水线',
  recycle: '回收站'
}

const activeGroup = computed(() => {
  const q = String(route.query.group || '')
  if (currentGroup.value) return currentGroup.value.id
  if (q.startsWith('group:') && q.length > 6) return q
  if (Object.prototype.hasOwnProperty.call(builtInGroupTitles, q)) return q
  return 'all'
})

const groupTitle = computed(() => {
  if (activeGroup.value.startsWith('group:')) return activeGroup.value.slice(6)
  return currentGroup.value?.name || builtInGroupTitles[activeGroup.value] || '全部流水线'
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
  const fallback = buildId ? '关联构建已不可用' : '流水线已不可用'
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
    navigate(targetPipelineId, 'history', buildId ? detail.id : undefined)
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
  if (dialogType.value === 'editMeta') return '编辑流水线信息'
  if (dialogType.value === 'moveGroup') return '批量移动到分组'
  if (dialogType.value === 'group') return form.value.id ? '编辑分组' : '新建分组'
  return '新建流水线'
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
          ElMessage.error(extractPipelineErrorMessage(err, '加载流水线详情失败'))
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
    ElMessage.error(extractPipelineErrorMessage(err, '加载可选流水线失败'))
  } finally {
    loadingPipelineOptions.value = false
  }
}

async function handleToggleFavorite(item) {
  if (item.isRemote) {
    try {
      const next = await remote.toggleRemoteFavorite(item)
      refreshPipelineList()
      ElMessage.success(next ? '已收藏流水线' : '已取消收藏')
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, '更新收藏状态失败'))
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
  router.push({ name: 'automation-pipeline-demo', query })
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
      `确认删除分组「${group.name}」？组内流水线（含回收站）将自动变为未分组，不会被删除。`,
      '删除分组',
      { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' }
    )
    await remote.deleteRemoteGroup(group.id)
    dialogVisible.value = false
    if (activeGroup.value === `group:${group.name}`) {
      selectGroup('all')
    } else {
      refreshPipelineList()
    }
    ElMessage.success('分组已删除')
  } catch (err) {
    if (err && err !== 'cancel') {
      ElMessage.error(extractPipelineErrorMessage(err, '删除分组失败'))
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
      formError.value = '请输入流水线名称。'
      return
    }
    submittingPipeline.value = true
    formError.value = ''
    try {
      let config
      if (sourceId) {
        const version = latestVersion(await remote.loadPipelineDetail(sourceId))
        if (!version?.config) {
          formError.value = '所选流水线暂无可克隆版本。'
          return
        }
        config = clone(version.config)
      } else {
        // 后端校验新建流水线至少包含 1 个 Stage -> 1 个 Job -> 1 个合法 Task（默认用 wait 插件避免强依赖 hosts/jobId）
        config = makeConfig([
          makeStage('阶段 1', [
            makeJob(
              '执行作业',
              [
                makeTask('wait-window', '初始等待步骤', '', {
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
      ElMessage.success('流水线创建成功')
    } catch (err) {
      formError.value = extractPipelineErrorMessage(err, '创建流水线失败，请检查后端服务是否可用')
    } finally {
      submittingPipeline.value = false
    }
  } else if (dialogType.value === 'editMeta') {
    if (submittingPipeline.value) return
    const target = editingMetaTarget.value
    const { name, groupName, tags, description } = form.value
    if (!name) {
      formError.value = '请输入流水线名称。'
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
      ElMessage.success('流水线信息已更新')
    } catch (err) {
      formError.value = extractPipelineErrorMessage(err, '更新流水线信息失败')
    } finally {
      submittingPipeline.value = false
    }
  } else if (dialogType.value === 'group') {
    if (submittingPipeline.value) return
    const name = String(form.value.name || '').trim()
    if (!name) {
      formError.value = '请填写分组名称。'
      return
    }
    if (name.length > 64) {
      formError.value = '分组名称不能超过 64 个字符。'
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
        ElMessage.success('分组已更新')
      } else {
        await remote.createRemoteGroup({ name, sort })
        dialogVisible.value = false
        ElMessage.success('分组已创建')
      }
    } catch (err) {
      formError.value = extractPipelineErrorMessage(err, '保存分组失败')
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
        groupName ? `已将 ${moved} 条流水线移入分组「${groupName}」` : `已将 ${moved} 条流水线移出分组`
      )
    } catch (err) {
      formError.value = extractPipelineErrorMessage(err, '移动分组失败')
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
      ElMessage.error(extractPipelineErrorMessage(err, '加载流水线编排失败'))
      return
    }
  }
  if (item.flowId && !item.versions.length) {
    await loadFlow(item.flowId)
    item = findPipeline(item.id) || item
  }
  const cfg = latestVersion(item)?.config
  if (!cfg || !cfg.stages?.length) {
    ElMessage.info('当前流水线尚未编排阶段，请先进入编排页添加阶段和步骤')
    return
  }
  if (item.enabled === false || cfg.settings?.disabled) {
    ElMessage.warning('该流水线已被停用，请先启用后再执行')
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
  const hint = customHint || `检测到 ${conflictCount} 个冲突的在途构建（${conflictNames}）。`
  await ElMessageBox.prompt(
    `${hint}确认后可同时执行，请输入「确认继续并行启动」以放行「${pipelineName}」。`,
    '并行执行确认',
    {
      type: 'warning',
      confirmButtonText: '确认并行执行',
      cancelButtonText: '取消',
      inputPlaceholder: '请输入：确认继续并行启动',
      inputValidator: val =>
        String(val || '').trim() === '确认继续并行启动'
          ? true
          : '请输入「确认继续并行启动」才能放行'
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
            const tag = c.samePipeline ? '同流水线' : '共享主机'
            return `「${c.pipelineName || item.name} #${c.buildNo || ''}（${tag}）」`
          })
          .join('、')
        const more = list.length > 3 ? ` 等 ${list.length} 个在途构建` : ''
        try {
          await confirmConcurrentLaunch(
            `${names}${more}`,
            list.length || 1,
            item.name,
            result.conflict.message ? `${result.conflict.message}${names ? `（${names}${more}）` : ''}。` : ''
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
        ElMessage.success(`已启动构建 #${result.build.number}`)
        navigate(item.id, 'history', result.build.id)
      } else if (result.conflict) {
        ElMessage.error(result.conflict.message || '流水线构建仍有冲突，请重试')
      }
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, '启动流水线构建失败'))
    }
    return
  }

  // 本地演示模式：对齐接口文档 3.2 冲突二次确认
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
        const tag = r.pipelineId === item.id ? '同流水线' : '主机环境交集'
        return `「${r.pipelineName} #${r.number}（${tag}）」`
      })
      .join('、')
    const more = conflicts.length > 3 ? ` 等 ${conflicts.length} 个在途构建` : ''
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
      ElMessage.success(action === 'APPROVE' ? '审核已通过' : '审核已驳回')
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, '提交审核失败'))
    }
    return
  }
  approveRun(targetRun, decision)
}

async function handleCancelRun(targetRun) {
  if (targetRun?.isRemote) {
    try {
      await remote.cancelRemoteBuild(targetRun.id, pipeline.value)
      ElMessage.success('构建已取消')
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, '取消构建失败'))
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
        ElMessage.success('已发起失败步骤重试')
      } catch (err) {
        ElMessage.error(extractPipelineErrorMessage(err, '重试构建失败'))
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
      ElMessage.success(`已保存编排版本 v${updated.remoteVersion || latestVersion(updated)?.number || 1}`)
      return updated
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, '保存流水线失败'))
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
  ElMessage.success(`已保存编排版本 v${number}`)
  return item
}

async function saveCustomPlugin(plugin) {
  if (remote.remoteAvailable.value) {
    try {
      await remote.saveRemoteComponent(plugin)
      ElMessage.success(`已保存组件「${plugin.name}」，可在任意流水线中直接复用`)
      return
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, '保存组件失败'))
      return
    }
  }
  if (!Array.isArray(data.value.customPlugins)) data.value.customPlugins = []
  const targetName = String(plugin?.name || '').trim().toLowerCase()
  if (
    !targetName ||
    data.value.customPlugins.some(item => String(item?.name || '').trim().toLowerCase() === targetName)
  ) {
    ElMessage.warning(`已存在同名组件「${plugin?.name || ''}」，请更换名称`)
    return
  }
  data.value.customPlugins.unshift(plugin)
  ElMessage.success(`已保存自定义组件「${plugin.name}」，可在任意流水线中直接复用`)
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
      ElMessage.warning('未找到该待审核构建对应的流水线')
      return
    }
    todoDrawerVisible.value = false
    navigate(targetPipelineId, 'history', item.buildId)
  } catch (err) {
    ElMessage.error(extractPipelineErrorMessage(err, '打开待审核构建失败'))
  }
}

async function handleRollbackVersion(versionNumber) {
  const item = pipeline.value
  if (!item?.isRemote) return
  try {
    const updated = await remote.rollbackRemoteVersion(item.id, versionNumber)
    ElMessage.success(`已回滚至 v${versionNumber}（已生成新版本 v${updated?.remoteVersion || versionNumber}）`)
  } catch (err) {
    ElMessage.error(extractPipelineErrorMessage(err, '回滚编排版本失败'))
  }
}

async function editCustomPlugin(plugin) {
  if (!plugin) return
  try {
    const { value } = await ElMessageBox.prompt('请输入新的组件名称', '重命名组件', {
      inputValue: plugin.name,
      inputValidator: val => (String(val || '').trim() ? true : '请输入组件名称')
    })
    const nextName = String(value || '').trim()
    if (!nextName || nextName === plugin.name) return
    if (plugin.isRemote) {
      await remote.updateRemoteComponent(plugin, { name: nextName })
      ElMessage.success('组件名称已更新')
      return
    }
    plugin.name = nextName
    ElMessage.success('组件名称已更新')
  } catch (err) {
    if (err && err !== 'cancel') {
      ElMessage.error(extractPipelineErrorMessage(err, '更新组件失败'))
    }
  }
}

async function deleteCustomPlugin(pluginId) {
  const remoteHit = (remote.remoteComponents.value || []).find(c => c.id === pluginId || c.remoteId === pluginId)
  if (remoteHit) {
    try {
      await remote.deleteRemoteComponent(remoteHit.remoteId || remoteHit.id)
      ElMessage.success('已删除组件')
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, '删除组件失败'))
    }
    return
  }
  if (!Array.isArray(data.value.customPlugins)) return
  data.value.customPlugins = data.value.customPlugins.filter(item => item.id !== pluginId)
  ElMessage.success('已删除自定义插件')
}

async function duplicatePipeline(item, configSnapshot) {
  if (item?.isRemote) {
    try {
      const copy = await remote.copyRemotePipeline(item.id, `${item.name}_copy`)
      refreshPipelineSidebar()
      navigate(copy.id, 'editor')
      ElMessage.success(`已复制为「${copy.name}」`)
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, '复制流水线失败'))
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
  ElMessage.success(`已复制为「${copy.name}」`)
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
      throw new Error('无效的流水线 JSON')
    }
    const importName = `${parsed.name || file.name.replace(/\.json$/i, '')}_导入`
    const importTags = Array.isArray(parsed.tags) ? parsed.tags : ['导入']

    const created = await remote.createRemotePipeline({
      name: importName,
      description: parsed.description || '从 JSON 导入的流水线',
      groupName: parsed.groupName || '',
      tags: importTags,
      config: importedConfig,
      rawModel
    })
    refreshPipelineSidebar()
    ElMessage.success(`已成功导入流水线「${created.name}」`)
    navigate(created.id, 'editor')
  } catch (err) {
    ElMessage.error(extractPipelineErrorMessage(err, 'JSON 导入失败'))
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
      `确认将选中的 ${remoteTargets.length} 条流水线移入回收站？关联的定时任务将同步停止，后续可在回收站中恢复。`,
      '批量移入回收站',
      { type: 'warning', confirmButtonText: '确认移入', cancelButtonText: '取消' }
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
      ElMessage.error(extractPipelineErrorMessage(err, `删除「${item.name}」失败`))
    }
  }
  if (deletedTotal > 0) {
    selectedPipelineIds.value = []
    refreshPipelineList()
    ElMessage.success(
      cronCleanup.succeeded > 0
        ? `已将 ${deletedTotal} 条流水线移入回收站，并停止 ${cronCleanup.succeeded} 条定时任务`
        : `已将 ${deletedTotal} 条流水线移入回收站`
    )
    reportCronCleanupProblems(cronCleanup, '停止')
  }
}

function reportCronCleanupProblems({ failed, lookupFailed }, action) {
  const problems = []
  if (lookupFailed) problems.push('部分关联定时任务未能查询')
  if (failed) problems.push(`${failed} 条关联定时任务未能${action}`)
  if (problems.length) ElMessage.warning(`${problems.join('，')}，请在定时任务页面检查`)
}

async function restorePipeline(item) {
  if (item.isRemote) {
    try {
      await remote.restoreRemotePipeline(item.id)
      refreshPipelineList()
      ElMessage.success(`已恢复流水线「${item.name}」`)
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, '恢复流水线失败'))
    }
    return
  }
  item.deletedAt = 0
  ElMessage.success(`已恢复流水线「${item.name}」`)
}

async function permanentDeletePipeline(item) {
  if (item.isRemote) {
    try {
      const crons = await remote.findPipelineCronJobs(item.id).catch(() => null)
      const cronNotice = crons?.length
        ? `该流水线还关联 ${crons.length} 条定时任务，彻底删除后将清理这些定时任务。`
        : crons ? '' : '彻底删除后将尝试清理关联的定时任务。'
      await ElMessageBox.confirm(
        `${cronNotice}确认彻底删除流水线「${item.name}」？此操作不可恢复。`,
        '彻底删除',
        { type: 'warning' }
      )
      await remote.deleteRemotePipeline(item.id, { force: true })
      const cleaned = await remote.cleanupPipelineCronJobs(item.id, { mode: 'delete', knownCrons: crons })
      refreshPipelineList()
      ElMessage.success(
        cleaned.succeeded > 0
          ? `已彻底删除流水线及关联的 ${cleaned.succeeded} 条定时任务`
          : '已彻底删除'
      )
      reportCronCleanupProblems(cleaned, '删除')
    } catch (err) {
      if (err !== 'cancel' && err !== 'close') {
        ElMessage.error(extractPipelineErrorMessage(err, '彻底删除失败'))
      }
    }
    return
  }
  data.value.pipelines = data.value.pipelines.filter(p => p.id !== item.id)
  ElMessage.success('已彻底删除')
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
      ElMessage.error(extractPipelineErrorMessage(err, '导出流水线失败'))
    }
  } else if (cmd === 'toggleEnabled' && item.isRemote) {
    try {
      const next = item.enabled === false
      await remote.toggleRemoteEnabled(item, next)
      if (!next) {
        const cleaned = await remote.cleanupPipelineCronJobs(item.id)
        ElMessage.success(
          cleaned.succeeded > 0
            ? `流水线已停用，并同步停止关联的 ${cleaned.succeeded} 条定时任务`
            : '流水线已停用'
        )
        reportCronCleanupProblems(cleaned, '停止')
      } else {
        ElMessage.success('流水线已启用')
      }
    } catch (err) {
      ElMessage.error(extractPipelineErrorMessage(err, '更新启停状态失败'))
    }
  } else if (cmd === 'delete') {
    if (item.isRemote) {
      try {
        await remote.deleteRemotePipeline(item.id, { force: false })
        const cleaned = await remote.cleanupPipelineCronJobs(item.id)
        refreshPipelineList()
        ElMessage.success(
          cleaned.succeeded > 0
            ? `已移入回收站，并同步停止关联的 ${cleaned.succeeded} 条定时任务`
            : '已移入回收站'
        )
        reportCronCleanupProblems(cleaned, '停止')
      } catch (err) {
        ElMessage.error(extractPipelineErrorMessage(err, '移入回收站失败'))
      }
      return
    }
    item.deletedAt = Date.now()
    ElMessage.success('已移入回收站')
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
