# 第 2 届产品研讨会 · 红队交叉质询

复核 16 条，推翻 7 条（证伪 2、夸大 5），其余 9 条成立。最严重的一条是 04-frontend 的「`.page` 白屏」实测为假：六条路由 `opacity` 全为 `1`，白屏只发生在 404 页，而这页反被两席误判为「有页面」。

## 一、裁决表

| 来源 | 原结论 | 裁决 | 复核方式 | 真实情况 |
|---|---|---|---|---|
| 00 | 五张分表零引用 | 成立 | `grep -c "@import" components.css` = 0；`index.html` 仅一条 link | 分表确为零引用，但规则全部内联在 components.css，结论不受损 |
| 04 | `.page` 白屏 | 证伪 | Playwright 读六路由 `getComputedStyle` | `opacity:"1"`、`display:"block"`、textLen>0 |
| 00 | 中文 <13px = 0 | 成立 | 遍历叶子文本节点，`/[\u4e00-\u9fff]/` 过滤 | 六页中文小字号计数全 0 |
| 05 | research 9px 注文看不清 | 夸大 | 同上，读 `textContent` | 9px 是 `.poem-seal-no` 的数字「1」，非中文 |
| 02 | 13.3333px 五页各 23 次 | 成立 | `dom-metrics.json` 逐屏计数 | 23 次对，但来源是 `.mobile-tab` 的 rem 值，非导航 |
| 01 | 六种动效零实现 | 成立 | `grep -rn` spotlight/nameplate/magnet/rotateX/perspective | 全为 0 |
| 04 | 中文输入法误发 | 成立 | `grep -rn "isComposing"` | = 0 |
| 06 | 素材收集师已修复待提交 | 证伪 | `curl /agent/stream` 传 `asset_collector` | 400 `AGENT_NOT_FOUND`，运行态仍断 |
| 07 | 列表接口硬编码 5 个 | 成立 | `curl /api/v1/agent/agents` | 返回 5 个，与 live 一致 |
| 06 | 列表接口 6 个 | 证伪 | 同上 | 6 是工作区值，HEAD 与运行态均 5 |
| 05 | agent 路由零入边 | 成立 | `grep -rn "navigateTo('agent')"` | = 0；props 与 researcher 全同 |
| 05 | homepage 16 入边、双 CTA | 成立 | `grep -rn "navigateTo('homepage')"` | 16 处对；引用的 LandingPage 行号漂移 |
| 00 | 玻璃感缺失 | 成立 | `grep -c backdrop-filter components.css` | = 0 |
| 01 | 六条渐变退化成同色 | 夸大 | `grep -o "linear-gradient([^)]*)"` | 实为 5 组 ×2，且在 components 非 variables |
| 02 | 字阶 17 种 | 夸大 | 去重声明 + 解析 `--text-*` | 字面量 17、解析值 44，比 17 更糟 |
| 02 | 圆角 15 种 | 夸大 | `grep -o "border-radius:[^;}]*" \| sort -u` | 写法 29 种；`--radius-lg` 同文件双值 |

## 二、必须先验证再讨论的三件事

**一、components.css 是否真为唯一入口。** 它决定一半结论存废（分表行号是否算数、玻璃感与纹理是否算「已有」）。验证：`index.html` 的 link 数 + `@import` 计数，成本 1 分钟。已验：入口唯一，分表是副本。

**二、运行态与工作区是否同一版本。** 06 与 07 对同一接口给出 6 与 5 两个数，正因基线不同。验证：`curl` 实测 + `git show HEAD:` 对比，成本 2 分钟。已验：运行态落后于工作区，06 的「已修复」不成立。

**三、视觉类结论能否被本机验证。** `describe_image` 返回 HTTP 402，任何「看起来如何」的断言都无证据。验证：一次调用即可判死，成本 10 秒。未验：全部视觉判断应降级为「无法验证」。

## 三、可以删掉的建议

| 建议 | 来自 | 删掉理由 |
|---|---|---|
| 修 `.page` 白屏 | 04 | 实测为假，六路由均正常渲染，改了无效 |
| 调查素材收集师「是否已修」 | 06/07 | 已用 curl 判死，400 确凿，无需再查 |
| 把「字阶 17 种」当整改基线 | 02 | 口径为字面量，解析值 44，按 17 改会改错 |
| 以「六条渐变」立项 | 01 | 实为 5 组，且位置写错，条数与文件都不对 |
| 按分表行号回改 | 00/01 | 分表零引用，行号无法定位，改的是死文件 |

## 四、我保留的结论

分表零引用（规则已内联）、中文小字号为 0、六种动效零实现、中文输入法误发、agent 路由零入边、homepage 16 入边双 CTA、玻璃感缺失、列表接口硬编码、404 页真白屏。第九条是本轮唯一新增缺陷：未知路由渲染的 `.not-found-page` 带 `active` 类却停在 `opacity:0`，且无内联补偿与入场动画，任何错误链接都是纯白。
