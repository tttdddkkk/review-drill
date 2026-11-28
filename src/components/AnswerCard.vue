<script setup lang="ts">
import { inject } from 'vue';
import type { AnswerItem } from './store';

const props = defineProps<{ item: AnswerItem; showPlace?: boolean }>();
const perspectiveBase = inject<string>('perspectiveBase', '');

const place = () => {
  const { file, line, side, spec_ref } = props.item;
  const parts = [];
  if (file) parts.push(line === null ? file : `${file}:${line}${side === 'LEFT' ? '（変更前）' : ''}`);
  if (spec_ref !== null) parts.push(`仕様 S${spec_ref}`);
  return parts.join(' ・ ');
};
</script>

<template>
  <div class="note answer">
    <div class="who">
      実際の指摘
      <a :href="`${perspectiveBase}${item.perspective}/`" class="badge">{{ item.perspectiveTitle }}</a>
    </div>
    <p v-if="showPlace" class="place">{{ place() }}</p>
    <p class="text">{{ item.note }}</p>
    <p class="why"><span class="label">見るところ</span>{{ item.lookAt }}</p>
    <ul v-if="item.docs.length" class="docs">
      <li v-for="d in item.docs" :key="d.url">
        <a :href="d.url" target="_blank" rel="noopener">{{ d.title }}</a>
        <span class="muted">（{{ d.checked }} 確認）</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.note.answer {
  border: 1px solid var(--answer-border);
  border-radius: 6px;
  padding: 8px 12px;
  background: var(--answer-bg);
}
.who {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--muted);
}
.who .badge {
  text-decoration: none;
}
.place {
  margin: 2px 0 0;
  font-family: var(--font-mono);
  font-size: 0.8rem;
  color: var(--muted);
  word-break: break-all;
}
.text {
  margin: 2px 0 0;
  white-space: pre-wrap;
}
.why {
  margin: 4px 0 0;
  font-size: 0.875rem;
}
.label {
  font-size: 0.75rem;
  color: var(--muted);
  margin-right: 8px;
}
.docs {
  margin: 4px 0 0;
  padding-left: 1.2em;
  font-size: 0.875rem;
}
</style>
