# 第 4 届产品评审会 · 图形与动效席位

## 我独立观察到的三条

1. 缓动没有单一来源：`--ease-out` 全仓只被引用、从未定义（`grep -- "--ease-out:"` 0 命中），于是 `var(--ease-out, ease)` 在 `interactions.css:189` 落成 `ease`，在 `theme-v3.css:536` 落成 `cubic-bezier(.22,.61,.36,1)`；另有 6 种曲线、两套时长：0.15/0.25/0.35s 与 140–620ms。
2. 光标是两件东西：框硬编码纸主题朱砂 `rgba(158,59,46,.55)`（`interactions.css:22`），点取 token `#E4806A`（`:42`），叠在 `#100d0a` 上实测 1.63:1 对 7.0:1，同一指示器两段亮度差 4.3 倍。
3. 入场没有编排：`transition-delay` 与 `animation-delay` 全仓 0 命中，`interactions.js:266` 首帧即调用 `syncReveal()`，视口内元素当场置 `data-in="1"`，首屏不入场，以下共用 420ms/22px 齐出。

## 问题清单

| 级别 | 现象 | 证据 | 影响 | 建议动作 | 验收方式 |
|---|---|---|---|---|---|
| P0 | 缓动与时长无单一来源 | `variables.css:210-212` 与 `:278-280` 两套；`--ease-out` 未定义，回退分叉：`interactions.css:189` 落 `ease`、`theme-v3.css:536` 落 `cubic-bezier(.22,.61,.36,1)`；6 种曲线并存 | 速度不一致 | 定义 `--ease-out`、`--dur-1..3`，三文件只引用 | 定义 1 处，裸 `cubic-bezier` ≤2 |
| P0 | 入场无编排 | `transition-delay`/`animation-delay` 全仓 0；位移 5 种：`pageIn` 8px、`fadeInUp` 10px、`reveal` 22px、`topicSlideUp` 24px、`onboardingSlideUp` 40px | 首屏无入场，其余齐出 | 统一为 `clip-path` 墨渗加 60ms 逐项延迟 | 首帧时间差 60±10ms，位移 = 1 种 |
| P0 | 光标静止不可见且无动势 | `interactions.css:22` 环 1.63:1，`:42` 点 7.0:1；点 1:1 跟手、环 lerp 0.16 | 只见点不见框，同 00-facts §2 | 改 B 墨点拖尾，两段共用 token | 两段对比差 ≤1 档，静止 ≥4.5:1 |
| P1 | reduced-motion 仅初始化判定 | `interactions.js:12` 判定，`:29`/`:286`/`:336` 早退；全站无该查询 change 监听，`matchMedia` 仅 3 处 | 改设置须刷新 | 加 change 监听重跑 init | 切换后 1 帧内降级 |
| P1 | hover 层次只动 transform | `components.css` 139 条 transition 中 62 条仅声明 `transform`；hover 同时改 `border-color`、`background`、`box-shadow` | 颜色瞬变 | 每处 transition 列全属性 | transform-only 声明 0 处 |
| P1 | 光标形态切换走布局属性 | `interactions.css:23` 过渡 `width`/`height`/`border-radius`，18px 到 220px 用 160ms | 每帧重排掉帧 | 改 `transform: scale()` 加 opacity | 过渡属性 ⊆ transform/opacity |
| P1 | 聚光灯抬升被倾斜覆盖 | `interactions.css:182` 留 `translateY(-2px)`；`theme-v3.css:539` 未复位 transform；倾斜每帧写内联 transform | 注释称已修（`:533`），实测无抬升 | 删该 translateY，抬升走阴影 | 倾斜卡 hover 的 transform 仅含 rotate |
| P1 | 倾斜归位过渡是死代码 | `theme-v3.css:544` 写 260ms 过渡；`interactions.js:321` 只写 `transform=''`，全仓无写入 `data-tilt-leaving` | 墨夜下过渡为 none，离开瞬断 | `onOut` 加属性，`transitionend` 移除 | 离开时 ≥3 个中间角度 |
| P2 | 时序参数散落 | `theme-v3.css:229` 仅 `background-color` 260ms；`interactions.js:19` `MENU_DELAY=1000`；`interactions.css:141` 180ms 与 `:232` 220ms 两套 | 切换瞬跳，菜单卡住 | 颜色挂 `--dur-2`，延迟 400ms 单曲线 | 260ms 内无突跳，延迟 400±50ms |
| P2 | 渐显无分级 | `interactions.css:188-189` 全部 420ms/22px | 长页速度相同 | 按 depth 分 320/420/520ms | 同长区块 ≤50% |
| P2 | 光标缺状态 | `interactions.js:88-95` 只有 `default`/`link`/`spot`/`text` 与 `is-pressing` | 禁用/拖拽同形 | 补 `disabled`、`grab` | 5 类形态各异 |

## 光标设计三案

**A 方印框**（现状）：18px 方框，1px 线，两角各 4×1px 短划；纸本 `#9E3B2E`、墨夜 `#E4806A`；环 lerp 0.16，点 1:1 无惯性；静止 0.55 alpha 下 2.85:1；形态：正文 18px 空心框、链接 26px、输入 2×26 竖条、卡片 220px 圆晕、禁用 12px 收框。

**B 墨点拖尾**：5px 实心点，无描边；墨夜朱砂 `#E4806A`、纸本墨色 `#241E15`；头 1:1，三节尾 lerp 0.35/0.22/0.13，尾 opacity .5/.3/.15，静止 260ms 内归零，总长 ≤28px；静止只剩 5px 点（7.0:1）；形态：正文 5px 点无尾、链接 5px 点加 20px/1px 环、输入 2×26 竖条（尾关）、卡片 5px 点加 120px/opacity .06 墨晕、禁用 4px 空心点加斜杠、拖拽尾长 72px。

**C 准星**：1px 十字，臂长 8px（总 17px），朱砂 `#E4806A`；中心 1:1、十字 lerp 0.5；静止 7.0:1，但 1px 近亚像素；形态：正文 17px 十字、链接 12px 十字、输入换竖条、卡片十字加 1px 虚线外圈、禁用十字变 X。

**推荐 B，否决 A 与 C**：只有 B 同时给出位置与势，静止尾归零只剩 5px 点，长时阅读不遮字。A 的框与文本选择框同形，220px 方变圆突变暴露装饰件身份，静止 2.85:1 低于 3:1。C 的 1px 十字每帧在正文两行间切一刀，语义是取色器不是纸。B 成本最低：`interactions.js:64-80` 的 rAF 循环已在跑，只加 3 节点与 3 个 lerp。

## 让纸活起来

1. **墨渗入场**：触发 `.reveal` 置 `data-in="1"`；时长 420ms，缓动 `--ease-out`；幅度 `clip-path` 由 `inset(0 0 100% 0)` 到 `inset(0)`，位移 0，同屏按序号加 60ms。验收：6 项首帧时间差 60±10ms，`translateY` 0 次。
2. **笔压 hover**：触发卡片 `pointerover`；时长 180ms；幅度 1px 墨边自左上向右下长到全周长，阴影跨 2 档（`--shadow-sm` 到 `--shadow-lg`）。验收：180ms 内边框长度采样 ≥6 个中间值，阴影差 2 档。
3. **纸面视差**：触发 `scroll`；跟手 lerp 0.08；幅度 `body::after` 纸纤维层每 100px 偏移 0.6px，上限 6px。验收：滚动 500px 后该层 `translateY` = 3±0.5px，回顶归 0。
