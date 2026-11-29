# ScholarMind backend — container image for free-tier hosts (Railway / Render / Fly).
# Builds a slim runtime: the local venv also carries torch/transformers for the
# optional sentence-transformers retrieval backend, but the product default is
# lexical retrieval, so the model stack stays out of the image.
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PYTHONPATH=/app

WORKDIR /app

# matplotlib renders headless (Agg); the CJK font keeps Chinese chart labels readable.
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl fonts-wqy-zenhei libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements-deploy.txt ./
RUN pip install --upgrade pip && pip install -r requirements-deploy.txt

COPY pyproject.toml ./
COPY src/backend ./src/backend
COPY scripts/hf_persist.py ./scripts/hf_persist.py
COPY deploy/hf/start.sh ./start.sh
RUN chmod +x /app/start.sh

RUN mkdir -p /data/uploads /data/charts /data/conversations

EXPOSE 8020

CMD ["/app/start.sh"]
