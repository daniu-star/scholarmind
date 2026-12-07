# 执行记录：B1 纸与系统

日期 2026-12-07。基线 `bdd02c7`。闸门脚本 `tmp/design/gate.py`，编译器 `tmp/design/compile*.py`（`--probe` 只统计锚点，`--apply` 逐条断言等于期望次数，不符即整体中止不写盘）。

## 1. 前后数字

| 指标 | 改前 | 改后 | 阈值 | 判 |
|---|---|---|---|---|
| font-size 档数 | 19 档（9–64px） | **6 档** 12/14/16/24/34/56 | ≤6 | 过 |
| 越界字号条数 | 81 | **0** | 0 | 过 |
| border-radius 写法 | 20 种 | 10 种（含 4 种合法复合） | ≤4 语义档 | 过 |
| 纯黑阴影 | 0 | 0 | 0 | 过 |
| transition:all | 76 | **0** | 0 | 过 |
| repeating-linear-gradient（纸纹） | 3 | **0** | 0 | 过 |
| 真实纤维引用 | 0 | **1**（`/seed-assets/paper-fiber-real.webp` 512×512） | ≥1 | 过 |
| 间距非 4 倍数占比 | 32.0% | **0.1%** | <5% | 过 |
| 中文 <14px（首页/research/素材） | 31 / 15 / 8 处 | **0 / 0 / 0** | 0 | 过 |
| CSS 字节 | 175,909 | 175,884 | — | — |

命令：

```bash
python tmp/design/gate.py            # 静态闸门
node tmp/design/check-small.mjs      # 真机中文小字
```

## 2. 改了什么

1. **纸纹换真纤维**。原来 `body::after` 是 `repeating-linear-gradient(0deg, … 0 1px, transparent 1px 3px)` 加 `repeating-linear-gradient(90deg, … 0 1px, transparent 1px 96px)`，1440×900 得 300 条等距横线加 15 条竖线，放大就是网格。换成真实扫描件 `paper-fiber-real.webp`（Wikimedia 公有领域，1024²，82,976 B），`background-size:512px`，`opacity .55 → .12`，保留 `multiply`。诗笺卡片那条同款 `1px/4px` 横格也改成单向淡渐变。
2. **光源归一**。删 `.ambient-orb` / `.hero-aura` / `.aura-breath` 三个 80px 模糊光球（8/10/12s 各自漂移，光向互相矛盾）。主光只留桌面 135° 那一道。
3. **层次靠亮度**。`--bg-elevated` 从 `var(--paper-3)`（与卡片同色）改为 `#FFFDF7`，浮层高卡片一档。四档阴影真递进：sm `0 2px 4px -1px .14`、md `0 8px 18px -6px .20`、lg `0 20px 40px -16px .30`、xl `0 40px 72px -24px .34`，全部是 `rgba(72,52,28,…)` 暖影，无纯黑。
4. **界线可读**。`--border #A8966C → #7A6A47`（纸面 3.28:1 / 卡片 5.02:1，达 WCAG 1.4.11 非文本 3:1），`--border-hover → #61533A`（4.65 / 7.11），`--border-subtle → #C0AE86`（分隔线，不承担控件边界）。
5. **字阶收六档**。只改 token，不动 384 处引用：`--text-xs 12→14`、`--text-sm 14`、`--text-base 16`、`--text-md 18→16`、`--text-lg 20→24`、`--text-h4 18→16`、`--text-h3 22→24`、`--text-h2 24→34`、`--text-h1 34`、`--text-display 44→56`。另收 41 处裸字号。
6. **圆角归 4/6/10**，15 处裸值（1/2/3/8/9/12/16/20/24/28）归位。
7. **动效只承诺 transform**。76 处 `transition:all` 改为 `transition:transform`，避免一次交互重排全部属性。
8. **间距归 4 的倍数**，257 处。只作用于 `padding*` / `margin*` 声明，`{10→12, 14→16, 6→8, 2→4, 18→16, 3→4, 7→8, 5→4, 9→8, 30→32, 22→24, 15→16, 11→12}`。

## 3. 一处我改错又改回

首版把 `--text-xs` 保持 12px，理由是「12px 只给拉丁」。真机一跑，`--text-xs` 被用在 31 处中文标签上（顶部「新建/登录/注册」、学科标签、工作区状态胶囊、引导进度）。于是 `--text-xs` 直接提到 14px，中文小字归零。代价是 12px 这一档在中文界面不再用于正文，只保留给等宽数字。

## 4. 没做的

- `--rule` 仍是 `#C0AE86`（纸面 1.35:1），它当分隔线用，不承担控件边界。
- `.asset-thumb` 在横卡里 `height:auto` 会被父卡拉伸，第 3 张起缩略图偏高，未处理。
- 观感终判：本机无视觉通道（`describe_image` HTTP 402），只做了几何与像素数值断言，截图见 `shots/b1/`。
