# HonoBlog

当前仅完成第一阶段：Bun + Hono、Vue + TypeScript 工程联通，SQLite 迁移与健康检查。暂不包含博客业务页面、登录、文章或 AI 功能。

## 环境与安装

- Bun：验证版本 `1.4.5`
- TypeScript：`5.9.3`
- 后端：Hono、`bun:sqlite`
- 前端：Vue、Vite、Vitest

分别在两个目录安装依赖：

```bash
cd backend
bun install

cd ../frontend
bun install
```

## 开发启动

先启动后端（默认 `127.0.0.1:3000`）：

```bash
cd backend
bun run dev
```

再启动前端（默认 `127.0.0.1:5173`）：

```bash
cd frontend
bun run dev
```

也可使用 `npm run dev`；主机和端口参数会转发给 Vite，例如：

```bash
npm run dev -- --host 127.0.0.1 --port 5173
```

打开 `http://127.0.0.1:5173/`。前端通过同源 `/api/health` 访问后端，Vite 默认代理到 `http://127.0.0.1:3000`；需要变更时，在 `frontend/.env` 设置 `BACKEND_ORIGIN`。

后端配置示例见 `backend/.env.example`。默认数据库为 `backend/data/honoblog.sqlite`，可用 `DATABASE_PATH` 指定其他持久化路径。无需模型或 GitHub 配置即可启动基础服务。

## 检查入口

在 `backend/` 执行：

```bash
bun run typecheck
bun test
bun run build
bun run db:migrate
bun run db:check
```

在 `frontend/` 执行：

```bash
bun run typecheck
bun test
bun run build
```

后端测试使用 `backend/data/.test-*` 下的独立临时库并在结束后清理，不读写默认开发库。迁移版本 1 为初始基线，重复执行不会重复应用。

## 生产构建与启动

先构建前端，再构建并启动后端：

```bash
cd frontend
bun run build

cd ../backend
bun run build
bun run start:prod
```

后端检测到 `frontend/dist/index.html` 后，会在同一端口提供静态页面和 `/api/*`。`FRONTEND_DIST` 可覆盖前端产物目录。

## 当前路由

- `GET /api/health`：服务、SQLite、迁移版本和请求标识。
- `GET /`：最小工程联通页面。
- 未知 `/api/*`：统一 JSON `404`，包含 `code`、`message`、`requestId`。
