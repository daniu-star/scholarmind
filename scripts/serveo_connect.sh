#!/bin/bash
# ScholarMind serveo connector: try fixed subdomains in order until port 80 forwards.
set -u
SSH=/mnt/c/Windows/System32/OpenSSH/ssh.exe
TARGET=127.0.0.1:8023
SUBS="${SERVEO_SUBDOMAINS:-scholarmind scholarmind2 scholarmind3 scholarmind4 scholarmind5}"
for sub in $SUBS; do
  echo "[serveo-connect] trying ${sub}"
  "$SSH" -i C:/vtmp/id_sm2 \
    -o IdentitiesOnly=yes -o StrictHostKeyChecking=no \
    -o ServerAliveInterval=10 -o ServerAliveCountMax=2 \
    -o ExitOnForwardFailure=yes -o ConnectTimeout=15 \
    -R "${sub}:80:${TARGET}" serveo.net
  rc=$?
  echo "[serveo-connect] ${sub} exited rc=${rc}"
  # 0 = user/remote closed normally; 255 = connect or forwarding failure -> try next
  if [ "$rc" -eq 0 ]; then exit 0; fi
done
exit 1
