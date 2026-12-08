# 05 交互与光标评审（墨纸）

一句话判断：六种效果选对了，弱在实现——三种跟随效果被二次平滑和 transform 争用吃掉近半振幅，光标缺 `cursor:none` 与系统箭头并存，聚光态又压掉唯一的可点信号。

## P0

1. **双光标**（`src/frontend/src/styles/interactions.css` 全文；`grep "cursor: *none"` 0 命中）：`initCursor()`（`src/frontend/src/utils/interactions.js:32-52`）只叠加不替换，18px 方框与 3px 落点跟在系统箭头后面走，两套锚点错位。修法：插入节点成功后给 `<html>` 加 `data-cursor-on`，CSS 写 `html[data-cursor-on] *{cursor:none!important}`；`COARSE`/`REDUCE` 早退分支不加该类。

2. **可点信号失效**（`src/frontend/src/utils/interactions.js:83-91`）：`[data-spotlight]` 分支排在 `a, button` 之前，而 `decorate()`（同文件 428-436）把 13 类卡片全标成 spotlight，卡片内的支付按钮、学科链接永远拿不到 26px 的 link 态，只剩 220px 柔光。修法：把 `a, button, [role="button"], select, summary, [data-magnetic]` 的判定提到 spotlight 之前。

3. **效果弱的机制是两个低通串联**（`interactions.js:288-294`、`interactions.css:177-183`、`197-207`）：倾斜每帧写内联 `transform`，覆盖了 `[data-lit="1"]{transform:translateY(-2px)}`，聚光灯的抬升从未出现；`[data-tilt]` 的 220ms `transition` 与 60fps 写入叠加，6° 再滤一次；磁吸 `MAG_MAX=8` 永不触发（`d*0.28*(1-d/96)` 极值 6.72px）。修法：倾斜与抬升各用独立属性（`rotate`/`translate`），`transition` 只在指针离开时挂。

## 六效果去留

| 效果 | 结论 | 条件 |
| --- | --- | --- |
| 光标方印框 | 加约束 | 全站只留一个锚点（P0-1）；按下 18→12 的骤缩改边色转实加内阴影，尺寸最低到 15 |
| 悬停名牌与下拉 | 加约束 | 名牌只给无文字图标按钮（8 字上限保留）；主题菜单现有 hover `data-open` 与 click `theme-dropdown-open` 两个开关（`TopNav.js:211-215`），移开 1s 后 class 仍留着，合并成 hover 加外点关闭，收起 1000ms 改 280ms |
| 聚光灯 | 加约束 | 只在卡面空白处亮；卡内交互元素不亮；弹层（10000 高于 9999）、滚动中不亮；`pointerleave` 与路由切换清 `data-lit`（`interactions.js:197-211` 只处理 over，离开窗口后卡片长亮） |
| 滚动渐显 | 保留 | 只播一次是对的；首屏两屏内不做；`interactions.js:266-270` 的 MutationObserver 每次变更全量 `sweep()`，流式输出时每帧两次强制布局，加 100ms 去抖 |
| 倾斜卡片 | 关闭，例外：整卡可点的展示卡 | 学科卡、价格卡这类点整张卡都进同一去向的卡保留；含输入或多按钮的卡不给；触屏与 reduce 保持关闭 |
| 磁吸按钮 | 关闭，例外：有真实去向的主 CTA | 七个只弹 toast 的空壳按钮先摘 `data-magnetic`；运动等于承诺，磁吸会把假按钮做得更可信 |

## 光标三案

A 方印框：保留。18px 够用，正好框住一个汉字，问题不在尺寸而在旁边还跑着一个系统箭头；四角小段建议只在 link 态出现，静态时是双层描边的噪声。B 墨点加拖尾：只留点，拖尾维持否决，墨底上会糊；link 态点从 3px 到 5px 看不出区别，改为只放大框。C 细线准星：不做主态，现有 `data-cursor="text"` 的 2×26 竖线已是最佳用法，保留在输入框与编辑器。

结论：A 为主、C 降级为文本态、B 只留点；18px 不改，要改的是只剩一个指针，以及 link 态真的会出现。
