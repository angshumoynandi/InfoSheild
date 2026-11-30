# ============================================================
# InfoShield — Hugging Face Spaces Dockerfile
# ============================================================
# HF Spaces rules this file must follow:
#   • Expose port 7860 (HF reverse-proxy hard-requirement)
#   • Run as a non-root user called "user" with UID 1000
#   • HOME must be /home/user  (writable by that user)
# ============================================================

# --- Base image ---
# python:3.11-slim keeps the image small while matching local dev Python.
FROM python:3.11-slim

# --- System dependencies ---
# gcc / g++ are needed to compile scikit-learn C extensions on first install.
# libgomp1 is the OpenMP runtime that joblib uses for parallelism.
RUN apt-get update && apt-get install -y --no-install-recommends \
        gcc \
        g++ \
        libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# --- Create the non-root user HF Spaces requires ---
RUN useradd -m -u 1000 user
USER user

# Working directory (writable by "user")
WORKDIR /home/user/app

# --- Install Python dependencies ---
# Copy only requirements first so Docker caches this layer independently
# of source-code changes — rebuilds are much faster.
COPY --chown=user requirements.txt ./
RUN pip install --no-cache-dir --upgrade pip \
 && pip install --no-cache-dir -r requirements.txt

# --- Copy the rest of the project ---
# .dockerignore excludes .venv, __pycache__, screenshots, etc.
COPY --chown=user . .

# --- Create writable runtime directories ---
# Docker layers are read-only by default; these dirs are written at runtime
# (feedback.db, user_feedback.json, updated .joblib model).
RUN mkdir -p datasets storage models

# --- Expose the port HF Spaces expects ---
EXPOSE 7860

# --- Health check (optional but useful) ---
# Docker will mark the container unhealthy if /health stops responding.
HEALTHCHECK --interval=60s --timeout=10s --start-period=30s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:7860/health')" \
    || exit 1

# --- Start the server ---
# --workers 1   : InfoShield engine uses an in-memory singleton + file locks;
#                 multiple workers would split state and corrupt the model.
# --timeout-keep-alive 75 : keeps HF's load-balancer connections alive.
CMD ["uvicorn", "src.server:app", \
     "--host", "0.0.0.0", \
     "--port", "7860", \
     "--workers", "1", \
     "--timeout-keep-alive", "75"]
