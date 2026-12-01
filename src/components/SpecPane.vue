<script lang="ts">
export interface SpecDoc {
  key: string;
  title: string;
  sentences: { no: number; ref: string; text: string; block: number; heading: boolean }[];
}
</script>

<script setup lang="ts">
// 仕様照合モードの文書（仕様書・設計書）。文書ごとに欄を分け、文ごとにコメントを付けられる
import { useStore, specKey } from './store';
import InlineNotes from './InlineNotes.vue';

defineProps<{ docs: SpecDoc[] }>();
const store = useStore();

function blocks(doc: SpecDoc) {
  const map = new Map<number, SpecDoc['sentences']>();
  for (const s of doc.sentences) map.set(s.block, [...(map.get(s.block) ?? []), s]);
  return [...map.values()];
}
</script>

<template>
  <div class="docs">
    <p v-if="!docs.length" class="muted">仕様が書かれていません。</p>
    <section v-for="doc in docs" :key="doc.key" class="spec" :aria-label="doc.title">
      <h2>
        {{ doc.title }}<span v-if="docs.length > 1" class="key">（{{ doc.key }}）</span>
      </h2>
      <div v-for="(block, i) in blocks(doc)" :key="i" class="block">
        <div v-for="s in block" :key="s.ref" class="row">
          <button
            type="button"
            class="sentence"
            :class="{ heading: s.heading, commented: specKey(s.ref) in store.state.comments }"
            :disabled="!!store.state.answer"
            @click="store.open(specKey(s.ref))"
          >
            <span class="no">{{ s.ref }}</span>{{ s.text }}
          </button>
          <InlineNotes :at="specKey(s.ref)" :label="`${doc.title} ${s.ref}`" />
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.docs {
  display: grid;
  gap: 12px;
}
.spec {
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 8px 12px;
}
h2 {
  font-size: 1rem;
  margin: 0 0 8px;
}
.key {
  font-family: var(--font-mono);
  font-size: 0.8rem;
  color: var(--muted);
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
