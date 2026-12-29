#!/usr/bin/env bash
set -Eeuo pipefail

REPO="${HONOBLOG_REPO:-Radiant303/HonoBlog}"
REF="${HONOBLOG_REF:-main}"
RAW_BASE="${HONOBLOG_RAW_BASE:-https://raw.githubusercontent.com/${REPO}/${REF}}"
RELEASE_TAG="${HONOBLOG_RELEASE_TAG:-server-latest}"
HOME_DIR="${HONOBLOG_HOME:-/opt/honoblog}"
DATA_DIR="${HONOBLOG_DATA_DIR:-/var/lib/honoblog}"
ENV_FILE="${HONOBLOG_ENV_FILE:-/etc/honoblog/honoblog.env}"
SERVICE_NAME="${HONOBLOG_SERVICE:-honoblog}"
SERVICE_USER="${HONOBLOG_USER:-honoblog}"
BUN_VERSION="${BUN_VERSION:-1.4.5}"
BUN_BIN="/usr/local/bin/bun"

fail() { printf '部署失败：%s\n' "$*" >&2; exit 1; }

[ "$(id -u)" = "0" ] || fail "请使用 root 权限执行（例如通过 sudo）。"
command -v systemctl >/dev/null 2>&1 || fail "需要 systemd 的 systemctl 命令。"
command -v curl >/dev/null 2>&1 || fail "需要 curl。"
command -v tar >/dev/null 2>&1 || fail "需要 tar。"
command -v sha256sum >/dev/null 2>&1 || fail "需要 sha256sum（coreutils）。"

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

print_download_progress() {
  LC_ALL=C awk -v bytes="$1" -v total="$2" -v elapsed="$3" '
    function size(n) {
      return n < 1048576 ? sprintf("%.1f KiB", n / 1024) : sprintf("%.1f MiB", n / 1048576)
    }
    BEGIN {
      printf "\r\033[K"
      if (total > 0) {
        percent = int(100 * bytes / total)
        bar = substr("####################", 1, int(percent / 5))
        printf "[%-20s] %3d%%  %s / %s", bar, percent, size(bytes), size(total)
      } else {
        printf "已下载 %s", size(bytes)
      }
      if (elapsed > 0) {
        speed = bytes / elapsed
        printf "  %s/s", size(speed)
        if (speed > 0 && total > bytes) {
          left = (total - bytes) / speed
          if (left > int(left)) left = int(left) + 1
          printf "  剩余 %02d:%02d:%02d", int(left / 3600), int(left / 60) % 60, left % 60
        }
      }
    }' >&2
}

download_archive() {
  local url="$1" target="$2" header total=0 start=$SECONDS bytes
  local length
  # curl | sudo bash 的标准输入是脚本，进度只看标准错误是否连接终端。
  if [ ! -t 2 ]; then
    curl -fsSL --retry 3 "$url" -o "$target"
    return
  fi

  # 响应头走管道，包直接写入文件。等待管道关闭时每秒取样，重定向或重试时重置总大小。
  curl -fsSL --retry 3 -D - "$url" -o "$target" |
    while true; do
      if IFS= read -r -t 1 header; then
        if [[ ${header,,} == http/* ]]; then
          total=0
          start=$SECONDS
        elif [[ ${header,,} == content-length:* ]]; then
          length=${header#*:}
          while [[ $length == [[:space:]]* ]]; do length=${length:1}; done
          length=${length%%[!0-9]*}
          if [[ -n $length ]]; then total=$length; fi
        fi
      elif (( $? > 128 )); then
        if [ -f "$target" ]; then
          print_download_progress "$(stat -c %s "$target")" "$total" "$((SECONDS - start))"
        fi
      else
        break
      fi
    done || { printf '\n' >&2; return 1; }

  bytes="$(stat -c %s "$target")"
  print_download_progress "$bytes" "$bytes" "$((SECONDS - start))"
  printf '\n' >&2
}

random_hex() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 32
  else
    od -An -N32 -tx1 /dev/urandom | tr -d ' \n'
  fi
}

set_env() {
  local key="$1" value="$2" file="$ENV_FILE" updated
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
  awk -v prefix="${1}=" 'index($0, prefix) == 1 { print substr($0, length(prefix) + 1) }' "$ENV_FILE" | tail -n 1
}

is_setup_digest() {
  [[ ${#1} -eq 32 && $1 != *[!0123456789abcdef]* ]]
}

is_placeholder() {
  case "$1" in
    ""|*replace*|*example.com*|*your-domain*|*你的域名*|*__DATABASE_PATH__*) return 0 ;;
    *) return 1 ;;
  esac
}

extract_zip() {
  local archive="$1" destination="$2"
  mkdir -p "$destination"
  if command -v unzip >/dev/null 2>&1; then
    unzip -q "$archive" -d "$destination"
  elif command -v python3 >/dev/null 2>&1; then
    python3 -m zipfile -e "$archive" "$destination"
  else
    fail "需要 unzip 或 python3 解压 Bun。"
  fi
}

ensure_bun() {
  if [ -x "$BUN_BIN" ]; then
    return
  fi
  local existing
  existing="$(command -v bun 2>/dev/null || true)"
  if [ -n "$existing" ]; then
    install -m 755 "$existing" "$BUN_BIN"
    return
  fi
  local arch
  case "$(uname -m)" in
    x86_64|amd64) arch="x64" ;;
    aarch64|arm64) arch="aarch64" ;;
    *) fail "不支持的 CPU 架构 $(uname -m)，请手动安装 Bun 到 ${BUN_BIN}。" ;;
  esac
  printf '安装 Bun %s 到 %s...\n' "$BUN_VERSION" "$BUN_BIN"
  local zip_url="https://github.com/oven-sh/bun/releases/download/bun-v${BUN_VERSION}/bun-linux-${arch}.zip"
  download_archive "$zip_url" "$tmp_dir/bun.zip" || fail "下载 Bun 失败：$zip_url"
  extract_zip "$tmp_dir/bun.zip" "$tmp_dir/bun"
  local binary="$tmp_dir/bun/bun-linux-${arch}/bun"
  [ -f "$binary" ] || binary="$(find "$tmp_dir/bun" -type f -name bun | head -n 1)"
  [ -n "$binary" ] && [ -f "$binary" ] || fail "Bun 压缩包中未找到可执行文件。"
  mkdir -p "$(dirname "$BUN_BIN")"
  install -m 755 "$binary" "$BUN_BIN"
}

ensure_bun
"$BUN_BIN" --version >/dev/null || fail "Bun 无法运行。"

if ! getent group "$SERVICE_USER" >/dev/null 2>&1; then
  groupadd --system "$SERVICE_USER"
fi
if ! id -u "$SERVICE_USER" >/dev/null 2>&1; then
  useradd --system --gid "$SERVICE_USER" --home-dir "$HOME_DIR" --shell /usr/sbin/nologin "$SERVICE_USER"
fi

mkdir -p "$HOME_DIR/releases" "$(dirname "$ENV_FILE")" "$DATA_DIR"
chmod 755 "$HOME_DIR" "$HOME_DIR/releases"
chmod 700 "$(dirname "$ENV_FILE")"
chown "$SERVICE_USER:$SERVICE_USER" "$DATA_DIR"
chmod 750 "$DATA_DIR"

if [ ! -f "$ENV_FILE" ]; then
  fetch_to "deploy/native.env.example" "$tmp_dir/native.env.example"
  cp "$tmp_dir/native.env.example" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  set_env DATABASE_PATH "${DATA_DIR}/honoblog.sqlite"
  set_env SESSION_SECRET "$(random_hex)"
  set_env MODEL_CONFIG_ENCRYPTION_KEY "$(random_hex)"
  printf '已生成 %s，并写入随机的 SESSION_SECRET 与 MODEL_CONFIG_ENCRYPTION_KEY。\n' "$ENV_FILE"
else
  chmod 600 "$ENV_FILE"
fi

missing=""
for key in SESSION_SECRET MODEL_CONFIG_ENCRYPTION_KEY; do
  value="$(env_value "$key")"
  if is_placeholder "$value"; then
    missing="${missing} ${key}"
  fi
done
if [ -n "$missing" ]; then
  printf '\n请先编辑 %s 并填写：%s\n' "$ENV_FILE" "$missing" >&2
  printf '填写完成后重新执行同一条部署命令。\n' >&2
  exit 1
fi
setup_md5="$(env_value ADMIN_PASSWORD_MD5)"
printf 'GitHub OAuth 配置无需写入环境变量：部署后首次打开 /admin/login 按页面引导填写，将加密保存到 SQLite。\n'

bundle_url="https://github.com/${REPO}/releases/download/${RELEASE_TAG}/honoblog-server.tar.gz"
checksum_url="${bundle_url}.sha256"
if [ -n "${HONOBLOG_LOCAL_BUNDLE:-}" ]; then
  cp "$HONOBLOG_LOCAL_BUNDLE" "$tmp_dir/honoblog-server.tar.gz"
  cp "${HONOBLOG_LOCAL_BUNDLE}.sha256" "$tmp_dir/honoblog-server.tar.gz.sha256"
else
  printf '下载服务器包 %s ...\n' "$RELEASE_TAG"
  download_archive "$bundle_url" "$tmp_dir/honoblog-server.tar.gz" || fail "下载发布包失败：$bundle_url"
  curl -fsSL --retry 3 "$checksum_url" -o "$tmp_dir/honoblog-server.tar.gz.sha256" || fail "下载校验文件失败：$checksum_url"
fi
expected="$(awk '{print $1}' "$tmp_dir/honoblog-server.tar.gz.sha256")"
actual="$(sha256sum "$tmp_dir/honoblog-server.tar.gz" | awk '{print $1}')"
[ -n "$expected" ] && [ "$expected" = "$actual" ] || fail "服务器包 SHA-256 校验失败。"

release_id="${RELEASE_TAG}-$(date -u +%Y%m%d%H%M%S)-$$"
release_dir="$HOME_DIR/releases/$release_id"
install -d -m 755 "$release_dir"
tar -xzf "$tmp_dir/honoblog-server.tar.gz" -C "$release_dir"
[ -f "$release_dir/backend/dist/index.js" ] || fail "发布包缺少 backend/dist/index.js。"
[ -f "$release_dir/frontend/dist/server/entry-server.js" ] || fail "发布包缺少前端 SSR 入口。"
[ -f "$release_dir/frontend/dist/client/index.html" ] || fail "发布包缺少前端静态入口。"
[ -f "$release_dir/frontend/dist/client/.vite/manifest.json" ] || fail "发布包缺少前端资源清单。"
chown -R root:root "$release_dir"
chmod -R a+rX "$release_dir"

cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=HonoBlog blog and AI assistant
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${SERVICE_USER}
Group=${SERVICE_USER}
WorkingDirectory=${HOME_DIR}/current/backend
Environment=NODE_ENV=production
EnvironmentFile=${ENV_FILE}
ExecStart=${BUN_BIN} --no-install dist/index.js
Restart=on-failure
RestartSec=5
KillSignal=SIGTERM
TimeoutStopSec=20
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true
ReadWritePaths=${DATA_DIR}

[Install]
WantedBy=multi-user.target
EOF

previous=""
if [ -L "$HOME_DIR/current" ]; then
  previous="$(readlink -f "$HOME_DIR/current" || true)"
fi
ln -sfn "$release_dir" "$HOME_DIR/current.next"
mv -Tf "$HOME_DIR/current.next" "$HOME_DIR/current"

systemctl daemon-reload
systemctl enable "${SERVICE_NAME}.service" >/dev/null
systemctl restart "${SERVICE_NAME}.service"

port="$(env_value PORT)"
port="${port:-15565}"
printf '等待 %s 服务通过健康检查' "$SERVICE_NAME"
healthy=0
for _ in $(seq 1 45); do
  if health="$(curl -fsS -m 2 "http://127.0.0.1:${port}/api/health" 2>/dev/null)"; then
    healthy=1
    break
  fi
  if ! systemctl is-active --quiet "${SERVICE_NAME}.service"; then
    break
  fi
  printf '.'
  sleep 1
done
printf '\n'

if [ "$healthy" != "1" ]; then
  printf '服务未通过健康检查，最近日志如下：\n' >&2
  journalctl -u "${SERVICE_NAME}.service" -n 80 --no-pager >&2 || true
  if [ -n "$previous" ] && [ -d "$previous" ] && [ "$previous" != "$release_dir" ]; then
    ln -sfn "$previous" "$HOME_DIR/current.rollback"
    mv -Tf "$HOME_DIR/current.rollback" "$HOME_DIR/current"
    systemctl restart "${SERVICE_NAME}.service" || true
    printf '已回退到上一个版本：%s\n' "$previous" >&2
  fi
  fail "健康检查失败。"
fi

# 从迁移 11 起，服务在启动监听前已接收一次性口令。旧发布包和部署期间修改过的配置保持原样。
schema="$(printf '%s' "$health" | "$BUN_BIN" --no-env-file --no-install -e '
  const result = await Bun.stdin.json().catch(() => null);
  if (Number.isSafeInteger(result?.migrationVersion)) console.log(result.migrationVersion);
')"
session_secret="$(env_value SESSION_SECRET)"
if is_setup_digest "$setup_md5" && [ "${schema:-0}" -ge 11 ] &&
   [ "${#session_secret}" -ge 32 ] && [ "$(env_value DATABASE_PATH)" != ":memory:" ] &&
   [ "$(env_value ADMIN_PASSWORD_MD5)" = "$setup_md5" ]; then
  set_env ADMIN_PASSWORD_MD5 ""
fi

mapfile -t releases < <(ls -1dt "$HOME_DIR/releases"/* 2>/dev/null || true)
for ((i = 3; i < ${#releases[@]}; i++)); do
  rm -rf -- "${releases[$i]}"
done

printf '部署完成：版本 %s\n' "$release_id"
printf '服务：%s.service\n' "$SERVICE_NAME"
printf '监听：http://127.0.0.1:%s\n' "$port"
printf '数据库目录：%s\n' "$DATA_DIR"
printf '配置文件：%s\n' "$ENV_FILE"
