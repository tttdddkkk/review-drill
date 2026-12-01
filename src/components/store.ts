// 練習画面の状態。保存はしない（リロードで消えてよい：SPEC 6）。
import { reactive, inject, provide, type InjectionKey } from 'vue';

export type Side = 'RIGHT' | 'LEFT';

export interface AnswerItem {
  file: string | null;
  line: number | null;
  side: Side;
  spec_ref: number | string | null;
  /** spec_ref を画面に出す名前（「仕様 S3」「画面設計書 A3」） */
  specLabel: string | null;
  perspective: string;
  perspectiveTitle: string;
  lookAt: string;
  category: string;
  note: string;
  docs: { title: string; url: string; checked: string }[];
}

export interface Answer {
  id: string;
  perspectives: string[];
  items: AnswerItem[];
  source: { url: string | null };
}

/** 行コメントの置き場所。コードの行（file/side/line）か、仕様の文（spec。S3 や A3） */
export const codeKey = (file: string, side: Side, line: number) => `c:${file}:${side}:${line}`;
export const fileKey = (file: string) => `f:${file}`;
/** 仕様の文の置き場所。spec_ref が数（文書が1つ）なら S を付けて、文書の記号付きの名前（S3、A3）にそろえる */
export const specKey = (ref: number | string) => `s:${typeof ref === 'number' ? `S${ref}` : ref}`;

/** 答えの項目を、画面のどこに並べるか */
export function itemKeys(item: AnswerItem): string[] {
  const keys: string[] = [];
  if (item.file !== null) keys.push(item.line === null ? fileKey(item.file) : codeKey(item.file, item.side, item.line));
  if (item.spec_ref !== null) keys.push(specKey(item.spec_ref));
  return keys;
}

export function createStore() {
  const state = reactive({
    /** key → 自分のコメント */
    comments: {} as Record<string, string>,
    /** 編集中のコメント欄（key → 下書き） */
    editing: {} as Record<string, string>,
    answer: null as Answer | null,
    loading: false,
    error: '',
    /** 答えの項目を key ごとに引けるようにしたもの */
    answersAt: {} as Record<string, AnswerItem[]>,
  });

  return {
    state,
    open(key: string) {
      state.editing[key] = state.comments[key] ?? '';
    },
    cancel(key: string) {
      delete state.editing[key];
    },
    save(key: string) {
      const text = (state.editing[key] ?? '').trim();
      if (text) state.comments[key] = text;
      else delete state.comments[key];
      delete state.editing[key];
    },
    remove(key: string) {
      delete state.comments[key];
      delete state.editing[key];
    },
    async reveal(answerUrl: string) {
      if (state.answer || state.loading) return;
      state.loading = true;
      state.error = '';
      try {
        const res = await fetch(answerUrl);
        if (!res.ok) throw new Error(`答えを読み込めませんでした（${res.status}）`);
        const answer = (await res.json()) as Answer;
        const at: Record<string, AnswerItem[]> = {};
        for (const item of answer.items) for (const k of itemKeys(item)) (at[k] ??= []).push(item);
        state.answersAt = at;
        state.answer = answer;
      } catch (e) {
        state.error = e instanceof Error ? e.message : String(e);
      } finally {
        state.loading = false;
      }
    },
  };
}

export type Store = ReturnType<typeof createStore>;
const KEY: InjectionKey<Store> = Symbol('practice');
export const provideStore = (s: Store) => provide(KEY, s);
export const useStore = () => inject(KEY)!;

/**
 * 答えの項目の近く（同じファイルで前後3行以内、または同じ仕様の文）に自分のコメントがあるか。
 * 設計書どうしの食い違いは、指摘の文に書かれたもう片方の文（「B2 と食い違う」の B2）も近くとみなす
 */
export function hasNearbyComment(item: AnswerItem, comments: Record<string, string>) {
  const keys = Object.keys(comments);
  if (item.spec_ref !== null && keys.includes(specKey(item.spec_ref))) return true;
  if (typeof item.spec_ref === 'string') {
    for (const m of item.note.matchAll(/(?<![A-Za-z0-9])([A-Z][1-9]\d*)(?!\d)/g)) if (keys.includes(specKey(m[1]))) return true;
  }
  if (item.file === null) return false;
  if (item.line === null) return keys.some((k) => k === fileKey(item.file!) || k.startsWith(`c:${item.file}:`));
  return keys.some((k) => {
    const m = /^c:(.*):(RIGHT|LEFT):(\d+)$/.exec(k);
    return !!m && m[1] === item.file && Math.abs(Number(m[3]) - item.line!) <= 3;
  });
}
