# HonoBlog 部署指南

适用于 Linux 服务器（Ubuntu / Debian 等，带 systemd）。不需要 Docker，不需要 Node.js，不需要手动安装 Bun。

## 第一步：服务器执行部署命令

登录服务器，以 root 或 sudo 执行：

```bash
curl -fsSL https://raw.githubusercontent.com/Radiant303/HonoBlog/main/deploy/native-deploy.sh | sudo bash
```

脚本会自动安装运行环境、下载程序、启动服务（`honoblog.service`）并检查运行状态。

GitHub Actions 在构建时安装依赖，将后端和前端服务端渲染（SSR）所需的库打入构建产物。`honoblog-server.tar.gz` 只包含前后端的 `dist` 文件，服务器使用 Bun 直接运行，无需安装 `node_modules`。

下载服务器包和 Bun 时，终端会显示进度条、已下载量、总大小、平均速度和预计剩余时间。如果服务器未提供文件大小，下载期间只显示已下载量和平均速度。

## 第二步：设置管理员初始化口令

生成口令的 MD5（把 `你的口令` 换成自己想设的密码）：

```bash
printf '%s' '你的口令' | md5sum | awk '{print $1}'
```

编辑配置文件：

```bash
sudo nano /etc/honoblog/honoblog.env
```

修改这两行：

```ini
HOST=0.0.0.0
ADMIN_PASSWORD_MD5=上一步生成的32位字符串
```

> 如果有 Nginx/Caddy 反向代理并转发到 `127.0.0.1:15565`，保持 `HOST=127.0.0.1` 即可。
> 直接通过服务器 IP 访问时使用上面的 `HOST=0.0.0.0`。

后台的评论列表显示提交 IP，文章列表显示最近一次保存、发布或撤回时的 IP，使用日志显示每次 AI 问答的来源 IP。升级前未记录的地址显示为「—」。公开接口不返回这些字段。

反向代理默认仅信任本机的 `127.0.0.1` 和 `::1`。如果代理运行在其他地址，可在环境配置中用 `TRUSTED_PROXY_IPS` 列出各层可信代理的 IP，以逗号分隔。请让代理在 `X-Forwarded-For` 末尾追加实际连接地址，或在没有该请求头时覆盖写入 `X-Real-IP`。后端从最靠近本站的代理开始回溯，取第一个不在信任列表内的地址。

保存退出后，再执行一次部署命令：

```bash
curl -fsSL https://raw.githubusercontent.com/Radiant303/HonoBlog/main/deploy/native-deploy.sh | sudo bash
```

## 第三步：浏览器完成首次配置

1. 打开 `http://服务器IP:15565/admin/login`（有域名时使用 `https://你的域名/admin/login`）。
2. 在 GitHub 创建 OAuth App：GitHub → Settings → Developer settings → OAuth Apps → New OAuth App。
   - Homepage URL 填站点地址，例如 `http://服务器IP:15565`
   - Authorization callback URL 填 `http://服务器IP:15565/api/auth/github/callback`（使用域名时替换为你的域名，路径必须是 `/api/auth/github/callback`）
3. 在登录页填写 GitHub 的 **Client ID**、**Client Secret**、回调地址和第二步设置的初始化口令。
4. 点击“保存配置并前往 GitHub 注册”，授权成功后，第一个登录的 GitHub 账号就是唯一管理员。

![](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/sign.png)

## 以后更新

在服务器重新执行同一条部署命令即可完成更新：

```bash
curl -fsSL https://raw.githubusercontent.com/Radiant303/HonoBlog/main/deploy/native-deploy.sh | sudo bash
```

## 数据升级与保留

升级前请备份 SQLite 数据库。应用启动时自动迁移。数据库结构见[中文 ER 图](AI开发手册/HonoBlog-数据库ER图.drawio)。

- 在「站点设置 → 日志管理」可分别设置访问、审计和 AI 问答日志的保留天数，默认依次为 400、365、90 天。填 0 可永久保留。服务启动约一分钟后首次清理，此后每天分批删除过期数据，历史统计也会随之变化。
- 在后台侧栏「维护 → 回收站」（`/admin/trash`）可恢复或彻底删除文章。移入回收站后原网址可复用。恢复时文章转为草稿，若网址已被占用，可改用新网址。彻底删除会一并清除该文章的评论、回复和点赞。
- 文章搜索使用 SQLite FTS5 的 trigram 索引。一个或两个字符的短词仍按子串搜索。自行部署时请使用支持该索引的 Bun 运行环境。

## 常见检查

- 打不开页面时，检查云服务器安全组/防火墙是否放行 `15565` 端口（或使用 Nginx/Caddy 转发到 `127.0.0.1:15565`）。
- 看服务是否运行：`sudo systemctl status honoblog`
- 看日志：`sudo journalctl -u honoblog -n 50 --no-pager`
- 数据库文件：`/var/lib/honoblog/honoblog.sqlite`，不要删除 `/opt/honoblog` 和 `/var/lib/honoblog`。
- 配置文件：`/etc/honoblog/honoblog.env`
