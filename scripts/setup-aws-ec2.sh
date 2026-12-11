#!/usr/bin/env bash
set -euo pipefail

# Setup script for a fresh AWS EC2 Ubuntu instance (Free Tier t2.micro / t3.micro compatible).
# Can be pasted into EC2 "User data" on launch or run manually via SSH:
#   curl -fsSL https://raw.githubusercontent.com/dinhtnguyenn/PTIT_Master_TruyXuatNguocGocNongSan/main/scripts/setup-aws-ec2.sh | sudo bash

TARGET_USER="${SUDO_USER:-ubuntu}"
if ! id "$TARGET_USER" &>/dev/null; then
  TARGET_USER="root"
fi

echo "=== [1/4] Updating system packages ==="
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl gnupg git

echo "=== [2/4] Configuring 2GB Swap (prevents OOM on 1GB Free Tier RAM) ==="
if ! swapon --show | grep -q '/swapfile'; then
  fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  if ! grep -q '/swapfile' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
fi

echo "=== [3/4] Installing Docker Engine & Docker Compose Plugin ==="
if ! command -v docker &>/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
  chmod a+r /etc/apt/keyrings/docker.gpg
  echo \
    "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
    $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | tee /etc/apt/sources.list.d/docker.list > /dev/null
  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi

systemctl enable docker
systemctl start docker

if [ "$TARGET_USER" != "root" ]; then
  usermod -aG docker "$TARGET_USER"
fi

echo "=== [4/4] Verification ==="
docker --version
docker compose version
free -h

echo "✅ AWS EC2 is ready for GitHub Actions CI/CD deployment!"
echo "👉 Make sure EC2 Security Group allows Inbound TCP ports: 22 (SSH), 80 (HTTP), and 443 (HTTPS)."
