#!/usr/bin/env bash
# 雲端主機初始化（雲端部署階段 2，使用者 2026-11-30：OVHcloud VPS-2，Ubuntu 24.04）。
# 在主機上以有 sudo 權限的使用者（OVH 映像預設 ubuntu）執行，可重複執行（已完成的步驟會略過）：
#   curl 不用：從 Mac 用 scp 傳上去後 `bash bootstrap.sh`
# 做的事：
#   1. 系統更新、自動安全更新（unattended-upgrades）
#   2. 時區 Asia/Taipei（排程時間照原本的台灣時間）
#   3. 8GB swap（正式版約 2.5～4.3GB＋建置約 5GB 同時存在；2GB 時建置曾被 OOM 終止）
#   4. 防火牆 ufw：只開 SSH；網站經 Cloudflare Tunnel 進來，不對外開埠
#   5. SSH：只允許金鑰登入、禁止 root 與密碼登入（確認目前是用金鑰登入才改，避免把自己鎖在外面）
#   6. 執行環境：Node 22（NodeSource）、建置工具（better-sqlite3 原生模組）、git、lsof、sqlite3、AWS CLI v2（R2 用）、cloudflared
set -euo pipefail

say() { printf '\n== %s\n' "$*"; }
need_sudo() { sudo -n true 2>/dev/null || { echo "需要可免密碼 sudo 的使用者"; exit 1; }; }
need_sudo

say "1. 系統更新與自動安全更新"
sudo DEBIAN_FRONTEND=noninteractive apt-get update -y
sudo DEBIAN_FRONTEND=noninteractive apt-get upgrade -y
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y unattended-upgrades ca-certificates curl gnupg unzip
sudo dpkg-reconfigure -f noninteractive unattended-upgrades

say "2. 時區 Asia/Taipei"
sudo timedatectl set-timezone Asia/Taipei
timedatectl | grep "Time zone"

say "3. 8GB swap"
if ! swapon --show | grep -q /swapfile; then
  sudo fallocate -l 8G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi
swapon --show

say "4. 防火牆：只開 SSH"
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y ufw
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw --force enable
sudo ufw status verbose

say "5. SSH 只允許金鑰"
# 只有在這個使用者已經有授權金鑰時才關掉密碼登入，否則會把自己鎖在外面。
if [ -s "$HOME/.ssh/authorized_keys" ]; then
  sudo tee /etc/ssh/sshd_config.d/90-lolas-hardening.conf >/dev/null <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
PubkeyAuthentication yes
EOF
  # Ubuntu 24.04 的 ssh 是 socket 啟動，沒有連線時 /run/sshd 不存在，sshd -t 會報錯。
  sudo mkdir -p /run/sshd
  sudo sshd -t
  sudo systemctl try-reload-or-restart ssh
  echo "已關閉密碼與 root 登入"
else
  echo "⚠ ~/.ssh/authorized_keys 是空的，先不關密碼登入（用 ssh-copy-id 加上金鑰後重跑）"
fi

say "6. 執行環境"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" != "22" ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y nodejs
fi
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y build-essential python3 git lsof sqlite3
if ! command -v aws >/dev/null; then
  arch="$(uname -m)"
  tmp="$(mktemp -d)"
  curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-${arch}.zip" -o "$tmp/awscliv2.zip"
  unzip -q "$tmp/awscliv2.zip" -d "$tmp"
  sudo "$tmp/aws/install"
  rm -rf "$tmp"
fi
if ! command -v cloudflared >/dev/null; then
  sudo mkdir -p --mode=0755 /usr/share/keyrings
  curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | sudo tee /usr/share/keyrings/cloudflare-main.gpg >/dev/null
  echo "deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main" |
    sudo tee /etc/apt/sources.list.d/cloudflared.list >/dev/null
  sudo apt-get update -y
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y cloudflared
fi

say "完成，版本："
echo "node $(node -v)、npm $(npm -v)、$(aws --version 2>&1 | cut -d' ' -f1)、$(cloudflared --version 2>&1 | head -1)、$(sqlite3 --version | cut -d' ' -f1)"
free -h | head -2
df -h / | tail -1
