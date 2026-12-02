<template>
  <GroupLayoutShell
    :menu-groups="menuGroups"
    :default-openeds="defaultOpeneds"
    :badge-counts="badgeCounts"
    page-scroll
  >
    <!--
    <template #content-top>
      <AutomationWorkflowHeader />
    </template>
    -->
  </GroupLayoutShell>
</template>

<script setup>
import { computed, onMounted } from 'vue'
import { MENU_CONFIG } from '@/config/menu.config.js'
import { getGroupMenuConfig } from '@/config/module-nav.config.js'
import GroupLayoutShell from './GroupLayoutShell.vue'
import { provideCurrentGroupModuleCode } from './useGroupLayoutContext.js'
import { useReviewCountStore } from '@/stores/useReviewCountStore.js'

const menuGroups = computed(() =>
  getGroupMenuConfig('automation', MENU_CONFIG).flatMap(group => {
    if (group.code !== 'auto-workbench' || group.children.length <= 1) return [group]

    return group.children.map(item => ({
      code: `${group.code}-${item.key}`,
      name: item.label,
      icon: item.icon || group.icon,
      children: [item]
    }))
  })
)
const defaultOpeneds = [
  'jao',
  'gfs',
  'cmd',
  'task-scheduler',
  'run-records',
  'review-center',
  'flow'
]

provideCurrentGroupModuleCode('jao')

const reviewStore = useReviewCountStore()

const badgeCounts = computed(() => ({
  'auto-workbench-pipelines::pipelines': reviewStore.pipelineReviewCount,
  'auto-workbench::pipelines': reviewStore.pipelineReviewCount,
  'review-center::approvals': reviewStore.approvalCount,
  'review-center::review': reviewStore.commandCount,
  'review-center::scriptReview': reviewStore.scriptCount
}))

onMounted(() => {
  reviewStore.fetchAll()
})
</script>
