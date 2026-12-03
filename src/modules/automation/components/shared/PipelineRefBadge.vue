<template>
  <el-popover
    v-if="uniquePipelines.length > 0"
    placement="bottom-start"
    :width="360"
    trigger="click"
  >
    <template #reference>
      <el-button
        size="small"
        type="primary"
        plain
        class="pipeline-ref-badge"
        @click.stop
      >
        <i class="fas fa-stream" aria-hidden="true" />
        {{ t('pipeline.references.usage', { count: uniquePipelines.length }) }}
      </el-button>
    </template>

    <div class="pipeline-ref-popover">
      <div class="pipeline-ref-popover__head">
        <strong>{{ t('pipeline.references.title', { count: uniquePipelines.length }) }}</strong>
      </div>
      <ul class="pipeline-ref-popover__list">
        <li
          v-for="item in uniquePipelines"
          :key="item.pipelineId"
          class="pipeline-ref-popover__item"
        >
          <div class="pipeline-ref-popover__main">
            <el-button
              text
              type="primary"
              size="small"
              class="pipeline-ref-popover__link"
              @click="openPipeline(item.pipelineId)"
            >
              {{ item.pipelineName || item.pipelineId }}
            </el-button>
            <el-tag
              v-if="item.enabled === false"
              size="small"
              type="info"
              effect="plain"
            >
              {{ t('pipeline.references.disabled') }}
            </el-tag>
          </div>
          <div class="pipeline-ref-popover__paths">
            <span
              v-for="path in item.paths"
              :key="path"
              class="pipeline-ref-popover__path"
              :title="path"
            >
              {{ path }}
            </span>
          </div>
        </li>
      </ul>
    </div>
  </el-popover>
</template>

<script setup>
import { t } from '@/core/i18n'
import { computed } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  references: {
    type: Array,
    default: () => []
  }
})

const router = useRouter()

const uniquePipelines = computed(() => {
  const map = new Map()
  ;(props.references || []).forEach(ref => {
    if (!ref?.pipelineId) return
    const existing = map.get(ref.pipelineId)
    if (existing) {
      if (ref.path && !existing.paths.includes(ref.path)) {
        existing.paths.push(ref.path)
      }
    } else {
      map.set(ref.pipelineId, {
        pipelineId: ref.pipelineId,
        pipelineName: ref.pipelineName || ref.pipelineId,
        enabled: ref.enabled,
        paths: ref.path ? [ref.path] : []
      })
    }
  })
  return Array.from(map.values())
})

function openPipeline(pipelineId) {
  router.push({
    name: 'automation-pipelines',
    query: { pipeline: pipelineId, view: 'editor' }
  })
}
</script>

<style scoped lang="scss">
.pipeline-ref-badge {
  height: 20px;
  margin-left: 6px;
  padding-inline: 7px;
  vertical-align: middle;

  i {
    margin-right: 4px;
    font-size: 11px;
  }
}

.pipeline-ref-popover__head {
  padding-bottom: 8px;
  margin-bottom: 8px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  font-size: 13px;
  color: var(--el-text-color-primary);
}

.pipeline-ref-popover__list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 240px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pipeline-ref-popover__item {
  padding: 6px 8px;
  border-radius: 6px;
  background: var(--el-fill-color-lighter);
}

.pipeline-ref-popover__main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.pipeline-ref-popover__link {
  padding: 0;
  height: auto;
  font-weight: 500;
}

.pipeline-ref-popover__paths {
  margin-top: 4px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.pipeline-ref-popover__path {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11px;
  color: var(--el-text-color-secondary);
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
  padding: 1px 6px;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
