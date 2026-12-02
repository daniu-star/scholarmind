#!/bin/sh
# Entry point for the Hugging Face Spaces image: restore/persist /data in the
# background, then serve the API on the port the platform expects.
set -e

python /app/scripts/hf_persist.py &

exec uvicorn src.backend.app:create_app \
  --factory \
  --host 0.0.0.0 \
  --port "${PORT:-8020}" \
  --proxy-headers \
  --forwarded-allow-ips '*' \
  --workers 1
