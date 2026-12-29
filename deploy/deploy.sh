#!/usr/bin/env bash
set -Eeuo pipefail

REPO="${HONOBLOG_REPO:-Radiant303/HonoBlog}"
REF="${HONOBLOG_REF:-main}"
HOME_DIR="${HONOBLOG_HOME:-/opt/honoblog}"
RAW_BASE="${HONOBLOG_RAW_BASE:-https://raw.githubusercontent.com/${REPO}/${REF}}"

fail() { printf '部署失败：%s\n' "$*" >&2; exit 1; }

command -v curl >/dev/null 2>&1 || fail "需要 curl 下载部署文件。"
command -v docker >/dev/null 2>&1 || fail "需要先安装 Docker Engine：https://docs.docker.com/engine/install/"
docker compose version >/dev/null 2>&1 || fail "需要 Docker Compose v2 插件（docker compose）。"

mkdir -p "$HOME_DIR"
cd "$HOME_DIR"

tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT

fetch_to() {
  local source_path="$1" target="$2"
  if [ -n "${HONOBLOG_LOCAL_SOURCE:-}" ]; then
    cp "${HONOBLOG_LOCAL_SOURCE}/${source_path}" "$target"
  else
    curl -fsSL --retry 3 "${RAW_BASE}/${source_path}" -o "$target"
  fi
}

fetch_to "deploy/docker-compose.yml" "$tmp_dir/docker-compose.yml"
fetch_to "deploy/.env.example" "$tmp_dir/.env.example"
mv "$tmp_dir/docker-compose.yml" "$HOME_DIR/docker-compose.yml"

random_hex() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 32
  else
    od -An -N32 -tx1 /dev/urandom | tr -d ' \n'
  fi
}

set_env() {
  local key="$1" value="$2" file=.env updated
  # 在同一目录写完临时文件再替换，写入失败时保留原配置。
  updated="$(mktemp "${file}.XXXXXX")"
  if ! ENV_VALUE="$value" awk -v prefix="${key}=" '
    BEGIN { value = ENVIRON["ENV_VALUE"] }
    index($0, prefix) == 1 { print prefix value; found = 1; next }
    { print }
    END { if (!found) print prefix value }
  ' "$file" > "$updated" || ! mv -f -- "$updated" "$file"; then
    rm -f -- "$updated"
    return 1
  fi
}

env_value() {
  awk -v prefix="${1}=" 'index($0, prefix) == 1 { print substr($0, length(prefix) + 1) }' .env | tail -n 1
}

is_setup_digest() {
  [[ ${#1} -eq 32 && $1 != *[!0123456789abcdef]* ]]
}

is_placeholder() {
  case "$1" in
    ""|*replace*|*example.com*|*your-domain*|*你的域名*) return 0 ;;
    *) return 1 ;;
  esac
}

if [ ! -f .env ]; then
  cp "$tmp_dir/.env.example" .env
  chmod 600 .env
  set_env SESSION_SECRET "$(random_hex)"
  set_env MODEL_CONFIG_ENCRYPTION_KEY "$(random_hex)"
  printf '已生成 %s/.env，并写入随机的 SESSION_SECRET 与 MODEL_CONFIG_ENCRYPTION_KEY。\n' "$HOME_DIR"
else
  chmod 600 .env
fi

missing=""
for key in SESSION_SECRET MODEL_CONFIG_ENCRYPTION_KEY; do
  value="$(env_value "$key")"
  if is_placeholder "$value"; then
    missing="${missing} ${key}"
  fi
done

if [ -n "$missing" ]; then
  printf '\n请先编辑 %s/.env 并填写：%s\n' "$HOME_DIR" "$missing" >&2
  printf '填写完成后重新执行同一条部署命令。\n' >&2
  exit 1
fi

setup_md5="$(env_value ADMIN_PASSWORD_MD5)"
printf 'GitHub OAuth 配置无需写入 .env：部署后首次打开 /admin/login 按页面引导填写，将加密保存到 SQLite。\n'

if [ -n "${HONOBLOG_IMAGE_TAG:-}" ]; then
  export HONOBLOG_IMAGE_TAG
fi

printf '拉取镜像并启动服务（目录 %s）...\n' "$HOME_DIR"
if ! docker compose pull; then
  fail "镜像拉取失败。若 GHCR 镜像包为私有，请先在服务器执行 docker login ghcr.io 登录，或把包可见性设为 Public 后重试。"
fi
docker compose up -d --remove-orphans

container_id="$(docker compose ps -q honoblog)"
[ -n "$container_id" ] || fail "未找到 honoblog 容器。"

printf '等待健康检查'
healthy=0
for _ in $(seq 1 45); do
  status="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$container_id" 2>/dev/null || printf 'starting')"
  if [ "$status" = "healthy" ]; then
    healthy=1
    break
  fi
  if [ "$status" = "exited" ] || [ "$status" = "dead" ]; then
    break
  fi
  printf '.'
  sleep 2
done
printf '\n'

if [ "$healthy" != "1" ]; then
  printf '容器未通过健康检查，最近日志如下：\n' >&2
  docker compose logs --tail=80 honoblog >&2 || true
  printf '部署未完成。回滚可指定已发布的不可变标签重试，例如：HONOBLOG_IMAGE_TAG=sha-<提交短哈希>\n' >&2
  exit 1
fi

# 旧镜像依赖环境变量。确认新镜像已接收口令后，再清理配置及容器环境。
if is_setup_digest "$setup_md5" &&
   docker exec "$container_id" bun -e '
     const r = await fetch("http://127.0.0.1:15565/api/health");
     const ready = r.ok && (await r.json()).migrationVersion >= 11 && process.env.SESSION_SECRET?.length >= 32;
     process.exit(ready ? 0 : 1);
   ' &&
   [ "$(env_value ADMIN_PASSWORD_MD5)" = "$setup_md5" ]; then
  set_env ADMIN_PASSWORD_MD5 ""
  docker compose up -d --force-recreate --wait honoblog
fi

port="$(env_value HONOBLOG_PORT)"
port="${port:-15565}"
data_volume="$(env_value HONOBLOG_DATA_VOLUME)"
data_volume="${data_volume:-honoblog-data}"
printf '部署完成：http://127.0.0.1:%s\n' "$port"
printf '数据卷：%s（请勿使用 docker compose down -v）\n' "$data_volume"
