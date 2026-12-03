// 練習画面の状態。保存はしない（リロードで消えてよい：SPEC 6）。
import { reactive, inject, provide, type InjectionKey } from 'vue';
import { itemKeys } from '../lib/place.mjs';

// コメントの置き場所のキー（ブラウザ以外のテストからも使うので place.mjs に置いている）
export { codeKey, fileKey, specKey, parseKey, itemKeys, hasNearbyComment } from '../lib/place.mjs';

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
