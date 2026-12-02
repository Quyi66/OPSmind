<template>
  <ol class="pd-flow-track" aria-label="流水线阶段顺序">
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
          <strong :title="stage.name">{{ stage.name || '未命名阶段' }}</strong>
          <span v-if="statuses" :class="`pd-state--${statuses[index]}`">
            {{ STATUSES[statuses[index]] }} · {{ stepCount(stage) }} 个步骤
          </span>
          <span v-else>
            {{ stage.jobs.length }} 个作业
            <span v-if="stage.approval">· 人工审批</span>
          </span>
        </span>
      </button>
    </li>
  </ol>
</template>

<script setup>
import { STATUSES, statusIcon, stepCount } from './pipelineDemoModel.js'

defineProps({
  stages: { type: Array, required: true },
  selectedId: { type: String, required: true },
  statuses: { type: Array, default: null }
})
const emit = defineEmits(['select'])
</script>
