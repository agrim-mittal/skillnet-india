"""API tests: authentication, role-based authorisation, assistant fallback.  Run: python -m pytest tests -q"""
import os
import tempfile

os.environ["USERS_DB"] = os.path.join(tempfile.mkdtemp(), "users.db")
os.environ["JWT_SECRET"] = "test-secret-0123456789-abcdefghijklmnopqrstuvwxyz"
os.environ["GOV_INVITE_CODE"] = "GOV-2026"
os.environ["EMAIL_DOMAIN_CHECK"] = "0"   # no live DNS in tests; the MX check is tested with a stub below
os.environ.pop("ANTHROPIC_API_KEY", None); os.environ.pop("OPENAI_API_KEY", None)

from fastapi.testclient import TestClient  # noqa: E402
from backend.app.main import app  # noqa: E402

c = TestClient(app)


def login(email, pw="Demo@123"):
    r = c.post("/api/auth/login", json={"email": email, "password": pw})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_health_is_public():
    r = c.get("/api/health")
    assert r.status_code == 200 and r.json()["auth"] == "jwt"


def test_demo_accounts_and_me():
    h = login("student@skillnet.in")
    me = c.get("/api/auth/me", headers=h).json()
    assert me["role"] == "student" and "career" in me["pages"] and "priority" not in me["pages"]


def test_wrong_password_and_lockout():
    for _ in range(5):
        assert c.post("/api/auth/login", json={"email": "industry@skillnet.in", "password": "nope"}).status_code == 401
    assert c.post("/api/auth/login", json={"email": "industry@skillnet.in", "password": "Demo@123"}).status_code == 429


def test_register_student_and_password_rules():
    base = {"name": "Asha", "email": "asha@x.in", "role": "student", "state": "Punjab"}
    assert c.post("/api/auth/register", json={**base, "password": "short"}).status_code == 400
    assert c.post("/api/auth/register", json={**base, "password": "longbutnodigits"}).status_code == 400
    r = c.post("/api/auth/register", json={**base, "email": "Asha@X.in", "password": "Learn2026"})
    assert r.status_code == 200 and r.json()["user"]["email"] == "asha@x.in"
    assert c.post("/api/auth/register", json={**base, "password": "Learn2026"}).status_code == 409


def test_blank_fields_are_rejected_with_a_message():
    ok = {"name": "Ravi", "email": "ravi@thapar.edu", "password": "Learn2026", "role": "student", "state": "Punjab"}
    for field, value in [("name", ""), ("name", "   "), ("email", ""), ("password", ""), ("state", "")]:
        r = c.post("/api/auth/register", json={**ok, field: value})
        assert r.status_code == 400 and r.json()["detail"], (field, r.text)
    r = c.post("/api/auth/register", json={**ok, "role": "industry", "organisation": ""})
    assert r.status_code == 400 and "organisation" in r.json()["detail"]
    for body in [{"email": "", "password": ""}, {"email": "student@skillnet.in", "password": ""}, {"email": "", "password": "Demo@123"}]:
        r = c.post("/api/auth/login", json=body)
        assert r.status_code == 400 and "Enter" in r.json()["detail"]


def test_bad_email_formats_are_rejected():
    ok = {"name": "Ravi", "password": "Learn2026", "role": "student", "state": "Punjab"}
    for bad in ["ravi", "ravi@", "@gmail.com", "ravi@gmail", "ravi@@gmail.com", "ra vi@gmail.com", "ravi..k@gmail.com", ".ravi@gmail.com",
                "ravi@-gmail.com", "ravi@gmail.c", "ravi@gmail.123", "ravi@mailinator.com", "ravi@yopmail.com", "ravi@example.com",
                "ravi@site.test", "ravi@gmial.com"]:
        r = c.post("/api/auth/register", json={**ok, "email": bad})
        assert r.status_code == 400, (bad, r.text)
    assert "gmail.com" in c.post("/api/auth/register", json={**ok, "email": "ravi@gmial.com"}).json()["detail"]
    assert c.post("/api/auth/login", json={"email": "not-an-email", "password": "x1234567"}).status_code == 400


def test_domain_without_mail_server_is_rejected(monkeypatch):
    from backend.app import auth
    monkeypatch.setattr(auth, "domain_accepts_mail", lambda d: d != "qwzxkjhrandom.com")
    ok = {"name": "Ravi", "password": "Learn2026", "role": "student", "state": "Punjab"}
    r = c.post("/api/auth/register", json={**ok, "email": "ravi@qwzxkjhrandom.com"})
    assert r.status_code == 400 and "can't receive email" in r.json()["detail"]
    monkeypatch.setattr(auth, "domain_accepts_mail", lambda d: None)   # DNS unreachable: don't block sign-ups
    assert c.post("/api/auth/register", json={**ok, "email": "ravi2@somecollege.ac.in"}).status_code == 200


def test_government_needs_invite_code():
    body = {"name": "Officer", "email": "o@gov.in", "password": "Policy2026", "role": "government", "organisation": "Skill Mission", "state": "Punjab"}
    assert c.post("/api/auth/register", json=body).status_code == 403
    assert c.post("/api/auth/register", json={**body, "invite_code": "wrong"}).status_code == 403
    assert c.post("/api/auth/register", json={**body, "invite_code": "GOV-2026"}).status_code == 200


def test_endpoints_need_login():
    assert c.get("/api/gap?state=Punjab").status_code == 401
    assert c.post("/api/simulate", json={"state": "Punjab", "skill": "solar", "trainees": 100}).status_code == 401
    assert c.get("/api/gap?state=Punjab", headers={"Authorization": "Bearer not-a-token"}).status_code == 401


def test_role_permissions():
    stu, col, gov = login("student@skillnet.in"), login("college@skillnet.in"), login("govt@skillnet.in")
    sim = {"state": "Punjab", "skill": "solar", "trainees": 1000}
    assert c.post("/api/optimise", json={"budget_inr": 1e9}, headers=stu).status_code == 403
    assert c.post("/api/optimise", json={"budget_inr": 1e9}, headers=col).status_code == 403
    assert c.post("/api/optimise", json={"budget_inr": 1e9}, headers=gov).status_code == 200
    assert c.post("/api/simulate", json=sim, headers=stu).status_code == 403
    assert c.post("/api/simulate", json=sim, headers=col).status_code == 200
    assert c.post("/api/career", json={"role": "electrician", "skills": []}, headers=stu).status_code == 200
    assert c.get("/api/gap?state=Punjab", headers=stu).status_code == 200


def test_assistant_without_llm_tells_app_to_fall_back():
    r = c.post("/api/assistant", json={"question": "hi"}, headers=login("college@skillnet.in"))
    assert r.status_code == 503
