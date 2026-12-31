# Host-agnostic image: runs on Cloud Run, a VPS, or anywhere Docker runs.
# Debian's version is fixed: the CV designs were checked with its LaTeX and fonts (letters.json).
FROM python:3.12-slim-trixie AS base
COPY --from=ghcr.io/astral-sh/uv:0.9 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PYTHONUNBUFFERED=1
WORKDIR /app

# XeLaTeX and open fonts make a CV from a profile. They come first: they change the least.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      fontconfig texlive-xetex fonts-noto-core fonts-vazirmatn fonts-lato fonts-inter fonts-linuxlibertine \
 && fc-cache -f \
 && rm -rf /var/lib/apt/lists/*

# LibreOffice (headless Writer) turns tailored Word CVs into PDF. Liberation fonts are
# metric-compatible with Arial, Times New Roman and Courier New, so layouts don't shift.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      libreoffice-writer-nogui fonts-liberation fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home --uid 10001 api

# The uv download cache lives in a build cache mount, so it never lands in an image layer.
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv uv sync --frozen --no-dev --no-install-project

# The app and venv stay root-owned and read-only to the runtime user.
COPY app ./app
USER api

ENV PORT=8080
EXPOSE 8080
CMD ["sh", "-c", "/app/.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
