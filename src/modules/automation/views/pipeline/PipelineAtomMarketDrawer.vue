<template>
  <!-- 顶部横向拖拽插件栏 -->
  <section v-if="horizontal && dragMode" v-show="visible" class="bk-atom-top-bar">
    <div class="bk-atom-top-bar__head">
      <div class="bk-atom-top-bar__cats">
        <span class="bk-atom-top-bar__label">
          <i class="fas fa-th-large" aria-hidden="true" />
          {{ t('pipelineEditor.pluginCards') }}
        </span>
        <button
          v-for="cat in visibleCategories"
          :key="cat.key"
          type="button"
          class="bk-atom-cat-btn bk-atom-cat-btn--compact"
          :class="{ 'is-active': activeCategory === cat.key }"
          @click="activeCategory = cat.key"
        >
          <span>{{ cat.label }}</span>
          <em>{{ categoryCount(cat.key) }}</em>
        </button>
      </div>

      <div class="bk-atom-top-bar__right">
        <el-input
          v-model.trim="keyword"
          clearable
          size="small"
          class="bk-atom-top-search"
          :placeholder="t('pipelineEditor.searchPlugins')"
        >
          <template #prefix><i class="fas fa-search" aria-hidden="true" /></template>
        </el-input>
        <button
          type="button"
          class="bk-atom-top-collapse"
          :title="t('pipelineEditor.collapsePluginBar')"
          @click="emit('collapse')"
        >
          <i class="fas fa-chevron-up" aria-hidden="true" />
          {{ t('pipelineEditor.collapse') }}
        </button>
      </div>
    </div>

    <div class="bk-atom-top-cards">
      <div
        v-for="atom in filteredAtoms"
        :key="atom.atomCode"
        class="bk-atom-chip"
        :class="{ 'is-dragging': draggingAtomCode === atom.atomCode }"
        draggable="true"
        @dragstart="onAtomDragStart($event, atom)"
        @dragend="onAtomDragEnd"
      >
        <span class="bk-atom-chip__grip" :title="t('pipelineEditor.dragToNode')">
          <i class="fas fa-grip-vertical" aria-hidden="true" />
        </span>
        <span class="bk-atom-chip__icon" :style="{ background: atom.color }">
          <i :class="['fas', atom.icon]" aria-hidden="true" />
        </span>
        <span class="bk-atom-chip__name" :title="atom.name">{{ atom.name }}</span>
        <button
          v-if="atom.isCustom"
          type="button"
          draggable="false"
          class="bk-atom-chip__del"
          :title="t('pipelineEditor.renameComponent')"
          @click.stop="emit('edit-custom-plugin', atom)"
        >
          <i class="fas fa-pen" aria-hidden="true" style="font-size: 10px" />
        </button>
        <button
          v-if="atom.isCustom"
          type="button"
          draggable="false"
          class="bk-atom-chip__del"
          :title="t('pipelineEditor.removeCustomPlugin')"
          @click.stop="emit('delete-custom-plugin', atom.id)"
        >
          <i class="fas fa-times" aria-hidden="true" />
        </button>
      </div>
      <span v-if="!filteredAtoms.length" class="bk-atom-top-empty">{{ t('pipelineEditor.noMatchingPlugins') }}</span>
    </div>
  </section>

  <component
    v-else-if="!inline || visible"
    :is="inline ? 'aside' : ElDrawer"
    v-bind="shellBindProps"
  >
    <div class="bk-drawer-shell">
      <div v-if="!hideHeader" class="bk-drawer-header">
        <div class="bk-drawer-title">
          <div class="bk-drawer-title__top">
            <el-button
              v-if="canBack"
              size="small"
              text
              type="primary"
              style="padding: 0 4px"
              @click="emit('back')"
            >
              <i class="fas fa-arrow-left" style="margin-right: 4px" aria-hidden="true" />
              {{ t('pipelineEditor.backToConfig') }}
            </el-button>
            <strong>{{ t(marketHeadingKey) }}</strong>
            <el-tag v-if="dragMode" size="small" type="primary" effect="plain">
              {{ t('pipelineEditor.dragToCanvas') }}
            </el-tag>
          </div>
        </div>
        <el-button
          v-if="!dragMode"
          text
          circle
          size="small"
          :title="t('pipelineEditor.collapsePluginCatalog')"
          @click="emit('update:visible', false)"
        >
          <i class="fas fa-times" aria-hidden="true" />
        </el-button>
      </div>

      <div class="bk-atom-market" :class="{ 'is-inline': inline }">
        <aside class="bk-atom-nav">
          <button
            v-for="cat in visibleCategories"
            :key="cat.key"
            type="button"
            class="bk-atom-cat-btn"
            :class="{ 'is-active': activeCategory === cat.key }"
            @click="activeCategory = cat.key"
          >
            <i :class="['fas', cat.icon]" aria-hidden="true" />
            <span>{{ cat.label }}</span>
            <em>{{ categoryCount(cat.key) }}</em>
          </button>
        </aside>

        <div class="bk-atom-content">
          <div class="bk-atom-search">
            <el-input
              v-model.trim="keyword"
              clearable
              size="small"
              :placeholder="t('pipelineEditor.searchPluginNames')"
            >
              <template #prefix><i class="fas fa-search" aria-hidden="true" /></template>
            </el-input>
          </div>

          <div class="bk-atom-grid" :class="{ 'is-card-grid': dragMode }">
            <template v-if="dragMode">
              <div
                v-for="atom in filteredAtoms"
                :key="atom.atomCode"
                class="bk-atom-card"
                :class="{ 'is-dragging': draggingAtomCode === atom.atomCode }"
                draggable="true"
                @dragstart="onAtomDragStart($event, atom)"
                @dragend="onAtomDragEnd"
              >
                <div class="bk-atom-card__top">
                  <span class="bk-atom-item__icon bk-atom-item__icon--sm" :style="{ background: atom.color }">
                    <i :class="['fas', atom.icon]" aria-hidden="true" />
                  </span>
                  <span class="bk-atom-card__grip" :title="t('pipelineEditor.dragToLeftCanvas')">
                    <i class="fas fa-grip-vertical" aria-hidden="true" />
                  </span>
                </div>
                <strong class="bk-atom-card__name" :title="atom.name">{{ atom.name }}</strong>
                <span v-if="atom.isBundle" class="bk-atom-card__sub">{{ atom.bundlePreview }}</span>
              </div>
            </template>
            <template v-else>
              <article
                v-for="atom in filteredAtoms"
                :key="atom.atomCode"
                class="bk-atom-item"
                :class="{ 'is-current': atom.atomCode === currentAtomCode }"
              >
                <div class="bk-atom-item__top">
                  <span class="bk-atom-item__icon" :style="{ background: atom.color }">
                    <i :class="['fas', atom.icon]" aria-hidden="true" />
                  </span>
                  <div class="bk-atom-item__meta">
                    <div class="bk-atom-item__name-row">
                      <strong>{{ atom.name }}</strong>
                      <el-tag v-if="atom.isBundle" size="small" type="success" effect="plain">
                        {{ t('pipelineEditor.compositeComponent') }}
                      </el-tag>
                      <el-tag v-else-if="atom.isCustom" size="small" type="warning" effect="plain">
                        {{ t('pipelineEditor.myPlugins') }}
                      </el-tag>
                    </div>
                    <span>
                      {{
                        atom.isBundle
                          ? t('pipelineEditor.bundleContains', { steps: atom.bundlePreview })
                          : atom.isCustom
                            ? t('pipelineEditor.customReuse', { target: atom.defaultTarget || atom.baseAtomCode })
                            : `v${atom.version} · ${categoryLabel(atom.category)}`
                      }}
                    </span>
                  </div>
                  <el-button
                    v-if="atom.isCustom"
                    text
                    circle
                    size="small"
                    :title="t('pipelineEditor.deleteCustomPlugin')"
                    @click.stop="emit('delete-custom-plugin', atom.id)"
                  >
                    <i class="far fa-trash-alt" aria-hidden="true" />
                  </el-button>
                  <el-button
                    type="primary"
                    size="small"
                    :plain="atom.atomCode !== currentAtomCode"
                    @click="selectAtom(atom)"
                  >
                    {{ t(atom.atomCode === currentAtomCode ? 'pipelineEditor.inUse' : 'pipelineEditor.usePlugin') }}
                  </el-button>
                </div>
              </article>
            </template>
            <el-empty v-if="!filteredAtoms.length" :description="t('pipelineEditor.noMatchingPlugins')" :image-size="60" />
          </div>
        </div>
      </div>
    </div>
  </component>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { ElDrawer } from 'element-plus'
import { t } from '@/core/i18n'
import { ATOM_CATEGORIES, MARKET_ATOM_CATALOG } from './pipelineConstants.js'

const props = defineProps({
  visible: { type: Boolean, default: false },
  inline: { type: Boolean, default: false },
  dragMode: { type: Boolean, default: false },
  horizontal: { type: Boolean, default: false },
  hideHeader: { type: Boolean, default: false },
  canBack: { type: Boolean, default: false },
  currentAtomCode: { type: String, default: '' },
  customPlugins: { type: Array, default: () => [] }
})
const emit = defineEmits([
  'update:visible',
  'select',
  'back',
  'collapse',
  'atom-drag-start',
  'atom-drag-end',
  'edit-custom-plugin',
  'delete-custom-plugin'
])

const draggingAtomCode = ref('')
let dragRaf = 0

onBeforeUnmount(() => window.cancelAnimationFrame(dragRaf))

function onAtomDragStart(event, atom) {
  if (!props.dragMode) return
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'copy'
    event.dataTransfer.setData('text/plain', atom.atomCode)
  }
  window.cancelAnimationFrame(dragRaf)
  dragRaf = window.requestAnimationFrame(() => {
    draggingAtomCode.value = atom.atomCode
  })
  emit('atom-drag-start', atom)
}

function onAtomDragEnd() {
  window.cancelAnimationFrame(dragRaf)
  draggingAtomCode.value = ''
  emit('atom-drag-end')
}

const shellBindProps = computed(() =>
  props.inline
    ? { class: 'bk-atom-inline-panel' }
    : {
        modelValue: props.visible,
        size: '680px',
        withHeader: false,
        appendToBody: true,
        class: 'bk-atom-drawer',
        'onUpdate:modelValue': val => emit('update:visible', val)
      }
)

const activeCategory = ref('all')
const keyword = ref('')
const marketHeadingKey = computed(() => {
  if (props.dragMode) return 'pipelineEditor.pluginCards'
  return props.currentAtomCode ? 'pipelineEditor.chooseReplacement' : 'pipelineEditor.choosePlugin'
})

const allCatalogAtoms = computed(() => [
  ...(props.customPlugins || []).map(item => ({
    ...item,
    icon: 'fa-puzzle-piece',
    color: '#6366f1'
  })),
  ...MARKET_ATOM_CATALOG
])

const visibleCategories = computed(() => {
  if (!(props.customPlugins || []).length) return ATOM_CATEGORIES
  return [
    ATOM_CATEGORIES[0],
    { key: 'custom', label: t('pipelineEditor.myPlugins'), icon: 'fa-bookmark' },
    ...ATOM_CATEGORIES.slice(1)
  ]
})

const filteredAtoms = computed(() => {
  const needle = keyword.value.toLowerCase()
  return allCatalogAtoms.value.filter(atom => {
    if (activeCategory.value !== 'all' && atom.category !== activeCategory.value) return false
    if (!needle) return true
    return `${atom.name} ${atom.summary || ''} ${atom.atomCode} ${atom.defaultTarget || ''}`.toLowerCase().includes(needle)
  })
})

function categoryCount(key) {
  if (key === 'all') return allCatalogAtoms.value.length
  return allCatalogAtoms.value.filter(item => item.category === key).length
}

function categoryLabel(key) {
  if (key === 'custom') return t('pipelineEditor.myPlugins')
  return ATOM_CATEGORIES.find(c => c.key === key)?.label || key
}

function selectAtom(atom) {
  emit('select', atom)
  emit('update:visible', false)
}
</script>

<style scoped lang="scss">
.bk-atom-top-bar {
  flex-shrink: 0;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-bg-color);
  overflow: hidden;
}

.bk-atom-top-bar__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  padding: 5px 10px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
}

.bk-atom-top-bar__cats {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.bk-atom-top-bar__label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding-right: 10px;
  margin-right: 4px;
  border-right: 1px solid var(--el-border-color-light);
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-primary);

  i {
    color: var(--el-color-primary);
  }
}

.bk-atom-cat-btn--compact {
  padding: 3px 9px;
  flex: 0 0 auto;
  gap: 5px;

  span {
    flex: none;
  }
}

.bk-atom-top-bar__right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.bk-atom-top-search {
  width: 190px;
}

.bk-atom-top-collapse {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  cursor: pointer;

  &:hover {
    background: var(--el-fill-color-light);
    color: var(--el-color-primary);
  }
}

.bk-atom-top-cards {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
}

.bk-atom-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px 4px 6px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 6px;
  background: var(--el-bg-color);
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: element;
  transition: transform 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;

  &:hover {
    border-color: var(--el-color-primary-light-3);
    background: var(--el-color-primary-light-9);
    box-shadow: 0 3px 10px rgba(64, 158, 255, 0.12);
    transform: translateY(-1px);

    .bk-atom-chip__grip {
      color: var(--el-color-primary);
      opacity: 1;
    }
  }

  &:active {
    cursor: grabbing;
  }

  &.is-dragging {
    opacity: 0.42;
    transform: scale(0.96);
    border-style: dashed;
    border-color: var(--el-color-primary);
  }
}

.bk-atom-chip__grip {
  color: var(--el-text-color-placeholder);
  font-size: 10px;
  opacity: 0.6;
  transition: opacity 0.15s ease, color 0.15s ease;
}

.bk-atom-chip__icon {
  width: 22px;
  height: 22px;
  border-radius: 5px;
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  flex-shrink: 0;
}

.bk-atom-chip__name {
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-primary);
  white-space: nowrap;
}

.bk-atom-chip__del {
  width: 16px;
  height: 16px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--el-text-color-placeholder);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  cursor: pointer;
  margin-left: -2px;

  &:hover {
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
  }
}

.bk-atom-top-empty {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  padding: 4px 0;
}

.bk-atom-inline-panel {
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
}

.bk-drawer-shell {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--el-bg-color);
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

.bk-drawer-title {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;

  strong {
    font-size: 15px;
    color: var(--el-text-color-primary);
  }

  small {
    font-size: 12px;
    color: var(--el-text-color-secondary);
    line-height: 1.4;
  }
}

.bk-drawer-title__top {
  display: flex;
  align-items: center;
  gap: 6px;
}

.bk-atom-market {
  display: grid;
  grid-template-columns: 170px minmax(0, 1fr);
  flex: 1;
  min-height: 0;

  &.is-inline {
    grid-template-columns: 1fr;
    grid-template-rows: auto minmax(0, 1fr);

    .bk-atom-nav {
      flex-direction: row;
      flex-wrap: wrap;
      border-right: none;
      border-bottom: 1px solid var(--el-border-color-lighter);
      padding: 8px 12px;
      gap: 6px;
    }

    .bk-atom-cat-btn {
      padding: 5px 10px;
      flex: 0 0 auto;

      span {
        flex: none;
      }
    }
  }
}

.bk-atom-nav {
  background: var(--el-fill-color-lighter);
  border-right: 1px solid var(--el-border-color-lighter);
  padding: 10px 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.bk-atom-cat-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 10px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--el-text-color-regular);
  font-size: 12px;
  text-align: left;
  cursor: pointer;

  span {
    flex: 1;
    min-width: 0;
  }

  em {
    font-style: normal;
    font-size: 11px;
    color: var(--el-text-color-secondary);
  }

  &:hover {
    background: var(--el-fill-color-light);
  }

  &.is-active {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
    font-weight: 600;
    em {
      color: var(--el-color-primary);
    }
  }
}

.bk-atom-content {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 14px 16px;
  gap: 12px;
}

.bk-atom-grid {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-right: 4px;

  &.is-card-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-content: start;
    gap: 10px;
  }
}

.bk-atom-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-bg-color);
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: element;
  transition: transform 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease, opacity 0.16s ease;

  &:hover {
    border-color: var(--el-color-primary-light-3);
    box-shadow: 0 4px 12px rgba(64, 158, 255, 0.12);
    transform: translateY(-2px);

    .bk-atom-card__grip {
      color: var(--el-color-primary);
      opacity: 1;
    }
  }

  &:active {
    cursor: grabbing;
  }

  &.is-dragging {
    opacity: 0.45;
    transform: scale(0.96);
    border-style: dashed;
    border-color: var(--el-color-primary);
  }
}

.bk-atom-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.bk-atom-card__grip {
  color: var(--el-text-color-placeholder);
  font-size: 11px;
  opacity: 0.65;
  transition: opacity 0.15s ease, color 0.15s ease;
}

.bk-atom-card__name {
  font-size: 12px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--el-text-color-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.bk-atom-card__sub {
  font-size: 11px;
  color: var(--el-text-color-secondary);
  margin-top: -4px;
}

.bk-atom-item__icon--sm {
  width: 28px;
  height: 28px;
  font-size: 13px;
}

.bk-atom-item {
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  padding: 12px 14px;
  background: var(--el-bg-color);
  transition: border-color 0.15s ease, box-shadow 0.15s ease;

  &:hover {
    border-color: var(--el-color-primary-light-5);
  }

  &.is-current {
    border-color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }
}

.bk-atom-item__top {
  display: flex;
  align-items: center;
  gap: 10px;
}

.bk-atom-item__icon {
  width: 32px;
  height: 32px;
  border-radius: 6px;
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  flex-shrink: 0;
}

.bk-atom-item__meta {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;

  strong {
    font-size: 13px;
    color: var(--el-text-color-primary);
  }

  span {
    font-size: 11px;
    color: var(--el-text-color-secondary);
  }
}

.bk-atom-item__name-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.bk-atom-item__desc {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-regular);
}
</style>
