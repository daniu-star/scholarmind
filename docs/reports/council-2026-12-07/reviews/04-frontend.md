# 第 2 届产品研讨会 · 客户端实现层评审

实现层撑得住视觉，撑不住中文输入与流式渲染。六种动效全仓零实现，须只做 transform/opacity；175KB 单行 CSS 与全屏 multiply 混合层是首屏硬约束。

## 一、问题清单

| 级别 | 现象 | 证据 | 影响 | 建议动作 | 验收方式 |
| --- | --- | --- | --- | --- | --- |
| P0 | 中文输入法回车确认候选词即触发发送 | AgentPage.js:970-979；全文件无 isComposing/compositionstart | 中文用户首句即误发半成品 | keydown 加 isComposing 守卫与 compositionend 标记 | 输入 yanjiu 选词回车，输入框仍留原文 |
| P0 | 每个 token 整段重设 innerHTML 并强制取 scrollHeight | AgentPage.js:866-876、675-679 | 长回答 O(n²) 重解析，流式抖动掉帧 | 增量追加文本节点，滚动合入 rAF | 8000 字回答全程 ≥50fps，单帧脚本 ≤4ms |
| P0 | .page 默认 opacity:0，.page.active 只给 display:block | components.css:7（偏移 21543）；router.js:155-198 | 可见性全押 JS 内联样式，路由中断即白屏 | .page.active 补 opacity:1，保留 0.3s 过渡 | 断网切页 20 次全部可见 |
| P0 | body::after 全屏 fixed、z-index:60、multiply、opacity .55 | base.css:327-338；components.css:7（偏移 21229） | 滚动与任何动画全程整屏重合成 | 降为静态背景图，或限定在落地页 | 合成层 ≤3，滚动 ≥55fps |
| P0 | 175KB 单行 CSS 承载全部样式，六份分表 87KB 未发布 | index.html:13；dist 仅 1 个 174KB css | 首屏 CSS 阻塞 29.5KB gzip，设计 token 双源 | 依据文件头 A/B 脚本按首屏拆分 | 拆分后计算样式差异 0，CSS gzip ≤24KB |
| P1 | 第二处 prompt-card 只挂 click，无键盘处理与 aria-label | AgentPage.js:997 | 键盘无法激活建议卡，读屏得空名 | 与 AgentPage.js:488-504 统一为 button | Tab 可达，Enter 生效，名非空 |
| P1 | Tabs 缺 aria-controls、方向键与 roving tabindex | AgentPage.js:301-334 | 读屏无法关联面板，4 次 Tab 才穿过 | 补 id 关联与左右键切换 | 单次 Tab 进出，播报「选项卡 x/4」 |
| P1 | 弹窗 Esc 仅输入框内响应，关闭后焦点不归还 | AgentPage.js:96-105、175-182 | 焦点困在弹窗或落回 body | Esc 挂到 dialog 根，关闭时回填焦点 | 任意处 Esc 关闭，焦点回原按钮 |
| P1 | 76 处 transition:all，下拉用 max-height 动画 | components.css:7（偏移 25684） | 过渡属性不可控，展开触发布局 | 收口为 transform/opacity 白名单 | 无 all，展开 0 次 Layout |
| P2 | 五态不均：对话页齐备，历史/导出/议题拉取无加载与失败态 | AgentPage.js:804-966 齐备；1047、1104、1123 缺失 | 慢网静默，用户误判空数据 | 三处补骨架与失败重试 | 断网下三处均现可见失败态 |
| P2 | live region 无 role=log，模型开关无 aria-pressed，关闭按钮无 aria-label | AgentPage.js:544、559-570、1050 | 逐 token 触发播报，开关状态不可知 | 补 role=log + aria-atomic 与状态属性 | axe 0 报错，播报仅整段 |
| P2 | reduced-motion 只有通配 !important 兜底，管不住 rAF | components.css:7（偏移 20631）；LandingPage.js:300-323 | 减动偏好下 JS 动效仍在跑帧 | 每个 JS 动效先读 matchMedia 再决定注册 | 开启减动后 0 个 rAF 回调 |

## 二、六种动效的性能预算与降级矩阵

检索 spotlight/tilt/magnetic/nameplate 命中 0，六效果均未实现。统一预算：只写 transform/opacity；每帧脚本 ≤4ms（16.7ms 的 24%）；合计新增 JS ≤6KB（gzip ≤2.2KB）并入现有分块，CSS ≤2KB；reduce 与 coarse 两套开关各自独立，且都须在 JS 侧不注册回调。

| 效果 | 实现 | 时长 | 每帧成本 | 降级条件 | 验收数字 |
| --- | --- | --- | --- | --- | --- |
| 悬停名牌 | ::after 名牌，translateY + opacity | 160ms | 0.2ms | reduce/触屏 → 仅切 opacity | 200 次悬停 0 长任务 |
| 下拉滑出 | 定高容器 translateY(-6px) + opacity | 180ms | 0.3ms | reduce → 100ms 淡入无位移 | 展开 0 次 Layout |
| 光标聚光灯 | 单 ::before 径向渐变，rAF 写变量，禁读 rect | 跟手 1 帧 | ≤1.0ms | reduce/触屏 → 不注册 | 移动 3s ≥55fps |
| 滚动渐显 | IntersectionObserver + translateY(12px)，收敛现有 0.8s | 400ms | 0.2ms | reduce → 直接 visible | 100 元素 0 强制布局 |
| 倾斜卡片 | 父层 perspective，子层 rotateX/Y ≤6deg | 跟手 1 帧 | ≤0.8ms | reduce/触屏 → 取消 | 0 重排，≥55fps |
| 磁吸按钮 | translate 上限 4px，离开 200ms 回弹 | 200ms | 0.3ms | reduce/触屏 → 保留 :active | ≤1 次变量写入/帧 |
