import copy
import hashlib
import io
import json
import zipfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core import config
from app.core.config import Settings, validate_settings
from app.core.session import read_session, sign_session
from app.main import app
from app.routers import auth as auth_router
from app.routers import courses as courses_router

FIXTURES = Path(__file__).resolve().parents[2] / "shared" / "fixtures"
SECRET = "s" * 40
OWNER = "owner@example.test"
STUDIO = "https://studio.learn.mostafaelsheikh.com"

client = TestClient(app)


def hdr(role: str, email: str | None = None) -> dict:
    return {"X-Studio-Role": role, "X-Studio-Email": email or f"{role}@example.test"}


def lesson(source="ai-generated", signoff=None, summary="s"):
    data = {"id": "l1", "slug": "l1", "titleAr": "", "titleEn": "", "kind": "standard", "summary": summary,
            "contentSource": source, "concepts": []}
    if signoff:
        data["reviewerSignoff"] = signoff
    return data


def course(*lessons):
    return {"id": "c1", "slug": "c1", "titleAr": "", "titleEn": "", "domain": "AI", "level": "Senior",
            "defaultPresetId": "p", "lessons": list(lessons)}


@pytest.fixture(autouse=True)
def reset(monkeypatch):
    courses_router._COURSES_DB.clear()
    courses_router._SUBMISSIONS_DB.clear()
    monkeypatch.setattr(config.settings, "auth_mode", "dev_header")
    monkeypatch.setattr(config.settings, "app_env", "development")
    yield


# --- dev_header mode -------------------------------------------------------

def test_requests_without_identity_are_anonymous_not_owner():
    assert client.get("/api/courses").status_code == 401
    assert client.post("/api/courses", json=course(lesson())).status_code == 401


def test_dev_header_is_refused_in_production(monkeypatch):
    monkeypatch.setattr(config.settings, "app_env", "production")
    assert client.get("/api/courses", headers=hdr("owner")).status_code == 401
    with pytest.raises(RuntimeError):
        validate_settings(Settings(app_env="production", auth_mode="dev_header"))


def test_oidc_settings_are_validated():
    with pytest.raises(RuntimeError):
        validate_settings(Settings(auth_mode="google_oidc", session_secret="short", google_client_id="x", owner_email=OWNER))
    with pytest.raises(RuntimeError):
        validate_settings(Settings(auth_mode="google_oidc", session_secret=SECRET, google_client_id="", owner_email=OWNER))
    validate_settings(Settings(app_env="production", auth_mode="google_oidc", session_secret=SECRET, google_client_id="x", owner_email=OWNER))


def test_learner_cannot_write_courses():
    assert client.post("/api/courses", json=course(lesson()), headers=hdr("learner")).status_code == 403


def test_author_saves_ai_generated_but_cannot_approve():
    assert client.post("/api/courses", json=course(lesson()), headers=hdr("author")).status_code == 200
    signoff = {"approvedBy": "author@example.test", "approvedAt": "2026-12-21T10:00:00Z"}
    r = client.post("/api/courses", json=course(lesson("human-supervised", signoff)), headers=hdr("author"))
    assert r.status_code == 403


@pytest.mark.parametrize("role", ["owner", "reviewer"])
def test_owner_and_reviewer_approve_in_their_own_name(role):
    mine = {"approvedBy": f"{role}@example.test", "approvedAt": "2026-12-21T10:00:00Z"}
    assert client.post("/api/courses", json=course(lesson("human-supervised", mine)), headers=hdr(role)).status_code == 200
    courses_router._COURSES_DB.clear()
    theirs = {"approvedBy": "someone@example.test", "approvedAt": "2026-12-21T10:00:00Z"}
    assert client.post("/api/courses", json=course(lesson("human-supervised", theirs)), headers=hdr(role)).status_code == 403


def test_human_supervised_needs_a_signoff():
    r = client.post("/api/courses", json=course(lesson("human-supervised")), headers=hdr("owner"))
    assert r.status_code == 422


def test_author_can_resave_but_not_change_reviewed_content():
    signoff = {"approvedBy": "reviewer@example.test", "approvedAt": "2026-12-21T10:00:00Z"}
    reviewed = lesson("human-supervised", signoff)
    assert client.post("/api/courses", json=course(reviewed), headers=hdr("reviewer")).status_code == 200
    # Unchanged reviewed lesson inside a course the author edits elsewhere: allowed.
    assert client.post("/api/courses", json=course(copy.deepcopy(reviewed)), headers=hdr("author")).status_code == 200
    # Changed content that keeps the human-supervised label: refused.
    edited = lesson("human-supervised", signoff, summary="changed")
    assert client.post("/api/courses", json=course(edited), headers=hdr("author")).status_code == 403
    # Changed content relabelled as an unreviewed draft: allowed.
    assert client.post("/api/courses", json=course(lesson(summary="changed")), headers=hdr("author")).status_code == 200


def test_ai_pipeline_output_is_always_ai_generated():
    signoff = {"approvedBy": "ai_pipeline@example.test", "approvedAt": "2026-12-21T10:00:00Z"}
    r = client.post("/api/courses", json=course(lesson("human-supervised", signoff)), headers=hdr("ai_pipeline"))
    assert r.status_code == 403
    r = client.post("/api/courses", json=course(lesson("ai-generated", signoff)), headers=hdr("ai_pipeline"))
    assert r.status_code == 422
    assert client.post("/api/courses", json=course(lesson()), headers=hdr("ai_pipeline")).status_code == 200


def test_learners_submit_as_themselves_and_see_only_their_own():
    base = {"courseId": "c1", "lessonId": "l1", "mode": "manual-upload", "submittedAt": "2026-12-21T10:00:00Z"}
    client.post("/api/courses/submissions", json={**base, "id": "a", "learnerEmail": "x@evil.test"}, headers=hdr("learner", "a@example.test"))
    client.post("/api/courses/submissions", json={**base, "id": "b", "learnerEmail": "b@example.test"}, headers=hdr("learner", "b@example.test"))
    mine = client.get("/api/courses/submissions", headers=hdr("learner", "a@example.test")).json()
    assert [s["id"] for s in mine] == ["a"] and mine[0]["learnerEmail"] == "a@example.test"
    assert len(client.get("/api/courses/submissions", headers=hdr("reviewer")).json()) == 2


def test_hidden_criteria_are_redacted_for_learners():
    req = {"language": "python", "code": "secret_impl()", "criteria": [
        {"id": "v", "kind": "regex-required", "expression": "def ", "label": "Defines a function", "weight": 10},
        {"id": "h", "kind": "regex-required", "expression": "secret_impl", "label": "Uses secret_impl", "hidden": True, "weight": 10},
        {"id": "bad", "kind": "regex-required", "expression": "(", "label": "Broken", "weight": 10},
    ]}
    learner = client.post("/api/evaluator/evaluate", json=req, headers=hdr("learner")).json()["results"]
    assert learner[1] == {"criterionId": "h", "label": "Hidden test 1", "passed": True, "weight": 10, "message": "Passed."}
    assert "secret_impl" not in json.dumps(learner)
    assert learner[2]["passed"] is False and "Invalid pattern" in learner[2]["message"]
    author = client.post("/api/evaluator/evaluate", json=req, headers=hdr("author")).json()["results"]
    assert author[1]["label"] == "Uses secret_impl"


# --- bundles -------------------------------------------------------------

def test_bundle_compile_endpoint_returns_verified_zip():
    data = json.loads((FIXTURES / "bundle-input.json").read_text("utf-8"))
    body = {"preset": data["preset"], "lesson": data["lesson"], "treatments": True}
    assert client.post("/api/bundles/compile", json=body, headers=hdr("learner")).status_code == 403
    r = client.post("/api/bundles/compile", json=body, headers=hdr("author"))
    assert r.status_code == 200 and r.headers["content-type"] == "application/zip"
    assert r.headers["content-disposition"].endswith('_treatments.zip"')
    with zipfile.ZipFile(io.BytesIO(r.content)) as zf:
        manifest = json.loads(zf.read("manifest.json"))
        names = sorted(n for n in zf.namelist() if n != "manifest.json")
        assert sorted(manifest["checksums"]) == names
        for name in names:
            assert manifest["checksums"][name] == hashlib.sha256(zf.read(name)).hexdigest()
    golden = json.loads((FIXTURES / "bundle-golden.json").read_text("utf-8"))
    assert manifest == golden
    assert client.post("/api/bundles/compile", json=body, headers=hdr("author")).content == r.content


# --- google_oidc mode ------------------------------------------------------

@pytest.fixture
def oidc(monkeypatch):
    s = config.settings
    monkeypatch.setattr(s, "auth_mode", "google_oidc")
    monkeypatch.setattr(s, "session_secret", SECRET)
    monkeypatch.setattr(s, "google_client_id", "client-id")
    monkeypatch.setattr(s, "owner_email", OWNER)
    monkeypatch.setattr(s, "role_assignments", json.dumps({"Rev@Example.test": "reviewer", "x@example.test": "owner"}))
    claims = {"iss": "https://accounts.google.com", "email": OWNER, "email_verified": True, "name": "Mostafa ElSheikh"}
    monkeypatch.setattr(auth_router, "verify_google_token", lambda credential: dict(claims))
    return claims


def cookie_for(email: str, **kw) -> dict:
    return {"Cookie": f"ls_session={sign_session({'email': email, 'name': ''}, SECRET, 3600, **kw)}"}


def test_google_sign_in_sets_a_locked_down_cookie(oidc):
    assert client.post("/api/auth/session", json={"credential": "t"}).status_code == 403  # no Origin
    r = client.post("/api/auth/session", json={"credential": "t"}, headers={"Origin": STUDIO})
    assert r.status_code == 200
    assert r.json()["user"]["role"] == "owner"
    set_cookie = r.headers["set-cookie"]
    for part in ("ls_session=", "HttpOnly", "Secure", "SameSite=lax", "Domain=.mostafaelsheikh.com"):
        assert part in set_cookie
    token = set_cookie.split("ls_session=")[1].split(";")[0]
    assert read_session(token, SECRET)["email"] == OWNER


def test_unverified_or_foreign_tokens_are_refused(oidc, monkeypatch):
    monkeypatch.setattr(auth_router, "verify_google_token", lambda c: {**oidc, "email_verified": False})
    assert client.post("/api/auth/session", json={"credential": "t"}, headers={"Origin": STUDIO}).status_code == 401
    monkeypatch.setattr(auth_router, "verify_google_token", lambda c: {**oidc, "iss": "https://evil.example"})
    assert client.post("/api/auth/session", json={"credential": "t"}, headers={"Origin": STUDIO}).status_code == 401

    def bad(_):
        raise ValueError("Wrong audience")

    monkeypatch.setattr(auth_router, "verify_google_token", bad)
    assert client.post("/api/auth/session", json={"credential": "t"}, headers={"Origin": STUDIO}).status_code == 401


def test_session_cookie_drives_roles(oidc):
    assert client.get("/api/auth/me", headers=cookie_for("rev@example.test")).json()["user"]["role"] == "reviewer"
    # ROLE_ASSIGNMENTS can never grant owner.
    assert client.get("/api/auth/me", headers=cookie_for("x@example.test")).json()["user"]["role"] == "learner"
    assert client.get("/api/auth/me", headers=cookie_for("new@example.test")).json()["user"]["role"] == "learner"
    # Dev headers mean nothing in OIDC mode.
    assert client.get("/api/courses", headers=hdr("owner")).status_code == 401


def test_forged_and_expired_cookies_are_refused(oidc):
    good = cookie_for(OWNER)["Cookie"]
    payload, sig = good.split("=", 1)[1].split(".")
    forged = {"Cookie": f"ls_session={payload}.{sig[:-2]}AA"}
    assert client.get("/api/courses", headers=forged).status_code == 401
    expired = cookie_for(OWNER, now=0)
    assert client.get("/api/courses", headers=expired).status_code == 401
    assert client.get("/api/courses", headers=cookie_for(OWNER)).status_code == 200


def test_cookie_writes_need_an_allowed_origin(oidc):
    c = cookie_for(OWNER)
    assert client.post("/api/courses", json=course(lesson()), headers=c).status_code == 403
    assert client.post("/api/courses", json=course(lesson()), headers={**c, "Origin": "https://evil.mostafaelsheikh.com"}).status_code == 403
    assert client.post("/api/courses", json=course(lesson()), headers={**c, "Origin": STUDIO}).status_code == 200
