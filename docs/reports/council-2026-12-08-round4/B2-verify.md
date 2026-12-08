# B2 验证：素材收集师从「画廊」升级为「代理能力」

对应 roadmap B2（5 人日）与 PRD v3.0 第 3 章。核心变化：检索与生成都搬到服务端，
浏览器不再直连外部图库。

## 一、为什么必须搬到服务端

评审会 00-facts.md 记录的是「线上 `Failed to fetch`」，本轮实测到更完整的原因链：

| 位置 | 结果 |
|---|---|
| 浏览器直连 `api.openverse.org` | 线上报 `Failed to fetch`（CORS / TLS） |
| `curl https://api.openverse.org/v1/images/` | 超时（探针那一刻） |
| `curl https://commons.wikimedia.org/w/api.php` | 超时（探针那一刻） |
| `python httpx` 直连两站 | `ConnectTimeout` 各 13.6s |
| `curl https://www.quannengyanjiu.cn/` | 200 / 0.99s |

注意这张表记的是**某个时刻**的状态。补上 `User-Agent` 与缩略图回落之后，
同一台机器已能稳定取到结果（见第六之二、七之二节）；公网到图库的连通性会波动，
所以降级链必须常在，而不是只在「今天不通」时才需要。

也就是说：本机到这两个外部图库的链路此刻是断的，只有站内是通的。这恰好说明
「把出网放在服务端」是唯一正确的形态 —— 浏览器直连时用户看到的是一段沉默的等待，
服务端至少能给出「哪个来源失败了、为什么」。

## 二、三个端点（PRD 3.3 落地）

| 端点 | 行为 | 实测 |
|---|---|---|
| `POST /api/v1/assets/search` | 三路并发（Openverse / Wikimedia 图 / Wikimedia 视频），归一许可与作者 | 匿名 401；`kind=audio` 422；`limit=99` 422；正常 200 |
| `POST /api/v1/assets/generate` | 无凭据返回 200 + `capability_unavailable` | 已验证（未配 `SEEDREAM_API_KEY`） |
| `GET /api/v1/assets/license` | 按来源域给许可结论，`verified` 只代表域名可识别 | `ftp://` 400；Commons 返回「以 Commons 文件页为准」 |

`GET /api/v1/openapi.json` 里三条路径均在册（合计 84 条路径）。

## 三、许可处理规则

- 只放行 `cc0` / `pdm` / `public domain` / `no restrictions` / `CC BY` / `CC BY-SA`。
- **「许可待核」也放行，但必须在面板上说出口**：`其中 N 项许可待核，使用前请打开来源页确认并署名。`
- **「非商用」直接丢弃**，不进入结果集。
- 每条素材必带：`title / source / thumb / href / license / credit / landing_url / retrieved_at`。
- 作者字段带 HTML（Commons 的 `Artist` 常是 `<a>`）时剥标签。

## 四、降级链（三层，逐层明说）

```
服务端检索 ──有结果──→ 展示（可标「来自缓存」）
     │
     ├─服务端通但 0 条 + 有 errors ──→ 回本地种子 +「外部素材站暂时不可达」
     │
     └─服务端不可用（未登录/没起后端）──→ 浏览器直连 ──仍失败──→ 回本地种子 +「网络不可用」
```

实测（`tmp/b2/verify-fallback.mjs`，拦 `/api/v1/assets/search` 返回 500 并 abort 两个外部域）：

```
count "7 张 · 本地"  state "网络不可用，已回到本地种子。"  tone "error"  cards 7
```

即：服务端挂了也不会出现空白面板或未捕获异常。

## 五、本轮修掉的三个真 bug（都是真机跑出来的）

1. **API 路径漏了前缀**：写成 `api.post('/assets/search')` → 实际请求 `http://127.0.0.1:5174/assets/search` → 404。
   该项目 `api` 封装不带 `/api/v1` 前缀（对照 `src/frontend/src/services/authApi.js:5` 的 `/api/v1/auth/login`）。
2. **limit 越过契约上限**：传 `PER_SOURCE * 3 = 9`，而端点 `le=8` → 422。改 `Math.min(8, PER_SOURCE * 3)`。
3. **`cached is not defined`**：`cachedHasNote()` 定义在组件作用域，却引用了 `runSearch` 的局部变量 `cached`
   → 每次检索都抛 ReferenceError，被全局错误钩子捕获并弹提示。改成显式传参。
4. **计数与实际卡片不一致**：缩略图 404 会 `card.remove()`，但 `count` 仍是「11 项」→ 实测出现「11 项 / 5 张」的错账，
   新增 `syncCount()` 在移除卡片后按实际 DOM 重算。

## 六、测试

新增 `src/backend/tests/test_routers/test_assets.py`，**17 passed**：

- 许可归一（`pdm`→公有领域、`CC0`、`CC BY-SA 4.0`、空→待核）
- 非商用丢弃、Openverse/Wikimedia 归一（含 `Artist` 剥标签、标题去 `File:` 与前缀下划线）
- 去重与横图优先（`ratio < 0.62` 且结果 >4 才过滤）
- 检索缓存（第二次 `cached: true`）、单路失败不影响其它路（`errors` 带 503）
- 无凭据生成返回 `capability_unavailable`
- 域级许可判断（Openverse / Commons / 火山方舟 / 未知域）
- 端点层：匿名拒绝、`limit` 与 `kind` 校验 422、`source_url` 协议校验 400
- 上游请求必须带 `User-Agent`（断言含 `ScholarMind` 与联系方式）
- Openverse 缩略图 424 时回落到 Commons `Special:FilePath`
- 已经能取的缩略图不被改写
- 代理白名单覆盖 302 重定向目标（`Special:FilePath` → `upload.wikimedia.org`）

测试不打真实网络：上游响应形状用 fixture 复刻，只验「过滤、归一、降级」这些本地逻辑。

## 六之二、真实命中：一行 User-Agent 的差别

第一次上线后检索返回 0 条，`errors` 里两条都是 
`wikimedia: HTTPStatusError: Client error '403 Forbidden'`。

对照实验（同一台机器、同一秒）：

| 请求 | 结果 |
|---|---|
| `httpx` 默认头访问 Commons API | **403**（响应体 126 B） |
| 加上 `User-Agent: ScholarMind/3.0 (https://www.quannengyanjiu.cn; contact@quannengyanjiu.cn)` | **200**（9,017 B） |

Wikimedia 的策略要求自动化请求在 UA 里声明项目与联系方式，否则从云厂商出口 IP 
来的请求会被直接拒绝。这不是绕过限制，是遵守他们的 API 礼仪 —— 加一行头就能拿到真实数据。

补上 `HTTP_HEADERS` 后本地实测：`items 6 / errors []`，
`license_summary {"CC0":3,"公有领域":1,"CC BY-SA":1,"CC BY":1}`，
标题与作者正常（`Hasegawa Tōhaku - Pine Trees`、`Emile BERNARD. Tonnerre`），
耗时 2.3s（改前每次都要等满 10.9s 全超时）。

顺带把 Openverse 的超时也降下来：`TIMEOUT_SECONDS 10 → 6`，并且**空结果也缓存 60 秒**
（`NEGATIVE_CACHE_TTL`）—— 否则用户每敲一次回车都要再等满一个超时周期。

## 六之三、缩略图：Openverse 的 424 与一个公开端点

检索通了，但卡片全是空框。查下来是两层问题叠在一起。

**第一层：Openverse 缩略图恒返 424。**
`https://api.openverse.org/v1/images/<id>/thumb/` 对没有浏览器会话的请求
固定返回 `424 Failed Dependency`，重试两次仍是 424。但同一批素材的原图多在
`upload.wikimedia.org`，于是 `_thumb_for()` 把 Openverse 的 thumb 换成

```
https://commons.wikimedia.org/wiki/Special:FilePath/<文件名>?width=480
```

实测 200 / `image/png` / 126,972 B。`PROXY_HOSTS` 因此把 `commons.wikimedia.org`
也加进白名单 —— `Special:FilePath` 会 302 到 `upload.wikimedia.org`，
只放行后者的代理会在重定向处被拦。

**第二层：代理端点不能要求登录。**
`<img src>` 无法携带 `Authorization` 头，若 `/assets/thumb` 挂
`Depends(get_current_user)`，每张图都是 401，界面上表现为「卡片在、图没有」。
所以它是**全站唯一不需要登录的 assets 端点**，安全性靠三道闸而不是身份：

| 闸 | 规则 |
|---|---|
| 域名白名单 | 仅 `api.openverse.org` / `upload.wikimedia.org` / `thumb.wikimedia.org` / `commons.wikimedia.org` |
| 类型 | 响应 `Content-Type` 必须是 `image/*` |
| 体积 | ≤ 6 MB（`MAX_PROXY_BYTES`），超时 15s |

响应头带 `Cache-Control: public, max-age=86400`，同一张图一天内只回源一次。

三个真实地址实测（`urllib` 直打本地 8037）：

| 地址 | 结果 |
|---|---|
| `Special:FilePath/Carousel%2C_pen_%26_ink_wash_drawing.png?width=480` | 200 `image/png` 126,972 B |
| `Special:FilePath/Emile_BERNARD._Tonnerre...` | 200 `image/jpeg` 77,129 B |
| `thumb.wikimedia.org/.../Hasegawa_Tohaku_-_Pine_Trees...` | 200 `image/jpeg` 26,716 B |

**第三层：前端读错字段。**
服务端返回 `thumb` / `href`，本地种子与浏览器直连返回 `file`，而卡片只读
`item.file` → 8 张卡片 0 张图。`renderResults()` 里加一行归一：

```js
const raw = item.file || item.thumb || '';
file: raw ? proxiedThumb(raw) : ''
```

## 六之四、端到端：8 张卡片，8 张图

`tmp/b2/verify-gallery.mjs`（注册真 token → 打开 `#asset-collector` →
点开「素材」页签 → 输入关键词回车）：

```json
{
  "seed":        { "count": "7 张 · 本地", "cards": 7 },
  "afterSearch": { "count": "8 项 · 网络（2 影像）", "state": "", "tone": "",
                   "cards": 8, "imgs": 8 },
  "errs": []
}
```

`imgs` 是 `img.naturalWidth > 0` 的计数 —— 等于卡片数，说明代理链路真的把图拿到了，
不是靠占位图凑数。检索耗时 3.0s（三路并发，其中 Openverse 走满 6s 超时后由
Wikimedia 两路供数）。

## 七、已知限制

- **外部图库的可用性随链路波动**：本节第一张表记录的是探针那一刻的状态（两个站都超时）。
  补上 `User-Agent` 与缩略图回落之后，同一台机器已能稳定取到结果（`items 3–6`、
  `errors []`、`imgs` = 卡片数）。但公网出口与图库的连通性不是我们能控的，
  面板在任何一次失败下都必须能回退，这条已由降级链保证。
- **生成通道未接通**：`SEEDREAM_API_KEY` / `ARK_API_KEY` 均为空，调用返回 `capability_unavailable`。
  代码路径已就绪（`https://ark.cn-beijing.volces.com/api/v3/images/generations`，模型 `seedream-5.5`），填凭据即生效。
- 缓存是**进程内字典**，不是 Redis：多实例部署时各自缓存。检索是幂等只读、量级很小，
  本轮不上 Redis；若要跨实例一致，后续接 `get_redis()`。

## 七之二、生产验收（部署 `9880e13` 之后）

线上 `https://www.quannengyanjiu.cn`，入口 bundle `assets/index-BMw0KAhr.js`。

| 检查 | 结果 |
|---|---|
| `POST /assets/search`（带真 token，`query=ink wash`） | 200 / 8.3s / `items 4` / `errors []` |
| 许可分布 | `CC0` 3 条、`公有领域` 1 条 |
| `GET /assets/thumb`（4 个真实地址） | 全部 200：`image/png` 126,972 B、`image/jpeg` 77,129 B、`image/jpeg` 26,716 B、`image/jpeg` 40,174 B |
| 浏览器端到端（`tmp/b2/imgdetail.mjs`） | **8 张卡片 / 8 张图 `naturalWidth=500` / failed 0 / `bad []`** |
| 其中视频静帧 | 2 张，卡片带 `▶` 角标，`data-kind="video"` |

一次观察值得记下：第一次跑浏览器探针时是 **7/8**，第二次同一条链路
8/8。差别只在一张图赶上上游超时。这说明「缩略图逐张失败」在公网是常态，
前端对单张失败的既有处理（`img.onerror` 只移除该卡并 `syncCount()` 重算计数）
是必需的，不是保险。

生产注册账号会偶发 `ECONNRESET`（同一秒 `curl` 重试即成功），与本批改动无关。

## 八、回滚

```
git revert <B2 commit>   # 只回滚本批
```
前端三层降级链保证：即使后端被回滚，画廊仍能用浏览器直连与本地种子工作。

注意 `/api/v1/assets/thumb` 是公开端点，回滚它要连同 `PROXY_HOSTS` 一起回 ——
留下端点却放宽白名单，等于开了一个无身份的出网通道。
