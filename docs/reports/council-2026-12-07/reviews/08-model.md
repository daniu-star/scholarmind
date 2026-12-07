# 模型层审查：底座可切换、失败分类、成本与检索质量

核心判断：底座切换链上有三处断点——环境基线在覆盖之后捕获、库内凭证可与环境基线错配、思考未关时空内容直接返回。失败分类缺上下文超长与内容审核。最贵路径是外审整任务。

## 问题清单

| 级别 | 现象 | 证据 | 影响 | 建议动作 | 验收方式 |
| --- | --- | --- | --- | --- | --- |
| P0 | 库内只存 base_url 不存 key 时，key 取环境基线、base_url 取库值 | `src/backend/services/llm_config_service.py:270-271` | 官方 key 打 360 网关，全站 401 且提示为通用鉴权失败 | 保存前校验 provider、base_url 域名、模型前缀三者匹配，probe 未通过不落库 | 单测：(库 base_url, 环境 key) 组合必须被拒 |
| P0 | 库内 provider 只回显不生效，运行时标识恒为 deepseek | `src/backend/services/llm_config_service.py:138-143`、`src/backend/research/runtime.py:151` | 后台显示 360、健康检查与 503 详情全错标，排障走错方向 | `_apply_to_runtime` 同步写 `LLM_PROVIDER`，runtime 读同一字段 | `/api/v1/health` 的 provider 与后台一致 |
| P0 | 清空配置回退到 360，注释声称回退官方 | `src/backend/services/llm_config_service.py:43-59`、`src/backend/services/llm_config_service.py:247-254`、`src/backend/config.py:432-438` | 撤除 360 后误判已回官方，实际继续打 360 并计费 | 基线在模块导入、未被覆盖前冻结 | clear 后 base_url 等于 api.deepseek.com |
| P0 | 思考未关时只回 reasoning_content，正文为空且不报错 | `src/backend/config.py:84`、`src/backend/utils/llm_client.py:283`、`src/backend/utils/llm_client.py:227`、`src/backend/utils/llm_client.py:368` | 用户收到空白回复，聊天路径无空内容兜底 | 非官方底座强制关思考，空内容转可读错误 | mock 只回 reasoning_content 时返回明确提示 |
| P1 | 多轮流式不校验 finish_reason，截断当成功 | `src/backend/utils/llm_client.py:344-355`、对照 `src/backend/utils/llm_client.py:290-291` | 长回复半截入数据库，用户看到断句 | 流式结束校验 finish_reason，length 转错 | 单测 length 用例抛 LLMTruncatedError |
| P1 | DB 会话读全量历史入 prompt，40 条上限只回写内存缓存 | `src/backend/services/agent_service.py:162-164`、`src/backend/services/agent_service.py:182`、`src/backend/services/agent_service.py:302-305`、`src/backend/config.py:308` | 长会话请求体线性膨胀，撞上下文上限 | 按 token 预算从新到旧裁剪后再拼 messages | 200 轮会话请求 token 稳定在阈内 |
| P1 | 失败分类只有七类，无上下文超长、内容审核、模型名不存在 | `src/backend/research/model_failures.py:43-46`、`src/backend/research/model_failures.py:113-127` | 三类落 unknown 且 retryable=True，建议「稍后重试」但重试必然同样失败 | 补 context_length、moderation、model_not_found 三类并给对应建议 | 三类错误样本各一条映射到新分类 |
| P1 | 预算预留 1024，实际单次 max_tokens 8192；160 次上限不可达 | `src/backend/research/pipelines/review/pipeline.py:243`、`src/backend/research/runtime.py:109-111`、`src/backend/config.py:128` | 单次可超支 8 倍，100000 token 只够约 12 次满输出 | 预留值与 max_tokens 对齐，调用上限按 token 折算 | 满输出压测任务不超支，调用次数与预算自洽 |
| P1 | 截断后翻倍重试，单窗口最坏 49152 输出 token | `src/backend/research/runtime.py:314-317` | 两次截断吃掉半个任务预算 | 截断先缩窗口与提示词，最后才翻倍 | 截断用例 token 消耗不超过基线的两倍 |
| P2 | 素材检索只有关键词、许可、页大小参数，无语言与长宽比过滤，无相关度排序；乱码标题只改名不剔除，采纳的是缩略图 | `src/frontend/src/components/research/AssetGallery.js:97`、`src/frontend/src/components/research/AssetGallery.js:102`、`src/frontend/src/components/research/AssetGallery.js:47-53`、`src/frontend/src/components/research/AssetGallery.js:110`、`src/frontend/src/components/research/AssetGallery.js:299-301` | 中文查询混入乱码与不相关图，成图分辨率不足 | 语言与长宽比硬过滤、相关度重排、标题不合格即丢，见下节 | 20 个中文词批量检索：乱码 0、非图 0、比例命中 100% |

## 成本与延迟预算

单次超时 60 秒、重试 3 次、退避上限 30 秒（`src/backend/config.py:87-89`）；任务上限 160 次、100000 token、1200 秒（`src/backend/config.py:124-128`）。估算按下界估计器每汉字 1 token（`src/backend/research/pipelines/base.py:110-123`）。

| 场景 | 模型档 | 预估 token | 预估秒数 | 依据 |
| --- | --- | --- | --- | --- |
| Agent 单轮对话 | flash | 4k-7k | 8-25 | 系统提示加 40 条历史加输出上限 2048（`src/backend/services/agent/prompt_builder.py:29-39`） |
| Agent 单轮对话 | pro | 4k-7k | 15-45 | 同上，pro 档更慢（`src/backend/services/model_policy.py:81-87`） |
| 外审单窗口 | flash | 3k-11k | 12-35 | 窗口 1200 字加模板，输出上限 8192（`src/backend/research/pipelines/base.py:45`、`src/backend/config.py:149`） |
| 外审整任务（最贵） | flash | 50k-100k | 240-1200 | 160 次上限加 100000 token 加 1200 秒封顶；截断翻倍时单窗口 49152（`src/backend/config.py:126-128`、`src/backend/research/runtime.py:314-317`） |
| 改写整任务 | pro | 50k-100k | 480-1200 | 128 次上限，同 token 封顶（`src/backend/config.py:127`） |
| 限流重试最坏 | 任意 | 同单次 | 247 | 四次尝试各 60 秒加退避 1+2+4 秒（`src/backend/config.py:87-89`、`src/backend/utils/llm_client.py:158-170`） |
| 素材检索 | 无 | 0 | 0.3-9 | 浏览器直连 Openverse 与 Wikimedia 三路并行，超时 9000 毫秒（`src/frontend/src/components/research/AssetGallery.js:65-69`） |

最贵路径是外审整任务：token 与挂钟双封顶，且截断重试可把单窗口输出抬到 49152 token。

## 检索排序策略

1. 查询改写：未命中词表的中文按原样透传发出（`src/frontend/src/components/research/AssetGallery.js:42`），改为本地同义扩展后再发请求（`src/frontend/src/components/research/AssetGallery.js:36-43`），20 个高频中文词必须 100% 命中英文查询。
2. 语言硬过滤：三路结果合并前按标题字符集判语言，含替换符或西里尔字符直接丢弃，不再只改名（`src/frontend/src/components/research/AssetGallery.js:47-53`）。
3. 长宽比与尺寸：按槽位取 16:9 或 1:1，比值容差正负 0.05，宽度低于 1000 像素的缩略图不进候选；现只判 `thumbnail` 存在且直接采纳缩略图（`src/frontend/src/components/research/AssetGallery.js:102`、`src/frontend/src/components/research/AssetGallery.js:110`）。
4. 去重键升级：现有键为 `href` 或 `file`（`src/frontend/src/components/research/AssetGallery.js:267-277`），换成源 `id` 加归一化标题，同图多链接仍会重复。
5. 排序：得分等于 0.5 相关度加 0.3 语言命中加 0.2 分辨率归一，取前 12 渲染；现按来源顺序扁平化后直接截断（`src/frontend/src/components/research/AssetGallery.js:299-301`）。
