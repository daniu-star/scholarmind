export const storage = {
  get(key, defaultValue = null) {
    try {
      const val = localStorage.getItem(key);
      if (val === null) return defaultValue;
      try {
        return JSON.parse(val);
      } catch {
        // 登录流程直接写裸 token（localStorage.setItem），这里容忍非 JSON 值，
        // 否则刷新页面后 storage.get('sm_token') 会返回 null，界面误判「未登录」。
        return val;
      }
    } catch { return defaultValue; }
  },
  set(key, value) {
    // null/undefined 必须删键，不能写成字符串 "null"：
    // 那会被 getItem 读成真值，导致登出后刷新仍判定「已登录」。
    if (value === null || value === undefined) {
      try { localStorage.removeItem(key); } catch {}
      return;
    }
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  },
  remove(key) { localStorage.removeItem(key); },
  clear() { localStorage.clear(); }
};