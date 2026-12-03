<template>
  <ol class="pd-flow-track" :aria-label="t('pipelineRun.stage.track')">
    <li v-for="(stage, index) in stages" :key="stage.id" class="pd-flow-track__item">
      <button
        class="pd-flow-node"
        :class="{ 'is-selected': selectedId === stage.id }"
        type="button"
        :aria-pressed="selectedId === stage.id"
        @click="emit('select', stage.id)"
      >
        <span v-if="statuses" class="pd-flow-node__mark" :class="`pd-state--${statuses[index]}`">
          <i :class="['fas', statusIcon(statuses[index])]" aria-hidden="true" />
        </span>
        <span v-else class="pd-flow-node__mark" aria-hidden="true">{{ index + 1 }}</span>
        <span class="pd-flow-node__text">
          <strong :title="stage.name">{{ stage.name || t('pipelineRun.stage.unnamed') }}</strong>
          <span v-if="statuses" :class="`pd-state--${statuses[index]}`">
            {{ statusMeta(statuses[index]).label }} · {{ t('pipelineRun.stage.steps', { count: stepCount(stage) }) }}
          </span>
          <span v-else>
            {{ t('pipelineRun.stage.jobs', { count: stage.jobs.length }) }}
            <span v-if="stage.approval">· {{ t('pipelineRun.stage.manualApproval') }}</span>
          </span>
        </span>
      </button>
    </li>
  </ol>
</template>

<script setup>
import { t } from '@/core/i18n'
import { statusIcon, statusMeta, stepCount } from './pipelineModel.js'

defineProps({
  stages: { type: Array, required: true },
  selectedId: { type: String, required: true },
  statuses: { type: Array, default: null }
})
const emit = defineEmits(['select'])
</script>
