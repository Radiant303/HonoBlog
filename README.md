# HonoBlog

当前已完成第一、二阶段：Bun + Hono、Vue + TypeScript 工程联通，SQLite 文章与标签分类模型、公开查询 API，以及五个不依赖模型的只读文章工具。暂不包含登录、后台管理界面、博客业务页面或模型问答。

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

后端测试使用 `backend/data/.test-*` 下的独立临时库并在结束后清理，不读写默认开发库。迁移版本 1 为初始基线，版本 2 增加文章、标签、分类及关联表；重复执行不会重复应用。规范样本仅在显式创建隔离测试上下文时写入，不会自动导入开发或生产数据库。

可直接运行五个工具的真实演示，并逐项对照公共 API：

```bash
cd backend
bun run demo:tools
```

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
- `GET /api/public/posts`：公开文章分页；支持 `tag`、`category`、`sort=home|latest`。
- `GET /api/public/posts/:slug`：公开文章详情与清洗后的 HTML。
- `GET /api/public/tags`：有公开文章的标签及文章数。
- `GET /api/public/categories`：有公开文章的分类及文章数。
- `GET /api/public/search`：公开文章的字面子串搜索；支持 `query`、`scope`、`tag`、`category` 和分页。
- `GET /`：最小工程联通页面。
- 未知 `/api/*`：统一 JSON `404`，包含 `code`、`message`、`requestId`；公开命名空间未注册任何写入路由。

`backend/src/services/agents/` 定义 `list_posts`、`list_tags`、`search_posts_by_tag`、`search_posts`、`read_post` 的契约和只读实现，复用同一公开查询服务，不依赖模型或前端。
