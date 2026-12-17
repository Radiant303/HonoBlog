# HonoBlog

## 页面介绍

### 项目演示地址

[https://blog.guoliguoli.cc](https://blog.guoliguoli.cc "个人博客")

### 首页

![首页](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/index.png)

### AI 博客助手

![AI 博客助手](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/ai-assistant.png)

![AI 文章总结](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/ai-article-summary.png)

### 归档

![归档](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/archives.png)

### 文章

![文章](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/posts.png)

### 项目

![项目](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/projects.png)

### 关于

![关于](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/about.png)

### 友链

![友链](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/friends.png)

### 友链评论区

![友链评论区](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/comments.png)

### 管理概览

![管理概览](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/admin-overview.png)

### 文章管理

![文章管理](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/admin-posts.png)

### 评论管理

![评论管理](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/admin-comments.png)

### 使用日志

![使用日志](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/admin-usage-logs.png)

### 友链管理

![友链管理](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/admin-friends.png)

### 项目管理

![项目管理](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/admin-projects.png)

### 关于内容

![关于内容](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/admin-about.png)

### 站点设置

![站点设置](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/admin-settings.png)

### AI 模型设置

![AI 模型设置](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/admin-ai-models.png)

### 文章回收站

![文章回收站](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/admin-trash.png)

## 快速开始

适用于 Linux 服务器（Ubuntu / Debian 等，带 systemd）。

### 第一步：服务器执行部署命令

登录服务器，以 root 或 sudo 执行：

```bash
curl -fsSL https://raw.githubusercontent.com/Radiant303/HonoBlog/main/deploy/native-deploy.sh | sudo bash
```

脚本会自动安装运行环境、下载程序、启动服务（`honoblog.service`）并检查运行状态。

### 第二步：设置管理员初始化口令

生成口令的 MD5（把 `你的口令` 换成自己想设的密码）：

```bash
printf '%s' '你的口令' | md5sum | awk '{print $1}'
```

复制这个输出值

然后编辑配置文件：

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

> 如果反向代理和后端不在同一台机器，后端会把代理 IP 当成客户端 IP，导致限流、日志、审计全部失真。
>
> 那么就需要把代理地址加入 TRUSTED_PROXY_IPS（逗号分隔）如：
>
> TRUSTED_PROXY_IPS=127.0.0.1,::1,10.0.0.5

保存退出后，再执行一次部署命令：

```bash
curl -fsSL https://raw.githubusercontent.com/Radiant303/HonoBlog/main/deploy/native-deploy.sh | sudo bash
```

### 第三步：浏览器完成首次配置

1. 打开 `http://服务器IP:15565/admin/login`（有域名时使用 `https://你的域名/admin/login`）。
2. 在 GitHub 创建 OAuth App：GitHub → Settings → Developer settings → OAuth Apps → New OAuth App。
   - Homepage URL 填站点地址，例如 `http://服务器IP:15565`
   - Authorization callback URL 填 `http://服务器IP:15565/api/auth/github/callback`（使用域名时替换为你的域名，路径必须是 `/api/auth/github/callback`）
3. 在登录页填写 GitHub 的 **Client ID**、**Client Secret**、回调地址和第二步设置的初始化口令。
4. 点击“保存配置并前往 GitHub 注册”，授权成功后，第一个登录的 GitHub 账号就是唯一管理员。

![](https://raw.githubusercontent.com/Radiant303/HonoBlog/refs/heads/main/assets/screenshots/sign.png)

### 以后更新

在服务器重新执行同一条部署命令即可完成更新：

```bash
curl -fsSL https://raw.githubusercontent.com/Radiant303/HonoBlog/main/deploy/native-deploy.sh | sudo bash
```

### 数据升级与保留

升级前请备份 SQLite 数据库。应用启动时自动迁移。数据库结构见[中文 ER 图](AI开发手册/HonoBlog-数据库ER图.drawio)。

### 常见检查

- 打不开页面时，检查云服务器安全组/防火墙是否放行 `15565` 端口（或使用 Nginx/Caddy 转发到 `127.0.0.1:15565`）。
- 看服务是否运行：`sudo systemctl status honoblog`
- 看日志：`sudo journalctl -u honoblog -n 50 --no-pager`
- 数据库文件：`/var/lib/honoblog/honoblog.sqlite`，不要删除 `/opt/honoblog` 和 `/var/lib/honoblog`。
- 配置文件：`/etc/honoblog/honoblog.env`
