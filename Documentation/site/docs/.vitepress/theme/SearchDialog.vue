<script setup>
import localSearchIndex from '@localSearchIndex';
import MiniSearch from 'minisearch';
import { useRoute, useRouter } from 'vitepress';
import { computed, markRaw, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { categoryForSearchResult, filterSearchResults, searchCategories } from './search-categories.mjs';

const emit = defineEmits(['close']);
const router = useRouter();
const route = useRoute();
const query = ref('');
const category = ref('all');
const index = ref(null);
const loading = ref(true);
const error = ref(false);
const active = ref(0);
const input = ref(null);
const dialog = ref(null);
let previousOverflow = '';

const results = computed(() => {
  if (!index.value || !query.value.trim()) return [];
  return filterSearchResults(index.value.search(query.value.trim()), category.value);
});

watch([query, category], () => { active.value = 0; });
watch(() => route.path, () => emit('close'));

function openResult(result) {
  emit('close');
  router.go(result.id);
}

function onKeydown(event) {
  if (event.key === 'Escape') {
    event.preventDefault();
    emit('close');
  } else if (event.key === 'ArrowDown' && results.value.length) {
    event.preventDefault();
    active.value = (active.value + 1) % results.value.length;
  } else if (event.key === 'ArrowUp' && results.value.length) {
    event.preventDefault();
    active.value = (active.value - 1 + results.value.length) % results.value.length;
  } else if (event.key === 'Enter' && results.value[active.value]) {
    event.preventDefault();
    openResult(results.value[active.value]);
  } else if (event.key === 'Tab') {
    const focusable = [...dialog.value.querySelectorAll('button, input, a[href]')];
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
}

onMounted(async () => {
  previousOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  await nextTick();
  input.value?.focus();
  try {
    const load = Object.values(localSearchIndex)[0];
    const data = (await load())?.default;
    index.value = markRaw(MiniSearch.loadJSON(data, {
      fields: ['title', 'titles', 'text'],
      storeFields: ['title', 'titles'],
      searchOptions: { fuzzy: 0.2, prefix: true, boost: { title: 4, text: 2, titles: 1 } }
    }));
  } catch (cause) {
    console.error('Could not load documentation search', cause);
    error.value = true;
  } finally {
    loading.value = false;
  }
});

onUnmounted(() => { document.body.style.overflow = previousOverflow; });
</script>

<template>
  <div class="edge-search-backdrop" @mousedown.self="emit('close')">
    <section ref="dialog" class="edge-search-dialog" role="dialog" aria-modal="true" aria-label="Search documentation" @keydown="onKeydown">
      <div class="edge-search-input-row">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.5"/><path d="m16 16 5 5"/></svg>
        <input ref="input" v-model="query" type="search" autocomplete="off" spellcheck="false" aria-label="Search query" placeholder="Search documentation..." />
        <button class="edge-search-close" type="button" aria-label="Close search" @click="emit('close')">Esc</button>
      </div>
      <div class="edge-search-categories" role="group" aria-label="Filter by category">
        <button v-for="item in searchCategories" :key="item.id" type="button" :aria-pressed="category === item.id" @click="category = item.id; input?.focus()">{{ item.label }}</button>
      </div>
      <div class="edge-search-results" role="status" aria-live="polite">
        <p v-if="loading" class="edge-search-message">Loading local search index...</p>
        <p v-else-if="error" class="edge-search-message">Could not load search.</p>
        <p v-else-if="!query.trim()" class="edge-search-message">Enter a search term and choose a category to narrow the results.</p>
        <p v-else-if="!results.length" class="edge-search-message">No results in {{ searchCategories.find(item => item.id === category)?.label }}.</p>
        <div v-else class="edge-search-result-list">
          <button v-for="(result, position) in results" :key="result.id" type="button" class="edge-search-result" :class="{ active: active === position }" @mouseenter="active = position" @click="openResult(result)">
            <span class="edge-search-result-category">{{ searchCategories.find(item => item.id === categoryForSearchResult(result.id))?.label }}</span>
            <span class="edge-search-result-title">{{ result.title }}</span>
            <span v-if="result.titles?.length" class="edge-search-result-path">{{ result.titles.join(' › ') }}</span>
          </button>
        </div>
      </div>
      <div class="edge-search-footer"><span>↑ ↓ navigate</span><span>↵ open</span><span>Esc close</span></div>
    </section>
  </div>
</template>
