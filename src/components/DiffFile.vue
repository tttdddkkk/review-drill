<script setup lang="ts">
import { ref } from 'vue';
import { useStore, codeKey, fileKey, type Side } from './store';
import InlineNotes from './InlineNotes.vue';

export interface Row {
  kind: 'add' | 'del' | 'ctx';
  oldNo: number | null;
  newNo: number | null;
  text: string;
  html?: string;
}
export interface DiffFileData {
  name: string;
  oldName: string;
  status: 'added' | 'deleted' | 'renamed' | 'modified';
  hunks: { header: string; rows: Row[] }[];
}

const props = defineProps<{ file: DiffFileData }>();
const store = useStore();
const open = ref(true);

const STATUS_LABEL = { added: '追加', deleted: '削除', renamed: '名前変更', modified: '変更' };
// 削除行は変更前の行番号、それ以外は変更後の行番号に付ける（GitHub の side と同じ）
const side = (r: Row): Side => (r.kind === 'del' ? 'LEFT' : 'RIGHT');
const lineOf = (r: Row) => (r.kind === 'del' ? r.oldNo! : r.newNo!);
const keyOf = (r: Row) => codeKey(props.file.name, side(r), lineOf(r));
const label = (r: Row) => `${props.file.name} の${r.kind === 'del' ? '変更前' : ''} ${lineOf(r)} 行目`;
</script>

<template>
  <section class="file">
    <header class="file-header">
      <button type="button" class="toggle" :aria-expanded="open" @click="open = !open">{{ open ? '▾' : '▸' }}</button>
      <span class="name">
        <template v-if="file.status === 'renamed'">{{ file.oldName }} → </template>{{ file.name }}
      </span>
      <span class="badge">{{ STATUS_LABEL[file.status] }}</span>
      <button
        v-if="!store.state.answer"
        type="button"
        class="btn small"
        @click="store.open(fileKey(file.name))"
      >
        ファイルにコメント
      </button>
    </header>
    <InlineNotes :at="fileKey(file.name)" :label="file.name" />
    <div v-show="open" class="scroll">
      <table class="code">
        <tbody>
          <template v-for="(hunk, h) in file.hunks" :key="h">
            <tr class="hunk">
              <td colspan="3">{{ hunk.header }}</td>
            </tr>
            <template v-for="(r, i) in hunk.rows" :key="`${h}-${i}`">
              <tr :class="r.kind">
                <td class="num">{{ r.oldNo ?? '' }}</td>
                <td class="num">
                  <button
                    type="button"
                    class="line-btn"
                    :aria-label="`${label(r)}にコメント`"
                    :disabled="!!store.state.answer"
                    @click="store.open(keyOf(r))"
                  >
                    {{ r.newNo ?? '' }}
                  </button>
                </td>
                <td class="src">
                  <span class="mark">{{ r.kind === 'add' ? '+' : r.kind === 'del' ? '-' : ' ' }}</span
                  ><span v-if="r.html !== undefined" v-html="r.html" /><span v-else>{{ r.text }}</span>
                </td>
              </tr>
              <tr class="notes-row">
                <td colspan="3" class="notes-cell"><InlineNotes :at="keyOf(r)" :label="label(r)" /></td>
              </tr>
            </template>
          </template>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.file {
  border: 1px solid var(--border);
  border-radius: 6px;
  margin-bottom: 16px;
  overflow: hidden;
}
.file-header {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  padding: 6px 10px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  position: sticky;
  top: 0;
  z-index: 1;
}
.name {
  font-family: var(--font-mono);
  font-size: 0.85rem;
  word-break: break-all;
  flex: 1;
}
.toggle {
  border: none;
  background: none;
  color: var(--fg);
  padding: 0 4px;
}
.btn.small {
  font-size: 0.75rem;
  padding: 2px 8px;
}
.scroll {
  overflow-x: auto;
}
table.code {
  border-collapse: collapse;
  width: 100%;
  font-family: var(--font-mono);
  font-size: 0.8rem;
  line-height: 1.5;
}
td {
  padding: 0 8px;
  vertical-align: top;
}
.num {
  width: 1%;
  min-width: 3.5em;
  text-align: right;
  color: var(--muted);
  user-select: none;
  white-space: nowrap;
}
.src {
  white-space: pre;
}
.mark {
  user-select: none;
  color: var(--muted);
  margin-right: 4px;
}
tr.hunk td {
  background: var(--hunk-bg);
  color: var(--muted);
  padding: 2px 8px;
}
tr.add td {
  background: var(--add-bg);
}
tr.add .num {
  background: var(--add-num);
}
tr.del td {
  background: var(--del-bg);
}
tr.del .num {
  background: var(--del-num);
}
.line-btn {
  width: 100%;
  min-height: 1.5em;
  border: none;
  background: none;
  color: inherit;
  font: inherit;
  text-align: right;
  padding: 0;
}
.line-btn:not(:disabled):hover {
  color: var(--accent);
  text-decoration: underline;
}
/* 削除行には変更後の行番号がないので、ボタンの中に + を出して押せる場所を示す */
tr.del .line-btn:not(:disabled)::before {
  content: '+';
  opacity: 0.5;
}
.notes-cell {
  padding: 0;
}
.notes-row:has(.notes-cell:empty) {
  display: none;
}
</style>
