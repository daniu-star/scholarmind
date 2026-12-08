# B2 验证：素材收集师从「画廊」升级为「代理能力」

对应 roadmap B2（5 人日）与 PRD v3.0 第 3 章。核心变化：检索与生成都搬到服务端，
浏览器不再直连外部图库。

## 一、为什么必须搬到服务端

评审会 00-facts.md 记录的是「线上 `Failed to fetch`」，本轮实测到更完整的原因链：

| 位置 | 结果 |
|---|---|
| 浏览器直连 `api.openverse.org` | 线上报 `Failed to fetch`（CORS / TLS） |
| `curl https://api.openverse.org/v1/images/` | 超时 |
| `curl https://commons.wikimedia.org/w/api.php` | 超时 |
| `python httpx` 直连两站 | `ConnectTimeout` 各 13.6s |
| `curl https://www.quannengyanjiu.cn/` | 200 / 0.99s |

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

新增 `src/backend/tests/test_routers/test_assets.py`，**13 passed**：

- 许可归一（`pdm`→公有领域、`CC0`、`CC BY-SA 4.0`、空→待核）
- 非商用丢弃、Openverse/Wikimedia 归一（含 `Artist` 剥标签、标题去 `File:` 与前缀下划线）
- 去重与横图优先（`ratio < 0.62` 且结果 >4 才过滤）
- 检索缓存（第二次 `cached: true`）、单路失败不影响其它路（`errors` 带 503）
- 无凭据生成返回 `capability_unavailable`
- 域级许可判断（Openverse / Commons / 火山方舟 / 未知域）
- 端点层：匿名拒绝、`limit` 与 `kind` 校验 422、`source_url` 协议校验 400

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

## 七、已知限制

- **外部图库此刻不可达**（见第一节表格），所以「真实命中结果」这条只能等链路恢复后复验。
  检索通道本身、许可过滤、降级链、缓存都已在本地验证。
- **生成通道未接通**：`SEEDREAM_API_KEY` / `ARK_API_KEY` 均为空，调用返回 `capability_unavailable`。
  代码路径已就绪（`https://ark.cn-beijing.volces.com/api/v3/images/generations`，模型 `seedream-5.5`），填凭据即生效。
- 缓存是**进程内字典**，不是 Redis：多实例部署时各自缓存。检索是幂等只读、量级很小，
  本轮不上 Redis；若要跨实例一致，后续接 `get_redis()`。

## 八、回滚

```
git revert <B2 commit>   # 只回滚本批
```
前端三层降级链保证：即使后端被回滚，画廊仍能用浏览器直连与本地种子工作。
