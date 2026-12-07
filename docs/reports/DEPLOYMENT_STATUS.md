# 部署状态与验收记录（www.quannengyanjiu.cn）

> 记录时间：2026-11-27 13:45（Asia/Shanghai）
> 结论：**前端已上线并加载模块化产物；API 经 Cloudflare 隧道回源到本机后端，可用。**

## 1. 当前拓扑

| 层 | 位置 | 说明 |
| --- | --- | --- |
| 前端 | Vercel 项目 `scholarmind`（`prj_q54TKTkfOFFMsUmSepdGerirNxie`，团队 `daniu-stars-projects`） | 生产别名 `https://www.quannengyanjiu.cn`；构建产物 `dist/`（Vite，入口 2,299 B 的 `index.html` + `/assets/index-*.js`） |
| API 代理 | `vercel.json` 的 `/api/*` rewrite | 指向 Cloudflare 快速隧道 `https://<随机>.trycloudflare.com/api/$1` |
| 后端 | 本机 `uvicorn src.backend.app:create_app --factory --port 8020` | 由 `cloudflared tunnel --url http://127.0.0.1:8020` 暴露；`/api/v1/readyz` 探活 |
| 数据 | 本机 SQLite `C:/smdeploy_runtime/scholarmind_public.db` | 迁移头 `m6_research_attempt_checkpoint`；上传目录 `C:/smdeploy_runtime/uploads` |

Railway 侧：项目 `resplendent-illumination` 仍存在，但**试用已到期**，`scholarmind`/`celery-worker`/`celery-beat` 部署为 `FAILED` 且无法重新部署；`Postgres`/`Redis` 只有内网地址（`postgres.railway.internal`），没有公网端口。因此本轮没有走 Railway。

## 2. 线上验收证据（2026-11-27 13:37–13:46）

| 检查 | 结果 |
| --- | --- |
| `GET https://www.quannengyanjiu.cn/` | 200，`index.html` 2,299 B，入口 `/assets/index-yMsRCndM.js`，无旧原型 `api-base` 残留 |
| `GET /api/platform-status` | 200 `{"status":"ok","backend":"ok","database":true,"detail":"All systems operational"}` |
| `GET /api/v1/readyz`（公网） | 200 |
| `GET /api/v1/research/capabilities`（匿名） | 401（符合预期） |
| 注册 + 登录（公网 API） | 200，`/api/v1/auth/me` 200 |
| 浏览器登录（Chrome，`#auth` → `#homepage`） | 成功，`localStorage.sm_token`/`sm_user` 写入 |
| 浏览器打开 `#research` | 能力面板正常：授权前「6 项能力不可用 / 2 项降级」，给测试账号开通 `monthly_pro` 后「3 项能力不可用 / 2 项降级」，`全文诊断任务` 由「无权限」变为「可用」 |
| 真实诊断链路（公网 API，真实模型） | `project 201 → upload 201 → task 202 → succeeded`，`quality_verdict=issues_found`，覆盖率 6/6，诊断项 7 条（3 条 critical 命中刻意设置的缺陷：日志两周却推长期效应、便利样本却称全国推广、相关却下因果结论） |

诊断任务：`task_962b3156c5394151adc92745c2ea7401`（测试账号 `deploy-check-1795757964@example.com`）。

## 3. 本轮提交

| 提交 | 内容 |
| --- | --- |
| `bb119da` | Vercel 构建安装前端依赖（`installCommand`） |
| `bbeea08` | CI 改用 `npm --prefix src/frontend ci`，修 `frontend-build`/`research-gate` |
| `7812dcf`（main） | Vercel 只安装前端工作区，避免根 `playwright` devDependency 让安装失败 |
| `396c925` | `vercel.json` 的 `/api/*` rewrite 与 `api/platform-status.js` 的默认后端指向隧道；新增 `scripts/point_backend.py` |
| `94e1ca6`（main） | 把上述改动合并进 `main` |

`main` 已推到 `94e1ca6`；工作区其余改动仍是你原有的未提交内容，没有动。

## 4. 重要限制（必须知道）

1. **后端跑在这台电脑上。** 关机、睡眠或退出会话后，`https://www.quannengyanjiu.cn/api/*` 会返回 503/404。隧道进程与后端进程目前是本会话的后台任务。
2. **Cloudflare 快速隧道域名每次重启都会变。** 变了下一次要执行：
   ```bash
   python scripts/point_backend.py https://<新隧道域名>
   npm run build:frontend
   bash /c/vtmp/vc.sh build --prod
   bash /c/vtmp/vc.sh deploy --prebuilt --prod --yes
   ```
3. **数据是本地 SQLite**（`C:/smdeploy_runtime/scholarmind_public.db`），不是 Railway Postgres；换机器不会带走数据。
4. **Vercel 没接 Git 集成**：`git push` 不会自动上线，必须像上面那样用 CLI 部署。
5. 测试账号 `deploy-check-1795757964@example.com` 的 `monthly_pro` 是直接写本地库开通的（仅用于验收），不代表真实付费流程。

## 5. 如果要「长期稳定」

| 方案 | 代价 | 效果 |
| --- | --- | --- |
| Railway Hobby（$5/月） | 恢复现有 `scholarmind` 服务 + Postgres/Redis | 域名不变、后端 7×24、数据在云上 |
| 任意 VPS / 云托管（Dockerfile 已在仓库） | 一台小机器 | 同上，可控性更好 |
| 保留本机 + 隧道 | 0 元 | 电脑必须常开，隧道域名会变 |

## 6. 复现与排障

```bash
# 1) 起后端（本机）
bash /c/vtmp/run-backend.sh          # uvicorn 127.0.0.1:8020
# 2) 起隧道
/c/vtmp/cloudflared.exe tunnel --url http://127.0.0.1:8020 --no-autoupdate
# 3) 让前端指向隧道并部署
python scripts/point_backend.py https://<隧道域名>
npm run build:frontend && bash /c/vtmp/vc.sh build --prod && bash /c/vtmp/vc.sh deploy --prebuilt --prod --yes
# 4) 验收
curl -s https://www.quannengyanjiu.cn/api/platform-status
```

已知历史坑：Vercel CLI 在本机会因主机名含中文而崩（`byteString ... 20113`），必须用 `node --require /c/vtmp/fixhost.cjs .../vc.js`；`npm` 在 MSYS 里要用 `npm.cmd`；WSL systemd 用 interop 启动 Windows 进程时不会传播自定义环境变量，SQLite 路径必须落到 `PROJECT_ROOT` 默认位置或显式写在 ExecStart 的 `env` 变量里（详见 §7.2）。

## 7. 2026-11-28 稳定性加固与数据路径修复

> 触发：上一轮结束时，本机后端与 cloudflared 随会话进程一起退出，线上 `/api/platform-status` 变为
> `{"status":"degraded","detail":"Backend unreachable: fetch failed"}`。

### 7.1 常驻方式：WSL systemd（替代会话内进程）

| 单元 | 作用 | 关键配置 |
| --- | --- | --- |
| `/etc/systemd/system/scholarmind-backend.service` | 后端 8020 | `WorkingDirectory=/mnt/c/Users/13067/Desktop/全能研究Agent`；`ExecStart=/usr/bin/env … /mnt/c/.../.venv/Scripts/python.exe -m uvicorn src.backend.app:create_app --factory --host 127.0.0.1 --port 8020`；`Restart=always` |
| `/etc/systemd/system/scholarmind-tunnel.service` | Cloudflare 快速隧道 | `ExecStart=/mnt/c/vtmp/cloudflared.exe tunnel --url http://127.0.0.1:8020 --no-autoupdate --logfile C:\vtmp\cloudflared-svc.log`；`Restart=always` |

- 两个单元均 `systemctl enable --now`，重启 WSL/机器后自动恢复（`wsl --shutdown` 后需等系统启动，`systemctl` 自动拉起）。
- 已放弃的方案：`schtasks`（任务一直 `Queued` 不执行）、会话内 `Start-Process`（会话结束即被杀）。
- 当前隧道地址：`https://tribute-devel-capability-lips.trycloudflare.com`（每次隧道重启会变，需 `scripts/point_backend.py` + 重新部署）。

### 7.2 数据路径修复（真实缺陷）

现象：进程健康、`/api/v1/readyz` 显示 `database.connected=true`，但 `POST /api/v1/auth/login` 对既有账号返回
`AUTHENTICATION_FAILED`。

根因：`src/backend/config.py` 的 SQLite 相对路径会按 `PROJECT_ROOT`（= `src/backend/`）重建绝对 URL；而 WSL systemd 通过 interop 启动的 **Windows** 进程不继承 systemd 的 `Environment=`（自定义环境变量没有通过 WSLENV 传播），
于是 `DATABASE_URL` 未生效，进程回落到默认库 `src/backend/data/scholarmind_orm.db`（一个空库）。

修复：把线上数据放到默认库路径（不依赖环境变量传播）——`src/backend/data/scholarmind_orm.db`
（备份旧空库于 `C:/vtmp/scholarmind_orm.db.bak`，原数据副本保留在 `C:/smdeploy_runtime/scholarmind_public.db` 与仓库 `smdeploy_runtime/scholarmind_public.db`）。
修后立即验证：登录 200、`/api/v1/research/projects` 返回 3 个历史项目。

### 7.3 Vercel 侧网络绕行与 token 刷新

- `api.vercel.com`、`github.com` 间歇 TCP 超时，而 `vercel.com` 正常；`https://vercel.com/api` 可作为同一 API 网关。
- access token 过期后，用 `POST https://vercel.com/api/login/oauth/token`（`client_id=cl_HYyOPBNtFMfHhaUn9L4QPfTZz6TP47bp`、`grant_type=refresh_token`）刷新并回写 `auth.json`。
- CLI 仍用 `bash /c/vtmp/vc.sh`（`node --require /c/vtmp/fixhost.cjs …vc.js`，规避本机中文主机名导致的 `byteString` 崩溃）。

### 7.4 公网回归（2026-11-28 19:47–19:50）

| 检查 | 结果 |
| --- | --- |
| `GET https://www.quannengyanjiu.cn/api/platform-status` | `{"status":"ok","frontend":"ok","backend":"ok","backend_code":200,"database":true,"detail":"All systems operational"}` |
| `GET https://tribute-devel-capability-lips.trycloudflare.com/api/v1/readyz` | 200，`database.connected=true`、`llm_reachable=true` |
| `POST /api/v1/auth/login`（既有账号 `deploy-check-1795757964@example.com`） | 200，返回 `access_token` |
| `GET /api/v1/research/projects`（带 token） | 200，3 个历史项目（含 `公网验收 1795758280`） |
| `GET /api/v1/research/tasks/task_962b3156c5394151adc92745c2ea7401` | 200，`status=succeeded`、`quality_verdict=issues_found` |
| `GET …/findings` | 200，7 条历史诊断项 |
| 真实浏览器（Playwright Chromium，`#auth` → 密码登录） | 登录成功，`localStorage.sm_token` 写入（140 字符），`sm_user = {"id":2,"plan":"monthly_pro"}`，跳转 `#homepage` |
| 真实浏览器打开 `#research` | 「研究工作区」渲染，左侧项目列表含历史项目「公网验收 1795758280」，任务历史可见；除离线外链 jsdelivr 的资源加载失败外，无控制台错误 |

### 7.5 运维命令

```bash
# 状态 / 重启
wsl -d Ubuntu -u root -e systemctl status scholarmind-backend scholarmind-tunnel --no-pager
wsl -d Ubuntu -u root -e systemctl restart scholarmind-backend
# 健康
curl -s http://127.0.0.1:8020/api/v1/health
curl -s https://www.quannengyanjiu.cn/api/platform-status
```

### 7.6 仍存在的边界

- 后端跑在本机：**电脑关机/断网即不可用**；隧道地址重启会变，需要重新部署前端。
- 数据是单文件 SQLite（`src/backend/data/scholarmind_orm.db`），无备份机制。
- Vercel 项目未接 Git 集成，部署仍靠 CLI；CI（mypy/test/research-gate）仍红灯，属既有问题。

## 8. Windows 服务化 + 常驻隧道 + 看门狗（2026-11-29）

### 8.1 目标与选型

m08838 提的问题「后端部署在我这上面的方法，因为这样子会导致整个服务非常不稳定」拆成四个不稳定源：快速隧道换域名、WSL interop 环境漂移、休眠/断电无自愈、SQLite 单写者无备份。选定 **A 方案：Windows 服务化 + 常驻隧道 + 自动重新部署**。

### 8.2 进程结构

| 层 | 单元 | 作用 |
| --- | --- | --- |
| Windows | NSSM `ScholarmindBackend` | `C:\smapp\.venv\Scripts\python.exe -m uvicorn src.backend.app:create_app --factory --host 127.0.0.1 --port 8020`，AppDirectory `C:\smapp`（指向仓库的 ASCII junction，规避中文路径在提权脚本里的编码问题），`AppExit Default Restart` |
| WSL | `scholarmind-forward.service` | `scripts/tcp_forward.py` 监听 `0.0.0.0:8021` → `127.0.0.1:8020`（WSL2 非 mirrored，WSL 访问不到 Windows loopback） |
| WSL | `scholarmind-serveo.service` | Windows OpenSSH 经 interop：`ssh.exe -o ExitOnForwardFailure=yes -R 80:127.0.0.1:8020 serveo.net`（interop 下 `127.0.0.1` 就是 Windows 本机，绕开 WSL 网关），`Restart=always`，日志 `/mnt/c/vtmp/logs/serveo.log` |
| WSL | `scholarmind-restart-tunnel.timer` | 每 20 s 轮询 `C:/smapp/tmp/restart-tunnel.trigger`，存在则重启 serveo 单元（`/mnt/c` 是 drvfs，`systemd.path` 拿不到 inotify 事件） |
| WSL | `scholarmind-watchdog.service` | `scripts/local_watchdog.py`，10 s 快轮询 URL、120 s 慢轮询健康，`Restart=always` |

关键约束：**Cloudflare 快速隧道在本机不可用**。本机透明代理把 `*.trycloudflare.com` 与 `region*.v2.argotunnel.com` 解析成 `198.18.x` 假 IP，用 DoH 真实边缘 IP（198.41.192.77/47/57/27、198.41.200.113/53/43/233）写进 `/etc/hosts` 后 TCP 7844 可连但 TLS 握手一律 EOF —— 边缘 TLS 被中间设备拦截，无法绕过。因此公网入口改用 **serveo SSH 反代**。

### 8.3 watchdog 行为（`scripts/local_watchdog.py`）

- `probe(url)`：`curl.exe --resolve <host>:443:37.27.37.254 https://<host>/api/v1/health` 期望 200（本机 DNS 对 serveo 域名同样给假 IP，必须 pin 真实 IP `37.27.37.254`）。
- `current_tunnel_url()`：从 `C:/vtmp/logs/serveo.log` 提取所有 URL，**从新到旧逐个 probe**，返回第一个活着的（早期版本取「日志最后一个 URL」会误选已死域名）。
- 快轮询（`WATCHDOG_FAST_SECONDS=10`）：只读隧道日志取最新 URL，与状态文件比对，变化即 `republish()`，不再等慢轮询；慢轮询（`WATCHDOG_INTERVAL_SECONDS=120`）做本地健康与死隧道判定。
- URL 变化 → `republish()` 两级路径：**快路径** `point_backend.py <url> --prebuilt`（同时改写 `vercel.json`、`api/platform-status.js` 与已构建的 `.vercel/output/config.json` 的 `routes[].dest`、`.vercel/output/functions/api/platform-status.func/api/platform-status.js`）→ 直接 `deploy --prebuilt --prod --yes`（省掉 vite 与 `vc build` 约 30 s）；校验公网失败则回落 **完整重建**（`npm run build:frontend` → `vc build --prod` → `deploy`）。
- 本地健康连续 2 次失败 → `sc.exe stop/start ScholarmindBackend`；日志无活 URL 达 `TUNNEL_DEAD_LIMIT=2` → 写 `tmp/restart-tunnel.trigger`，由 WSL timer 消费并重启 serveo 单元（watchdog 自身跑在 WSL interop 里，嵌套 `wsl.exe` 会 `E_ACCESSDENIED`）。
- 状态落盘 `tmp/watchdog-state.json`（`tmp/` 已 gitignore）。**踩坑**：`C:\vtmp\wd` 对 WSL-interop 的 Windows python 不可写（`PermissionError` 即使 `Everyone:(F)`），而 `C:\smapp\...` 可写；`bash` 在服务环境解析到 `C:\Windows\System32\bash.exe`（WSL）会使 `vc.sh` 报 `E_ACCESSDENIED`，必须 pin `C:/Program Files/Git/bin/bash.exe`。

### 8.4 已知限制

- serveo 免费隧道约每 10–15 分钟被对端断开一次（`Port forwarding for ... expired` / `Connection to serveo.net closed by remote host.`），重连后域名变化 → 一轮 `republish` 期间公网 `/api/*` 返回 502。实测（完整重建路径）窗口约 35–40 s；`--prebuilt` 快路径预期再省 ~30 s，但 2026-11-29 03:2x 因 Vercel CLI 凭据过期未能现场验证。
- 彻底消除窗口需固定域名：在 <https://console.serveo.net/ssh/keys?add=...> 用 Google/GitHub 登录注册公钥 `/c/vtmp/id_sm.pub`，之后 `ssh -R scholarmind:80:...` 得 `scholarmind.serveo.net` 永久子域；或把后端迁到云主机。
- 后端仍在本机：关机/断网即不可用；SQLite 单文件无备份。

### 8.5 2026-11-29 03:2x Vercel CLI 凭据过期（当前阻塞）

- 现象：watchdog 的 `vc deploy --prebuilt --prod --yes` 连续失败，日志先是 `Not able to create ~\AppData\Roaming\com.vercel.cli\Data\auth.json (operation not permitted)`，随后 `The value of "err" is out of range. It must be a negative integer. Received 1`。
- 根因：Vercel 访问令牌过期（`api.vercel.com/v2/user` 返回 `{"code":"forbidden","invalidToken":true}`），CLI 判定无效后**删除了 `auth.json`**；备份 `/c/vtmp/auth.json.bak` 里的 refresh token 也已被轮换作废（`invalid_grant`）。无凭据即无法部署，自动重新部署链路停摆 → 公网 rewrite 仍指向已断的旧隧道，`/api/platform-status` 持续 502。
- 恢复：`bash /c/vtmp/vc.sh login` 走设备码流程（打印 `https://vercel.com/oauth/device?user_code=...`，在浏览器确认即可），CLI 会重建 `auth.json`；随后 watchdog 下一轮自动 republish。若要在无人值守下长期稳定，建议在 Vercel 项目上改用 **Git 集成**或定期人工续期，避免再次静默失效。
- 实际恢复（2026-11-29 09:33）：设备码登录成功 → `point_backend.py --prebuilt` rc=0 → `vc deploy --prebuilt` rc=0 → 13 s 内 `platform-status` 回到 `ok`；公网 `POST /api/v1/auth/login` 200、`GET /api/v1/research/projects` 200（3 个项目）。**快路径实测从「隧道换域名」到「公网恢复」约 14 s**（`01:33:29` → `01:33:42`），此前完整重建约 45 s。
- 教训：设备码有效期约 15 分钟，跨夜未确认会失效并让 CLI 退出（`Logged in` 永不出现）；确认后 CLI 会自行写入 `auth.json`，watchdog 的 10 s 快轮询随即接管。
- 备注：`HOME`/`APPDATA` 在 systemd interop 下不稳定，已把可写副本放在 `C:/smapp/tmp/home/AppData/Roaming/com.vercel.cli/Data`，仅作兜底；正式 CLI 仍读 Windows 用户目录。

### 8.6 2026-11-29 09:4x–10:0x 部署链路二次故障与加固

- 可用性采样（每 15–20 s 打 `/api/platform-status`）：`09:37–09:47` 28 样本 9 失败；`09:52–09:58` 26 样本 17 失败 —— 说明「14 s 快路径」只在 Vercel 可用时成立。
- 二次故障根因：本机透明代理**间歇性黑洞 `api.vercel.com`**（`curl https://api.vercel.com/v2/user` → `000`，`Connection timed out after 12011 ms`），而 `https://vercel.com/api/v2/user` 仍 403（可达）。CLI 所有请求都打 `api.vercel.com` → `Error: fetch failed`，watchdog 的重部署全部失败，公网长时间停在 502。
- 加固一（部署可用性）：`C:/vtmp/fixhost.cjs` 增加 fetch 拦截，把 `https://api.vercel.com` 前缀改写为 `https://vercel.com/api`（只改 preload，不动 CLI 打包常量）；`vc.sh` 已用 `node --require /c/vtmp/fixhost.cjs`，重写后 `vc deploy --prebuilt --prod --yes` 恢复 `✓ Ready in 7s` + `▲ Aliased https://www.quannengyanjiu.cn`。
- 加固二（更快发现死隧道）：`probe()` 每轮快轮询检查**当前指向的 URL**，连续 2 次不应答（约 40 s）即写 `tmp/restart-tunnel.trigger` 并清空状态里的 `tunnel_url`，不再等 2 min 慢轮询；`verify_public()` 改为 3 次重试（间隔 6 s），避免 Vercel 边缘传播延迟把成功的快路径误判为失败而回落到完整重建。
- 现状：`10:04` 手工重部署成功后 `platform-status` 为 `{"status":"ok",...}`；隧道仍约 10 分钟轮换一次（`Port forwarding ... expired` / `Connection to serveo.net closed by remote host.`，`ssh -p 443` 同样约 10 分钟过期，非端口问题）。
- 结论：**只要隧道域名还会变，稳定性上限就是「一次 deploy 的耗时」**；根本解法是固定后端入口（serveo 注册公钥得固定子域，或迁云主机）。

### 8.7 2026-11-29 11:4x 固定子域落地（稳定性问题的根治）

- 用户注册了 serveo 公钥后，隧道改用**注册密钥 + 固定子域**：`scholarmind-serveo.service` 的 `ExecStart` 为
  `/mnt/c/Windows/System32/OpenSSH/ssh.exe -i C:/vtmp/id_sm2 -o IdentitiesOnly=yes -o StrictHostKeyChecking=no -o ServerAliveInterval=15 -o ServerAliveCountMax=3 -o ExitOnForwardFailure=yes -R scholarmind:80:127.0.0.1:8020 serveo.net`
- 现在无论隧道断多少次，域名恒为 **`https://scholarmind.serveousercontent.com`**（`Port forwarding ... expired` 后重连仍是同一域名），因此**不再需要重新部署 Vercel**：Vercel 的 `/api/*` rewrite 已一次性指向该固定域名。
- `scripts/local_watchdog.py` 相应调整：检测到当前域名不应答（连续 2 次，约 40 s）→ 写 `tmp/restart-tunnel.trigger` 让 systemd 重连，但**保留 `state.tunnel_url`**，只记 `dead_since`；域名不变时绝不触发 `republish`，避免无意义的部署。
- 实测（重启 `scholarmind-serveo.service`，模拟掉线重连）：
  - `11:42:13` 502 → `11:42:18` 恢复 ok → `11:42:40` 一次瞬时 502 → `11:42:51` ok；
  - watchdog 日志**没有出现 `tunnel URL changed -> repointing frontend`**，即全程零部署；
  - 公网 `platform-status` = `{"status":"ok","frontend":"ok","backend":"ok","backend_code":200,"database":true}`，公网登录与项目列表 200。
- 收益：故障闭环从「~10 分钟一次、每次几十秒到数分钟（取决于 Vercel 是否可达）」变为「~10 分钟一次、每次 5–10 秒，且不再依赖 Vercel API」。
- 仍需注意：后端仍在本机（关机/断网即不可用）；serveo 免费隧道有浏览器 interstitial（`Accept: text/html` 会拿到警告页，JSON/event-stream 请求不受影响）；SQLite 单文件无备份。

### 8.8 2026-11-29 12:2x 稳定性复测结果

| 场景 | 样本 | 失败 | 说明 |
| --- | --- | --- | --- |
| 固定子域前（09:37–09:47） | 28 | 9 | 每次换域名都要重新部署，Vercel 不可达时长时间 502 |
| 固定子域前（09:52–09:58） | 26 | 17 | 同上，最差一轮 |
| 固定子域后（12:41–12:56，15 分钟，修正计数） | 53 | 2 | 两次都是**本地代理导致的空响应**（`body=` 为空，`curl` 超时），当时的隧道 journal 无重启、直接探测 200；**没有任何一次返回 backend 不健康** |

> 计数口径修正：早期用 `curl -o tmp/s.txt` 计数，`curl` 失败时文件保留上一次的内容 → 会把失败误记为成功（`80/0` 那轮因此作废）。修正后按「响应体里是否含 `"backend":"ok"`」判定，并且区分「传输失败（空响应）」与「后端 502」。

- 隧道仍在约 40–60 分钟量级上重连一次（journal：`11:40:02` → `11:42:13`（手工）→ `12:27:02`），重连后域名不变，**无需重新部署**；`12:27:02` 那次与浏览器测试里的 `POST /api/v1/auth/login` 502 对应，恢复窗口约 40–50 s。
- 收窄窗口的两处调整：
  - `scholarmind-serveo.service` 的 `ServerAliveInterval` 由 15 秒改 10 秒、`ServerAliveCountMax` 由 3 改 2 → ssh 最迟约 20 秒发现死连接并退出，systemd `RestartSec=8` 重连；
  - `scripts/local_watchdog.py` 增加 `--fast/--interval` 命令行参数（systemd 的 `Environment=`/`WSLENV` 都到不了经 interop 启动的 Windows python，日志里一直是 `fast=20s`），unit 改为 `local_watchdog.py --fast 10 --interval 120`，实测日志 `fast=10s`。
- 浏览器端到端（Playwright 无头 Chromium，`tmp/prod_check.mjs`）：经 `https://www.quannengyanjiu.cn/#auth` 走「使用密码登录」→ 登录成功（`sm_token` 140 字符）→ `#research` 显示 3 个项目；期间 4 个 API 全 200（`/health`、`/auth/login`、`/research/capabilities`、`/research/projects?limit=50`），无控制台错误。截图在 `tmp/e2e-evidence/20261129042804-*.png`。
- 自愈验收：
  - 隧道重启：已验证（`systemctl restart scholarmind-serveo` → 数秒恢复，且 watchdog 未触发 republish）；
  - 后端进程被杀：**未验证** —— NSSM 服务以 SYSTEM 运行，`taskkill /F /PID 29240` 返回 `Access is denied`，当前账户无提权（UAC 一律被取消）。依赖 NSSM 默认 `AppExit Default Restart` 与 `Start=0x2`（自动启动）；registry 已确认 `Application`/`AppParameters`/`AppEnvironmentExtra`/`Start` 配置正确。

---

## 9. 架构 V2 上线：数据笺 + 诗配画（2026-11-29）

### 9.1 后端拓扑变化

图片渲染下线后，后端不再需要 260 MB 常驻，但仍要托管在**能长期开机**的地方。原先 NSSM 的
`ScholarmindBackend`（8020）跑的是旧代码，且 `sc.exe stop/start` 需要管理员令牌（本机 UAC 一直被拒），
因此没有强行改它，而是新增一个由 WSL systemd 托管的 V2 实例：

| 组件 | 位置 | 说明 |
| --- | --- | --- |
| `scholarmind-backend-v2.service` | WSL systemd，端口 **8023** | `uvicorn src.backend.app:create_app --factory --host 127.0.0.1 --port 8023`，`WorkingDirectory=/mnt/c/smapp`，`Restart=always`，日志 `/var/log/scholarmind/backend-v2.log` |
| `scholarmind-serveo.service` | WSL systemd | `ssh.exe -i C:/vtmp/id_sm2 -R scholarmind:80:127.0.0.1:8023 serveo.net` → 固定子域 `https://scholarmind.serveousercontent.com` |
| `scholarmind-watchdog.service` | WSL systemd | `local_watchdog.py --fast 10 --interval 120`，健康检查打到 **8023**，死隧道写 trigger 文件 |
| `ScholarmindBackend`（NSSM） | Windows 服务，8020 | 旧代码实例，仅作兜底；不做转发，不参与线上 |

`scholarmind-restart-tunnel.sh`（WSL timer 每 20 s 轮询）现在消费两种触发文件：

- `C:/smapp/tmp/restart-tunnel.trigger` → `systemctl restart scholarmind-serveo.service`
- `C:/smapp/tmp/restart-backend.trigger` → `systemctl restart scholarmind-backend-v2.service`

watchdog 在后端连续两次健康检查失败时**先写 backend trigger**（免提权），再尝试 `sc.exe`（失败也不影响自愈）。

### 9.2 部署与验证记录

1. `npm run build:frontend` → `vc build --prod` → `vc deploy --prebuilt --prod --yes`，别名 `https://www.quannengyanjiu.cn`。
2. `POST /api/v1/auth/login` 200；`GET /api/v1/research/capabilities` 返回 `("data_notes","ready")`，
   `POST /api/v1/research/charts` 返回 **404**（旧端点已下线）。
3. 真实数据笺：上传含数值表的 Markdown（5 行 × 3 列）→ `POST /api/v1/research/data-notes` 返回
   `columns=["年份","样本量","准确率"]`、`row_count=5`、`value_ranges={"样本量":{"min":120,"max":400},"准确率":{"min":0.81,"max":0.934}}`、`data_digest=sha256:5b1deb31…`。
4. 浏览器（Playwright，生产站点，1512×950）：`.poem-card` 存在且随阶段切换
   （项目阶段「问渠那得清如许／为有源头活水来」朱熹 → 打开项目后「不畏浮云遮望眼／只缘身在最高层」王安石）；
   「图表类型」选择器 0 个、`<img>` 图表 0 个、控制台错误 0 条；`.note-panel` 存在。
5. 版式实测：诗笺 1118×202，诗行竖排（`writing-mode: vertical-rl` 只在行上，容器保持横排，
   否则 flex 主轴会跟着转成竖向、两行堆成 490 px 把首屏挤掉一半），水墨小景 112×96，朱砂印 35×45。
6. 自愈：`systemctl kill -s SIGKILL scholarmind-backend-v2` → systemd 自动重启 → 约 20 s 后
   `/api/v1/health` 200、公网 `platform-status` 恢复 `{"status":"ok"}`，serveo 固定子域不变、无需重新部署。

### 9.3 仍未解决的边界

- **本机关机/断网即不可用**：serveo 固定子域消除了换域名重部署，但没有消除“托管在本机”这件事。
  要 7×24 仍需把后端迁到云主机；Render 免费档 512 MB 现在够用（常驻 134 MB），但磁盘临时、
  15 分钟休眠，需要配合 `hf_persist.py` 快照与冷启动接受度。
- **NSSM 8020 实例无法停用**：UAC 被拒，保留为兜底；它占用 8020 端口与同一 SQLite 文件（只读场景无冲突）。
- 免费 serveo 对 `Accept: text/html` 的请求会返回警告页；JSON/`text/event-stream` 不受影响，前端 `fetch` 无感。

## 10. 2026-11-30 八阶流程复验暴露的缺陷与修复

八阶全流程（项目 → 上传 → 确认范围 → 全文诊断 → 问题与依据 → 选择目标 → 采纳修改 → 导出）
用真实 2.83 MB 论文在浏览器里跑通后，暴露出四处**真实产品缺陷**（不是测试脚本问题），本轮全部修掉。

### 10.1 Word 表格不被识别 → 数据笺恒 422

`document_parser._handle_docx_table()` 把 Word 表格写成 `\t` 分隔的文本块，而 `table_source` 只认
Markdown 管道表与 CSV 块，于是数据笺对 docx 论文永远回 `NOTE_NO_TABLE`（界面显示「此卷无表」）。

- `table_source` 新增 `_raw_tsv_candidate`：首行含 `\t`、无 `|`、连续行字段数一致即作为表格候选（**不套数值启发**，
  Word 单元格常见 `7 (3.5%)` 这类文本）。
- 新增 `summarize_tables()` / `load_document_tables()`，并开放 `GET /api/v1/research/documents/{version_id}/tables`。
- 效果：同一篇论文候选表 **0 → 5 张**。

### 10.2 分类表被拒 → 数据笺只能吃纯数值表

真实论文的表是「分类首列 + 若干数值列 + 文本列」。新增 `load_labeled_table()`：x 列默认首列，
**整列全数值的 y 列自动纳入、整列非数值的自动跳过并写进 `cleaning.skipped_columns`**；
若用户显式点名某列而该列含非数值，仍返回 422（绝不把 `65 (40.1%)` 当 65）。
响应新增 `row_layout`（`columns` / `series`）、`x_numeric`、`x_name`、`x_labels`；前端墨线图按分类轴等距排布、保留原文标签。

### 10.3 重开项目后诊断项「消失」

任务与 finding 一直在库里，但前端只记住 `reviewTaskId`，换浏览器/清缓存就退回「尚未读取到诊断项」，
按钮还写着「诊断任务尚未结束」——用户看到的是「我的诊断结果没了」。

- 后端新增 `GET /api/v1/research/projects/{project_id}/tasks?kind=&limit=`（按 `owner_id` 过滤，`created_at desc`）。
- 前端 `selectProject()` 调 `restoreSceneState()`：取该项目最近一次 `review` 任务，终态就 `loadFindings()`，否则挂流；
  再取最近一次 `revision` 任务恢复提案。实测打开旧项目 132 条 finding 全部回来。

### 10.4 诗笺阶段错位一格 + 勾选按钮点不动

- `currentStep()` 原逻辑「有 finding 就跳第 5 步」，导致 4「问题与依据」永远不是当前步、诗笺整体滞后一格。
  改为：有 finding 且未勾选 → 4；勾选后才进 5。
- `shared.button()` 曾把 `aria-label` 设成 `title`（`创建 revision 任务（finding_ids = 已选项）`），
  既违反 WCAG 2.5.3 Label-in-Name，也让自动化按可访问名找不到「为所选 N 项生成修改建议」。已删除该覆盖。
- 勾选一项原先会重建全部 132 张卡片（丢焦点、丢滚动、与点击竞争）。改为只替换顶栏 + 该卡片的高亮，
  新增 `.rw-finding.is-selected` 朱砂边。

### 10.5 导出「附带变更记录」在无已采纳提案时必然 422

后端契约是有意的（`EXPORT_SECTION_UNAVAILABLE`，绝不静默忽略假开关），问题在前端可达性：
现在 `handleExport()` 命中该 422 时自动以 `include_change_log: false` 重试、取消勾选，并提示
「该版本没有已采纳的修改提案，已按“不含变更记录”导出。」

### 10.6 复验结果（本机预览，与生产同构）

`tools/local_preview.py` 起静态产物 + `/api` 反代（没有可用公网隧道时也能跑真实浏览器验收）：

| 阶段 | 证据 |
| --- | --- |
| 打开旧项目 | 132 条 `.rw-finding` 恢复，顶栏「已选 0 / 132 项」 |
| 选择目标 | 勾 3 项 → 「已选 3 / 132 项」，诗笺切到「如切如磋／如琢如磨」 |
| 采纳修改 | 生成提案，`.rw-hunk-pick-item` 3 条，按钮可用 |
| 数据笺 | 识别 5 张表；`知识类别` 分类轴出 2 行、2 条墨线，摘要 `sha256:802bbe8c9a7…`，跳过文本列如实标注 |
| 导出 | 108.5 KB `text/markdown`，`校验 通过`，下载地址 `/api/v1/research/artifacts/art_bf7cd9…/download` |
| 控制台 | 0 条错误 |

生产站点同一脚本（`FLOW_BASE=https://www.quannengyanjiu.cn`）复跑通过，`platform-status` 全 ok。

### 10.7 serveo 固定子域被「僵尸会话」占用的处置

多次强杀隧道后，serveo 侧旧会话仍占着 `scholarmind` 子域，重连一律
`Error: remote port forwarding failed for listen port 80`（systemd 3 秒一次重试，公网 502）。
处置：先用 `scholarmind2` 顶上恢复可用，待旧会话过期（约 15 分钟）后切回 `scholarmind`，
再 `point_backend.py --prebuilt` + `vc deploy --prebuilt --prod --yes`（约 14 秒）。
结论：**换固定子域名必须重新部署**，所以固定子域的稳定性值得守住；命名隧道（Cloudflare）在本机被代理阻断，暂不可用。

## 11. 2026-12-02 免费云托管（Render）尝试与结论

用户要求「自行把后端拉起来，把配置文件里的 key 填进去」。本轮按 Render 免费档执行，
最终**被 Render 的实名信用卡校验拦住**，服务未创建；生产仍跑在本机常驻方案上（§9）。

### 11.1 实际执行到哪一步

| 步骤 | 结果 |
| --- | --- |
| HF Space（docker） | 403/402：`hosting Gradio and Docker Spaces on free cpu-basic requires a PRO subscription` |
| Render Blueprint（`render.yaml`） | 弹「Add Card / 需信用卡验证（$1 临时授权）」，无法继续 |
| Render New Web Service（绕过 Blueprint） | 表单全部填好、选中 `$0/month Free`，点 Deploy 仍弹同一张 Add Card 模态 |
| 环境变量批量导入 | 成功：`Add from .env` 文本框一次性导入 16 条（见下表） |
| Koyeb / Zeabur / Fly / Railway | Koyeb 需重新登录；Zeabur 公告 2026-12-31 停止运营；Fly 需绑卡；Railway 试用已过期 |
| 生产健康 | `platform-status` ok，`backend_origin=https://da6bcd3965b7be.app.lhr.life`，WSL 四单元 active |

### 11.2 已填入 Render 的环境变量（值未落盘）

`ENVIRONMENT=production`、`DEBUG=false`、`DATABASE_URL=sqlite+aiosqlite:////data/scholarmind.db`、
`DATA_DIR=/data`、`UPLOAD_DIR=/data/uploads`、`CHARTS_DIR=/data/charts`、
`CONVERSATIONS_DIR=/data/conversations`、`SKILLS_DIR=/data/skills`、
`DISABLE_VECTOR_PREWARM=true`、`RESEARCH_ENABLED=true`、
`CORS_ORIGINS=["https://www.quannengyanjiu.cn","https://quannengyanjiu.cn"]`、
`HF_DATA_REPO=123chenjunliang/scholarmind-data`、`DEEPSEEK_API_KEY`（取自 `src/backend/.env`）、
`HF_TOKEN`（取自 `C:/smapp/.hf_token`）、`JWT_SECRET_KEY`（本地生成 48 字符）。
服务名 `scholarmind-api`、分支 `main`、Docker、Free 计划、区域 Oregon。

**密钥处理**：上述值只存在于浏览器表单与进程内存，临时文件 `tmp/render_env.txt`、`tmp/jwt.txt`
及生成的内联脚本用完即删（`git status` 已确认无残留）；未写入任何仓库文件。

### 11.3 模型 key 自检

用 `src/backend/.env` 的 `DEEPSEEK_API_KEY` 直连 `DEEPSEEK_BASE_URL` 的 `/chat/completions`：
`key_status=OK model=deepseek-v4-flash`（key 有效，额度可调用）。因此只要托管平台能创建服务，
把同一条 key 填进环境变量即可运行。

### 11.4 要继续走免费云托管，需要的最小人工动作

1. 在 Render 完成一次信用卡实名验证（$1 临时授权，不扣费）——之后再点 Deploy 即可，
   环境变量表已在 §11.2，可一键 `Add from .env` 粘贴。
2. 或提供任意一家已绑卡的平台账号（Fly/Koyeb/Railway 任一），我将用同一份 `Dockerfile` +
   §11.2 变量直接部署。
3. 若都不做：本机常驻方案（§9）继续可用，但受「机器开机 + 家宽上行」约束，
   上传吞吐仍是 4–50 KB/s（见 `PRODUCTION_FLOW_AUDIT_2026-11-30.md` §9）。

### 11.5 结论

免费档里 **Render 是唯一与我们 `render.yaml` 完全对齐的平台，但它的免费 Web Service 仍要求
绑定信用卡做身份验证**；HF Docker Space 要 PRO；Zeabur 即将停服；Railway 试用过期。
所以「零成本零绑卡」的托管路径目前不存在，要么绑卡（$0 用量）、要么付一台轻量云/香港 VPS，
要么继续本机常驻。

## 12. （补记，2026-12-04）

编号缺口说明：§11 记录的是 Railway + Vercel 代理的旧拓扑，§13 记录的是 2026-12-03 切换后的
Vercel Python 函数 + Neon。两次切换之间没有独立的 §12 正文，本节仅作占位，避免读者以为文档缺页。

## 13. 2026-12-03 方案 B：改用 Vercel Python 函数 + Neon Postgres（已上线）

目标：不再依赖本机常驻进程与 ngrok 隧道，前端、后端、数据库全部托管。

### 13.1 拓扑

| 层 | 位置 | 说明 |
| --- | --- | --- |
| 前端 | Vercel 静态产物 | `npm run build:frontend`，`/assets/index-*.js` |
| 后端 | Vercel Python 函数 `api/py.py` | ASGI 入口，把 `/api/py?__p=v1/x` 还原成 `/api/v1/x`，`maxDuration=300`、`memory=1024` |
| 数据库 | Neon Postgres 18（AWS us-east-2） | `DATABASE_URL` 用直连主机 + `?ssl=require`；迁移由 `alembic upgrade head` 在部署时执行 |
| 路由 | `vercel.json` rewrites | `/api/:path`（除 `platform-status|py|proxy|send-email|send-team-invite`）→ `/api/py?__p=:path` |

### 13.2 无服务器适配（代码）

- `SERVERLESS_MODE=true`：不启动 dispatcher、不把任务入队、冷启动不跑迁移（`config.py`、`app.py`、`core/events.py`、`routers/research.py`）。
- `POST /api/v1/research/tasks/{id}/run`：客户端触发的同步执行；租约在无服务器模式下取 **240 s**（短于平台 300 s 上限），被平台掐断后下一次调用可接管并从检查点续跑。
- 前端 `kickTask()`：任务 `queued` 时 15 s 一次、`running` 时 60 s 一次触发 `/run`；`event-batch` 短轮询读进度（不再走 SSE 长连接）。
- 只读文件系统：`core/logging_config.py` 的文件日志、`core/events.py` 的 `logs/` 创建、`config.ensure_dirs()` 全部改为失败降级；可写路径统一指向 `/tmp/sm*`。
- 构建期：`requirements.txt` 精简为 58 行（`includeFiles` 仅 `src/backend/**/*.py`），`pyproject.toml`/`uv.lock` 进 `.vercelignore`，否则 Vercel 会按空依赖安装；函数体积 `api/py.func` ≈ 196 KB。

### 13.3 生产验证（2026-12-03）

| 项 | 结果 |
| --- | --- |
| `GET /api/v1/health` | 200，`version 3.0.0`、`llm_reachable true` |
| `GET /api/platform-status` | 200 `{"status":"ok","backend":"ok","database":true,"backend_origin":""}` |
| 登录 | `POST /api/v1/auth/login` 200（1.0 s），JWT `sub=2` |
| 上传 2.9 MB docx | 201，解析 `complete`、25592 码点 |
| 诊断 | `POST /tasks` 202 → `POST /tasks/{id}/run` 执行；首轮跑到平台上限被掐断，重启后续跑至 **141/141 块**、**133 条诊断项** |
| 预算 | 该论文实际用 130,838 tokens，超过默认 100,000 → 任务判 `partial`；已在 Vercel 把 `RESEARCH_MAX_TOKENS_PER_TASK` 提到 200000、`RESEARCH_TASK_TIMEOUT_SECONDS` 提到 2400 |
| 数据笺 | `POST /data-notes` 200；UI 识别 5 张表，选分类轴表得到 2 行 + 2 条墨线 + 摘要/值域/清洗策略 |
| 导出 | `POST /exports` 200，`validation.format=md`、`report_finding_count=133`；`GET /artifacts/{id}/download` 连续 3 次 200、108,571 B |
| 浏览器八阶 | 登录 → 项目列表 → 打开项目（132/133 条诊断项恢复）→ 数据笺渲染全部通过，控制台 0 错误 |

### 13.4 本轮修掉的真实缺陷

1. `VITE_API_BASE` 仍指向 `https://api.quannengyanjiu.cn`（已废弃域名）→ 打包后所有 `api.*` 请求打到不存在的域，表现为「登录失败：网络连接失败」，而裸 `fetch` 正常。已删除该环境变量并改为同源。
2. `api/platform-status.js` 仍把 `backend_origin` 报成 ngrok 域名 → 前端上传会先直连死隧道。已改为同源（空字符串），并用请求头还原 `readyz` 的绝对地址。
3. 失败重投时租约 1200 s 远长于平台 300 s 上限 → 被掐断后 20 分钟内无执行器能接管。已按无服务器模式降到 240 s。
4. `.claude/skills/*` 在仓库里是 reparse 文件，Vercel 解包时 `ENOENT readlink` 直接让部署失败；已从仓库移除（Agent 工具目录不属于运行时代码）。

### 13.5 仍未解决

- 上传与中间产物在 `/tmp`：不同实例不共享，跨实例续跑时 `_chunks` 会话可能找不到；导出产物已落库（下载三次均 200），但分片会话仍是单实例假设。
- 单次调用 300 s 上限：大论文需要 2–3 次续跑，用户会看到约 5–8 分钟；期间任务显示 `running`。
- 免费档冷启动 2–5 s；Neon 空闲后首个连接约 1 s。
- 数据库无自动备份；`send-code` 依赖 SMTP 仍建议配 Resend。

## 13.7 发布链收敛（2026-12-04）

本轮把「本地绿、线上挂」的三类成因收掉，改动与证据详见
`docs/reports/product-council-2026-12-04/M5-verify.md`：

1. **开放代理已删除**：`api/proxy.js` 会转发除 hop-by-hop 外的全部请求头（含 `Authorization`/
   `Cookie`），目标路径由未校验的 `__p` 拼接，默认兜底是已停用的 ngrok 域名。它公网可达且
   前端零调用。删除后 `/api/*` 只经 `vercel.json` 重写到 `/api/py?__p=:path`。
2. **健康巡检不再吞失败**：`production-health.yml` 三步原本全部 `continue-on-error: true`，
   其中一步检查的 Railway 域名早已下线。现改为真实断言：前端 200、`/api/v1/readyz` 的
   `status` 必须为 `ok`、`/api/platform-status` 为 ok。
3. **readyz 能区分「库能连」与「登录能用」**：新增 `schema`（`users`/`conversations`/
   `user_quotas` 必须存在）、`auth`（JWT 密钥非占位符、≥32 字符）、`config`（托管环境必须
   `ENVIRONMENT=production`，否则生产校验被静默跳过）三项。
4. **旧隧道工具默认拒绝执行**：`scripts/point_backend.py` 会把 `/api/*` 重写回隧道，现已默认
   `SystemExit`，需 `--force-legacy-tunnel`；`local_watchdog.py` 与
   `configure-cloudflare-dns.py` 标注 deprecated。
5. **发布产物可复现**：`npm --prefix src/frontend ci` + `npm run build:frontend` 在本机可产出
   并通过 `scripts/build-frontend.js` 的三条断言（入口哈希、无原型标记、资源落盘）。
