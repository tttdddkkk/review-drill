<script setup lang="ts">
import { computed, provide, reactive } from 'vue';
import { createStore, provideStore, hasNearbyComment } from './store';
import DiffFile, { type DiffFileData } from './DiffFile.vue';
import SpecPane, { type SpecDoc } from './SpecPane.vue';
import AnswerCard from './AnswerCard.vue';

interface ChecklistItem {
  slug: string;
  title: string;
  lookAt: string;
}

const props = defineProps<{
  mode: 'normal' | 'spec';
  files: DiffFileData[];
  docs: SpecDoc[];
  checklist: { key: string; label: string; items: ChecklistItem[] }[];
  answerUrl: string;
  hasAnswer: boolean;
  perspectiveBase: string;
}>();

const store = createStore();
provideStore(store);
provide('perspectiveBase', props.perspectiveBase);
const s = store.state;

const commentCount = computed(() => Object.keys(s.comments).length);
/** 見た観点（保存しない） */
const seen = reactive<Record<string, boolean>>({});
const expected = computed(() => {
  if (!s.answer) return new Set<string>();
  return new Set([...s.answer.perspectives, ...s.answer.items.map((i) => i.perspective)]);
});

const seenCount = (items: ChecklistItem[]) => items.filter((p) => seen[p.slug]).length;
const missedCount = (items: ChecklistItem[]) => items.filter((p) => expected.value.has(p.slug) && !seen[p.slug]).length;
const expectedCount = (items: ChecklistItem[]) => items.filter((p) => expected.value.has(p.slug)).length;

async function reveal() {
  if (Object.keys(s.editing).length && !confirm('書きかけのコメントがあります。保存せずに答え合わせしますか？')) return;
  for (const k of Object.keys(s.editing)) store.cancel(k);
  await store.reveal(props.answerUrl);
}
</script>

<template>
  <div class="practice">
    <div class="toolbar">
      <span class="muted">自分のコメント {{ commentCount }} 件</span>
      <span v-if="!hasAnswer" class="muted">この問題の答えはまだありません</span>
      <button v-else-if="!s.answer" type="button" class="btn primary" :disabled="s.loading" @click="reveal">
        {{ s.loading ? '読み込み中…' : '答え合わせ' }}
      </button>
      <span v-else class="muted">
        答え合わせ済み<template v-if="s.answer.source.url">
          ・ <a :href="s.answer.source.url" target="_blank" rel="noopener">元のPR</a></template
        >
      </span>
      <span v-if="s.error" role="alert" class="error">{{ s.error }}</span>
      <a class="to-checklist" href="#checklist">観点チェックリストへ</a>
    </div>
    <p v-if="!s.answer" class="hint muted">
      <template v-if="files.length">行番号を押すとコメントを書けます{{ mode === 'spec' ? '。仕様の文にも付けられます' : '' }}。</template>
      <template v-else>設計書の文を押すとコメントを書けます。</template>
      結果は保存されません。
    </p>

    <div :class="mode === 'spec' && files.length ? 'split' : ''">
      <SpecPane v-if="mode === 'spec'" :docs="docs" :class="files.length ? 'spec-pane' : ''" />
      <div v-if="files.length" class="diff">
        <DiffFile v-for="f in files" :key="f.name" :file="f" />
      </div>
    </div>

    <template v-if="s.answer">
      <section class="panel" aria-labelledby="answers-h">
        <h2 id="answers-h">実際の指摘（{{ s.answer.items.length }} 件）</h2>
        <ul class="answer-list">
          <li v-for="(item, i) in s.answer.items" :key="i">
            <span class="badge" :class="{ warn: !hasNearbyComment(item, s.comments) }">
              {{ hasNearbyComment(item, s.comments) ? '近くに自分のコメントあり' : '近くに自分のコメントなし' }}
            </span>
            <AnswerCard :item="item" show-place />
          </li>
        </ul>
      </section>
    </template>

    <!-- チェックリストは観点図鑑の全体なので、答え合わせの前から出す。この問題の観点の印だけは答え合わせまで出さない -->
    <section id="checklist" class="panel" aria-labelledby="check-h">
      <h2 id="check-h">観点チェックリスト</h2>
      <p class="muted">
        レビューしながら見た観点に印を付けます。答え合わせのあと、この問題の観点のうち印のないものに「見なかった」が付きます（保存されません）。
      </p>
      <details v-for="g in checklist" :key="g.key" class="group">
        <summary>
          <span class="group-name">{{ g.label }}</span>
          <span class="muted">{{ seenCount(g.items) }} / {{ g.items.length }}</span>
          <span v-if="expectedCount(g.items)" class="badge">この問題の観点 {{ expectedCount(g.items) }}</span>
          <span v-if="missedCount(g.items)" class="badge warn">見なかった {{ missedCount(g.items) }}</span>
        </summary>
        <ul class="checklist">
          <li v-for="p in g.items" :key="p.slug" :class="{ expected: expected.has(p.slug) }">
            <label>
              <input v-model="seen[p.slug]" type="checkbox" />
              <span class="title">{{ p.title }}</span>
              <span v-if="expected.has(p.slug)" class="badge">この問題の観点</span>
              <span v-if="expected.has(p.slug) && !seen[p.slug]" class="badge warn">見なかった</span>
            </label>
            <div class="look muted">{{ p.lookAt }}</div>
          </li>
        </ul>
      </details>
      <p class="muted">
        見落とした観点は <code>src/content/perspectives/</code> に書き足します。
      </p>
    </section>
  </div>
</template>

<style scoped>
.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  position: sticky;
  top: 0;
  z-index: 2;
  padding: 8px 0;
  background: var(--bg);
}
.hint {
  margin: 0 0 12px;
  font-size: 0.875rem;
}
.error {
  color: #cf222e;
}
.split {
  display: grid;
  gap: 16px;
}
@media (min-width: 1000px) {
  .split {
    grid-template-columns: minmax(300px, 2fr) 3fr;
    align-items: start;
  }
  .spec-pane {
    position: sticky;
    top: 56px;
    max-height: calc(100vh - 72px);
    overflow-y: auto;
  }
}
.diff {
  min-width: 0;
}
.panel {
  margin-top: 24px;
  border-top: 1px solid var(--border);
  padding-top: 8px;
}
/* 固定したツールバーに見出しが隠れないようにする */
#checklist {
  scroll-margin-top: 56px;
}
.to-checklist {
  margin-left: auto;
  font-size: 0.875rem;
}
.panel h2 {
  font-size: 1.1rem;
}
.answer-list,
.checklist {
  list-style: none;
  padding: 0;
  display: grid;
  gap: 10px;
}
.answer-list li {
  display: grid;
  gap: 4px;
  justify-items: start;
}
.answer-list li > :last-child {
  width: 100%;
}
.checklist li {
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 6px 10px;
}
.checklist li.expected {
  border-color: var(--answer-border);
}
.checklist label {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.group {
  margin-top: 8px;
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 0 10px;
}
.group > summary {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  padding: 8px 0;
  cursor: pointer;
}
.group[open] > summary {
  border-bottom: 1px solid var(--border);
  margin-bottom: 8px;
}
.group .checklist {
  margin: 0 0 10px;
}
.group-name {
  font-weight: 600;
}
.title {
  font-weight: 600;
}
.look {
  font-size: 0.875rem;
  margin-left: 1.6em;
}
</style>
