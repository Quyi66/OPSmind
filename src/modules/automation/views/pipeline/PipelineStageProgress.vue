<template>
  <div v-if="stages.length" class="pd-stage-progress">
    <div class="pd-stage-progress__summary">
      <span class="pd-stage-progress__count">
        <strong>{{ passed }}/{{ stages.length }}</strong>
        {{ t('pipelineRun.stage.passed') }}
      </span>
      <span
        v-if="current"
        class="pd-stage-progress__focus"
        :class="`pd-state--${current.status}`"
        :title="current.label"
      >
        {{ current.label }}
      </span>
      <span v-else-if="run.status === 'queued'" class="pd-muted">{{ statusMeta('queued').label }}</span>
    </div>

    <ol class="pd-stage-progress__track" :aria-label="t('pipelineRun.stage.heading')">
      <li v-for="stage in visibleStages" :key="stage.id">
        <span
          class="pd-stage-progress__marker"
          :class="`pd-state--${stage.status}`"
          :title="stage.label"
          :aria-label="stage.label"
          role="img"
        >
          <i :class="['fas', statusIcon(stage.status)]" aria-hidden="true" />
        </span>
      </li>
      <li
        v-if="hiddenStages.length"
        class="pd-stage-progress__extra"
        :title="hiddenLabels"
        :aria-label="hiddenLabels"
      >
        +{{ hiddenStages.length }}
      </li>
    </ol>
  </div>
  <el-tag v-else :type="statusTagType(run?.status)" size="small" effect="plain">
    {{ statusMeta(run?.status).label }}
  </el-tag>
</template>

<script setup>
import { computed } from 'vue'
import { t } from '@/core/i18n'
import { stageStatus, statusIcon, statusMeta, statusTagType } from './pipelineModel.js'

const props = defineProps({ run: { type: Object, required: true } })
const stages = computed(() => {
  const list = props.run?.snapshot?.stages || props.run?.stages || []
  return list.map((stage, index) => {
    const status = stage.status || stageStatus(props.run, index)
    return { id: stage.id, status, label: `${statusMeta(status).label} · ${stage.name}` }
  })
})
const passed = computed(() => stages.value.filter(stage => stage.status === 'success').length)
const current = computed(() =>
  stages.value.find(stage => ['running', 'approval', 'failed', 'canceled'].includes(stage.status))
)
const visibleStages = computed(() => stages.value.slice(0, 6))
const hiddenStages = computed(() => stages.value.slice(6))
const hiddenLabels = computed(() => hiddenStages.value.map(stage => stage.label).join('\n'))
</script>
