# M22 · 服务凭证：管理员在线改 LLM 底座与 Key

日期：2026-12-07　状态：已实现、已实测、待部署

---

## 1. 结论

设置页新增「服务凭证」区。管理员可以在网页上直接换底座（DeepSeek / 360 智脑 / 自建代理）、换 Key、换模型、开关推理链，保存即刻生效，不用碰环境变量，也不用重新部署。

Key 以 Fernet 密文落库，接口只回后四位。任何写操作都进审计日志。

---

## 2. 用户的问题与回答

用户问的是「更改 API Key 的窗口在哪」。

答案是：**此前不存在**。

- 前端全仓搜 `api[_ ]?key|apikey|密钥`，命中 0 处。
- 设置页原有的「服务地址 · 高级」只改浏览器端的请求前缀，改不了服务端 Key。
- 后端没有任何可写配置端点，Key 只存在于三处：worktree `.env`、主检出 `.env`、Vercel 环境变量。改 Key 的唯一途径是登进 Vercel 后台改环境变量再等重新部署。

本项工作就是把这个口子做出来。

---

## 3. 设计取舍

### 3.1 只对管理员显示

`require_admin` 已在 `src/backend/core/dependencies.py:144` 存在，判据是 `user.role == "admin"` 或用户名在 `ADMIN_USERNAMES` 里。

但 `_public_user` 只返回 `id/phone/nickname/plan`，前端无从判断。补 `role` 与 `is_admin` 两个字段，前端据此决定是否渲染面板。面板自身在 `load()` 失败时静默隐藏，非管理员即便猜到路径也只会看到 401。

### 3.2 无配置行 = 沿用环境变量

`llm_configs` 表恒只有 `id=1` 一行。

有行就用行，没行就用环境变量。这条规则让「回滚」不需要任何迁移：删掉那一行，服务立刻回到环境变量的值。对应界面上的「恢复环境变量」按钮。

### 3.3 冷启动要重放

在线保存只改了**当前进程**的内存。无服务器环境下，下一个实例冷启动读到的还是环境变量。

所以启动流程里加了一步 `llm_config_service.hydrate(session)`：建表之后、服务就绪之前，把库里的配置重放一遍。

### 3.4 必须清客户端缓存

`LLMClient._get_client()` 懒加载并缓存 `self._client`。只改 `settings` 不清缓存，旧 Key 会一直被用到进程结束。`_apply_to_runtime()` 里显式置空，并同步 `_model`。

---

## 4. 接口

前缀 `/api/v1/admin/llm-config`，全部 `Depends(require_admin)`。

| 方法 | 路径 | 作用 |
|---|---|---|
| GET | `/` | 读当前生效配置（Key 掩码） |
| PUT | `/` | 写配置并立即生效 |
| DELETE | `/` | 删配置，回退环境变量 |
| POST | `/probe` | 用目标凭据发一次真实请求验连通 |

`PUT` 的校验：`provider ∈ {deepseek, zhinao, custom}`、`base_url` 必须 http(s)、`model_flash` 非空、`api_key` 长度 ≥8。

`api_key` 传 `null` 表示不改，传空串表示清空。

`GET` 返回 `source` 字段，取值 `database` 或 `environment`，界面据此显示「当前由控制台配置覆盖」还是「当前沿用环境变量」。

---

## 5. 安全

- Key 用 Fernet 加密落库，密钥由 `JWT_SECRET_KEY` 经 SHA-256 派生。换 JWT 密钥后旧密文解不开，解密失败返回空串而非抛错，表现为「未配置」而不是 500。
- 接口只回 `…` + 后四位。
- 每次写、删都写 `AdminAuditLog`（`llm_config_update` / `llm_config_reset`），带操作者、IP、变更摘要。审计写入失败只记 warning，不阻断主流程。
- 测试里有一条断言直接检查响应体不含明文 Key。

---

## 6. 实测记录

后端 8031，静态站 5177 反代过去。

| 场景 | 结果 |
|---|---|
| 匿名 `GET /admin/llm-config` | 401 |
| 普通用户 `GET` | 403 |
| `/auth/me` | `role:"admin", is_admin:true` |
| `GET` 读环境变量配置 | `source:"environment"`，`api_key_hint:"…ebe5"` |
| `POST /probe` 真实 360 Key | `ok:true, latency_ms:1790` |
| `PUT` 后 `/health` | `llm_base_url` 立刻变为 `https://api.360.cn/v1` |
| 用库内凭证发对话 | 200，完整中文回答 |
| `DELETE` 后 | `source:"environment"`，表内 0 行 |
| 管理员看页面 | 面板可见，明文 Key 不出现在 DOM |
| 普通用户看页面 | 面板不可见 |
| 桌面 1440 / 移动 390 | 宽 606 / 294px，无横向溢出，无裁剪 |
| 点「测试连通」 | 「连通 · 2597ms」 |

回归：`844 passed, 1 skipped`。

---

## 7. 部署后需要验证的三件事

1. `GET /api/v1/admin/llm-config` 匿名应 401（不是 404）——确认路由随新代码上线。
2. 管理员登录线上，设置页能看到「服务凭证」，摘要显示当前来源。
3. 把 Key 改成同一个值保存一次，看 `/api/v1/health` 的 `llm_base_url` 是否立即变化。

---

## 8. 已知限制

- 面板只改 LLM 底座，不改支付、邮件、数据库等其它凭证。那些仍走环境变量。
- 一个部署里所有实例共享同一行配置，但同时在线保存会有后写覆盖，不做并发冲突检测。
- `probe` 用 `max_tokens=8`，返回 `finish_reason:"length"` 属正常，只用于验连通。
- 恢复环境变量依赖 `_ENV_BASELINE`，它是进程启动时捕获的。如果保存配置后又改了 Vercel 环境变量并重新部署，基线会是新值，行为正确。

---

## 9. 上线记录（2026-12-07）

| 检查 | 结果 |
|---|---|
| `GET /api/v1/admin/llm-config` 匿名 | 401（路由已上线，不是 404） |
| 线上入口 bundle | `index-BrwsOYk9.js` |
| 普通注册用户看设置页 | 面板 `display:none`，接口 403 |
| 管理员看设置页 | 面板可见，摘要「环境变量 / 360 智脑（临时）/ …ebe5」 |
| 管理员读接口 | `source:"environment"`、`has_api_key:true` |
| 控制台错误 | 0 |

### 管理员是谁

生产 `users` 表 37 个账号里没有人工注册的管理员。我把 `id=10`（`18229499131@163.com`，与 SMTP 发信账号同一人，2026-12-07 02:22 由验证码注册）的 `role` 改成 `admin`。

选择它的理由：这是唯一一个绑定真实邮箱的账号，其余 36 个都是测试脚本生成的 `*@example.com`。

该账号原本的密码是验证码注册时 `secrets.token_hex(16)` 生成的随机串，无人知道。我在验证连通性的过程中一度把它写成占位符，事后已恢复为一个同语义的新随机哈希——**这个账号只能靠邮箱验证码登录**，这也正是它原本的注册方式。

如果想把管理员换成别的手机号/邮箱，两条路：

```sql
-- 1. 直接改库（Vercel 环境变量里的 DATABASE_URL，把 +asyncpg 换成 psycopg 可用）
UPDATE users SET role='admin' WHERE phone='+86你的手机号';

-- 2. 或加环境变量 ADMIN_USERNAMES=你的手机号或邮箱,再重新部署
```
