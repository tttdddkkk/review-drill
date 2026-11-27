<script setup lang="ts">
// ある位置（コードの行・ファイル・仕様の文）に付いた、自分のコメントと実際の指摘
import { computed, nextTick, ref, watch } from 'vue';
import { useStore } from './store';
import AnswerCard from './AnswerCard.vue';

const props = defineProps<{ at: string; label: string }>();
const store = useStore();
const s = store.state;

const mine = computed(() => s.comments[props.at]);
const editing = computed(() => props.at in s.editing);
const answers = computed(() => s.answersAt[props.at] ?? []);
const textarea = ref<HTMLTextAreaElement>();
// 開いたコメント欄にすぐ書けるようにする（autofocus は後から出した要素には効かない）
watch(editing, (v) => v && nextTick(() => textarea.value?.focus()), { immediate: true });
const visible = computed(() => mine.value !== undefined || editing.value || answers.value.length > 0);

function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) store.save(props.at);
  if (e.key === 'Escape') store.cancel(props.at);
}
</script>

<template>
  <div v-if="visible" class="notes">
    <div v-if="editing" class="note mine">
      <textarea
        ref="textarea"
        v-model="s.editing[at]"
        :aria-label="`${label} へのコメント`"
        placeholder="気になったことを書く（Ctrl+Enter で保存、Esc で閉じる）"
        @keydown="onKey"
      />
      <div class="actions">
        <button type="button" class="btn" @click="store.cancel(at)">やめる</button>
        <button type="button" class="btn primary" @click="store.save(at)">保存</button>
      </div>
    </div>
    <div v-else-if="mine !== undefined" class="note mine">
      <div class="who">自分</div>
      <p class="text">{{ mine }}</p>
      <div v-if="!s.answer" class="actions">
        <button type="button" class="btn" @click="store.open(at)">編集</button>
        <button type="button" class="btn" @click="store.remove(at)">削除</button>
      </div>
    </div>
    <AnswerCard v-for="(item, i) in answers" :key="i" :item="item" />
  </div>
</template>

<style scoped>
.notes {
  display: grid;
  gap: 8px;
  padding: 8px;
  font-family: system-ui, -apple-system, 'Hiragino Sans', 'Noto Sans JP', sans-serif;
  white-space: normal;
}
.note {
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 8px 12px;
  background: var(--bg);
}
.note.mine {
  border-color: var(--mine-border);
  background: var(--mine-bg);
}
.who {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--muted);
}
.text {
  margin: 0;
  white-space: pre-wrap;
}
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 6px;
}
</style>
