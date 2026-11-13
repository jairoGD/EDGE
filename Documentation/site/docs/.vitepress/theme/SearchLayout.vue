<script setup>
import { defineAsyncComponent, onMounted, onUnmounted, ref } from 'vue';
import DefaultTheme from 'vitepress/theme';

const SearchDialog = defineAsyncComponent(() => import('./SearchDialog.vue'));
const open = ref(false);

function isEditing(event) {
  const element = event.target;
  return element?.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(element?.tagName);
}

function onKeydown(event) {
  if ((event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey)) ||
      (event.key === '/' && !isEditing(event))) {
    // VitePress also listens for these keys; capture them before its default search opens.
    event.preventDefault();
    event.stopImmediatePropagation();
    open.value = true;
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown, true));
onUnmounted(() => window.removeEventListener('keydown', onKeydown, true));
</script>

<template>
  <DefaultTheme.Layout>
    <template #nav-bar-content-before>
      <div class="edge-search-slot">
        <button class="edge-search-trigger" type="button" aria-label="Search documentation" @click="open = true">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.5"/><path d="m16 16 5 5"/></svg>
          <span>Search</span><kbd>Ctrl K</kbd>
        </button>
      </div>
    </template>
    <template #layout-bottom>
      <SearchDialog v-if="open" @close="open = false" />
    </template>
  </DefaultTheme.Layout>
</template>
