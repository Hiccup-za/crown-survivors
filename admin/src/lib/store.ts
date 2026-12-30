/** localStorage that never throws (private windows, blocked storage). */
export const store = {
  get(k: string) {
    try { return localStorage.getItem(k); } catch { return null; }
  },
  set(k: string, v: string) {
    try { localStorage.setItem(k, v); } catch { /* the choice just is not remembered */ }
  },
};
