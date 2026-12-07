# 原型 v3 · 四屏绘制规格（Ardot 执行稿）

> 依据 `plan.md` v3.0 §3/§4/§7。旧四屏（2:1 / 2:72 / 2:165 / 2:227）保留作对照，新四屏排在 `y=1040`、`x = 0 / 1560 / 3120 / 4680`，名称前缀 `v3 ·`。
> 单位 px，画布 1440×900。所有颜色为字面值（本文件不建变量，S1 才落地 token）。

## 0. 共同约束

| 项 | 值 |
| --- | --- |
| 桌 / 页 / 笺 | `#85784F` / `#DCCB98` / `#FDF9EE` |
| 墨 | `#241E15` / `#4C4335` / `#7A6C51` |
| 朱砂 · 赭金 · 靛 · 苔 | `#9E3B2E` / `#A67C38` / `#3D5A61` / `#54705F` |
| 界线 | `#C0AE86`（弱）/ `#8B7B55`（强）；纸边 `rgba(20,17,12,.45)` 描边 1px |
| 字阶 | display 56/64 · h1 34/48 · h2 24/32 · body 16/32 · body-sm 14/24 · caption 12/16 |
| 圆角 | 4 / 6 / 10，禁 999 胶囊 |
| 阴影 | 只有 `paper`（1px 内高光 + 2px 6px 外阴影）与 `raise`（1px 内高光 + 8px 24px 外阴影）；禁纯黑、禁 24px 以上扩散 |
| 栅格 | 卷首页 864（内边距 48，正文列 640）· 工作台 864（200 栏 + 24 沟 + 408 主栏 + 24 沟 + 200 注栏）· 校样 960（40 行号 + 24 + 640 + 24 + 232） |
| 文案 | 主标题 ≤6 字、副标 ≤14 字、单屏首信息 ≤40 字、每屏并列 ≤2 项 |

## 1. v3 · 01 卷首（x 0, y 1040）

```
桌 1440×900 vertical, paddingTop 96 / paddingBottom 88, counterAlign CENTER
└ 页 864×hug vertical, padding 64/56/48/48, itemSpacing 22, fill #DCCB98
  ├ running head 768×18 horizontal, SPACE_BETWEEN
  │   ├ 「SCHOLAR MIND」caption 12 Inter Medium ls .7  #7A6C51
  │   └ 「01」同上
  ├ 界线 768×1  #C0AE86
  ├ 主标题「凡立论，必有所据」 display 56/64 Noto Serif SC Bold  #241E15
  ├ 副标「四章 · 从立题到外审」 body 16/32 Noto Serif SC Regular #4C4335
  ├ CTA 行 horizontal itemSpacing 20
  │   ├ 主按钮 44h padding 22 fill #9E3B2E r4「开始一个课题」16 Noto Serif SC Medium #FDF9EE
  │   ├ 文字链「继续上次」16 #4C4335
  │   └ 文字链「课题列表」16 #7A6C51
  ├ 章节表 768 vertical itemSpacing 0（四行，行高 56，行间 1px #C0AE86）
  │   序号 caption 12 #7A6C51 · 章名 h2 24/32 · 状态 caption 12（朱砂「在办」/ 墨 2「待办」）
  │   立题 / 取证 / 写作 / 外审
  └ 页脚 768×16 horizontal SPACE_BETWEEN：caption「本地优先 · 数据不出机器」/「v3.0.0」
```

要点：一屏只有一个主 CTA；章节表是唯一「四章」表述，不再出现步骤轨；不用光晕、不用大字通栏。

## 2. v3 · 02 工作台（x 1560, y 1040）

```
桌 1440×900，页 864×900（填满高度），内部三栏
├ 左栏 200 fill #EFE6CF，右侧 1px 界线
│   ├ 品牌行 24h：「SCHOLAR MIND」caption
│   ├ 课题名 2 行 body-sm 14/24 #241E15「城市青年的媒介使用」
│   ├ 章节列表 4 行 44h：序号 caption + 章名 body-sm，当前章 fill #DCCB98 + 左侧 2px 朱砂
│   └ 底部 进度：body-sm「第二章 3/4」+ 2px 轨道（朱砂 62%）+ caption「证据 12 条」
├ 主栏 408 padding 24，itemSpacing 16
│   ├ 栏头 horizontal SPACE_BETWEEN：h2 24「第二章 · 取证」/ caption「已存 14:02」#54705F
│   ├ 界线
│   ├ 问题卡 408×hug，fill #FDF9EE，r6，padding 20，paper 阴影
│   │   caption「本章问题」#7A6C51 · body 16/32「城市青年的媒介使用如何改变其社会联结感。」
│   ├ 段落头：「支撑证据 · 12 条」body-sm 14 #4C4335
│   └ 证据 3 行（行高 64，上行 1px 界线）
│       左：标题 body-sm 14 #241E15 · 右：出处 caption 12 #7A6C51（作者 · 年 · 页码）
│       第 3 行状态 caption 12 #9E3B2E「复现失败 · 待核」
└ 右栏 200 fill #EFE6CF，左侧 1px 界线，padding 16
    ├ tabs 4 个等分 32h：任务 / 资料 / 协作 / 素材（当前态：朱砂字 + 2px 下划线）
    ├ 分组「来源」caption + 3 行（5px 状态点 #54705F / #9E3B2E + body-sm 13 标题）
    ├ 分组「待办」：1 行 checkbox 12px + body-sm「核验第 3 条复现」
    └ 分组「素材」：2 张缩略图卡 84×56（纸纤维 / 印章块）+ caption「种子画廊 · 6 张」
```

要点：素材收集师用「右栏第 4 个 tab + 两格缩略图」体现，不新增页面；三种「第二章」表述只保留栏头一处。

## 3. v3 · 03 论文校样（x 3120, y 1040）

```
桌 1440×900 vertical CENTER
└ 页 960×740 vertical fill #FDF9EE，描边 1px rgba(20,17,12,.45)，paper 阴影
  ├ 页眉 960×56 horizontal，padding 0/0/48/48，SPACE_BETWEEN，下 1px 界线
  │   caption「第三章 · 写作与修订」 #7A6C51 / caption「12 / 24」#7A6C51
  ├ 正文区 horizontal gap 24，padding 40/48/40/48
  │   ├ 行号列 40：数行 caption 12 #7A6C51 右对齐（1,4,7,10…）
  │   └ 正文列 640 vertical itemSpacing 20
  │       caption「3.2」#9E3B2E（朱砂，ls .04em）
  │       h1 34/48「联结感的测量困境」
  │       body 16/32 #241E15 两段（每段 3 行）
  │       引文块：左侧 2px #9E3B2E + body 16/32 #4C4335 斜体一行
  ├ 注栏 232 vertical itemSpacing 12（右侧）
  │   3 条边注 caption 12 #7A6C51，第 2 条 #9E3B2E（「与 p.41 冲突，待核」）
  └ 页脚 960×40 horizontal SPACE_BETWEEN，上 1px 界线
      caption「v7 · 14:02 存」 / caption「1,842 字」
```

要点：纸是对象（有边、有页眉页脚、有行号、有字数）；不再只换底色。

## 4. v3 · 04 规范与素材（x 4680, y 1040）

```
桌 1440×900 vertical CENTER
└ 页 960×hug vertical fill #DCCB98，padding 48，itemSpacing 24
  ├ 页眉：「设计规范 · 单基底」h2 24 + caption「v3 · 6 档字阶 · 3 档圆角」
  ├ 两列 horizontal gap 32
  │   ├ 列 A 400「色板」
  │   │   行 1：纸 4 档（#85784F #B3A26B #DCCB98 #FDF9EE）24×48 块 + 名称/对比度 caption
  │   │   行 2：墨 3 档（#241E15 #4C4335 #7A6C51）
  │   │   行 3：强调 4 个（朱砂/赭金/靛/苔）+ 用途 caption
  │   │   行 4：界线 2 档
  │   └ 列 B 480「字阶与形状」
  │       display 56 样张「凡立论」
  │       h1 34「联结感的测量困境」
  │       h2 24「第二章 · 取证」
  │       body 16 / body-sm 14 / caption 12 各一行说明
  │       圆角三块 48×48（r4 r6 r10）+ 阴影两张卡（paper / raise）
  └ 材质与动效：horizontal gap 24
      纸纹样本 120×72（帘纹 180B）+ caption
      噪点样本 120×72（1-bit 1,036B）+ caption
      时长条：120ms / 260ms / 620ms / 1600ms 四段刻度 + 用途 caption
      红线 caption：「帘纹 ≤0.032 · 颗粒 ≤0.05 · 文字区 ≤0.02」
```

要点：这一屏只讲规范，不再出现「双基底」字样；暗色只作为「墨纸 · 夜间」一行注脚。

## 5. 交付物

- Ardot 四屏 `v3 · 01…04`，x = 0/1560/3120/4680，y = 1040。
- 截图 1440×900 ×4，落 `tmp/ui-audit/proto/v3-0{1..4}.png`。
- 与本文件一并作为「原型已按 plan v3 重画」的验收证据。