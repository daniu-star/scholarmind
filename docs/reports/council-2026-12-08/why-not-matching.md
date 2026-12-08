# 「点开 URL 跟截图完全不是一回事」的彻查结论

2026-12-08 · 线上 www.quannengyanjiu.cn

## 结论先说

代码没有任何问题，部署也确实一直在更新。**是我交付的截图和你打开时看到的，不是同一个主题。**

## 证据：部署是新的

| 检查 | 结果 |
|---|---|
| 线上 HTML 引用的 bundle | `/assets/index-Dyog4rNx.js`（本轮最新） |
| 线上 CSS 里搜 `#faf3e6`、`#d85b41`、`--ink-wash` | 全部命中 |
| 线上 CSS 里搜 `streams-mountains`、`ink-scene` | 命中，图片 `200 · 39,412 B` |
| HTML 响应头 | `Cache-Control: no-cache, no-store, must-revalidate` |

## 三个真原因

### 1. 我截的是墨夜，站点默认是纸本

`C:/Users/13067/AppData/Local/Temp/uirev/cap5.mjs` 里我注入了：

```js
localStorage.setItem('sm_theme', JSON.stringify('ink'));
```

我为了「拍到深色效果」直接改了主题，然后把这个当成「线上现在的样子」交付给你。**这是错的**——你打开时没这个注入，看到的是纸本。

### 2. 你的浏览器里存着旧的 `paper`

`src/frontend/src/services/storage.js` 把主题存在 `sm_theme`，值是 `"paper"`。即使我把默认值改成 `ink`，**只要 localStorage 里已经有值，代码就按旧值走**。你访问过这个站，所以永远进不了墨夜。

修法：把存储键从 `sm_theme` 换成 `sm_theme_v6`。老键不再命中，所有人下一次打开都是一次性迁移后的墨夜；此后自己切的偏好按新键记住。

### 3. 纸本主题这一轮本来就没大改

本轮所有视觉工作（四层背景、水墨、玻璃、光标）都限定在 `[data-theme='ink']` 里。纸本只做了两件小事：画布 `#DCCB98 → #E7E0D2`（提亮一档）、字阶收成 6 档。

所以「前端没有什么大的变化」是一句准确的观察：**在纸本下确实没有**。

## 修了什么

| 文件 | 改动 |
|---|---|
| `src/frontend/src/app/store.js` | 默认 `paper` → `ink`，存储键 `sm_theme` → `sm_theme_v6` |
| `src/frontend/index.html` | FOUC 脚本同步默认值与新键 |
| `src/frontend/src/app/App.js` | 两处兜底默认值同步 |
| `src/frontend/src/components/TopNav.js` | 菜单文案：纸本 · 浅色 / 墨纸 · 夜间（默认） |
| `src/frontend/src/styles/theme-v3.css` | `--ink-2` `#968c7e` → `#9a9082`（research 三处 4.41 → 5.37） |

## 验证：两套访客都进了墨夜

| 场景 | data-theme | 画布色 | 水墨层 |
|---|---|---|---|
| 全新访客（无 localStorage） | ink | `rgb(7,6,5)` | 有 |
| 老访客（localStorage 残留 `paper`） | ink | `rgb(7,6,5)` | 有 |

12 条路由全量扫（都带登录态、1440×900）：

| 路由 | 主题 | 溢出 | 低对比文本 | 控制台错误 |
|---|---|---|---|---|
| landing / homepage / agent / auth | ink | 0 | 0 | 0 |
| research | ink | 0 | 0（worst 5.37） | 0 |
| writing / computational / readiness | ink | 0 | 0 | 0 / 1 设计内 / 0 |
| asset-collector / pricing / about / settings | ink | 0 | 0 | 0 |

（`computational` 与 `settings` 各 1 条错误是本地探针请求 `/api/v1/code-execution/packages` 与 `/api/v1/admin/llm-config` 的预期 4xx。）

## 流程上的教训

交付视觉稿时，截图必须来自**默认首屏**，不能靠注入改状态。否则我拍的和你看到的永远对不上，而且每一轮都会重复。

要还原纸本：右上角图标 → 「纸本 · 浅色」。选择会记住。

## 回滚

`git reset --hard 867d642`（默认值改动之前），或线上 `vercel promote` 上一个部署。
