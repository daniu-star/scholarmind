---
title: ScholarMind API
emoji: 🔬
colorFrom: indigo
colorTo: blue
sdk: docker
app_port: 8020
pinned: false
---

# ScholarMind API (Hugging Face Spaces, free CPU tier)

FastAPI backend for ScholarMind (research workspace: documents → diagnosis →
revision proposals → artifacts/export).

Runtime notes for the free `cpu-basic` hardware:

- 2 vCPU / 16 GB RAM, **disk is ephemeral** — wiped on rebuild or restart.
- The Space sleeps after 48 h without inbound traffic; the local watchdog
  pings it hourly so it stays warm.
- `scripts/hf_persist.py` snapshots `/data` to a private dataset repo every
  5 minutes and restores it on boot, so projects survive restarts.
