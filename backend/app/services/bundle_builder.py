"""
Deterministic AI Video Generator Kit builder.

Mirrors frontend/src/lib/bundle/compile.ts. Both are checked against
shared/fixtures/bundle-golden.json, so a change to one needs the same change to the other.
"""

from __future__ import annotations

import hashlib
import io
import json
import math
import re
import zipfile
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

from app.core.config import settings

BUNDLE_SCHEMA_VERSION = "1.1.0"

BRAND_TOKENS: dict[str, dict[str, str]] = {
    "light": {
        "ground": "#f3f2eb", "surface": "#fbfbf7", "raised": "#e7e6de", "ink": "#161713",
        "ink-body": "#3a3d34", "ink-muted": "#4e5248", "line": "#ddd9cc", "edge": "#cfcab8",
        "accent": "#7a4e0d", "accent-ink": "#fffaf3", "danger": "#8f1d1d", "ok": "#145c45",
    },
    "dark": {
        "ground": "#0e0f0c", "surface": "#171814", "raised": "#21231d", "ink": "#f2f3ee",
        "ink-body": "#c6c8bf", "ink-muted": "#9aa094", "line": "#2c2e28", "edge": "#3d4038",
        "accent": "#e4b15a", "accent-ink": "#1a140c", "danger": "#ffb4a8", "ok": "#b7e0c8",
    },
}

AI_BADGE_AR = "مولّد بالذكاء الاصطناعي"
AI_BADGE_EN = "AI-generated"
HUMAN_BADGE_AR = "بإشراف مصطفى"
HUMAN_BADGE_EN = "Human-supervised"

ZIP_ENTRY_DATE = (1980, 1, 1, 0, 0, 0)

def negative_line(no_glasses: bool, no_neon: bool) -> str:
    """Same as negativeLine in compile.ts: glasses and neon drop out when the preset allows them."""
    parts = [
        no_glasses and "glasses, eyewear",
        no_neon and "blue neon, purple neon, cyberpunk lighting",
        "off-palette accent colors, logos other than the supplied Role Lens",
    ]
    return "Negative: " + ", ".join(x for x in parts if x) + "."


@dataclass(frozen=True)
class BundleAssets:
    role_lens_svg: str
    drone_svg: str
    wordmark_light_svg: str
    wordmark_dark_svg: str
    tokens_css: str


# ---------------------------------------------------------------- formatting helpers


def fmt(value: Any) -> str:
    """String conversion matching JavaScript template literals for JSON-sourced values."""
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, float):
        if math.isfinite(value) and value.is_integer():
            return str(int(value))
        return repr(value)
    if isinstance(value, list):
        return ", ".join(fmt(v) for v in value)
    return str(value)


def format_value(value: Any) -> str:
    return fmt(value)


def to_json(value: Any) -> str:
    return json.dumps(value, indent=2, ensure_ascii=False) + "\n"


def lines(*items: Any) -> str:
    return "\n".join(i for i in items if isinstance(i, str)) + "\n"


# ---------------------------------------------------------------- schema


@lru_cache(maxsize=1)
def load_schema() -> dict[str, Any]:
    return json.loads((Path(settings.shared_dir) / "blueprint-schema.json").read_text("utf-8"))


def parameter_sheet(domain: str, values: dict[str, Any]) -> str:
    d = next(x for x in load_schema()["domains"] if x["key"] == domain)
    blocks = []
    for g in d["groups"]:
        out = [f"[{g['title']}]"]
        for f in g["fields"]:
            unit = f.get("unit") or ""
            suffix = "" if unit in ("", "f/") else f" {unit}"
            prefix = "f/" if unit == "f/" else ""
            out.append(f"- {f['label']}: {prefix}{format_value(values.get(f['key']))}{suffix}")
        blocks.append("\n".join(out))
    return "\n".join(blocks)


def apply_guardrails(preset: dict[str, Any], canonical: dict[str, Any] | None = None) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Forces guardrail values (and read-only values when a canonical preset is given)."""
    nxt = json.loads(json.dumps(preset))
    violations: list[dict[str, Any]] = []
    for d in load_schema()["domains"]:
        values = nxt.setdefault(d["key"], {})
        for g in d["groups"]:
            for f in g["fields"]:
                gr = f.get("guardrail") or {}
                cur = values.get(f["key"])
                enforced = cur
                if "equals" in gr:
                    enforced = gr["equals"]
                elif f.get("readOnly") and canonical is not None:
                    enforced = canonical[d["key"]].get(f["key"])
                if isinstance(enforced, (int, float)) and not isinstance(enforced, bool):
                    if "max" in gr:
                        enforced = min(enforced, gr["max"])
                    if "min" in gr:
                        enforced = max(enforced, gr["min"])
                if json.dumps(enforced) != json.dumps(cur):
                    violations.append({
                        "domain": d["key"], "key": f["key"], "label": f["label"],
                        "reason": gr.get("reason", "Synced read-only value."),
                        "found": cur, "enforced": enforced,
                    })
                    values[f["key"]] = enforced
    return nxt, violations


# ---------------------------------------------------------------- captions


def _split_time(sec: float) -> tuple[int, int, int, int]:
    total_ms = math.floor(sec * 1000 + 0.5)
    ms = total_ms % 1000
    total_sec = (total_ms - ms) // 1000
    return total_sec // 3600, (total_sec % 3600) // 60, total_sec % 60, ms


def format_vtt_time(sec: float) -> str:
    h, m, s, ms = _split_time(sec)
    return f"{h:02d}:{m:02d}:{s:02d}.{ms:03d}"


def format_srt_time(sec: float) -> str:
    h, m, s, ms = _split_time(sec)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def wrap_caption(text: str, max_chars: int) -> list[str]:
    words = [w for w in re.split(r"\s+", text) if w]
    out: list[str] = []
    current = ""
    for word in words:
        candidate = f"{current} {word}" if current else word
        if current and len(candidate) > max_chars:
            out.append(current)
            current = word
        else:
            current = candidate
    if current:
        out.append(current)
    return out


def build_vtt(segments: list[dict[str, Any]], max_chars: int) -> str:
    blocks = [
        f"{format_vtt_time(s['startSec'])} --> {format_vtt_time(s['endSec'])}\n"
        + "\n".join(wrap_caption(s["spokenText"], max_chars))
        for s in segments
    ]
    return "WEBVTT\n\n" + "\n\n".join(blocks) + "\n"


def build_srt(segments: list[dict[str, Any]], max_chars: int) -> str:
    blocks = [
        f"{i + 1}\n{format_srt_time(s['startSec'])} --> {format_srt_time(s['endSec'])}\n"
        + "\n".join(wrap_caption(s["spokenText"], max_chars))
        for i, s in enumerate(segments)
    ]
    return "\n\n".join(blocks) + "\n"


# ---------------------------------------------------------------- governance


def role_lens_file_name(lens: str) -> str:
    if lens == "all":
        return "complete-experience-hover.svg"
    if lens == "solution-architect":
        return "solution-architect-hover.svg"
    return "technical-lead-hover.svg"


def drone_file_name(lens: str) -> str:
    return f"drone-{lens}.svg"


def lesson_governance(lesson: dict[str, Any]) -> dict[str, Any]:
    signoff = lesson.get("reviewerSignoff") or {}
    signed = bool(signoff.get("approvedBy") and signoff.get("approvedAt"))
    human = lesson.get("contentSource") == "human-supervised" and signed
    return {
        "declaredContentSource": lesson.get("contentSource"),
        "effectiveContentSource": "human-supervised" if human else "ai-generated",
        "downgradedReason": (
            "Declared human-supervised without a reviewer sign-off."
            if lesson.get("contentSource") == "human-supervised" and not signed
            else None
        ),
        "recommendedPresenter": "primary-human-stylized-3d" if human else "secondary-cartoon-3d",
        "badgeAr": HUMAN_BADGE_AR if human else AI_BADGE_AR,
        "badgeEn": HUMAN_BADGE_EN if human else AI_BADGE_EN,
    }


def themes_for(preset: dict[str, Any]) -> list[str]:
    mode = preset["background"]["themeExportMode"]
    if mode == "light":
        return ["light"]
    if mode == "dark":
        return ["dark"]
    return ["light", "dark"]


def _palette_line(theme: str) -> str:
    t = BRAND_TOKENS[theme]
    return (
        f"Palette ({theme}, brand-kit tokens only): ground {t['ground']}, surface {t['surface']}, "
        f"raised {t['raised']}, ink {t['ink']}, line {t['line']}, edge {t['edge']}, accent {t['accent']}, "
        f"ok {t['ok']}, danger {t['danger']}."
    )


# ---------------------------------------------------------------- prompts


def compile_prompts(preset: dict[str, Any]) -> dict[str, str]:
    p = preset["primaryChar"]
    s = preset["secondaryChar"]
    b = preset["background"]
    dlg = preset["dialogueTheme"]
    d = preset["droneDesign"]
    f = fmt
    out: dict[str, str] = {}

    out["prompts/primary-presenter.prompt.txt"] = lines(
        f"Semi-realistic stylized 3D presenter modeled strictly after portrait {f(p['portraitReferenceFile'])} (likeness lock {f(p['likenessLockStrength'])}).",
        "STRICT: no glasses or eyewear of any kind." if p["noGlassesEnforced"] else "Wears glasses, as set for this presenter.",
        f"Wardrobe: {f(p['garmentType'])} in {f(p['garmentColorHex'])}, understated and dark.",
        f"Camera: {f(p['aspectRatio'])}, {f(p['shotType'])}, {f(p['focalLengthMm'])}mm, subject center X {f(p['subjectCenterXPercent'])}%, eye line Y {f(p['eyeLineYPercent'])}%.",
        f"Render target: {f(p['renderTarget'])}. Rig: {f(p['rigStandard'])}, compatible with {f(dlg['visemeStandard'])}.",
        f"Content-source badge: \"{f(p['badgeTextAr'])}\" / \"{f(p['badgeTextEn'])}\". Use only for reviewed lessons.",
        negative_line(p["noGlassesEnforced"], b["forbidBluePurpleNeon"]),
        "",
        "Parameter sheet:",
        parameter_sheet("primaryChar", p),
    )

    garment = p["garmentColorHex"] if s["syncWardrobeWithPrimary"] else s["garmentColorHex"]
    wardrobe = f"synced with primary ({f(p['garmentType'])})" if s["syncWardrobeWithPrimary"] else "independent"
    out["prompts/secondary-avatar.prompt.txt"] = lines(
        f"Adult educator cartoon-styled 3D avatar derived from portrait {f(p['portraitReferenceFile'])}; inherits facial proportions: {f(s['inheritProportionsFromPrimary'])}.",
        f"Exaggeration capped at {f(s['exaggerationCap'])} (max 0.25). Never a children's mascot.",
        "STRICT: no glasses or eyewear of any kind." if s["noGlassesEnforced"] else "Wears glasses, as set for this avatar.",
        f"Wardrobe: {wardrobe} in {f(garment)}.",
        s["syncCameraWithPrimary"]
        and f"Camera synced with primary: {f(p['aspectRatio'])}, {f(p['shotType'])}, {f(p['focalLengthMm'])}mm, X {f(p['subjectCenterXPercent'])}%, eye line Y {f(p['eyeLineYPercent'])}%.",
        s["syncRigWithPrimary"] and f"Rig synced with primary: {f(p['rigStandard'])}, compatible with {f(dlg['visemeStandard'])}.",
        f"Content-source badge: \"{f(s['badgeTextAr'])}\" / \"{f(s['badgeTextEn'])}\". Mandatory for AI pipeline output and unreviewed drafts.",
        negative_line(s["noGlassesEnforced"], b["forbidBluePurpleNeon"]),
        "",
        "Parameter sheet:",
        parameter_sheet("secondaryChar", s),
    )

    for theme in themes_for(preset):
        kelvin = b["keyLightKelvinLightTheme"] if theme == "light" else b["keyLightKelvinDarkTheme"]
        out[f"prompts/background-{theme}.prompt.txt"] = lines(
            f"{'Light' if theme == 'light' else 'Dark'} theme studio, preset {f(b['studioPreset'])}.",
            _palette_line(theme),
            f"Key light {f(kelvin)}K at {f(b['keyLightAngleDeg'])} degrees, fill ratio {f(b['fillLightRatio'])}, ambient occlusion {f(b['ambientOcclusionStrength'])}, f/{f(b['apertureFStop'])}, blur {f(b['backgroundBlurPx'])}px, vignette {f(b['vignetteOpacity'])}.",
            f"Keep clear: diagram zone from X {f(b['diagramZoneXPercent'])}% (width {f(b['diagramZoneWidthPercent'])}%), bottom {f(b['captionSafeBottomPercent'])}% for captions, top {f(b['topChromeSafePercent'])}% for chrome.",
            b["forbidBluePurpleNeon"] and "STRICT: zero blue or purple neon light anywhere in frame.",
            negative_line(p["noGlassesEnforced"] and s["noGlassesEnforced"], b["forbidBluePurpleNeon"]),
            "",
            "Parameter sheet:",
            parameter_sheet("background", b),
        )

    out["prompts/dialogue-style.prompt.txt"] = lines(
        f"Register: {f(dlg['dialectStyle'])}. Persona: {f(dlg['teachingPersona'])}. Pacing {f(dlg['pacingWpm'])} wpm. Structure: {f(dlg['pedagogicalStructure'])}.",
        dlg["forbidSalesFiller"] and "No sales filler, hype or calls to action.",
        f"Typography: Arabic {f(dlg['arabicFont'])}, Latin {f(dlg['latinFont'])}, code {f(dlg['monoFont'])}; default direction {f(dlg['defaultDirection'])}.",
        f"Audio: {f(dlg['audioPath'])}. Alignment: {f(dlg['forcedAlignmentTool'])}. Visemes: {f(dlg['visemeStandard'])}.",
        dlg["forbidUnauthorizedVoiceClone"] and "STRICT: never clone a voice without written consent.",
        dlg["separateAudioCaptionsLipsync"] and "Script, audio, captions and lip-sync cues are separate tracks.",
        "",
        "Parameter sheet:",
        parameter_sheet("dialogueTheme", dlg),
    )

    ring = ", bronze equatorial ring" if d["equatorialRingAccent"] else ""
    out["prompts/drone-overlay.prompt.txt"] = lines(
        f"Companion drone ({f(d['bodyFormFactor'])}, {f(d['shellFinish'])}, {f(d['scalePercentOfFrame'])}% of frame width) anchored at X {f(d['anchorXPercent'])}%, Y {f(d['anchorYPercent'])}%, at least {f(d['minHeadClearancePercent'])}% above the presenter's head.",
        f"Front lens shows the exact unmodified Role Lens SVG \"{f(d['activeLens'])}\" from brand-kit {f(d['brandKitCommitRef'])} (brand-assets/original-role-lens.svg).",
        f"Shell {f(d['shellHexLight'])} (light) / {f(d['shellHexDark'])} (dark), bezel {f(d['bezelHex'])}, thrusters {f(d['thrusterStyle'])}{ring}.",
        f"Motion: calm hover +/-{f(d['idleHoverAmplitudePx'])}px over {f(d['idleHoverPeriodSec'])}s, yaw tracking +/-{f(d['presenterYawTrackingDeg'])} degrees, concept cue nod {f(d['conceptCueNodDeg'])} degrees.",
        d["returnToCalmIdleDuringSpeech"] and "Return to calm idle while the presenter explains.",
        f"Lens switch {f(d['switchTransitionMs'])}ms {f(d['switchTransitionEasing'])} ({f(d['switchTransitionOrigin'])}).",
        d["reducedMotionStaticLens"] and "Reduced motion: static lens, no hover.",
        d["exportStillFrameAlternative"] and "Also export a still-frame alternative.",
        negative_line(p["noGlassesEnforced"] and s["noGlassesEnforced"], b["forbidBluePurpleNeon"]),
        "",
        "Parameter sheet:",
        parameter_sheet("droneDesign", d),
    )
    return out


def _compile_treatments(preset: dict[str, Any]) -> dict[str, str]:
    out: dict[str, str] = {}
    for presenter in ("primary", "secondary"):
        for theme in themes_for(preset):
            human = presenter == "primary"
            char = preset["primaryChar"] if human else preset["secondaryChar"]
            out[f"treatments/{presenter}-{theme}.json"] = to_json({
                "id": f"{presenter}-{theme}",
                "presenter": "primary-human-stylized-3d" if human else "secondary-cartoon-3d",
                "allowedContentSource": "human-supervised" if human else "ai-generated",
                "badgeAr": char["badgeTextAr"],
                "badgeEn": char["badgeTextEn"],
                "theme": theme,
                "tokens": BRAND_TOKENS[theme],
                "keyLightKelvin": (
                    preset["background"]["keyLightKelvinLightTheme"]
                    if theme == "light"
                    else preset["background"]["keyLightKelvinDarkTheme"]
                ),
                "prompts": {
                    "presenter": "prompts/primary-presenter.prompt.txt" if human else "prompts/secondary-avatar.prompt.txt",
                    "background": f"prompts/background-{theme}.prompt.txt",
                    "drone": "prompts/drone-overlay.prompt.txt",
                    "dialogue": "prompts/dialogue-style.prompt.txt",
                },
                "brandAssets": {
                    "roleLens": "brand-assets/original-role-lens.svg",
                    "drone": f"brand-assets/{drone_file_name(preset['droneDesign']['activeLens'])}",
                    "wordmark": f"brand-assets/wordmark-compact-{theme}.svg",
                },
                "reducedMotionVariant": preset["droneDesign"]["reducedMotionStaticLens"],
                "stillFrameVariant": preset["droneDesign"]["exportStillFrameAlternative"],
            })
    return out


# ---------------------------------------------------------------- bundle


def load_assets(preset: dict[str, Any], brand_dir: Path | None = None) -> BundleAssets:
    base = Path(brand_dir or settings.brand_kit_dir)
    lens = preset["droneDesign"]["activeLens"]

    def read(rel: str) -> str:
        return (base / rel).read_text("utf-8")

    return BundleAssets(
        role_lens_svg=read(f"original/logos/{role_lens_file_name(lens)}"),
        drone_svg=read(f"derived/drone/{drone_file_name(lens)}"),
        wordmark_light_svg=read("derived/wordmark-compact-light.svg"),
        wordmark_dark_svg=read("derived/wordmark-compact-dark.svg"),
        tokens_css=read("original/theme-colors.css"),
    )


def compile_bundle_files(
    preset: dict[str, Any],
    lesson: dict[str, Any] | None,
    assets: BundleAssets,
    treatments: bool = False,
) -> dict[str, str]:
    files: dict[str, str] = {}
    lens = preset["droneDesign"]["activeLens"]

    files["blueprint/preset.json"] = to_json(preset)
    files["blueprint/tokens.css"] = assets.tokens_css
    files["blueprint/tokens.json"] = to_json(BRAND_TOKENS)
    files.update(compile_prompts(preset))

    if lesson is not None:
        gov = lesson_governance(lesson)
        segments = [
            seg
            for c in lesson.get("concepts", [])
            for seg in ((c.get("videoMeta") or {}).get("scriptSegments") or [])
        ]
        dlg = preset["dialogueTheme"]
        files["lesson/lesson-metadata.json"] = to_json({
            "lessonId": lesson["id"],
            "slug": lesson["slug"],
            "titleAr": lesson["titleAr"],
            "titleEn": lesson["titleEn"],
            "kind": lesson["kind"],
            "activeLens": lesson["activeLens"],
            "contentSource": gov["effectiveContentSource"],
            "declaredContentSource": gov["declaredContentSource"],
            "governanceNote": gov["downgradedReason"],
            "recommendedPresenter": gov["recommendedPresenter"],
            "badgeAr": gov["badgeAr"],
            "badgeEn": gov["badgeEn"],
            "audioPath": dlg["audioPath"],
            "synthesizedAudioDisclosed": dlg["audioPath"] == "path-b-synthesized-script"
            and bool(preset["primaryChar"]["discloseSynthesizedAudioIfUsed"]),
            "forbidUnauthorizedVoiceClone": dlg["forbidUnauthorizedVoiceClone"],
            "reviewerSignoff": lesson.get("reviewerSignoff"),
        })
        files["lesson/script.ar.md"] = f"# {lesson['titleAr']}\n\n" + "\n".join(
            f"## {s['shotCode']} ({fmt(s['startSec'])}s - {fmt(s['endSec'])}s) | Drone: `{s['droneCue']}` | Expression: `{s['expression']}`\n"
            f"> {s['spokenText']}\n\n*Visual:* {s['visualNote']}\n"
            for s in segments
        )
        if "vtt" in dlg["exportSubtitleFormats"]:
            files["lesson/captions.ar.vtt"] = build_vtt(segments, dlg["maxCharsPerCaptionLine"])
        if "srt" in dlg["exportSubtitleFormats"]:
            files["lesson/captions.ar.srt"] = build_srt(segments, dlg["maxCharsPerCaptionLine"])
        files["lesson/lipsync-cues.json"] = to_json({
            "lessonId": lesson["id"],
            "rigStandard": preset["primaryChar"]["rigStandard"],
            "visemeStandard": dlg["visemeStandard"],
            "forcedAlignmentTool": dlg["forcedAlignmentTool"],
            "cues": [
                {
                    "shotCode": s["shotCode"],
                    "tStart": s["startSec"],
                    "tEnd": s["endSec"],
                    "expression": s["expression"],
                    "droneState": s["droneCue"],
                    "text": s["spokenText"],
                }
                for s in segments
            ],
        })

    if treatments:
        files.update(_compile_treatments(preset))

    files["brand-assets/original-role-lens.svg"] = assets.role_lens_svg
    files[f"brand-assets/{drone_file_name(lens)}"] = assets.drone_svg
    files["brand-assets/wordmark-compact-light.svg"] = assets.wordmark_light_svg
    files["brand-assets/wordmark-compact-dark.svg"] = assets.wordmark_dark_svg
    return files


def sha256_hex(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def build_manifest(files: dict[str, str], preset: dict[str, Any], lesson: dict[str, Any] | None) -> dict[str, Any]:
    gov = lesson_governance(lesson) if lesson is not None else None
    dlg = preset["dialogueTheme"]
    return {
        "schemaVersion": BUNDLE_SCHEMA_VERSION,
        "platform": "learn.mostafaelsheikh.com",
        "presetId": preset["id"],
        "presetVersion": preset["version"],
        "presetUpdatedAt": preset["updatedAt"],
        "lessonSlug": lesson["slug"] if lesson is not None else None,
        "themes": themes_for(preset),
        "governance": {
            "contentSource": gov["effectiveContentSource"] if gov else None,
            "recommendedPresenter": gov["recommendedPresenter"] if gov else None,
            "badgeAr": gov["badgeAr"] if gov else None,
            "badgeEn": gov["badgeEn"] if gov else None,
            "audioPath": dlg["audioPath"],
            "forbidUnauthorizedVoiceClone": dlg["forbidUnauthorizedVoiceClone"],
            "separateAudioCaptionsLipsync": dlg["separateAudioCaptionsLipsync"],
            "enforceBrandTokensOnly": preset["background"]["enforceBrandTokensOnly"],
            "forbidBluePurpleNeon": preset["background"]["forbidBluePurpleNeon"],
            "useExactBrandKitSvgPaths": preset["droneDesign"]["useExactBrandKitSvgPaths"],
            "brandKitCommitRef": preset["droneDesign"]["brandKitCommitRef"],
        },
        "checksums": {path: sha256_hex(content) for path, content in files.items()},
    }


def build_video_kit_zip(
    preset: dict[str, Any],
    lesson: dict[str, Any] | None = None,
    treatments: bool = False,
    assets: BundleAssets | None = None,
) -> bytes:
    """Builds the kit zip. The same input always gives the same bytes."""
    preset, _ = apply_guardrails(preset)
    assets = assets or load_assets(preset)
    files = compile_bundle_files(preset, lesson, assets, treatments)
    manifest = build_manifest(files, preset, lesson)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for path, content in [("manifest.json", to_json(manifest)), *files.items()]:
            info = zipfile.ZipInfo(path, date_time=ZIP_ENTRY_DATE)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            zf.writestr(info, content.encode("utf-8"))
    return buf.getvalue()
