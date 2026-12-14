# HonoBlog

一个基于 Bun、Hono、Vue 3、TypeScript 与 SQLite 的博客与站内 AI 阅读助手项目。

当前实现包含：文章草稿/发布/版本与 Markdown 渲染、标签与分类、归档与分页、RSS/站点地图/robots、独立页面与友链/项目、GitHub OAuth 登录（首个注册账号为唯一管理员，与邮箱无关）、评论与审核/点赞、阅读与访问统计、站点常规配置、AI 模型配置（加密保存 API Key，后端代理获取模型列表），以及站内文章问答助手。

站内助手只依据本轮工具读取的公开文章作答，提供五个只读工具：`list_posts`、`list_tags`、`search_posts_by_tag`、`search_posts`、`read_post`。回答中的事实必须关联原文短句，来源编号与站内链接由服务端校验后生成。公开页面左下角提供对话入口（404 页面同样可用），后台不挂载对话组件。

## 环境与安装

- Bun：`1.4.5`（当前验证版本）
- Node.js：`24.15.0`（Vite 与开发脚本）
- SQLite：随 Bun 内置的 `bun:sqlite`，当前迁移版本 `9`
- 后端依赖：Hono、`bun:sqlite`、Pi Agent Core / Pi AI、Markdown 渲染栈
- 前端依赖：Vue 3、Vue Router、Vite、Vitest

仓库包含 `backend/bun.lock` 与 `frontend/bun.lock`，建议使用锁文件安装：

```bash
cd backend
bun install --frozen-lockfile

cd ../frontend
bun install --frozen-lockfile
```

## 环境变量

后端读取进程环境变量，也可放在不提交到版本库的 `backend/.env`。示例见 `backend/.env.example`。

| 变量 | 默认值 / 要求 | 用途 |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | 后端监听地址 |
| `PORT` | `3000` | 后端监听端口 |
| `DATABASE_PATH` | `./data/honoblog.sqlite`（相对 `backend/` 工作目录） | SQLite 持久化文件。实际路径为 `backend/data/honoblog.sqlite`，WAL 模式的 `-wal`、`-shm` 文件必须与主库位于同一卷 |
| `FRONTEND_DIST` | `../frontend/dist/client` | 前端生产静态产物目录 |
| `FRONTEND_SSR_MODULE` | `../frontend/dist/server/entry-server.js` | 前端 SSR 入口模块 |
| `SESSION_SECRET` | 至少 32 字节的独立随机值 | 会话令牌摘要密钥；丢失后已有会话失效，需要重新登录 |
| `ADMIN_PASSWORD_MD5` | 32 位小写十六进制 MD5 | 仅首次初始化使用：部署者设置一次性初始化口令原文按 UTF-8 计算 MD5 后写入；首次管理员注册成功后应从环境移除并重启服务 |
| `MODEL_CONFIG_ENCRYPTION_KEY` | 独立的 32 字节密钥：64 位十六进制或 Base64 | 加密/解密 SQLite 中的模型 API Key 与 GitHub OAuth Client Secret（AES-256-GCM）；备份恢复后必须使用同一密钥才能继续解密已保存的凭据 |

GitHub OAuth 的 `Client ID`、`Client Secret` 与回调地址不再要求在部署环境变量中填写，也不在部署脚本中强制校验。它们保存在 SQLite 的 `oauth_config` 表中（Client Secret 加密保存），可在首次打开 `/admin/login` 的初始化表单中填写，管理员登录后也可在“站点设置 → 服务与评论”中修改。数据库配置优先于旧版环境变量；如果旧部署曾设置 `GITHUB_CLIENT_ID`、`GITHUB_CLIENT_SECRET`、`GITHUB_CALLBACK_URL`，仍会作为兼容回退读取，但新部署无需设置。已有管理员且数据库尚无 OAuth 配置的旧部署，请先保留旧环境变量登录一次，在后台保存一次 GitHub 登录配置后再移除环境变量。

评论登录策略：当 GitHub OAuth 尚未配置时，即使站点设置中的“仅允许登录用户评论”保持开启，评论区也不会强制登录，游客可以直接评论（仍需遵守“评论审核”和文章/友链的评论开关）；配置 GitHub 登录后，“仅允许登录用户评论”恢复生效。

前端开发与联调可选变量：

- `BACKEND_ORIGIN`：Vite 开发代理与开发 SSR 访问的后端地址，默认 `http://127.0.0.1:3000`。
- `BACKEND_PORT`：`frontend/scripts/dev.mjs` 启动的内置后端端口，默认 `3000`。
- `HOST`、`PORT`：`frontend/scripts/dev.mjs` 传给 Vite 的监听地址与端口，默认 `127.0.0.1`、`5173`。
- `BUN_BIN`：开发脚本查找 Bun 可执行文件时的可选覆盖。
- `SITE_DEMO=1`：让内置后端改用站点演示脚本；仅用于本地演示。

不得把真实 `.env`、模型 API Key、OAuth Secret 或加密主密钥提交到仓库或写入构建产物。

## 初始化与日常启动

### 首次初始化

1. 准备后端环境变量，至少设置一次性的 `ADMIN_PASSWORD_MD5`（初始化口令原文只交给部署者），保留好随机生成的 `SESSION_SECRET` 与 `MODEL_CONFIG_ENCRYPTION_KEY`。不需要提前配置 `GITHUB_CLIENT_*` 环境变量。
2. 按下方“开发启动”或“生产启动”启动服务。此时站点公开页面、搜索与文章正常可用；未配置 GitHub 登录时评论区允许游客直接评论。
3. 打开 `/admin/login`。在尚未配置 GitHub 登录且尚未创建管理员时，页面会显示 GitHub `Client ID`、`Client Secret`、回调地址（默认 `当前站点域名/api/auth/github/callback`）和首次初始化口令。提交后配置写入 SQLite `oauth_config`（Client Secret 用 `MODEL_CONFIG_ENCRYPTION_KEY` 加密），随后跳转 GitHub 授权；首个成功登录的 GitHub 账号成为唯一管理员，不依据邮箱判断。若已有旧部署环境变量或已配置过 OAuth，页面则直接显示初始化口令与 GitHub 登录按钮。
4. 管理员创建成功后，从环境变量（及 `.env`）移除 `ADMIN_PASSWORD_MD5` 并重启服务。之后其他 GitHub 账号从评论区或登录页授权时成为普通用户；系统始终只保留首个管理员。之后可在后台“站点设置 → 服务与评论”中修改 GitHub 登录配置，Client Secret 留空表示沿用已保存密钥。
5. 管理员登录后台，在 `/admin/settings#settings-ai` 填写模型协议、接口地址、API Key、模型与上下文长度并保存。API Key 加密保存在 SQLite 的模型配置中，前端只能看到“已保存密钥”，模型列表由后端代理接口 `/api/admin/model-config/models` 获取。

### 开发启动

推荐只运行一条命令，由 `frontend/scripts/dev.mjs` 同时启动后端与 Vite：

```bash
cd frontend
bun run dev
```

- 后端默认监听 `http://127.0.0.1:3000`。
- Vite 默认监听 `http://127.0.0.1:5173`，打开该地址。
- 开发代理保留原始 Host 与 `Origin`，写请求的 CSRF 来源校验可正常工作；`/admin` 由同一后台 SPA 提供。

仅需后端接口时可运行：

```bash
cd backend
bun run dev
```

需要完全隔离地验证时，可显式禁止 Bun 读取 `.env`，并把数据库指向临时文件：

```bash
cd backend
DATABASE_PATH=/tmp/honoblog-isolated.sqlite bun --no-env-file run start
```

Windows PowerShell 下把 `/tmp/...` 换成临时目录路径。测试脚本默认使用 `backend/data/.test-*` 下的独立临时库，不会写入开发库。

### 生产构建与启动顺序

必须先构建前端，再构建后端，最后用后端进程同时提供 SSR 页面、静态资源与 `/api/*`：

```bash
cd frontend
bun install --frozen-lockfile
bun run build

cd ../backend
bun install --frozen-lockfile
bun run build
bun run start:prod
```

构建产物与运行依赖：

- `frontend/dist/client/`：浏览器资源、`admin.html` 与 `assets/`（包含 Vite manifest）；`FRONTEND_DIST` 指向该目录。
- `frontend/dist/server/entry-server.js`：公开页面 SSR 模块；`FRONTEND_SSR_MODULE` 指向该文件。
- `backend/dist/index.js`：后端生产包，入口为 `bun dist/index.js`（`bun run start:prod`）。

启动后验证：

- `GET /api/health` 返回 `status: "ok"`、`database: "ok"`、`migrationVersion: 9`。
- 请求一篇已发布文章，例如 `GET /posts/<slug>`，返回的首份 HTML 包含文章标题与正文。
- 后台 `/admin` 未登录时跳转登录页，普通用户访问后台被拒绝，管理员可正常进入。

## 检查、测试与手动联调

在 `backend/` 执行（不希望读取本地 `.env` 时加 `--no-env-file`）：

```bash
bun --no-env-file run typecheck
bun --no-env-file test
bun --no-env-file run build
bun --no-env-file run db:migrate
bun --no-env-file run db:check
bun --no-env-file run demo:tools
```

在 `frontend/` 执行：

```bash
bun run typecheck
bun run test
bun run build
```

- 前端测试使用 Vitest（`bun run test`），不要直接用 `bun test` 代替。
- 真实模型手动脚本需要部署者在本地进程环境安全注入新授权的 `DEEPSEEK_API_KEY`，不会从仓库或构建产物读取密钥：

```bash
cd backend
DEEPSEEK_API_KEY=... bun --no-env-file tests/chat-live.ts
DEEPSEEK_API_KEY=... bun --no-env-file tests/chat-live.ts --insufficient
```

第一个场景验证“标签内查词 → 读取末段 → 带出处作答”；第二个验证缺证时返回 `insufficient`、空来源且不编造参数。脚本默认使用 `deepseek-flash`、`openai-responses` 协议与 `https://api.deepseek.com/responses`，可加 `--chat-completions` 改用 Chat Completions 端点。没有凭据时脚本会直接提示缺少 `DEEPSEEK_API_KEY` 并退出，不发送供应商请求。

## 数据库、迁移、备份与恢复

### 迁移

- 服务启动时会自动执行未应用的迁移；迁移定义位于 `backend/src/database/migrations.ts`，当前为版本 9（版本 9 新增 `oauth_config` 表保存 GitHub OAuth 配置）。
- 手动执行 `bun run db:migrate` 应用迁移；`bun run db:check` 输出迁移版本、外键与完整性检查。
- 注意：`db:check` 命令也会先执行迁移，因此不要拿唯一的旧备份文件直接运行 `db:check`；应先复制到新路径再检查或启动。

### 备份

数据库使用 WAL 模式，运行中不要只复制主数据库文件。使用 SQLite 一致性备份：

```bash
# 在 backend/ 下，将当前数据库备份到独立文件路径
BACKUP_PATH=/path/to/backup.sqlite bun --no-env-file -e 'import { Database } from "bun:sqlite"; const source = new Database(process.env.DATABASE_PATH ?? "./data/honoblog.sqlite"); const target = process.env.BACKUP_PATH; if (!target) throw new Error("BACKUP_PATH required"); source.query("VACUUM INTO ?").run(target); source.close();'
```

或停止服务并确认进程完全退出后再复制主库及其 WAL 文件。备份文件应放在独立位置，并保护其中的用户数据、评论、会话摘要与加密模型配置。

### 恢复

1. 停止服务，保留原数据库与 `-wal`、`-shm` 文件作为回滚副本，不要原地覆盖唯一备份。
2. 把备份复制到新的目标文件路径。
3. 对新路径执行检查（会核对迁移、外键与完整性），确认 `check.ok` 为真。
4. 使用恢复后的 `DATABASE_PATH` 启动，并保持 `MODEL_CONFIG_ENCRYPTION_KEY` 与备份时一致；否则已保存的模型 API Key 无法解密，需要在后台重新填写。
5. 以 `bun --no-env-file` 等隔离方式验证 `/api/health`、管理员/普通用户角色、文章数量与正文检索、标签与版本、评论作者昵称/头像、模型配置可读取（`hasApiKey: true` 即可，不回显密钥）。
6. 验证通过后再切换服务；失败时切回原库。生产部署、真实数据变更与生产恢复须另行获得操作授权。

## 主要目录与接口

- `backend/src/database/`：SQLite 连接、迁移与各仓储。默认数据库路径 `backend/data/honoblog.sqlite`。
- `backend/src/services/`：文章查询与写入、站点内容与配置、GitHub 会话认证、模型配置加密、评论、概览统计、问答核验等。
- `backend/src/services/agents/`：五个文章工具、提示词预算、Pi Agent 调用、回答核验与取消/超时/限流。
- `backend/src/routes/`：`/api/public/*`、`/api/auth/*`、`/api/admin/*`、`/api/comments`、`/api/chat`。
- `frontend/src/views/site/`、`frontend/src/views/admin/`：公开博客页面与后台页面。
- `frontend/src/components/site/BlogChat.vue`、`ChatReply.vue`：公开布局（含 404）左下的对话组件。

## GitHub Actions CI 与服务器一键部署

仓库内置两条自动化链路：

- `.github/workflows/ci.yml` 在推送到 `main`、`v*` 标签、Pull Request 和手动触发时运行：后端类型检查/测试/构建、空库迁移冒烟检查、前端类型检查/测试/构建。
- 校验通过后，`publish-server-bundle` 任务会把生产构建产物与生产依赖打包为 `honoblog-server.tar.gz` 和 `.sha256` 校验文件，发布到 GitHub Releases：`main` 更新滚动预发布标签 `server-latest`，`v*` 标签发布同名 Release，其他分支手动触发使用 `server-<分支名>`。原生部署无需 Docker，直接下载这个服务器包。
- 校验通过后，`publish-image` 任务（仅 `main`、`v*` 标签或非 PR 手动触发）使用仓库自带的 `GITHUB_TOKEN` 构建并推送 GHCR 镜像，无需额外配置部署密钥。镜像名为 `ghcr.io/radiant303/honoblog`，`latest` 跟随 `main`，并发布分支名、标签名、`sha-<短哈希>` 与 `sha-<完整哈希>` 不可变标签。它是可选部署方式。

### 方式一：原生 systemd + Bun 一键部署（无需 Docker）

适用于带 systemd 的 Linux 服务器（Ubuntu/Debian/CentOS 等）。服务器不需要安装 Node、Git 或 Docker：部署脚本会在缺少 Bun 时自动下载 Bun `1.4.5` 到 `/usr/local/bin/bun`，然后下载 CI 发布的服务器包、校验 SHA-256、解压、写入 systemd 服务、切换版本并做健康检查。若 Bun 已存在但不在 `/usr/local/bin/bun`，脚本会复制到该位置。

前置条件：root 或 sudo 权限、`systemctl`、`curl`、`tar`、`sha256sum`；若需要自动安装 Bun，还需要 `unzip` 或 `python3`。域名反向代理指向 `127.0.0.1:3000`（可在配置文件中改 `HOST`/`PORT`）。

首次部署执行一条命令：

```bash
curl -fsSL https://raw.githubusercontent.com/Radiant303/HonoBlog/main/deploy/native-deploy.sh | sudo bash
```

首次运行会：

1. 在 `/etc/honoblog/honoblog.env` 生成权限为 `600` 的配置文件，自动写入随机的 `SESSION_SECRET` 与 `MODEL_CONFIG_ENCRYPTION_KEY`，并把数据库路径设为 `/var/lib/honoblog/honoblog.sqlite`。
2. 不再要求填写或校验 `GITHUB_CLIENT_ID`、`GITHUB_CLIENT_SECRET`、`GITHUB_CALLBACK_URL`；脚本会继续下载并启动服务。若 `ADMIN_PASSWORD_MD5` 为空会给出提示。

首次部署前建议编辑 `/etc/honoblog/honoblog.env`：

- `ADMIN_PASSWORD_MD5`：仅首次初始化管理员使用，按 `printf '%s' '你的初始化口令' | md5sum | awk '{print $1}'` 生成；管理员创建成功后清空。
- 可选：`HOST`（默认 `127.0.0.1`）、`PORT`（默认 `3000`）。

如果部署时尚未设置 `ADMIN_PASSWORD_MD5`，修改配置文件后重新执行同一条部署命令即可生效。GitHub OAuth 配置无需写入该文件：部署后打开 `/admin/login`，在首次初始化表单中填写 Client ID、Client Secret、回调地址与初始化口令，配置会加密保存到 SQLite；管理员登录后也可在“站点设置 → 服务与评论”里修改。

部署结果：

- 程序版本目录：`/opt/honoblog/releases/<标签>-<时间>-<pid>`，通过 `/opt/honoblog/current` 符号链接原子切换。
- systemd 服务：`honoblog.service`，开机自启，异常退出自动重启。
- SQLite 数据目录：`/var/lib/honoblog`，数据库文件 `honoblog.sqlite`，升级不会覆盖。
- 健康检查：等待 `http://127.0.0.1:<PORT>/api/health` 成功后才报告完成；若失败会打印 `journalctl` 最近日志，并在存在旧版本时自动把 `current` 切回上一个版本并重启。
- 管理员首次在 `/admin/login` 注册成功后，清空配置中的 `ADMIN_PASSWORD_MD5` 并重新执行部署命令；之后只保留这唯一管理员。

日常更新与回滚：

- 推送代码到 `main` → GitHub Actions 校验并更新 `server-latest` 服务器包 → 在服务器重新执行同一条 `native-deploy.sh` 命令。默认保留最近三个版本目录。
- 稳定版本：推送 `v1.0.0` 这类 `v*` 标签后，使用该标签对应的 Release 包：

```bash
curl -fsSL https://raw.githubusercontent.com/Radiant303/HonoBlog/main/deploy/native-deploy.sh | sudo env HONOBLOG_RELEASE_TAG=v1.0.0 bash
```

- 手动切回服务器上保留的旧版本目录：

```bash
ls -1dt /opt/honoblog/releases/*
sudo ln -sfn /opt/honoblog/releases/<版本目录> /opt/honoblog/current.next
sudo mv -Tf /opt/honoblog/current.next /opt/honoblog/current
sudo systemctl restart honoblog
```

- 可覆盖的环境变量：`HONOBLOG_RELEASE_TAG`（默认 `server-latest`）、`HONOBLOG_HOME`（默认 `/opt/honoblog`）、`HONOBLOG_DATA_DIR`（默认 `/var/lib/honoblog`）、`HONOBLOG_ENV_FILE`（默认 `/etc/honoblog/honoblog.env`）、`HONOBLOG_SERVICE`（默认 `honoblog`）、`HONOBLOG_USER`（默认 `honoblog`）、`BUN_VERSION`（默认 `1.4.5`）。
- 原生部署备份数据库（WAL 模式使用 `VACUUM INTO`）：

```bash
sudo -u honoblog /usr/local/bin/bun -e 'import { Database } from "bun:sqlite"; const db = new Database("/var/lib/honoblog/honoblog.sqlite"); db.query("VACUUM INTO ?").run("/var/lib/honoblog/honoblog-backup.sqlite"); db.close();'
```

备份完成后把备份文件复制到独立存储；恢复时停止服务、保留原数据库作为回滚副本、把备份放到新路径并保持 `MODEL_CONFIG_ENCRYPTION_KEY` 不变，再启动并验证 `/api/health`、管理员登录和文章检索。

### 方式二：Docker Compose 一键部署（可选）

Docker 镜像由根目录 `Dockerfile` 多阶段构建，运行时只包含后端生产包、前端 SSR/静态产物和生产依赖；SQLite 数据放在 `/data` 卷中，容器内 `HOST=0.0.0.0`、`PORT=3000`。`deploy/docker-compose.yml` 使用 `.env` 保存站点密钥，默认只把端口暴露在服务器本机 `127.0.0.1:3000`，供 Nginx/Caddy 等反向代理转发 HTTPS。

#### Docker 服务器前置条件

1. Linux 服务器已安装 Docker Engine 与 Docker Compose v2 插件（`docker compose version` 可用）。
2. 首次 CI 推送镜像后，在 GitHub 的 Packages 页面把 `honoblog` 包可见性设为 `Public`；如果希望保持私有，先在服务器执行一次交互登录（令牌需要 `read:packages` 权限）：

```bash
echo "$GHCR_TOKEN" | docker login ghcr.io -u Radiant303 --password-stdin
```

3. 域名反向代理指向 `127.0.0.1:3000`（或在部署目录 `.env` 中将 `HONOBLOG_BIND` 改为 `0.0.0.0` 并自行配置防火墙与 HTTPS）。

#### Docker 首次部署

在服务器执行一条命令：

```bash
curl -fsSL https://raw.githubusercontent.com/Radiant303/HonoBlog/main/deploy/deploy.sh | sudo bash
```

首次运行会：

1. 把 `docker-compose.yml` 和默认 `.env` 模板下载到 `/opt/honoblog/`。
2. 生成权限为 `600` 的 `.env`，并自动写入随机的 `SESSION_SECRET` 与 `MODEL_CONFIG_ENCRYPTION_KEY`。
3. 不再要求或校验 GitHub OAuth 环境变量；脚本会继续拉取镜像并启动服务。若 `ADMIN_PASSWORD_MD5` 为空会给出提示。

建议编辑 `/opt/honoblog/.env`：

- `ADMIN_PASSWORD_MD5`：仅首次初始化管理员使用，按 `printf '%s' '你的初始化口令' | md5sum | awk '{print $1}'` 生成；管理员创建成功后清空并重新执行部署命令。
- 如需修改站点端口或数据卷名，可调整 `HONOBLOG_PORT`（默认 `3000`）、`HONOBLOG_BIND`（默认 `127.0.0.1`）、`HONOBLOG_DATA_VOLUME`（默认 `honoblog-data`）。

脚本会等待容器通过 `/api/health` 健康检查后才报告部署完成。GitHub OAuth 配置在部署后首次打开 `/admin/login` 时按页面表单填写，随后加密保存到 SQLite；未配置时只要评论功能开启，游客无需登录即可评论。管理员登录后可在“站点设置 → 服务与评论”中更新配置。

#### Docker 日常更新、回滚与数据

- 日常发布：推送代码到 `main`（或推送 `v*` 标签）→ GitHub Actions 自动校验并构建镜像 → 登录服务器重新执行上面那条部署命令。默认 `HONOBLOG_IMAGE_TAG=latest` 会拉到最新 `main` 镜像；数据库保留在 Docker 命名卷 `honoblog-data` 的 `/data/honoblog.sqlite` 中，升级不会清空数据。
- 固定版本回滚：把 `/opt/honoblog/.env` 的 `HONOBLOG_IMAGE_TAG` 改为已发布的不可变标签（如 `v1.0.0` 或 `sha-abc1234`），再执行部署命令；或临时覆盖：

```bash
curl -fsSL https://raw.githubusercontent.com/Radiant303/HonoBlog/main/deploy/deploy.sh | sudo env HONOBLOG_IMAGE_TAG=sha-abc1234 bash
```

- 部署目录默认为 `/opt/honoblog`，可用 `HONOBLOG_HOME` 覆盖；镜像源与部署文件分支可用 `HONOBLOG_REPO`、`HONOBLOG_REF` 覆盖；`HONOBLOG_DATA_VOLUME` 可指定独立数据卷名。
- 不要执行 `docker compose down -v`，否则会连同 SQLite 数据卷删除。
- Docker 卷中的数据库备份（WAL 模式使用 `VACUUM INTO`）：

```bash
docker run --rm -v honoblog-data:/data -v "$PWD:/backup" oven/bun:1.4.5-slim bun -e 'import { Database } from "bun:sqlite"; const db = new Database("/data/honoblog.sqlite"); db.query("VACUUM INTO ?").run("/backup/honoblog-backup.sqlite"); db.close();'
```

恢复时先停止容器并把备份复制到新卷路径，保留原卷作为回滚副本，并保持 `MODEL_CONFIG_ENCRYPTION_KEY` 不变，然后重新启动并验证 `/api/health`、管理员登录与文章检索。

## 已知限制与验证边界

- 真实 GitHub OAuth 联调需要部署者准备真实 OAuth App 与回调地址；隔离验收使用本地测试替身验证了 OAuth 状态、首次管理员、普通用户权限、改名资料同步与备份恢复，但不能替代真实第三方账号登录。
- 真实模型效果依赖真实授权模型与网络。隔离验收使用可编排模型替身驱动真实 SQLite 工具与回答核验，覆盖成功、缺证、伪造引用、旧版本、取消、超时与断流；真实模型成功/缺证脚本已提供，但需要在安全注入 `DEEPSEEK_API_KEY` 的环境中另行执行。
- 当前是单节点 SQLite 部署；问答限流与进行中请求状态保存在进程内存中，重启或多实例之间不共享。Docker 一键部署默认只发布 `linux/amd64` 镜像，ARM 服务器需在 CI 工作流或本地构建时增加对应平台。
- 会话与模型配置恢复依赖相同的 `SESSION_SECRET` 与 `MODEL_CONFIG_ENCRYPTION_KEY`；GitHub OAuth Client Secret 同样使用 `MODEL_CONFIG_ENCRYPTION_KEY` 加密，恢复备份时应保持该密钥不变。丢失初始化口令对应 MD5 不会破坏已创建管理员，但无法再通过初始化流程创建新管理员；若恢复后 `oauth_config` 无法解密，需要在后台或重新初始化时保存新的 Client Secret。
- 浏览器复制依赖安全上下文与剪贴板权限，朗读依赖系统语音合成；权限不足或没有语音时会显示提示并保留手动复制路径。
- 文章正文自动读取与回答仅覆盖公开文章、标签与目录数据；草稿、软删除文章和非公开独立页面不会进入公开搜索、RSS、站点地图或 AI 工具。
