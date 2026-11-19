<template>
  <GroupLayoutShell :menu-groups="menuGroups" :default-openeds="defaultOpeneds" :badge-counts="badgeCounts" />
</template>

<script setup>
import { computed } from 'vue'
import { useAuth } from '@/core/auth'
import { MENU_CONFIG } from '@/config/menu.config.js'
import { getGroupMenuConfig } from '@/config/module-nav.config.js'
import { providePatchApprovalBadge } from '@/modules/patches/composables/usePatchApprovalBadge'
import GroupLayoutShell from './GroupLayoutShell.vue'
import { provideCurrentGroupModuleCode } from './useGroupLayoutContext.js'

const menuGroups = computed(() => getGroupMenuConfig('patch-testing', MENU_CONFIG))
const defaultOpeneds = ['patches', 'windows-patches']

provideCurrentGroupModuleCode('patches')

const { user } = useAuth()
const canShowApprovalBadge = computed(() => {
  const installationMenu = menuGroups.value.find(group => group.code === 'patches')
    ?.children.find(item => item.key === 'installManage')
  return user.value?.login === 'admin' && Boolean(installationMenu?.children?.some(item => item.key === 'installTasks'))
})
const pendingApprovalCount = providePatchApprovalBadge(canShowApprovalBadge)

const badgeCounts = computed(() => ({
  'patches::installManage::installTasks': canShowApprovalBadge.value ? pendingApprovalCount.value : 0
}))
</script>
