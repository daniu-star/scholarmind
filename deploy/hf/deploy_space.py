"""Create/update the Hugging Face Space for the ScholarMind backend.

The free ``cpu-basic`` Space is the only no-card host that gives this service
enough RAM (16 GB) to run FastAPI + matplotlib + the research task runner.

Usage::

    HF_TOKEN=hf_xxx python deploy/hf/deploy_space.py --repo scholarmind-api

It uploads the runtime files only (backend sources, Dockerfile, persistence
helper), wires the secrets the app needs, and prints the public Space URL.
"""

from __future__ import annotations

import argparse
import os
import secrets
import sys
from pathlib import Path

from huggingface_hub import HfApi

ROOT = Path(__file__).resolve().parents[1]
FILES = {
    "deploy/hf/README.md": "README.md",
    "Dockerfile": "Dockerfile",
    "requirements-deploy.txt": "requirements-deploy.txt",
    "scripts/hf_persist.py": "scripts/hf_persist.py",
    "deploy/hf/start.sh": "deploy/hf/start.sh",
}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo", default="scholarmind-api", help="Space name")
    parser.add_argument("--data-repo", default="scholarmind-data", help="private dataset for /data snapshots")
    parser.add_argument("--user", default="", help="HF username (defaults to the token owner)")
    parser.add_argument("--skip-secrets", action="store_true")
    args = parser.parse_args()

    token = os.environ.get("HF_TOKEN", "").strip()
    if not token:
        print("HF_TOKEN is required", file=sys.stderr)
        return 2

    api = HfApi(token=token)
    user = args.user or api.whoami()["name"]
    repo_id = f"{user}/{args.repo}"
    data_repo = f"{user}/{args.data_repo}"

    api.create_repo(repo_id=repo_id, repo_type="space", space_sdk="docker", exist_ok=True)
    print(f"space: {repo_id}")

    for source, target in FILES.items():
        api.upload_file(
            path_or_fileobj=str(ROOT / source),
            path_in_repo=target,
            repo_id=repo_id,
            repo_type="space",
        )
    print(f"uploaded {len(FILES)} files")

    api.upload_folder(
        folder_path=str(ROOT / "src" / "backend"),
        path_in_repo="src/backend",
        repo_id=repo_id,
        repo_type="space",
        ignore_patterns=["**/__pycache__/**", "**/*.pyc", "tests/**"],
    )
    print("uploaded src/backend")

    if not args.skip_secrets:
        env_file = ROOT / ".env"
        deepseek = ""
        if env_file.exists():
            for line in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
                if line.startswith("DEEPSEEK_API_KEY="):
                    deepseek = line.split("=", 1)[1].strip()
        if not deepseek:
            print("warning: DEEPSEEK_API_KEY not found in .env", file=sys.stderr)

        secret_values = {
            "DEEPSEEK_API_KEY": deepseek,
            "JWT_SECRET_KEY": secrets.token_urlsafe(48),
            "HF_TOKEN": token,
            "HF_DATA_REPO": data_repo,
        }
        for key, value in secret_values.items():
            if value:
                api.add_space_secret(repo_id=repo_id, key=key, value=value)
                print(f"secret set: {key}")

        variables = {
            "ENVIRONMENT": "production",
            "DATABASE_URL": "sqlite+aiosqlite:////data/scholarmind.db",
            "UPLOAD_DIR": "/data/uploads",
            "CHARTS_DIR": "/data/charts",
            "CONVERSATIONS_DIR": "/data/conversations",
            "SKILLS_DIR": "/data/skills",
            "DISABLE_VECTOR_PREWARM": "true",
            "RESEARCH_ENABLED": "true",
            "CORS_ORIGINS": '["https://www.quannengyanjiu.cn","https://quannengyanjiu.cn"]',
            "BASE_URL": f"https://{user}-{args.repo}.hf.space",
        }
        for key, value in variables.items():
            api.add_space_variable(repo_id=repo_id, key=key, value=value)
            print(f"variable set: {key}")

    print(f"\nspace url: https://{user}-{args.repo}.hf.space")
    print(f"api url:   https://{user}-{args.repo}.hf.space/api/v1/health")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
