import hashlib
import io
import json
import zipfile
from datetime import datetime, timezone
from typing import Any


def build_video_kit_zip(preset: dict[str, Any], lesson: dict[str, Any] | None = None) -> bytes:
    """Compiles a deterministic AI Video Generator Kit (.zip) with SHA-256 manifest."""
    files: dict[str, str] = {
        "blueprint/preset.json": json.dumps(preset, indent=2, ensure_ascii=False),
        "blueprint/tokens.json": json.dumps(
            {
                "light": {
                    "ground": "#f3f2eb", "surface": "#fbfbf7", "raised": "#e7e6de",
                    "ink": "#161713", "ink-body": "#3a3d34", "ink-muted": "#4e5248",
                    "line": "#ddd9cc", "edge": "#cfcab8", "accent": "#7a4e0d",
                    "accent-ink": "#fffaf3", "danger": "#8f1d1d", "ok": "#145c45",
                },
                "dark": {
                    "ground": "#0e0f0c", "surface": "#171814", "raised": "#21231d",
                    "ink": "#f2f3ee", "ink-body": "#c6c8bf", "ink-muted": "#9aa094",
                    "line": "#2c2e28", "edge": "#3d4038", "accent": "#e4b15a",
                    "accent-ink": "#1a140c", "danger": "#ffb4a8", "ok": "#b7e0c8",
                },
            },
            indent=2,
        ),
    }

    if lesson is not None:
        files["lesson/lesson-metadata.json"] = json.dumps(lesson, indent=2, ensure_ascii=False)

    checksums = {
        path: hashlib.sha256(content.encode("utf-8")).hexdigest()
        for path, content in files.items()
    }
    manifest = {
        "schemaVersion": "1.0.0",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "platform": "learn.mostafaelsheikh.com",
        "presetId": preset.get("id"),
        "presetVersion": preset.get("version"),
        "lessonSlug": lesson.get("slug") if lesson else None,
        "checksums": checksums,
    }
    files["manifest.json"] = json.dumps(manifest, indent=2)

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for path, content in files.items():
            zf.writestr(path, content)
    return buf.getvalue()
