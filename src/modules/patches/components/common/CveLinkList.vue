<template>
  <div v-if="cveList.length" class="cve-link-list">
    <template v-for="cve in visibleCves" :key="cve.text">
      <a
        v-if="cve.url"
        :href="cve.url"
        target="_blank"
        rel="noopener noreferrer"
        class="cve-link"
        @click.stop
      >
        {{ cve.text }}
      </a>
      <span v-else class="cve-link-list__text">{{ cve.text }}</span>
    </template>
    <button
      v-if="overflowCount > 0"
      type="button"
      class="cve-link cve-link--more"
      @click.stop="dialogVisible = true"
    >
      +{{ overflowCount }}
    </button>

    <el-dialog
      v-if="overflowCount > 0"
      v-model="dialogVisible"
      :title="dialogTitle"
      width="fit-content"
      :style="{ minWidth: '680px', maxWidth: 'calc(100vw - 32px)' }"
      append-to-body
      destroy-on-close
      :close-on-click-modal="true"
      @closed="dialogPage = 1"
    >
      <div :key="dialogPage" class="cve-link-list cve-link-list--dialog">
        <template v-for="cve in dialogCves" :key="cve.text">
          <a
            v-if="cve.url"
            :href="cve.url"
            target="_blank"
            rel="noopener noreferrer"
            class="cve-link"
            @click.stop
          >
            {{ cve.text }}
          </a>
          <span v-else class="cve-link-list__text">{{ cve.text }}</span>
        </template>
      </div>
      <el-pagination
        v-if="cveList.length > dialogPageSize"
        v-model:current-page="dialogPage"
        class="cve-link-list__pagination"
        :page-size="dialogPageSize"
        :total="cveList.length"
        layout="total, prev, pager, next"
        size="small"
      />
      <template #footer>
        <el-button @click="dialogVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
  <span v-else class="cve-link-list__empty">{{ emptyText }}</span>
</template>

<script setup>
import { computed, ref, watch } from 'vue'

const props = defineProps({
  // CVE 列表，支持数组或逗号/分号/空格分隔的字符串
  cves: {
    type: [Array, String],
    default: () => []
  },
  // 生成单个 CVE 跳转地址的解析函数：(cveId) => url；空地址显示普通文本
  urlResolver: {
    type: Function,
    default: null
  },
  // 表格内最多内联展示的数量，超出折叠为 "+N"；传 0 表示全部展开（详情场景）
  max: {
    type: Number,
    default: 3
  },
  // "+N" 弹窗标题
  dialogTitle: {
    type: String,
    default: '关联漏洞'
  },
  // 空数据占位文案
  emptyText: {
    type: String,
    default: '-'
  }
})

const dialogVisible = ref(false)
const dialogPage = ref(1)
const dialogPageSize = 100

const cveList = computed(() => {
  const raw = props.cves
  if (Array.isArray(raw)) {
    return raw.map(item => String(item).trim()).filter(Boolean)
  }

  return String(raw || '')
    .split(/[,，;；\s]+/)
    .map(item => item.trim())
    .filter(Boolean)
})

const visibleCves = computed(() => {
  const texts = props.max > 0 ? cveList.value.slice(0, props.max) : cveList.value
  return texts.map(text => ({ text, url: resolveUrl(text) }))
})

const dialogCves = computed(() => {
  const start = (dialogPage.value - 1) * dialogPageSize
  return cveList.value
    .slice(start, start + dialogPageSize)
    .map(text => ({ text, url: resolveUrl(text) }))
})

const overflowCount = computed(() => cveList.value.length - visibleCves.value.length)

watch(() => cveList.value.length, total => {
  const lastPage = Math.max(1, Math.ceil(total / dialogPageSize))
  dialogPage.value = Math.min(dialogPage.value, lastPage)
})

function resolveUrl(cve) {
  if (typeof props.urlResolver === 'function') {
    return props.urlResolver(cve) || ''
  }
  return ''
}
</script>

<style scoped lang="scss">
.cve-link-list {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.cve-link-list--dialog {
  display: grid;
  grid-template-columns: repeat(4, max-content);
  gap: 8px;
  max-width: 100%;
  max-height: 50vh;
  overflow: auto;
}

.cve-link-list__pagination {
  justify-content: flex-end;
  margin-top: 12px;
}

.cve-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 8px;
  color: #409eff;
  background: rgba(64, 158, 255, 0.1);
  border: 1px solid rgba(64, 158, 255, 0.25);
  border-radius: 4px;
  font-size: 12px;
  line-height: 20px;
  white-space: nowrap;
  text-decoration: none;
  cursor: pointer;
  transition: all 0.2s;

  &::after {
    content: '↗';
    font-size: 11px;
    opacity: 0.7;
  }

  &:hover {
    color: #fff;
    background: #409eff;
    border-color: #409eff;
    text-decoration: none;
  }
}

.cve-link--more {
  color: var(--el-text-color-secondary);
  background: var(--el-fill-color);
  border-color: var(--el-border-color);

  &::after {
    content: '';
  }

  &:hover {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    border-color: var(--el-color-primary-light-5);
  }
}

.cve-link-list__empty {
  color: var(--el-text-color-secondary);
}

.cve-link-list__text {
  color: var(--el-text-color-regular);
  overflow-wrap: anywhere;
}
</style>
