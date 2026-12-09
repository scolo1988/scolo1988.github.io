export const HISTORY_LIMIT = 100;
/** Edits to the same control within this window become one undo step. */
export const MERGE_WINDOW_MS = 700;

export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}

export interface HistoryState<T> {
  history: History<T>;
  lastKey: string;
  lastAt: number;
}

export type HistoryAction<T> =
  | { type: 'set'; key: string; at: number; next: T }
  | { type: 'replace'; next: T }
  | { type: 'undo' }
  | { type: 'redo' };

export const initHistory = <T>(present: T): HistoryState<T> => ({
  history: { past: [], present, future: [] },
  lastKey: '',
  lastAt: 0,
});

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function historyReducer<T>(state: HistoryState<T>, action: HistoryAction<T>): HistoryState<T> {
  const h = state.history;
  switch (action.type) {
    case 'set': {
      const merge = action.key === state.lastKey && action.at - state.lastAt < MERGE_WINDOW_MS && h.past.length > 0;
      let history: History<T>;
      if (merge) history = { ...h, present: action.next, future: [] };
      else if (sameValue(h.present, action.next)) history = h;
      else history = { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: action.next, future: [] };
      return { history, lastKey: action.key, lastAt: action.at };
    }
    case 'replace':
      return { ...state, history: { ...h, present: action.next } };
    case 'undo':
      if (h.past.length === 0) return state;
      return {
        history: { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] },
        lastKey: '',
        lastAt: 0,
      };
    case 'redo':
      if (h.future.length === 0) return state;
      return {
        history: { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) },
        lastKey: '',
        lastAt: 0,
      };
  }
}
