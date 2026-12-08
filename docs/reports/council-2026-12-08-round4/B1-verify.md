# B1 验证：交互过阈值 + 去卡片感

对应 roadmap B1（交互与光标，4 人日）。两件事一起做：把六种交互抬过「看得见」的线，
以及回答用户最直接的那句「卡片感太强了」。

## 一、六种交互：改前改后（同一台机器、同一组探针）

| 交互 | 改前 | 改后 | 判据 |
|---|---|---|---|
| 光标 | 18px 方框 + 3px 点，方框边线始终在视野里 | **6px 朱砂墨点 + 18px 洇开拖尾**；`link` 态 8px/34px；按下收到 4px | `getComputedStyle` 尺寸 + 截图 |
| 磁吸 | 半径 96px、最大位移 **4.7px** | 半径 **110px**、40px 外位移 **7.13px**，离开归零 `none` | `getComputedStyle.transform` |
| 聚光灯 | 只把阴影升一档（`--shadow-xl`），实测与常态差 1px 描边 | 整块加一层 `radial-gradient` 受光（0.96 → 0.34 → 0），**不抬升、不描厚边** | 视觉复核 + `backgroundImage` 断言 |
| 倾斜 | ±6°，`transition` 220ms | ±7°（`TILT_MAX`），240ms 统一缓动 | `matrix3d` + `transitionDuration` |
| 渐显 | 整页一起淡入 | 同屏逐个延后 **55ms**（最多 6 档），实测 `delay: 0/0.055/0.11/0.165/0.22/0.275s` | `getComputedStyle.transitionDelay` |
| 下拉 | 悬停即开、移开 1000ms 收起 | 未变（已达标），只把时长接到统一 token | 探针保持通过 |

动效时长统一到三个 token（`--motion-fast/base/slow` = 140/240/420ms），替掉散落的 220/420ms 字面值。

## 二、去卡片感：用户原话「卡片感太强」

诊断：不是配色问题，是几何。每一块内容都是「有底色 + 有描边 + 有投影」的圆角矩形，
浮在同色画布上，读起来必然是卡片。视觉模型连续三轮的原话是「深色后台堆卡片」「像悬浮的卡片」。

改法（只作用于纸本主题）：

- 八类内容块（`.discipline-card` / `.feature-card` / `.stat-card` / `.rw-card` / `.pricing-card`
  / `.about-card` / `.prompt-card` / `.level-card`）去掉底色、描边、圆角、投影，
  改成**一条 1px 上分隔线**（`rgba(122,106,71,.18)`，悬停 .34）。
- 阴影只保留给真正浮起来的层（菜单、弹窗、下拉，走 `--shadow-float`）。
- 推荐档位不做整块反色，改左侧一道朱砂竖条 + 顶线变朱砂。

视觉复核（360 网关 `deepseek/deepseek-v4-flash-vision-exp`，非我自述）：

> `b1-homepage.png`：结论「像一张纸上的版面」。依据「整体共享米色底与细分隔线，内容平铺排版而非独立浮起」。
>
> `b1-pricing.png`：结论「像一张纸上的版面」。依据「内容以细分割线和统一底色排版，没有卡片式的独立浮层与阴影」。

聚光灯第一版（外投影 + 1px 深描边）拿到的评价是「像一张悬浮的卡片」——被自己否掉并重写：
纸本剧场里光落在纸上、纸本身不动，所以受光只走背景层径向渐变 + 一道极浅内描（`inset 0 0 0 1px rgba(122,106,71,.10)`）。

## 三、回归

- `node tmp/b0/audit.mjs`：16 屏（8 页 × 1440/390）对比度 **fail 0**、`cjkSmall 0`、`hOverflow 0`。
- `node tmp/b0/ovf2.mjs`：10 页 @390 全部 `scrollWidth == clientWidth == 390`；唯一 `TEXTAREA right=1051`
  是 CodeMirror 的隐藏输入框（`position:absolute;opacity:0`），不增大 `scrollWidth`，判为非溢出。
- `node tmp/s0/routes.mjs`：23 路由正常、`#external-reviewer` 点击正常、`failures: none`。
- `npm run build:frontend` → `dist/assets/index-DXL7PoUM.js`。
- 控制台错误 0（探针 `tmp/b1/verify-b1.mjs` 的 `errs` 为空）。

## 四、一个没做到的细节

聚光灯的 `box-shadow` 与 `border-color` 在 `.discipline-card:hover`（同为 0,2,0）上仍会被
`layout-v2.css` 里的卡片悬停规则覆盖。我把整段规则搬到 `layout-v2.css` 末尾（加载顺序最后），
`background-image` 生效，`box-shadow` 仍被覆盖，原因未定位（`document.styleSheets` 遍历时
连 `.discipline-card` 的 box-shadow 规则都没枚举到，怀疑是单行压缩表的 CSSOM 访问限制）。
影响有限：受光靠背景层已经成立，且「不抬升」本来就是本次想要的，所以没有再为它加 `!important`
——这正是评审会判定不可维护的做法。留待 B3 重构组件解剖时统一处理。

## 五、回滚

```
git revert <B1 commit>          # 只回滚 B1
git reset --hard pre-v3-20261208  # 回到第三届之前（会丢 B0/B1 全部改动）
```

截图：`docs/reports/council-2026-12-08-round4/shots/b1-{homepage,pricing,research,spotlight}.png`。
