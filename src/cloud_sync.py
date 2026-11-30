"""
cloud_sync.py — Hugging Face Hub synchronisation for InfoShield.

Responsibilities:
  • On startup  : pull the latest runtime-state files (model, feedback DB,
                  feedback JSON) from the private HF Dataset repo so the
                  Space always boots with the most-recent learned state.
  • During run  : expose `mark_dirty()` so engine.py / database.py can
                  signal that something has changed on disk.
  • Background  : a daemon thread wakes up every SYNC_INTERVAL seconds and,
                  if the dirty-flag is set, pushes all state files back to HF.
  • On shutdown : one final push so the last feedback is never lost.

Environment variables (all optional — module is a no-op when unset so
local development works without any HF credentials):
  HF_TOKEN          — HF write token (create at hf.co/settings/tokens)
  HF_DATASET_REPO   — repo id of the private Dataset repo,
                      e.g. "angshumoynandi/infoshield-memory"
  SYNC_INTERVAL     — seconds between background pushes (default 300 = 5 min)
"""

import os
import threading
import time
import logging
from pathlib import Path

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Configuration — read from environment at import time
# ---------------------------------------------------------------------------
HF_TOKEN: str | None = os.getenv("HF_TOKEN")
HF_DATASET_REPO: str | None = os.getenv("HF_DATASET_REPO")
SYNC_INTERVAL: int = int(os.getenv("SYNC_INTERVAL", "300"))  # seconds

# Project root (two levels up from this file: src/ → project root)
BASE_DIR = Path(__file__).resolve().parent.parent

# Files that must be synced to/from the HF Dataset repo.
# Keys are the local paths (relative to BASE_DIR); values are the filenames
# stored in the HF repo root.
STATE_FILES: dict[str, str] = {
    "datasets/user_feedback.json": "user_feedback.json",
    "storage/feedback.db":         "feedback.db",
    "models/infoshield_active.joblib": "infoshield_active.joblib",
}

# Internal dirty flag + lock
_dirty = False
_dirty_lock = threading.Lock()
_sync_thread: threading.Thread | None = None
_stop_event = threading.Event()

# ---------------------------------------------------------------------------
# Public helpers
# ---------------------------------------------------------------------------

def is_configured() -> bool:
    """Return True only when both HF_TOKEN and HF_DATASET_REPO are set."""
    return bool(HF_TOKEN and HF_DATASET_REPO)


def mark_dirty() -> None:
    """
    Call this whenever a state file changes on disk (after every feedback
    write or model retrain).  The background thread will pick it up within
    SYNC_INTERVAL seconds.
    """
    global _dirty
    if not is_configured():
        return
    with _dirty_lock:
        _dirty = True


# ---------------------------------------------------------------------------
# Core sync operations
# ---------------------------------------------------------------------------

def sync_from_hub() -> None:
    """
    Download all STATE_FILES from the HF Dataset repo to local disk.
    Missing files in the repo are skipped (first-boot or not yet uploaded).
    Call once at startup before the engine is initialised.
    """
    if not is_configured():
        logger.info("cloud_sync: HF credentials not set — skipping pull.")
        return

    try:
        from huggingface_hub import hf_hub_download, HfApi
        from huggingface_hub.utils import EntryNotFoundError, RepositoryNotFoundError
    except ImportError:
        logger.warning("cloud_sync: huggingface_hub not installed — skipping pull.")
        return

    logger.info("cloud_sync: Pulling state from %s …", HF_DATASET_REPO)
    api = HfApi(token=HF_TOKEN)

    for local_rel, hf_filename in STATE_FILES.items():
        local_path = BASE_DIR / local_rel
        local_path.parent.mkdir(parents=True, exist_ok=True)

        try:
            downloaded = hf_hub_download(
                repo_id=HF_DATASET_REPO,
                repo_type="dataset",
                filename=hf_filename,
                token=HF_TOKEN,
                local_dir=str(local_path.parent),
                local_dir_use_symlinks=False,
            )
            # hf_hub_download saves to <local_dir>/<filename>; rename if needed
            downloaded_path = Path(downloaded)
            if downloaded_path != local_path:
                downloaded_path.replace(local_path)
            logger.info("cloud_sync: ✅ pulled %s", local_rel)
        except EntryNotFoundError:
            logger.info("cloud_sync: ℹ️  %s not in repo yet — using local copy.", hf_filename)
        except RepositoryNotFoundError:
            logger.error("cloud_sync: ❌ Repo %s not found. Check HF_DATASET_REPO.", HF_DATASET_REPO)
            break
        except Exception as exc:
            logger.warning("cloud_sync: ⚠️  Could not pull %s: %s", hf_filename, exc)


def flush_to_hub() -> None:
    """
    Upload all STATE_FILES that exist on local disk to the HF Dataset repo.
    Call at shutdown or from the background thread when the dirty flag is set.
    """
    if not is_configured():
        return

    try:
        from huggingface_hub import HfApi
    except ImportError:
        return

    logger.info("cloud_sync: Pushing state to %s …", HF_DATASET_REPO)
    api = HfApi(token=HF_TOKEN)

    for local_rel, hf_filename in STATE_FILES.items():
        local_path = BASE_DIR / local_rel
        if not local_path.exists():
            logger.info("cloud_sync: ℹ️  %s does not exist locally — skipping.", local_rel)
            continue
        try:
            api.upload_file(
                path_or_fileobj=str(local_path),
                path_in_repo=hf_filename,
                repo_id=HF_DATASET_REPO,
                repo_type="dataset",
                token=HF_TOKEN,
                commit_message=f"InfoShield auto-sync: {hf_filename}",
            )
            logger.info("cloud_sync: ✅ pushed %s", local_rel)
        except Exception as exc:
            logger.warning("cloud_sync: ⚠️  Could not push %s: %s", hf_filename, exc)


# ---------------------------------------------------------------------------
# Background sync thread
# ---------------------------------------------------------------------------

def _background_sync_loop() -> None:
    """Daemon loop: every SYNC_INTERVAL seconds push state if dirty."""
    global _dirty
    logger.info("cloud_sync: Background sync thread started (interval=%ds).", SYNC_INTERVAL)
    while not _stop_event.wait(timeout=SYNC_INTERVAL):
        with _dirty_lock:
            should_sync = _dirty
            if should_sync:
                _dirty = False
        if should_sync:
            try:
                flush_to_hub()
            except Exception as exc:
                logger.error("cloud_sync: Background flush failed: %s", exc)
    logger.info("cloud_sync: Background sync thread stopped.")


def start_background_sync() -> None:
    """
    Start the background push thread.  Safe to call multiple times — only
    one thread will run.  Call after `sync_from_hub()` at startup.
    """
    global _sync_thread
    if not is_configured():
        return
    if _sync_thread and _sync_thread.is_alive():
        return
    _stop_event.clear()
    _sync_thread = threading.Thread(
        target=_background_sync_loop,
        name="infoshield-cloud-sync",
        daemon=True,
    )
    _sync_thread.start()


def stop_background_sync() -> None:
    """
    Signal the background thread to stop and wait for it.
    Call at application shutdown (after a final `flush_to_hub()`).
    """
    _stop_event.set()
    if _sync_thread and _sync_thread.is_alive():
        _sync_thread.join(timeout=10)
