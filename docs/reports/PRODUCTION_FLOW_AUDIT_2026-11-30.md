# 生产全流程审计报告（www.quannengyanjiu.cn）

- 审计时间：2026-11-30 03:30–12:35（Asia/Shanghai）
- 审计对象：生产站点 `https://www.quannengyanjiu.cn`（Vercel 前端 + 本机后端 + serveo 隧道）
- 审计方式：真实浏览器（Playwright Chromium 1440×900 / 390×844）+ 真实论文 + 直接 API 探针
- 证据目录：`tmp/audit/`（`20261130033634-audit2.json`、截图）、`tmp/e2e-evidence/`

## 1. 一句话结论

**八阶研究流程本身能跑通，但真实用户走不到终点。** 生产环境完整跑通一次全流程（412.8 s，产出 132 条诊断、3 个修改 hunk、数据笺与 Markdown 导出），但三条 P0 卡点会让普通用户在上传或登录阶段就流失：

1. **真实论文（2.9 MB docx）经站点上传 100% 失败**（Vercel 代理 502）；≤300 KB 小文件才稳定。
2. **新用户默认的「邮箱验证码」注册/登录路径不可用**（`send-code` 503），且失败完全静默。
3. **本机 + serveo 免费隧道是单点**：固定子域会被僵尸会话占用（今天连续两次），隧道掉线期间站点整体 502。

---

## 2. 实测数据

### 2.1 八阶流程逐阶段（`tmp/audit/20261130033634-audit2.json`）

| # | 阶段 | 结果 | 墙钟耗时 | 关键证据 |
|---|------|------|----------|----------|
| 0 | 首次访问 | ✅ | 1.24 s `load` | 标题 `ScholarMind`，h1「让学术研究，回归思考本身」 |
| 1 | 登录 | ✅ | 1.79 s（API） | `POST /auth/login` 200，`sm_token` 140 字符 |
| 2 | 新建项目 | ✅ | ~1 s | `rproj_…` 返回 201 |
| 3 | 上传论文 | ❌→✅ | 失败 125.5 s → 502；改由直连隧道上传成功 | 论文 2.9 MB；经 Vercel 代理 5/5 失败 |
| 4 | 确认范围 + 启动诊断 | ✅ | 202 提交 ~1 s | 7 个维度复选框，`task_1e86a0d37a284585a6da5c385ab613e7` |
| 5 | 全文诊断 | ✅ | **273.3 s** | 26 次模型调用、67,352 tokens、141/141 块、132 findings（29 critical / 63 major / 40 minor） |
| 6 | 问题与依据 | ✅ | 渲染 ~10 s | `.rw-finding` 132 条；诗笺「奇文共欣赏／疑义相与析」 |
| 7 | 采纳修改 | ✅ | **6.9 s** | 202 → succeeded，3 个 hunk，`revision_proposal` 2,928 B |
| 8 | 数据笺 | ✅ | 面板就绪 5.65 s；生成 1.0–1.8 s | 2 行 / 2 条内联 SVG 墨线，无 Artifact 落库 |
| 9 | 导出 | ✅ | 1.2 s | 201，`validation.format=md`、`parse_status=complete`、`report_finding_count=267` |

**全流程合计：412.8 s**（不含首次失败的上传）。

### 2.2 公网 API 时延（每项 10 次采样，单位 ms）

| 接口 | 中位数 | 后端自报 `duration_ms` |
|------|--------|------------------------|
| `GET /health` | 623–1,422 | 2–5 |
| `POST /auth/login` | 1,354 | 15–40 |
| `GET /research/capabilities` | 1,213 | 8 |
| `GET /research/projects` | 642 | 12 |
| `GET /projects/{id}` | 678 | 20 |
| `GET /projects/{id}/tasks` | 680 | 9 |
| `GET /tasks/{id}/findings` | 631/684 | 30–50 |
| `GET /documents/{ver}/tables` | 758 | 40 |
| `GET /artifacts/{id}` | 1,332 | 12 |
| `POST /data-notes` | ~1,500（含体） | 12 |
| `POST /exports` | 1,200 | 60–120 |

→ **99% 的延迟来自 Vercel → serveo → 本机 的双跳代理**，后端本身很轻。

### 2.3 上传阈值（经站点 = 经 Vercel 代理）

| 文件大小 | 成功率 | 备注 |
|----------|--------|------|
| 40–220 KB | 5/5 | 0.9–4.3 s |
| 300 KB | 5/5 | 2.8–5.2 s |
| 400 KB | 2/3 | 偶发 502 |
| 500 KB | 2/3 | 偶发 502 |
| 800 KB | **0/3** | Vercel `ROUTER_EXTERNAL_TARGET_CONNECTION_ERROR_CD8` |
| 1.2 MB | **0/3** | 502 |
| 2.5 MB | **0/3** | 502 |
| 2.9 MB docx（真实论文） | **0/5** | 5.3–35.5 s 后 502 |

同一文件**直连隧道**（`https://scholarmind.serveousercontent.com`）：201 / 8–18 s，但也出现 `SEC_E_DECRYPT_FAILURE`、`Connection was reset`、中途 `http_code=100` 断流。

### 2.4 实时性与前端

- 已结束任务的 SSE 回放正常：`/tasks/{id}/events` 200、17,881 B / 1.4 s。
- **运行中的长连接 SSE 在 273 s 里出现 11 次 502**，前端退化为每 1 s 轮询 `GET /tasks/{id}`，全程 172 次。
- 诊断进度事件只有 `{"phase":"usage","model_calls":1,"tokens":2962}` —— **没有任何块进度/百分比**。
- 打开项目恢复现场：4.66 s、串行 12 个请求（capabilities→projects→project→tasks→findings×2→tables→artifacts→download→proposal）。
- 首屏：TTFB 214 ms、`load` 1.24 s；但 **CodeMirror 86 KB 在落地页就加载**（与首页无关）。

### 2.5 移动端（390×844）

- 无横向溢出（`scrollWidth=390`），但 `.rw-side` 占 **334 px（86% 屏宽）**，诗笺 334 px，数据笺表格需横向滚动 300 px，最小字号 12 px。
- 可用，但信息密度低、主次不分。

---

## 3. 问题清单（按优先级）

| ID | 级别 | 问题 | 影响 |
|----|------|------|------|
| P0-1 | 阻断 | 真实论文（>600 KB）无法经站点上传 | 目标用户的第一篇论文就传不上去 |
| P0-2 | 阻断 | 新用户默认验证码通道 503 且静默失败 | 无法注册/登录，且不知道为什么 |
| P0-3 | 阻断 | 本机 + serveo 免费隧道单点（僵尸子域/掉线） | 站点随时整体 502，用户以为产品挂了 |
| P1-1 | 严重 | 诊断 273 s 且无进度 | 用户不知道要等多久，极易放弃 |
| P1-2 | 严重 | 运行中 SSE 频繁 502，退化 1 s 轮询 | 进度卡顿、请求量放大、弱网更糟 |
| P1-3 | 严重 | 登录/上传等失败无错误提示（或 4 s 后消失） | 用户重试、误判产品坏了 |
| P1-4 | 严重 | 每次 API 600–1,400 ms | 页面"钝"，132 条 findings 打开要 4.7 s |
| P2-1 | 一般 | 前端写"≤20 MB"，后端实际限 200,000 码点 | 500 KB 中文文本即 422，文案误导 |
| P2-2 | 一般 | 导出结果卡读取不存在的 `validation.valid` | 「校验」永远显示「通过」 |
| P2-3 | 一般 | 首次访问引导遮罩覆盖登录页（z-index 9999） | 新用户点不到「发送验证码」 |
| P2-4 | 一般 | 移动端侧栏 334 px 近全屏 | 手机上是"侧栏 + 一列"，不是研究工作台 |
| P2-5 | 一般 | 重复注册返回 `INTERNAL_ERROR` 409 | 语义误导，前端无法给出"该邮箱已注册" |
| P2-6 | 一般 | CodeMirror 86 KB 首屏加载 | 首屏资源浪费 |

---

## 4. 逐项分析

### P0-1 大文件上传被 Vercel 代理截断

**现象**：2.9 MB docx 经 `https://www.quannengyanjiu.cn/api/v1/research/projects/{id}/documents` 上传，5 次全部 502（5.3–35.5 s）；800 KB 以上稳定失败。

**根因**：
- 上传走 `vercel.json` 的 `rewrites`（`/api/*` → serveo 隧道）。Vercel 的 rewrite 代理对**流式上行请求体**没有长连接保障，serveo 免费隧道上行只有 22–56 KB/s，代理在超时/背压时直接回 502（`ROUTER_EXTERNAL_TARGET_CONNECTION_ERROR_CD8`）。
- 直连隧道（跳过 Vercel）同一文件 201 / 8–18 s，说明**后端与隧道能处理 2.9 MB，瓶颈在 Vercel 代理层**。

**优化建议（按投入排序）**：
1. **直传对象存储**（首选）：前端用预签名 URL 把文件直传 S3/R2/OSS，后端只收 `object_key`，再由后端下载解析。彻底绕开代理与隧道带宽。
2. **独立 API 域名**：把 `api.quannengyanjiu.cn` CNAME 到隧道/云主机，前端上传走该域名（不经 Vercel rewrite），同时给 `CORS_ORIGINS` 放行。改动最小、当天可做。
3. **分片上传**：前端按 256 KB 切片 + 后端合并，可缓解但不能根治 48 KB/s 的带宽。
4. 前端在上传前按 **真实限制**（码点/大小）预检并提示，避免用户等 30 s 才看到 502。

### P0-2 认证通道不可用且静默

**现象**：
- `POST /api/v1/auth/send-code` → **503**（5.26 s）；后端日志 `smtp_auto_detected provider=网易163 host=smtp.163.com port=587` → `vercel_proxy_failed status=401 body={"success":false,"error":"Unauthorized"}`。
- 前端点击「发送验证码」后 6 s 内 `.auth-error` 为空、无 toast，按钮只是恢复原文本。
- 密码错误时同样无任何提示（`.auth-error` 空、停在 `#auth`）。
- 默认登录页是验证码模式；密码登录藏在「+ 使用密码登录」后面。
- 首个 6 步引导遮罩 `#onboardingOverlay`（`z-index:9999`）覆盖登录页，`elementFromPoint` 命中的是遮罩而不是按钮。

**根因**：
1. SMTP 凭据失效（网易 163 返回 401），且发信走的是被代理的 HTTP 通道。
2. `AuthPage.js` 的 catch 分支把错误文案插入后 **4 秒自动移除**；`send-code` 的 503 甚至没进入 catch（只在 finally 恢复按钮）。
3. 引导遮罩与登录页没有互斥逻辑。

**优化建议**：
1. 立刻把**默认登录方式改为密码登录**（验证码作为可选），并在 `send-code` 失败时给出明确文案：「验证码服务暂不可用，请使用密码登录/注册」。
2. 修 SMTP：改用 Resend/SendGrid/阿里云邮件推送的 API（HTTP 443），或把发信放到后端异步任务并记录失败原因。
3. 错误提示常驻直到用户修改输入（不要 4 s 自动消失），并加 `role="alert"`。
4. 首次访问若落在 `#auth`，不弹引导或让引导先于登录页完成（`z-index` 与路由互斥）。

### P0-3 隧道单点

**现象**：2026-11-30 03:34 与 12:30 两次 `remote port forwarding failed for listen port 80`；固定子域 `scholarmind`/`scholarmind2` 先后被僵尸会话占用，systemd `Restart` 计数持续增长，公网 `/api/platform-status` 502/503。

**根因**：
- serveo 免费隧道对匿名/免费会话的端口转发有存活期（约 10–15 分钟）与**会话残留**：进程被杀后服务端要等过期才释放子域。
- 整个后端只跑在本机 8023，靠一条 SSH 反向隧道暴露；任何一环（本机休眠、隧道、Vercel）都能让站点整体不可用。

**已做的缓解**：
- `/usr/local/bin/scholarmind-serveo-connect.sh`：按 `scholarmind → scholarmind2 … scholarmind5` 顺序尝试，转发失败自动换下一个子域（systemd `Restart=always` + 8 s）。
- watchdog 用公网 `platform-status` 判死，连续 2 次不健康才重启隧道，域名变化时自动 `point_backend.py --prebuilt` + `vc deploy`（快路径约 14 s）。

**根本建议**：
1. **把后端迁到云主机**（Render/Fly/轻量云），删掉隧道这一环。当前稳态内存 134 MB，Render 免费 512 MB 已足够（`render.yaml` 已就绪，只差用户在 dashboard Apply）。
2. 若必须留在本机：换 **Cloudflare 命名隧道**（需域名 NS 迁到 Cloudflare，避开本机代理对 7844 的 TLS 拦截）或 **Tailscale Funnel**，都比 serveo 免费版稳定。
3. 监控：watchdog 已有；再加一条「公网 5 分钟不可用 → 邮件/webhook 告警」。

### P1-1 诊断 273 s 且无进度

**现象**：25,592 码点 / 141 块，26 次模型调用、67,352 tokens，273.3 s 才 `succeeded`。前端进度卡只显示 `usage · tokens`，没有「已分析 37/141」。

**根因**：
- 诊断按块串行调用模型（26 次），单次 5–18 s。
- `task.progress` 事件 payload 只有 usage 计数，没有 `done/total`（`TaskStream.js` 的进度渲染读 `payload.done/expected_blocks`，永远取不到）。

**建议**：
1. 后端每完成一块就发 `task.progress {stage:"review", done, total}`，前端渲染进度条 + 预计剩余（按已完成块均值估算）。
2. 允许**先看前 N 条**：诊断流式产出 finding，前端增量渲染（现在要等整任务结束才展示）。
3. 块级并行（受每用户并发 1、系统 3 限制，可对单任务内的块做 2–3 路并发，注意 token 预算）。
4. 明确告知成本与时长（提交前显示「约 130 块 / 3–5 分钟 / 67k tokens」）。

### P1-2 SSE 502 与 1 s 轮询

**现象**：273 s 内 `/tasks/{id}/events` 出现 11 次 502；前端每 1 s `GET /tasks/{id}` 轮询 172 次（每次 ~600 ms，132 findings 快照较大）。

**根因**：Vercel rewrite 对长连接支持有限（边缘超时/空闲断开），serveo 隧道也会重置长连接。

**建议**：
1. 长连接改为**短轮询 + 游标**（`after_seq`），间隔从 1 s 退避到 2/4/8 s；或使用 `fetch` + `ReadableStream` 自行重连并带 `Last-Event-ID`。
2. 任务快照接口支持 `?fields=status,progress` 轻量模式，避免每 1 s 拉全量 findings。
3. 前端在 SSE 断开时显示「实时连接已断开，正在重连」而不是静默降级。

### P1-3 错误静默

已在 P0-2 覆盖登录；同类问题：
- 上传 502 时 `uploadError.message` 是 `请求失败 (502)`，没有「文件太大/网络中断」的区分。
- `DocumentUpload` 的本地提示写「上传失败，详情见右侧错误提示」，但右侧提示同样只有状态码。

**建议**：统一错误词典（网络/体积/格式/权限/服务不可用），并把 `details` 里的 hint 展示出来。

### P1-4 双跳延迟

600–1,400 ms/请求 × 打开项目 12 个串行请求 = 4.7 s 白屏。**建议**：
1. 合并接口：`GET /projects/{id}/workspace` 一次返回 project + documents + latest tasks + findings 摘要。
2. 直连 API 域名（同 P0-1 建议 2），去掉 Vercel 一跳。
3. 前端并行请求（现在 `restoreSceneState` 是串行）。

### P2 细节

- **P2-1 文案**：`DocumentUpload.js:13` 写 20 MB，后端按 200,000 码点；500 KB 中文即 191,100 码点接近上限。建议同时展示「≤20 MB 且 ≤200,000 码点」，并在选择文件后本地估算码点。
- **P2-2 导出卡**：`ResearchWorkspace.js:1660` 显示 `校验 ${validation?.valid === false ? '未通过' : '通过'}`，但 `validation` 里没有 `valid`（只有 `format`/`parse_status`）→ 永远「通过」。应读 `parse_status === 'complete'` 与 `format`。
- **P2-3 引导遮罩**：进 `#auth` 不遮挡，或把引导做成非阻塞的右下角气泡。
- **P2-4 移动端**：`@media (max-width: 640px)` 下 `.rw-side` 改为横向 chip 列表（项目/文档切换），主区全宽。
- **P2-5 错误码**：重复注册应返回 `EMAIL_EXISTS` 409，前端提示「该邮箱已注册，去登录」。
- **P2-6 首屏**：CodeMirror 仅在编辑页动态 `import()`。

---

## 5. 优化路线图

### 本周（P0，让真实用户能走完）
1. 认证：默认密码登录 + `send-code` 失败明确提示 + 修 SMTP 或换 HTTP 邮件 API。
2. 上传：新增 `api.quannengyanjiu.cn` 直连域名（CNAME → 隧道），前端上传走该域名；前端预检真实上限。
3. 隧道：接入 `scholarmind-serveo-connect.sh`（已上线）+ watchdog 自动 repoint；同时推进 Render/云主机迁移。

### 两周（P1，让体验可接受）
1. 诊断进度：`task.progress` 带 `done/total`，前端进度条 + 预计剩余；finding 增量渲染。
2. SSE：改游标轮询 + 退避；快照轻量字段。
3. 错误词典与常驻提示。
4. 接口合并 + 并行请求，把「打开项目 4.7 s」降到 1 s 内。

### 一个月（P2 + 架构）
1. 导出卡/文案/移动端/首屏资源。
2. 对象存储直传（S3/R2 预签名），彻底解决大文件。
3. 后端上云 + 托管 Postgres + 定时备份，替代本机 SQLite。

---

## 6. 复现方式（供复核）

```bash
# 健康
curl -s https://www.quannengyanjiu.cn/api/platform-status

# 全流程（真实论文，写入 tmp/audit/）
TEMP=C:/smapp/tmp/pw TMP=C:/smapp/tmp/pw node tmp/prod_audit2.mjs

# 数据笺就绪时长
TEMP=C:/smapp/tmp/pw TMP=C:/smapp/tmp/pw node tmp/note_ready3.mjs

# 上传阈值
python tmp/pub_upload_sizes.py

# 认证与错误提示
TEMP=C:/smapp/tmp/pw TMP=C:/smapp/tmp/pw node tmp/ux_probe.mjs
```

**注意**：`TEMP` 与 `TMP` 必须两个独立赋值（`TEMP=TMP=path` 会把 TEMP 设成字面量 `TMP=path`，Playwright 随后 `mkdtemp` 失败）。

---

## 7. 结论

- **能力层面：可落地。** 八阶流程、诊断、采纳、数据笺、导出在生产环境全部跑通，产物可下载、可复算。
- **交付层面：尚不可对外。** 大文件上传、新用户登录、隧道稳定性三条 P0 不解决，真实用户无法完成第一次完整使用。
- **最短路径**：默认密码登录（半天）+ 直连 API 域名（1 天）+ 后端上云（`render.yaml` 已就绪，2 小时）。这三件事做完，产品即可从「演示可用」变为「可交付」。

---

## 8. 修复进展（2026-11-30 晚）

### 已完成

| 问题 | 修复 | 验证 |
|------|------|------|
| P0-2 默认登录路径不可用 | `AuthPage.js` 重写为**密码优先**：邮箱 + 密码默认可见，验证码改为「改用邮箱验证码登录」的备用方式 | `initial {"overlay":false,"pwdVisible":true,"codeVisible":false}` |
| P0-2 错误静默 | 错误提示改为**常驻**（不再 4 s 自动移除），`role="alert"`；错误分类（401/409/429/5xx）分别给文案 | 错误密码 5 s 后仍显示「邮箱或密码不正确。忘记密码可改用验证码登录。」 |
| P0-2 验证码失败无反馈 | 发送失败时明确提示「验证码发送失败：邮件服务暂时不可用。已为您切换到密码登录。」并自动切回密码模式 | `send_code_failure {"err":"…已为您切换到密码登录。","backToPassword":true}` |
| P0-2 重复注册语义 | 409 映射为「该邮箱已注册，请切换到「登录」并使用密码进入。」 | `dup_register` 实测通过 |
| P2-3 引导遮罩挡登录页 | `Onboarding.initOnboarding()` 在 `#auth` 不弹出；`App.js` 监听 `hashchange`，登录后回工作台再展示 | `overlay=false` on `#auth`；`#homepage` 仍出现引导 |
| P2-1 上传文案误导 | 提示改为「单文件 ≤ 20.00 MB，且文本不超过 200,000 码点（约 20 万字符）」 | 构建产物已上线 |

### 验证记录

- 注册新用户：`audit-<ts>@example.com` → 200 → `#homepage`，`sm_token` 140 字符。
- 既有用户登录：`deploy-check-1795757964@example.com` → `#homepage`。
- 部署：`vc deploy --prebuilt --prod --yes`，`platform-status` 全 ok。

### 仍未完成

- SMTP 服务端（`send-code` 仍返回 503/502）：需换 Resend/SendGrid/阿里云邮件推送的 HTTP API 或修 163 授权码。
- 上传通道（P0-1）：已改为**分片上传**（见 §9），但公网隧道吞吐只有 4–6 KB/s，2.9 MB 仍需数分钟；根治仍需把后端迁到真实主机或对象存储直传。
- 诊断进度（P1-1）、SSE 退避（P1-2）、接口合并（P1-4）。


## 9. 上传通道改造（P0-1，2026-11-30 深夜）

### 9.1 为什么不是「直连域名」

曾按「浏览器直连隧道、绕开 Vercel rewrite」实现（`/api/platform-status` 返回 `backend_origin` + 后端 CORS 白名单加站点域名），但实测：

- 浏览器解析 `*.serveousercontent.com` 得到本机透明代理的 `198.18.x` 假 IP，直连请求 `ERR_HTTP2_PROTOCOL_ERROR`；
- 即便绕开 DNS，隧道对 32 KB 的 PUT 就已经 6 s 超时返回 502。

结论：直连只能救「代理限制」这一类问题，救不了「隧道带宽」。该路径保留在 `platform-status` 的 `backend_origin` 字段里供诊断，不作为上传主路径。

### 9.2 分片上传（已实现，已本地验证）

| 层 | 变更 |
|----|------|
| 后端 | 新增 `src/backend/research/chunked_upload.py`：`POST /research/projects/{id}/uploads` 建会话（6 小时 TTL、临时目录 `<UPLOAD_DIR>/_chunks/<upload_id>`）、`PUT /research/uploads/{upload_id}/chunks/{index}` 写分片（≤1 MiB）、`POST /research/uploads/{upload_id}/complete` 按序拼装并走原有 `document_service.upload_document`（体积上限、类型校验、内容哈希去重语义完全一致）、`DELETE` 中止 |
| 前端 | `researchApi.uploadDocument()`：>64 KiB 自动走分片；**自适应片大小**（32 KiB–512 KiB：单片 >6 s 减半，<1.5 s 加倍）、单片最多 4 次重试（5xx/网络）、`onProgress` 回调 |
| UI | `DocumentUpload` 显示「上传中 42%（分片 5/46）…」，完成后切「分片已上传，服务端解析中…」 |

**本地端到端验证**（`tools/local_preview.py` + 移动端无关的真实 Chromium）：

```
chunkPut=46  paperMb=2.83  parsed=true
main: 解析完成 2.83 MB · 25592 码点
consoleErrors=0
```

**公网验证**（`https://www.quannengyanjiu.cn`，localhost.run 兜底隧道）：

```
chunk 1/8 200 14402ms   chunk 2/8 200 11708ms …
8 个 64 KiB 分片合计 114.5s（≈4.6 KB/s）
```

即：**功能可用、体验不可用**。分片解决了「单请求 502」，但没有解决「隧道带宽」。在 4–6 KB/s 下，2.9 MB 论文需约 8–12 分钟；这是基础设施上限，不是前端能优化的部分。

### 9.3 隧道现状（本次审计期间恶化）

- serveo：对本机 IP 开始持续拒绝 `remote port forwarding failed for listen port 80`（固定子域与匿名均失败，`-p 443` 同样失败），疑为短时间内大量会话触发风控；
- 已将 WSL 单元切到 **localhost.run** 兜底（`scholarmind-serveo.service` → `/usr/local/bin/scholarmind-lhr-tunnel.sh`），`fetch` 侧正常，但免费档限速到个位数 KB/s；
- watchdog 已适配新域名（`*.app.lhr.life`）与「非 serveo 域名不钉边缘 IP」的探测方式。

### 9.4 结论与建议

1. **短期**：分片上传保留（它让「小文件 + 慢链路」可用），但要在 UI 上明确预计时间，并在 <20 KB/s 时提示「网络较慢，建议压缩或换网络」。
2. **根治**：把后端放到真实主机（Render/Railway/Fly/国内轻量云）或至少把「上传」这一步做成对象存储直传（浏览器 → S3/OSS/R2 预签名 URL），API 只登记元数据。按当前隧道质量，任何「本机常驻 + 免费隧道」的方案都不足以支撑 2 MB 以上的论文上传。
3. **验收口径**：以「2.9 MB docx 在 30 s 内上传完成」为通过线，当前不达标。


## 10. 修复进展（2026-12-01 凌晨）

| 项 | 状态 | 证据 |
|----|------|------|
| P1-1 诊断无进度 | **已修** | 后端在每完成一个块时追加 `task.progress{phase:"blocks",done,total,percent}`；前端 `TaskStream` 渲染「分析进度 8/8 块 · 100%」进度条。本地预览真机验证：`progressFirst="分析进度\n8/8 块 · 100%"`、`progressFillWidth="100%"`、任务 `已完成` |
| P2-2 导出卡读错字段 | **已修** | 结果卡改为 `validation.format` / `parse_status` / `appended_sections` / `report_finding_count`，不再读不存在的 `validation.valid` |
| P0-1 大文件上传 | **部分修** | 分片上传（32 KiB–512 KiB 自适应、单片重试 4 次、进度回调）已上线并通过本地真机验证（46 片 / 2.83 MB / 解析成功）；公网受隧道带宽限制（4–6 KB/s），2.9 MB 仍需 8–12 分钟 |
| P0-2 认证可用性 | **已修** | 密码优先登录、常驻错误提示、遮罩不挡登录页（见 §8） |

### 10.1 本轮新发现（未修）

1. **SQLite 单写者争用会打出 500**：诊断任务运行期间并发登录，`INSERT INTO login_attempts` 报 `database is locked`（HTTP 500，`INTERNAL_ERROR`）。WAL 与 `busy_timeout=30s` 已在 `src/backend/db/session.py` 打开，仍会被长事务挤住；现有 `settings.DATABASE_URL` 是单文件 SQLite。**根治：迁移到 Postgres**（`render.yaml`/`docker-compose` 已按 URL 抽象，切换成本低）。
2. **隧道供应商持续降级**：serveo 直接拒绝本机 IP（`remote port forwarding failed`）；localhost.run 免费档把请求延迟 9–58 秒并限速到个位数 KB/s，且每次重连换子域（本次已换到 `70881552995c4d.app.lhr.life`，Vercel rewrite 需重新指）。**这类故障无法用代码消化，只能换托管。**
3. 控制台仍有 `cdn.jsdelivr.net` 外链被 ORB 拦截（CodeMirror 主题），不影响主流程，但首屏仍加载 CodeMirror（与主页无关）。

### 10.2 结论

- 产品**能跑通**：八阶流程在生产环境实测成功（诊断 273 s、132 条发现、采纳 6.9 s、数据笺 1 s、导出 1.2 s）。
- 产品**还不能稳定交付**：瓶颈已不在业务代码，而在「家用机 + 免费隧道 + SQLite」这套部署底座。上传、登录、SSE、接口时延的全部异常都能追到这三者。
- 下一步只有两条路：
  1. **上真实主机**（Render 蓝图已就绪，需在 dashboard 点 Apply 并填 `DEEPSEEK_API_KEY`；或任意 VPS）；
  2. 维持本机，但把上传改为对象存储预签名直传、DB 换 Postgres、隧道换付费固定域名。

---

## 12. 2026-12-02 隧道重建：ngrok 固定域名 + Vercel 代理函数

### 12.1 根因：不是隧道抖动，是 Host 头

前面所有「上传 502 / 登录 502 / SSE 502」里，有一半与隧道无关。`vercel.json` 的 rewrite 会把浏览器原始 `Host: www.quannengyanjiu.cn` 一起转发给上游；ngrok 只接受 `Host` 等于自己域名的请求，否则回 **421**，Vercel 再包成 **502 + body `no tunnel`**。所以「同一时刻直连 ngrok 是 200、经站点是 502」同时成立。

修法：新增 `api/proxy.js`（Vercel Node 函数），把 `/api/*` 全部转成一次服务端 `fetch`：

| 处理 | 说明 |
|------|------|
| 路径 | rewrite 写成 `/api/:path((?!platform-status$|proxy$|send-email$|send-team-invite$).*)` → `/api/proxy?__p=:path`（Vercel 用 path-to-regexp，裸正则会被判 `invalid_rewrite`） |
| 请求头 | 去掉 `host`、`connection`、`content-length`、`accept-encoding` 等 hop-by-hop 头，补 `ngrok-skip-browser-warning: true` |
| 体积 | `module.exports.config = { api: { bodyParser: false } }` + `for await (const chunk of req)` 原始转发，2.9 MB 上传不再被解析器截断 |
| 响应 | 透传状态码与响应头（去掉 `content-encoding`），`Cache-Control: no-store`；上游不可达回 502 `PROXY_UPSTREAM_UNAVAILABLE`（`retryable: true`） |

修好后浏览器内每 1 秒打 `/api/v1/health`，**25/25 全部 200**（同一脚本在修复前 25/25 是 502）。

### 12.2 隧道：ngrok 免费固定域名

| 项 | 值 |
|----|----|
| 隧道 | `ngrok http 8023 --url https://kindred-oxidant-green.ngrok-free.dev`（免费版 1 条 + 固定域名，免信用卡） |
| 配置 | `C:/vtmp/ngrok/ngrok-hb.yml`：`heartbeat_interval: 10s`、`heartbeat_tolerance: 90s`（小于 10 s 会被判 `ERR_NGROK_111`） |
| 吞吐 | 单次 multipart 上传 2.9 MB → **201 / 15.4 s（约 192 KB/s）**，是 localhost.run 的 40 倍 |
| 插页 | 免费版对浏览器请求回警告页；带 `ngrok-skip-browser-warning: true` 头即为正常响应（前端 `TUNNEL_HEADERS` 已覆盖 fetch / SSE / 下载 / refresh） |

### 12.3 上传：分片直连后端

`/api/proxy` 仍要过 Vercel 边缘（2.9 MB 约 4 分半），因此上传改走**直连后端域名**：

- `researchApi.uploadDocument` 先读 `/api/platform-status` 的 `backend_origin`（缓存 60 s；`localStorage.sm_upload_direct = '0'` 可关闭），分片 PUT 与 `complete` 直接打到 `https://kindred-oxidant-green.ngrok-free.dev`，失败才回落同源；
- CORS 已在 `src/backend/config.py` 白名单里放开 `https://www.quannengyanjiu.cn`（预检返回 `access-control-allow-origin`）；
- 分片参数：256 KiB 默认、64 KiB–1 MiB 自适应、单片 12 次指数退避（上限 12 s）、整包 8 次换会话重试；**404 也视为可重试**，因为隧道断开时 ngrok 回的是 HTML 404 而不是 JSON；
- 实测：44 个分片请求全部 201、`complete 201`、面板出现「解析完成」、控制台 0 错误，整包 **2 分 45 秒**。

### 12.4 仍未解决

1. **`send-code` 仍 503**：邮件走 SMTP（网易 163），经隧道/函数被拦成 401 → 需要换 HTTP 邮件 API（Resend/Postmark）或部署到能直连 SMTP 的主机。
2. **SSE 经函数会缓冲**：Vercel 函数按响应整体返回，`text/event-stream` 的心跳优势消失；前端已退化为 1 s 轮询 `GET /tasks/{id}`，功能可用但请求量高。
3. **SQLite 单写者**：诊断期并发登录仍可能 `database is locked` → 500。
4. **常驻性**：ngrok 目前是本次会话的后台进程，机器重启即失效；watchdog 已停用（避免它读旧日志把域名改回 lhr），需要改成 systemd 单元 + 新域名探测再启用。
5. **Render 路线暂停**：免费 Web Service 也要绑卡（$1 预授权），用户没有美元账户。

### 12.5 本轮改动清单

`api/proxy.js`（新增）、`vercel.json`（代理 rewrite）、`api/platform-status.js`（`backend_origin`）、`src/frontend/src/services/api.js`（`TUNNEL_HEADERS`、`putBinary`）、`src/frontend/src/services/researchApi.js`（直连上传 + 重试策略）、`src/backend/research/chunked_upload.py`（256 KiB / 512 片）、`src/backend/routers/research.py`（`total_chunks` 上限）、`scripts/local_watchdog.py`（ngrok 域名与跳过插页头）。提交 `ff8073b`。

### 12.6 复验中发现并修掉的两个前端缺陷

八阶复验（新项目 `八阶复验 20261202142309`、133 条发现）在「数据笺」一步卡住，顺藤摸出两个真实缺陷：

| 缺陷 | 根因 | 修法 |
|------|------|------|
| 多表文档无法切换表格（下拉框永远禁用） | `src/frontend/src/utils/dom.js` 的 `createElement` 对所有属性调 `setAttribute`；`DataNotePanel` 传 `disabled: undefined` 被序列化成 `disabled="undefined"`，而布尔属性只要存在就生效 | `createElement` 跳过 `undefined/null/false`，`true` 写成空属性值 |
| 打开项目后数据笺仍提示「先打开一个项目」 | 面板宿主节点被步骤重渲染换掉后，`noteSignature` 未失效，`replaceChildren` 被跳过，留下旧提示 | 宿主不在文档里时重置签名；`ensureNoteTable` 结束前强制重建 |

复验结果（`tmp/e2e-evidence/*-tail.json`）：表格下拉 `disabled=false`、5 个选项；选「表 2（知识类别）」后生成数据笺 → 2 行 2 条墨线、笺注「值域 · 条数 96–134 / 占比 41.7–58.3 / 摘要 sha256:802bbe8c9a7…」；导出 `201`，结果卡「106.6 KB · MD · 原文解析完整 · 附章 diagnosis_report · 报告 133 条」；移动端 390×844 无横向溢出；控制台 0 错误；整段 50.3 s。提交 `811579a`。

### 12.7 隧道常驻：ngrok 交给 systemd

之前 ngrok 跑在会话内的后台进程里，会话一结束站点就断。现改为 WSL systemd 单元，与后端同机制：

| 单元 | 作用 | 关键配置 |
|------|------|----------|
| `scholarmind-ngrok.service` | 常驻 ngrok 固定域名隧道 | `ExecStart=/mnt/c/vtmp/ngrok/ngrok.exe start api --config=C:/vtmp/ngrok/ngrok-hb.yml --log=stdout --log-format=logfmt --log-level=info`、`Restart=always`、`RestartSec=10`、日志 append 到 `/mnt/c/vtmp/logs/serveo.log`（沿用 watchdog 的日志路径） |
| `scholarmind-serveo.service` | 已 `disable --now` | 保留单元文件，回滚时可直接再启用 |

- 配置文件 `C:/vtmp/ngrok/ngrok-hb.yml`：`agent.heartbeat_interval: 10s`、`heartbeat_tolerance: 90s`（低于 10s 会被服务端拒：`ERR_NGROK_111`），`tunnels.api` 指向 `127.0.0.1:8023` 与 `kindred-oxidant-green.ngrok-free.dev`。
- `/usr/local/bin/scholarmind-restart-tunnel.sh` 改为消费触发文件后 `systemctl restart scholarmind-ngrok.service`（原来重启的是 serveo 单元）。
- 验证：`systemctl is-active` → `ngrok`/`backend-v2`/`restart-tunnel.timer` 三者 `active`、`NRestarts=0`；隧道 `/api/v1/health` 连续 3 次 200；公网 `platform-status` 连续 3 次 `{"status":"ok",...,"backend_origin":"https://kindred-oxidant-green.ngrok-free.dev"}`；首页 `200 / 1.03 s`。
- 本机 schannel 对 ngrok 证书报 `server closed abruptly (missing close_notify)`，探测需 `curl --http1.1 --ssl-no-revoke`；这只是本机吊销检查的问题，浏览器与 Vercel 边缘不受影响。
- `scholarmind-watchdog.service` 仍 `inactive`：固定域名下它没有可做的事（不会 republish），且它的后端兜底走的是 NSSM 的 8020 服务；等托管迁到固定主机后再恢复更合适。

## 14. 事件游标与诊断期写锁（2026-12-03）

### 14.1 SSE → 短轮询

审计期 `/tasks/{id}/events` 经 Vercel 函数出现 11 次 502，前端只能靠 1 s 整快照轮询兜底（172 次）。本轮改为游标拉取：

| 层 | 改动 | 位置 |
| --- | --- | --- |
| 后端 | 新增 `GET /api/v1/research/tasks/{task_id}/event-batch?after_sequence=&limit=` → `{items, next_sequence, status, terminal, has_more}`；与 SSE 共用 `_event_payload()` | `src/backend/routers/research.py` |
| 测试 | 4 例：游标过滤、`limit`/`has_more`、终态、他人任务 404 | `src/backend/tests/test_research/test_event_batch.py` |
| 前端 | `listTaskEventBatch()` + `runStream()` 改短轮询（有事件 600 ms、空闲 2 s、失败指数退避上限 15 s、401 即停） | `src/frontend/src/services/researchApi.js`、`src/frontend/src/pages/ResearchWorkspace.js` |

实测（诊断运行期间）：`{"batch":16,"batchFail":0,"sse":0}`，0 个 502。

### 14.2 诊断期间登录 500 的根因与修复

复现：诊断任务运行中 `POST /auth/login` → `INTERNAL_ERROR: (sqlite3.OperationalError) database is locked [SQL: INSERT INTO login_attempts ...]`。

根因：`review_workflow` 在块进度/用量事件后从不提交，整条 4.5 分钟流水线持有一个写事务，SQLite 单写者下其它写全部排队。

| 修复 | 内容 |
| --- | --- |
| `src/backend/research/review_workflow.py` | `_emit_usage`/`_emit_blocks` 追加事件后 `await db.commit()`，失败 `rollback` 并 warning，不中断诊断；补模块级 `logger` |
| `src/backend/db/session.py` | 连接钩子增加 `PRAGMA busy_timeout=30000` |
| `src/backend/routers/auth.py` | 审计写改 SAVEPOINT + 3 次重试；插入前把本连接 `busy_timeout` 压到 300 ms、结束后恢复，**审计失败绝不把登录变成 500 或长等待** |

复验（本地 8023，边跑 2.9 MB 论文诊断边登录）：

| 阶段 | 修复前 | 修复后 |
| --- | --- | --- |
| 诊断中登录 | HTTP 500 | 200 |
| 诊断中登录耗时 | 10–98 s（等锁） | 1.95–2.82 s |
| 事件批次 | — | 每次 1–3 条，`status` 从 `queued`→`running`，终态 `succeeded`/`terminal=true` |

测试：`pytest src/backend/tests/test_research src/backend/tests/test_auth_entitlements.py -q` → **323 passed**；`ruff check src/backend` 全绿。

## 13. 邮件验证码通道（2026-12-03）

审计里 `POST /auth/send-code` 一直 503，本轮把它修到位，结论是「通道本来是通的，是我们用错了端口、又让前端走进死路」。

### 13.1 三个真实原因

| 现象 | 根因 | 修法 |
|------|------|------|
| 发送必 503，耗时 5.2 s | `_detect_smtp` 对 163 返回 587，而 163 的 587+STARTTLS 会被直接断链（实测 `SMTPServerDisconnected`），465 却能登录 | `_send_sync` 改成 465 (SSL) 优先、失败再退配置端口，日志回报实际端口 |
| 日志里 `vercel_proxy_failed 401` | Vercel 邮件代理要求 `X-API-Key` 等于 Vercel 侧环境变量；本地 key 与线上不一致，代理只会回 401，还白占 6 s 超时窗口 | 代理通道与 SMTP 通道同条件（都需要 SMTP 凭据），401 会被记为失败并退避 5 分钟 |
| 前端默认就是验证码模式，失败无提示 | 没有「通道是否可用」的概念，能力缺失时用户只能撞墙 | 新增 `GET /api/v1/auth/email-capability`（含 TCP 可达性探测、60 s 缓存）；`AuthPage` 在不可用时隐藏验证码入口并常驻说明 |

### 13.2 实测

- 直连后端 `send_verification_email(SMTP_USER, code)`：修复前 5.6 s（先撞 587 再走 465），修复后 **0.6 s**（一步 465 成功）。
- 经公网 `POST https://www.quannengyanjiu.cn/api/v1/auth/send-code`：**200 / 1.67 s / `email_sent: true`**（修复前 503 / 5.26 s）。
- 本机回环路径：`send-code` 返 `delivery_mode=local` 并带码 → `POST /auth/login {email, code}` **200**，`access_token` 140 字符，验证码登录链路本身无问题。
- 浏览器（生产）：`.auth-mode-toggle` 可见（「改用邮箱验证码登录」）、`.auth-email-unavailable` 隐藏、切换后验证码输入可用、控制台 0 错误。
- 单测：`test_auth_entitlements.py` **12 passed**（新增 4 条：无通道 / 通道不可达 / 通道可用时仍走投递 / 能力查询），`ruff` 全绿。

### 13.3 仍未解决

- 换成别的网络环境（例如本机上行被封 SMTP）时，`smtp_reachable` 会变 false，前端会自动隐藏入口——这是有意的降级，不是缺陷。
- 真正的兜底仍是换 HTTP 邮件 API（Resend 等），需要外部账号；当前 SMTP 465 可用，暂不引入。

## 15. 不再把开发期信息暴露给用户（2026-12-03 晚）

用户的原始反馈是「点进来显示后端服务未启动，请在终端执行」，这类信息不该出现在产品里。本轮按「用户看到的每一句都必须是产品语言」这条线做了全站排查，找到的根因不止一处。

### 15.1 四类根因

| 现象 | 根因 | 修法 |
|------|------|------|
| 整站提示「后端服务未启动」，登录直接失败 | `api.js` 允许把 `apiBase` 写成任意绝对地址并持久化；浏览器 localStorage 里留着已废弃的 `https://api.quannengyanjiu.cn`，于是所有请求都打到不存在的服务 | 新增 `sanitizeApiBase()`：只接受同源地址，其余一律回落空串（同源）；历史脏值自动失效，用户不需要清缓存 |
| 探活失败弹「请在终端执行 uvicorn app:app --reload」 | `main.js` 把开发自测命令写进了产品 UI | 换成 `showBanner()/probe()` 循环：文案「服务连接中断，正在自动重试…」+「立即重试」，8 s 自动重试，恢复后自动收起 |
| 研究/写作/计算页出现 `GET /tasks/{id}/findings`、`SSE`、`event-batch`、`Bearer`、`HTTP 500 · CODE` | 组件把接口路径和状态码当作说明文字 | 12 个文件统一改写成用户语言（如「任务在服务端执行，离开本页不会取消」），`ErrorState` 只在 5xx 时提示「把当前时间反馈给我们」 |
| 顶部导航「智能体」进 404 | `AgentPage.js` 存在但 `router.js` 没注册 `agent` 路由 | 补 `pageLoaders['agent']` 与 `routes['agent']` |

### 15.2 顺带修掉的两个真实缺陷

1. **`#readiness` 恒 404，但资源其实加载成功。** 真因是 `ReadinessPage.js` 里写 `AGENTS.forEach(...)`，而 `utils/constants.js` 的 `AGENTS` 是**对象**（`{researcher: {...}}`）不是数组 → 渲染抛 `TypeError: c.forEach is not a function`。更糟的是 `router.js` 把渲染异常也当成 404 处理，于是「页面挂了」被显示成「地址不存在」。修法：改成 `Object.values(AGENTS).forEach(...)`；同时新增 `PageErrorPage`，渲染失败时显示「这个页面没能打开 / 重试 / 返回首页」，不再伪装 404。
2. **能力面板把内部字段直接打印给用户。** `WorkspaceStates.js` 把 `cap.detail` 整个 `JSON.stringify` 拼进说明（会露出 `{"models":{...},"probe":"startup","llm_reachable":false}`），后端 `capabilities.py` 的模型探测失败文案也带着供应商名和「API」字样。修法：前端只展示 `reason` + 影响范围；后端把「探测超时」改述为「启动探测未在时限内返回，暂未确认模型可用；开始任务时会再次尝试，失败会明确告知原因。」

### 15.3 验证（生产 `https://www.quannengyanjiu.cn`）

- 全路由扫一遍（登录态、1440×900）：`landing / homepage / readiness / research / agent / writing / computational / pricing / about / settings` 全部渲染正常，`pageerror` 与 console error 均为 0。
- 敏感词扫描（渲染后的可见文本）：`uvicorn / 终端 / npm run / 后端未启动 / 后端服务 / localhost / 127.0.0.1 / 请检查 / SSE / schema_version / Traceback / HTTP 5 / GET / / POST / / Bearer` —— 10 个页面命中数全为 0。
- 构建产物扫描（`dist/assets/*.js` 共 18 个文件）：上述关键词命中数同样全为 0（仅 `schema_version` 作为请求体字段保留在代码里，不进 UI）。
- 故障演练：`page.route` 掐断 `/api/v1/health` → banner 出现且文案正确；放开后 12 s 内自动消失。
- 研究页实测：`.rw-workspace` 可见（`hidden=false`）、侧栏 322 px、8 步流程与诗笺正常、无 pageerror。

### 15.4 仍未解决

- 未登录且没有会员权益的新账号，研究页会显示「全文诊断任务 / 修改建议任务 / 大纲起草任务：无权限」。这是真实权益判断（`pipeline_access`），文案已改成「当前会员权益不包含该任务类型（未开通或已过期）」，但**文案背后的产品决策**（免费档能否跑完整流程）还没定，属于商业策略而非缺陷。
- 移动端 390×844 下研究页侧栏仍占 334 px（近乎满屏），信息架构需要重排。
- `#writing` 正文仅 200 余字符，编辑器与 Agent 面板的可用性尚未深测。

## 16. 权益提示与窄屏侧栏（2026-12-03 晚，第二轮）

§15 把「看不见的错」变成了可读的说明，但实测下来又暴露两个体验问题：说明写了，用户不知道下一步做什么；窄屏下侧栏把正文挤没了。

### 16.1 全文诊断被权益拦住时，给出可执行的下一步

- 现象：新注册的免费账号打开一个已有文档的项目，「开始全文诊断」灰着，提示「全文诊断能力当前不可用：当前会员权益不包含该任务类型（未开通或已过期）。该按钮已禁用，不会假装成功」——诚实，但没有出口。
- 判据：`reviewGate.blocked` 里存在 `name === 'task.review'` 且 `status === 'unauthorized'` 的分支，说明拦路的是权益而不是能力故障。
- 修法（`src/frontend/src/pages/ResearchWorkspace.js`）：该分支改为注意色提示「全文诊断需要会员权益 / 上传与数据笺不受影响，可以先把文档准备好；开通会员后即可开始全文诊断。」并附「查看套餐」按钮（`navigateTo('pricing')`）。能力故障仍走红色提示与原文案，两者不混。
- 验证（生产，真实账号 + 真实项目 `rproj_f93681d43f7b418fb0425b9129f834d2`，含 1 份 Markdown 文档）：`.rw-scope-note` 文本为「全文诊断需要会员权益 上传与数据笺不受影响… 查看套餐」，按钮列表 `["查看套餐"]`，`pageerror` 0。

### 16.2 窄屏把侧栏折叠起来

- 现象：390×844 下 `.rw-side` 固定 322–334 px，正文只剩几十像素；`@media (max-width: 1080px)` 原本只是把侧栏从 sticky 改静态，仍是上下两段全宽。
- 修法：侧栏内容包进 `<details class="rw-side-fold">`，卡片宽度 ≥1081 px 时通过 `window.matchMedia('(min-width: 1081px)')` 自动展开、并隐藏 `<summary>`；窄屏默认折叠、`summary` 显示「项目与功能状态」，同时用 `order` 把主区排到侧栏之前。折叠状态随窗口跨断点自动同步。
- 验证（生产，同一账号）：

| 视口 | 横向溢出 | 侧栏顶部 | 主区顶部 | 折叠 | 摘要可见 |
|---|---|---|---|---|---|
| 390×844 | 无 | 665 | 242 | 收起 | 是 |
| 1440×900 | 无 | 166 | 166 | 展开 | 否 |

侧栏宽度仍是 334 px（`display:flex` 撑满），但因为折叠且排在正文之后，正文不再被挤占。

### 16.3 附带的标签补齐

- `WorkspaceStates.js` 的 `CAPABILITY_LABELS` 缺 `data_notes`，能力面板会直接显示英文标识，已补「数据笺」并加入 `PRIORITY`。
- `capabilities.py` 的 `granularity` 本地化：`sandbox（仅管理员）`→`管理员专用`、`browser automation（未开放）`→`暂未开放`、`按权益`→`会员权益`、`metadata_only（不承诺全文）`→`仅元数据（不承诺全文）`。`test_capabilities.py` 17 项全过。

### 16.4 项目只能新建、不能收起（新增归档）

- 现象：项目列表只有「新建 / 刷新 / 选中」，试错建出来的项目永远堆在侧栏；七个同名「八阶全流程」项目把列表挤满。PRD 的双写表只有 `GET/PATCH /projects/{id}`（`status` 允许 `active` / `archived`），没有删除语义——因为删除会连带销毁文档、任务与成果（PRD §6 要求既有成果不因会员到期或误操作被清掉）。所以正确动作是**归档**，而前端一直没接这个能力。
- 修法：
  - 后端 `_list_projects` 默认加 `Project.status != "archived"`；`GET /projects` 新增 `include_archived: bool = False`，归档项目仍可显式取回（数据不丢）。
  - 前端 `ProjectList` 每个项目右侧加一个淡色「归档」按钮；`ResearchWorkspace.archiveProject()` 先 `showConfirmDialog`（「会从列表里隐藏；文档、诊断记录与导出成果都保留，不会删除」），确认后 `PATCH /projects/{id}` `{status:'archived'}`，若归档的是当前项目则清空现场并 `sync()`。
- 验证：
  - `pytest src/backend/tests/test_research/test_project_tasks.py` 新增 `test_archived_projects_are_hidden_by_default`：归档后列表不含该项目、`?include_archived=true` 能取回 —— 4 passed。
  - 生产浏览器实测：新建项目 → 点「归档」→ 弹窗文案「归档这个项目？… 文档、诊断记录与导出成果都保留，不会删除」→ 确认后该项目从列表消失、其余项目不变、`pageerror` 0。
  - 该账号此前遗留的 3 个「权益提示验收」与 2 个「归档验收」测试项目均已归档，用户列表恢复干净。

### 16.5 新注册用户走不到核心流程（P0，已按「一次完整体验」落地）

- 复现（现注册免费账号 `chk…@example.com`，`plan=free`）：上传 Markdown 201 → `POST /research/tasks {kind:"review"}` 返回 **402** `PAYMENT_REQUIRED`「专家修订论文需要论文进阶包或月度会员。」，`details={"capability":"external_review","entitlement_code":"PAYMENT_REQUIRED"}`。
- 代码依据：`src/backend/services/entitlement_service.py:104-118` 的 `external_active = membership_active or _active(quota.external_review_expires_at)`；新用户 `membership_expires_at` 与 `external_review_expires_at` 均为空、`generation_credits=0`、`shared_pipeline_credits=0` → `pipeline_access` 三项全 false。`src/backend/research/capabilities.py:482` 据此把 `task.review` / `task.draft_from_outline` / `task.revision` 标 `unauthorized`。
- 影响：免费额度只覆盖 20 次对话（`FREE_CHAT_LIMIT`），**产品最核心的「上传论文 → 全文诊断 → 采纳修改 → 导出」四步一步都跑不了**；新用户注册后先看到「全文诊断需要会员权益」，没有任何试用路径，转化前就流失。
- 已做的止血（不改商业策略）：研究页在权益拦截时给出「查看套餐」按钮（§16.1）；能力面板如实说明「当前会员权益不包含该任务类型」；错误码语义正确（402 + `entitlement_code`），不是 bug。
- 决策与落地（用户 2026-12-03 选 A：给新用户一次完整体验）：
  - `src/backend/config.py` 新增 `FREE_TRIAL_DAYS: int = 7`、`FREE_TRIAL_PIPELINE_CREDITS: int = 3`、`FREE_TRIAL_GENERATION_CREDITS: int = 0`（都可配；`FREE_TRIAL_DAYS=0` 即关闭试用）。
  - 注册时（`auth_service.register_user` 与验证码自动注册两条路径、`entitlement_service.ensure_quota` 兜底路径）写入 `external_review_expires_at = now + FREE_TRIAL_DAYS`、`trial_revision_credits = FREE_TRIAL_PIPELINE_CREDITS`、`trial_generation_credits = FREE_TRIAL_GENERATION_CREDITS`、`shared_pipeline_credits = 0`。
  - **额度按用途拆桶**（第二轮迁移）：`trial_revision_credits` 只覆盖「采纳修改」，`trial_generation_credits` 只覆盖「写作/大纲生成」，付费套餐的 `shared_pipeline_credits` 仍两类通用。这样「送一次完整体验」不会被拿去跑写作。
  - 迁移 `src/backend/db/migrations/versions/m8_trial_credit_split.py`（`down_revision = "m7_user_devices"`）：`batch_alter_table` 增两列；存量 `plan='free' AND shared_pipeline_credits > 0` 的用户把额度搬进 `trial_revision_credits` 并把 `shared` 清零；`downgrade` 反向合并。生产走 `SERVERLESS_MODE`，Alembic 不执行，因此 `src/backend/core/events.py` 的 `_ensure_schema_columns` 增加 `ADD COLUMN IF NOT EXISTS` 与同一段幂等 `UPDATE` 兜底，冷启动即自动完成同样的迁移。
  - 效果：新用户 7 天内可直接跑「上传 → 全文诊断 → 采纳修改（3 次）→ 导出」，`pipeline_access` 为 `{generation:false, external_review:true, modification:true}`；生成/写作在试用期内仍是付费墙；`membership_active` 仍为 false，不会误显示为会员。
  - 测试：`test_new_user_trial_grants_one_full_experience_then_expires`（注册即有 external_review、到期日 6–7 天内；清零后 `/auth/me` 回报 false）；新增 `test_trial_credit_covers_modification_but_not_generation`（生成立刻 `PAYMENT_REQUIRED`，修改依次 3→2→1→0 后同样 402）；`test_phone_register_login_and_initial_20_free_chats` 更新为「修改可用、生成不可用 + 3 次修订额度」；`test_all_three_quick_pipelines_reject_user_without_entitlement` 先清空试用再验证 402；支付类测试在授予商品前清零三个桶。`test_auth_entitlements.py` 15 passed、`test_payment_products.py` 7 passed、`test_research/test_capabilities.py` 17 passed、`ruff` 全绿。
  - 生产验证：新注册账号回包 `trial_revision_credits=3 / trial_generation_credits=0 / shared_pipeline_credits=0`、`pipeline_access={generation:false,external_review:true,modification:true}`；拆分前注册的 `trial-…@example.com` 经兜底迁移后从 `shared=3` 变为 `trial_revision=3`、`shared=0`，额度未被收回。

---

## 17. 写作工作台的深测与两处真实缺陷（2026-12-03）

### 17.1 方法

用新注册的试用账号在生产站点走完整交互（Playwright 1440×900，移动端 390×844 复检），
覆盖：编辑 → 保存 → 刷新 → 预览 → 实时检测 → 引用 → Agent 对话 → 导出 Markdown → 导出 Word。

### 17.2 测出的两处真实缺陷（均已修复）

| # | 现象 | 根因 | 修法 |
|---|---|---|---|
| 1 | 「Agent 对话」全部失败，提示「限流服务暂不可用，请稍后重试」 | `src/backend/middleware/redis_rate_limit.py` 把 `/api/v1/agent/chat` 列入 `FAIL_CLOSED_PATHS`，Redis 不可用即拒绝；托管在 Vercel 函数里没有 Redis | 无服务器模式改用进程内限流（`SERVERLESS_LOCAL_RATE_LIMIT`，默认 8 次/分/用户），花费仍由 `EntitlementService` 逐次扣减 |
| 2 | 点「导出 Word」只弹失败提示，浏览器从未拿到文件 | 前端用裸 `fetch('/api/v1/export/docx')`，没有 `Authorization`；该接口要求登录，必然 401 | `src/frontend/src/services/api.js` 新增 `api.download()`（带凭据、解析 `Content-Disposition` 文件名），`WritingWorkspace.doExportWord()` 改用它 |

顺带修掉一处「像坏了」的体验：预览依赖的动态 chunk 首次加载要 2–4 秒，
此前是一片空白，现在先显示「正在生成预览…」。

### 17.3 验证记录（生产）

| 步骤 | 结果 |
|---|---|
| 保存 | toast「写作内容已保存」，`localStorage` 写入 155 字符；刷新后内容仍在 |
| 预览 | 4 秒内渲染出 h1/h2（论文标题、一级标题、二级标题、参考文献），占位消失 |
| 实时检测 | 6 张统计卡（80 总字数 / 78 中文字 / 2 英文词 / 6 段落 / 6 标题 / 2 问题数）+ 4 个分区 |
| 引用 | 选中文本以 `> …` 形式注入对话输入框 |
| Agent 对话 | **200，3.8 秒**返回真实回答，无错误气泡 |
| 导出 Markdown | 下载 `scholarmind-paper.md` |
| 导出 Word | 下载 `scholarmind-paper.docx`，**36,947 字节**；4 种期刊格式 API 均 200、36.7 KB；空内容 400「导出内容不能为空」 |
| 移动端 390×844 | `scrollWidth=390`，无横向溢出 |
| 控制台 | `pageerror` 与 console error 均为 0 |

### 17.4 试用账号的生成额度

`FREE_TRIAL_GENERATION_CREDITS` 由 0 调为 **1**（Vercel 环境变量），重新部署后实测：

- 新注册账号 `entitlements.trial_generation_credits = 1`，`pipeline_access.generation = true`；
- `draft_from_outline` 任务 `task_52ba9bf561db44c981b2e27e55f6245d` → **succeeded**，
  产出 `draft_v1.md`（3,503 字节），校验含 `outline_coverage`、`word_count`、`within_target_range`；
- 额度 `trial_generation_credits` 由 **1 → 0**，`trial_revision_credits` 仍为 3；
- 再发一次生成任务 → **402 `PAYMENT_REQUIRED`**（`details.capability = generation`）。

即：新用户可完整体验一次「从提纲生成初稿」，改稿体验仍是 3 次，之后回到付费墙。

### 17.5 仍未解决

- 写作内容只存 `localStorage`：换设备或清缓存即丢，界面虽有「保存」但没有云端归属；
- Agent 对话的会话记录不跨设备，刷新后只保留当前会话的本地上下文。

