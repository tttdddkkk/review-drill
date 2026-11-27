<script setup lang="ts">
// 仕様照合モードの仕様。文ごとにコメントを付けられる
import { computed } from 'vue';
import { useStore, specKey } from './store';
import InlineNotes from './InlineNotes.vue';

const props = defineProps<{ spec: { no: number; text: string; block: number; heading: boolean }[] }>();
const store = useStore();

const blocks = computed(() => {
  const map = new Map<number, typeof props.spec>();
  for (const s of props.spec) map.set(s.block, [...(map.get(s.block) ?? []), s]);
  return [...map.values()];
});
</script>

<template>
  <section class="spec" aria-label="仕様">
    <h2>仕様</h2>
    <p v-if="!spec.length" class="muted">仕様が書かれていません。</p>
    <div v-for="(block, i) in blocks" :key="i" class="block">
      <div v-for="s in block" :key="s.no" class="row">
        <button
          type="button"
          class="sentence"
          :class="{ heading: s.heading, commented: specKey(s.no) in store.state.comments }"
          :disabled="!!store.state.answer"
          @click="store.open(specKey(s.no))"
        >
          <span class="no">S{{ s.no }}</span>{{ s.text }}
        </button>
        <InlineNotes :at="specKey(s.no)" :label="`仕様 S${s.no}`" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.spec {
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 8px 12px;
}
h2 {
  font-size: 1rem;
  margin: 0 0 8px;
}
.block {
  margin-bottom: 12px;
}
.sentence {
  display: block;
  width: 100%;
  text-align: left;
  border: 1px solid transparent;
  border-radius: 4px;
  background: none;
  color: var(--fg);
  padding: 2px 4px;
  line-height: 1.7;
}
.sentence:not(:disabled):hover {
  border-color: var(--border);
  background: var(--surface);
}
.sentence:disabled {
  cursor: default;
}
.sentence.heading {
  font-weight: 700;
}
.sentence.commented {
  border-color: var(--mine-border);
}
.no {
  display: inline-block;
  min-width: 2.6em;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: var(--muted);
}
</style>
