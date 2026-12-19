import os
import time
import base64
import asyncio
import hashlib
import hmac
import json
import mimetypes
import re
import secrets
import smtplib
from datetime import datetime, timezone, timedelta
from email.message import EmailMessage
from typing import Optional
from urllib.parse import quote
from collections import defaultdict
from fastapi import FastAPI, UploadFile, File, Form, Request, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from dotenv import load_dotenv
import requests

# ── Load environment variables securely ──────────────────────────────────
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(BASE_DIR)

# Load local .env files from backend/.env without overwriting non-empty platform env vars
_existing_key = os.getenv("GEMINI_API_KEY", "").strip()
load_dotenv(dotenv_path=os.path.join(BASE_DIR, ".env"), override=not bool(_existing_key))
load_dotenv(dotenv_path=os.path.join(ROOT_DIR, ".env"), override=False)


def _clean_env(*names: str, default: str = "") -> str:
    for name in names:
        raw = os.getenv(name, "").strip().strip('"').strip("'")
        if raw:
            return raw
    return default


GEMINI_API_KEY = _clean_env("GEMINI_API_KEY")
GEMINI_MODEL_OVERRIDE = _clean_env("GEMINI_MODEL")

OTP_SECRET = (
    os.getenv("OTP_SECRET", "").strip()
    or (hashlib.sha256(f"hc-otp:{GEMINI_API_KEY}".encode()).hexdigest() if GEMINI_API_KEY else secrets.token_hex(32))
)
RESEND_API_KEY = os.getenv("RESEND_API_KEY", "").strip().strip('"').strip("'")
RESEND_FROM = os.getenv("RESEND_FROM", "HealthCatch AI <onboarding@resend.dev>").strip()
SMTP_HOST = os.getenv("SMTP_HOST", "").strip()
SMTP_PORT = int(os.getenv("SMTP_PORT", "587").strip() or "587")
SMTP_USER = os.getenv("SMTP_USER", "").strip()
SMTP_PASS = os.getenv("SMTP_PASS", "").strip()
SMTP_FROM = os.getenv("SMTP_FROM", SMTP_USER or "no-reply@healthcatch.ai").strip()

SUPABASE_URL = (
    os.getenv("SUPABASE_URL", "").strip()
    or os.getenv("NEXT_PUBLIC_SUPABASE_URL", "").strip()
    or os.getenv("VITE_SUPABASE_URL", "").strip()
).strip('"').strip("'").rstrip("/")
SUPABASE_SERVICE_ROLE_KEY = (
    os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    or os.getenv("SUPABASE_SECRET_KEY", "").strip()
).strip('"').strip("'")
FIREBASE_WEB_API_KEY = _clean_env("FIREBASE_WEB_API_KEY", "FIREBASE_API_KEY", "VITE_FIREBASE_API_KEY")
FIREBASE_AUTH_DOMAIN = (
    _clean_env("FIREBASE_AUTH_DOMAIN", "VITE_FIREBASE_AUTH_DOMAIN")
    .replace("https://", "")
    .replace("http://", "")
    .split("/")[0]
)
FIREBASE_PROJECT_ID = _clean_env("FIREBASE_PROJECT_ID", "VITE_FIREBASE_PROJECT_ID")
FIREBASE_STORAGE_BUCKET = _clean_env("FIREBASE_STORAGE_BUCKET", "VITE_FIREBASE_STORAGE_BUCKET")
FIREBASE_MESSAGING_SENDER_ID = _clean_env("FIREBASE_MESSAGING_SENDER_ID", "VITE_FIREBASE_MESSAGING_SENDER_ID")
FIREBASE_APP_ID = _clean_env("FIREBASE_APP_ID", "VITE_FIREBASE_APP_ID")
FIREBASE_MEASUREMENT_ID = _clean_env("FIREBASE_MEASUREMENT_ID", "VITE_FIREBASE_MEASUREMENT_ID")
_raw_admin_path = _clean_env("ADMIN_PATH", "VITE_ADMIN_PATH", default="/__hc-ops-vault")
ADMIN_ROUTE_PATH = (_raw_admin_path if _raw_admin_path.startswith("/") else f"/{_raw_admin_path}").rstrip("/") or "/__hc-ops-vault"
ADMIN_EMAILS = {
    e.strip().lower() for e in os.getenv("ADMIN_EMAILS", "").split(",") if e.strip()
}
ADMIN_PASSKEY = os.getenv("ADMIN_PASSKEY", "").strip().strip('"').strip("'")
ADMIN_TOKEN_SECRET = (
    os.getenv("ADMIN_SECRET", "").strip()
    or (
        hashlib.sha256(f"hc-admin:{ADMIN_PASSKEY}:{OTP_SECRET}".encode("utf-8")).hexdigest()
        if ADMIN_PASSKEY
        else secrets.token_hex(32)
    )
)
CRON_SECRET = os.getenv("CRON_SECRET", "").strip()
DELETION_COOLDOWN_DAYS = 14
DELETION_COOLDOWN_SECONDS = DELETION_COOLDOWN_DAYS * 24 * 60 * 60
ADMIN_SESSION_TTL_SECONDS = 1800
ADMIN_LOCKOUT_WINDOW_SECONDS = 900
ADMIN_MAX_FAILED_UNLOCKS = 5
admin_failed_unlocks = defaultdict(list)

DEFAULT_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
]
ALLOWED_ORIGINS_RAW = os.getenv("ALLOWED_ORIGINS", "")
ALLOWED_ORIGINS = [origin.strip() for origin in ALLOWED_ORIGINS_RAW.split(",") if origin.strip()] or list(DEFAULT_ORIGINS)

for vercel_env_var in ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
    vercel_host = os.getenv(vercel_env_var, "").strip()
    if vercel_host:
        origin = vercel_host if vercel_host.startswith("http") else f"https://{vercel_host}"
        if origin not in ALLOWED_ORIGINS:
            ALLOWED_ORIGINS.append(origin)

MODELS_TO_TRY = [
    *([GEMINI_MODEL_OVERRIDE] if GEMINI_MODEL_OVERRIDE else []),
    "gemini-3.5-flash-lite",
    "gemini-3-flash-preview",
    "gemini-flash-lite-latest",
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash",
    "gemini-flash-latest",
    "gemini-2.5-flash",
]

SERVER_START_TIME = time.time()

# ── Initialize FastAPI App ───────────────────────────────────────────────
app = FastAPI(
    title="HealthCatch AI Clinical & Wellness API",
    description="Backend API powering HealthCatch AI chat, symptom triage, and metabolic calculators.",
    version="2.1.0",
)


# ── Security Middleware: Content Security & Transport Headers ───────────
@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    return response


# ── In-Memory Rate Limiting (DoS / Spam Protection) ──────────────────────
RATE_LIMIT_WINDOW_SECONDS = 60
MAX_REQUESTS_PER_WINDOW = 60
client_requests = defaultdict(list)

# ── Demo / Unauthenticated AI & Triage Quotas ────────────────────────────
DEMO_QUOTA_WINDOW_SECONDS = 3600
DEMO_CHAT_LIMIT = 3
DEMO_TRIAGE_LIMIT = 2
demo_chat_requests = defaultdict(list)
demo_triage_requests = defaultdict(list)


def _consume_demo_quota(bucket: defaultdict, client_ip: str, limit: int, limit_message: str) -> int:
    """Enforces per-IP hourly quota for unauthenticated/demo callers and returns remaining uses."""
    now = time.time()
    if len(bucket) > 2000:
        bucket.clear()
    recent = [ts for ts in bucket[client_ip] if now - ts < DEMO_QUOTA_WINDOW_SECONDS]
    if len(recent) >= limit:
        bucket[client_ip] = recent
        raise HTTPException(status_code=429, detail=limit_message)
    recent.append(now)
    bucket[client_ip] = recent
    return max(0, limit - len(recent))


async def _optional_firebase_user(request: Request) -> Optional[dict]:
    """Returns verified Firebase user if Authorization Bearer token is present, otherwise None."""
    auth_header = request.headers.get("authorization", "").strip()
    if not auth_header.lower().startswith("bearer "):
        return None
    id_token = auth_header[7:].strip()
    if not id_token or not FIREBASE_WEB_API_KEY:
        return None
    return await asyncio.to_thread(_verify_firebase_token_sync, id_token)


@app.middleware("http")
async def rate_limit_middleware(request: Request, call_next):
    if request.method == "POST" and request.url.path.startswith(("/chat", "/api", "/symptom-triage", "/health-metrics")):
        forwarded = request.headers.get("x-forwarded-for", "")
        client_ip = forwarded.split(",")[0].strip() if forwarded else (request.client.host if request.client else "unknown")
        now = time.time()

        if len(client_requests) > 2000:
            client_requests.clear()

        timestamps = client_requests[client_ip]
        client_requests[client_ip] = [ts for ts in timestamps if now - ts < RATE_LIMIT_WINDOW_SECONDS]
        if len(client_requests[client_ip]) >= MAX_REQUESTS_PER_WINDOW:
            return JSONResponse(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                content={"error": "Rate limit exceeded. Please wait a minute before trying again."}
            )
        client_requests[client_ip].append(now)

    return await call_next(request)


# ── CORS Configuration ──────────────────────────────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

# ── Safety & Emergency Red Flag Keywords ─────────────────────────────────
CRITICAL_EMERGENCY_KEYWORDS = [
    "suicide", "kill myself", "want to die", "end my life", "self harm", "self-harm",
    "severe chest pain", "chest pain", "can't breathe", "cannot breathe", "shortness of breath",
    "coughing blood", "stroke", "facial drooping", "paralysis", "anaphylaxis", "choking", "unconscious"
]

CRISIS_HOTLINES_GLOBAL = {
    "US": [
        {"name": "Emergency Medical Services", "number": "911"},
        {"name": "Suicide & Crisis Lifeline", "number": "988 (Call or Text)"},
        {"name": "Crisis Text Line", "number": "Text HOME to 741741"}
    ],
    "India": [
        {"name": "National Emergency Services", "number": "112"},
        {"name": "Ambulance Services", "number": "108 / 102"},
        {"name": "Tele-MANAS Mental Health Helpline", "number": "14416 (Toll-Free 24/7)"},
        {"name": "KIRAN Mental Health Line", "number": "1800-599-0019"}
    ],
    "UK": [
        {"name": "Emergency Services", "number": "999"},
        {"name": "NHS Urgent Health Advice", "number": "111"},
        {"name": "Samaritans Helpline", "number": "116 123"}
    ],
    "Canada": [
        {"name": "Emergency Services", "number": "911"},
        {"name": "Suicide Crisis Helpline", "number": "988 (Call or Text)"}
    ],
    "Australia": [
        {"name": "Emergency Services", "number": "000"},
        {"name": "Lifeline Australia", "number": "13 11 14"}
    ],
    "International": [
        {"name": "Befrienders Worldwide", "url": "https://www.befrienders.org"},
        {"name": "Find A Helpline (Global)", "url": "https://findahelpline.com"}
    ]
}


# ── Built-in Clinical Advisory Fallback ──────────────────────────────────
def generate_offline_fallback_response(message: str, mode: str = "general") -> str:
    """Generates clinically grounded guidance when Gemini keys are unconfigured or unreachable."""
    msg_lower = message.lower()

    for red_flag in CRITICAL_EMERGENCY_KEYWORDS:
        if red_flag in msg_lower:
            return (
                "URGENT SAFETY ALERT: If you or someone nearby is in acute danger, experiencing severe physical symptoms, "
                "or having thoughts of self-harm, please seek emergency care right away:\n\n"
                "- United States / Canada: Call or text 988 (Crisis Lifeline) or call 911\n"
                "- India: Call 112 (Emergency) or 14416 (Tele-MANAS 24/7 Toll-Free)\n"
                "- United Kingdom: Call 999 (Emergency) or 111 (NHS)\n"
                "- Australia: Call 000 or 13 11 14 (Lifeline)\n\n"
                "Professional responders and counselors are available 24/7."
            )

    clean_mode = (mode or "general").strip().lower()

    if clean_mode == "mental_health" or (
        clean_mode == "general"
        and any(k in msg_lower for k in ["anxiety", "anxious", "panic", "stress", "overwhelmed", "scared"])
    ):
        return (
            "I hear you, and it makes complete sense to take a steady pause right now.\n\n"
            "Try 4-7-8 Grounding Breath:\n"
            "1. Inhale quietly through your nose for 4 seconds.\n"
            "2. Hold gently for 7 seconds.\n"
            "3. Exhale slowly through your mouth for 8 seconds.\n"
            "4. Repeat for 3 to 4 unhurried cycles.\n\n"
            "If you want to talk through what is feeling heaviest today, we can break it down one small piece at a time."
        )

    if clean_mode == "symptoms" or (
        clean_mode == "general"
        and any(k in msg_lower for k in ["headache", "fever", "cold", "flu", "cough", "throat", "pain"])
    ):
        return (
            "Thank you for describing what you are experiencing. While a clinician is needed for a formal diagnosis, here is a structured way to assess this right now:\n\n"
            "- Track onset & severity: Note when symptoms started, pain or discomfort level (1–10), and any fever readings.\n"
            "- Supportive care: Maintain steady fluids (water, broth, or oral electrolytes) and restful recovery.\n"
            "- Questions for a doctor: Ask whether symptom duration, fever pattern, or exam findings suggest viral vs. treatable causes.\n\n"
            "Red-flag warning: Seek urgent evaluation for high fever above 39°C (102°F), symptoms lasting over 3–5 days, severe chest/head pain, stiff neck, or trouble breathing."
        )

    if clean_mode == "nutrition" or (
        clean_mode == "general"
        and any(k in msg_lower for k in ["diet", "food", "nutrition", "protein", "weight", "calories", "meal"])
    ):
        return (
            "Let us build a practical nutrition approach around balanced meals and steady energy:\n\n"
            "- Plate structure: Fill half your plate with high-fiber vegetables, one quarter with lean or plant protein, and one quarter with whole-food complex carbs.\n"
            "- Daily hydration: Aim for ~30 to 35 ml of fluids per kg of body weight across the day.\n"
            "- Protein pacing: Target roughly 20–30 g of protein per main meal (or 1.2–1.6 g/kg/day if active) to support recovery and satiety.\n\n"
            "Tell me your dietary preferences (veg, non-veg, vegan) or fitness goal so I can tailor meal examples."
        )

    return (
        f"Received your note: \"{message[:100]}\".\n\n"
        "For Everyday Wellness guidance: steady hydration, balanced fiber/protein meals, consistent sleep hours, and tracking key vitals help build a clear health baseline. "
        "Note: Live Gemini model responses require GEMINI_API_KEY configured on the server; built-in clinical guidance is active."
    )


# ── Health & Diagnostics Endpoints ───────────────────────────────────────
@app.get("/")
@app.get("/api")
@app.get("/api/health")
@app.get("/health")
async def health_check():
    """Returns real-time service health, environment mode, and AI configuration readiness."""
    uptime_seconds = int(time.time() - SERVER_START_TIME)
    return {
        "status": "healthy",
        "service": "HealthCatch AI API",
        "version": "2.1.0",
        "environment": "vercel" if os.getenv("VERCEL") else "local",
        "uptime_seconds": uptime_seconds,
        "api_key_configured": bool(GEMINI_API_KEY),
        "otp_email_configured": bool(RESEND_API_KEY or (SMTP_HOST and SMTP_USER and SMTP_PASS)),
        "supabase_configured": bool(SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY),
        "firebase_client_configured": bool(FIREBASE_WEB_API_KEY and FIREBASE_AUTH_DOMAIN and FIREBASE_PROJECT_ID),
        "admin_configured": bool(ADMIN_EMAILS and ADMIN_PASSKEY),
        "primary_model": MODELS_TO_TRY[0] if GEMINI_API_KEY else "offline-clinical-advisor",
        "models_available": [*MODELS_TO_TRY, "offline-clinical-advisor"],
        "rate_limiter_active": True,
        "timestamp": time.time(),
    }


@app.get("/api/client-config")
@app.get("/client-config")
async def get_public_client_config():
    """Returns non-secret Firebase Web SDK client configuration stored in backend env."""
    firebase_cfg = {
        "apiKey": FIREBASE_WEB_API_KEY,
        "authDomain": FIREBASE_AUTH_DOMAIN,
        "projectId": FIREBASE_PROJECT_ID,
        "storageBucket": FIREBASE_STORAGE_BUCKET,
        "messagingSenderId": FIREBASE_MESSAGING_SENDER_ID,
        "appId": FIREBASE_APP_ID,
        "measurementId": FIREBASE_MEASUREMENT_ID,
    }
    return JSONResponse(
        content={
            "configured": bool(FIREBASE_WEB_API_KEY and FIREBASE_PROJECT_ID),
            "firebase": firebase_cfg if FIREBASE_WEB_API_KEY else None,
        },
        headers={"Cache-Control": "no-store"},
    )


@app.get("/api/emergency-hotlines")
@app.get("/emergency-hotlines")
async def get_emergency_hotlines():
    """Provides regional crisis lines and emergency contact numbers."""
    return {"countries": CRISIS_HOTLINES_GLOBAL}


# ── Symptom Triage Assessment Endpoint ───────────────────────────────────
@app.post("/api/symptom-triage")
@app.post("/symptom-triage")
async def triage_symptoms(
    request: Request,
    symptom_description: str = Form(...),
    duration_days: int = Form(1),
    severity_1_to_10: int = Form(5),
    has_fever: bool = Form(False),
    has_chest_pain: bool = Form(False),
    has_shortness_of_breath: bool = Form(False),
):
    """Calculates clinical urgency tier based on symptom inputs and red-flag screening."""
    clean_desc = symptom_description.strip()
    if not clean_desc:
        raise HTTPException(status_code=400, detail="Please enter a symptom description.")

    symptom_lower = clean_desc.lower()
    duration_days = max(0, duration_days)
    severity_1_to_10 = max(1, min(10, severity_1_to_10))

    if (
        has_chest_pain
        or has_shortness_of_breath
        or any(rf in symptom_lower for rf in CRITICAL_EMERGENCY_KEYWORDS)
    ):
        return {
            "tier": "EMERGENCY",
            "urgency": "Immediate Emergency Care (Call 911 / 112 / 999)",
            "risk_score": 10,
            "recommendation": "Do not wait. Have someone take you to the nearest emergency department or call emergency services immediately.",
            "home_care_suitable": False,
        }

    caller = await _optional_firebase_user(request)
    demo_meta = {}
    if not caller:
        rem = _consume_demo_quota(
            demo_triage_requests,
            _client_ip(request),
            DEMO_TRIAGE_LIMIT,
            f"Demo symptom triage limit reached ({DEMO_TRIAGE_LIMIT} checks). Sign in or create a free account to continue.",
        )
        demo_meta = {"demo_mode": True, "demo_remaining": rem}

    if severity_1_to_10 >= 7 or (has_fever and duration_days >= 3):
        return {
            "tier": "URGENT_CARE",
            "urgency": "Urgent Medical Evaluation Recommended (Within 12-24 hours)",
            "risk_score": 7,
            "recommendation": "Schedule an urgent consultation with a clinic or telehealth clinician for a full evaluation.",
            "home_care_suitable": False,
            **demo_meta,
        }

    if duration_days >= 5 or severity_1_to_10 >= 5:
        return {
            "tier": "PRIMARY_CARE",
            "urgency": "Standard Outpatient Appointment Recommended",
            "risk_score": 4,
            "recommendation": "Book a routine appointment with your general physician to review persistent symptoms.",
            "home_care_suitable": True,
            **demo_meta,
        }

    return {
        "tier": "HOME_OBSERVATION",
        "urgency": "Mild / Home Care & Observation",
        "risk_score": 2,
        "recommendation": "Maintain hydration, rest, and symptom tracking. Seek medical care if symptoms worsen or persist beyond 72 hours.",
        "home_care_suitable": True,
        **demo_meta,
    }


# ── Health Metrics Calculator Endpoint ───────────────────────────────────
@app.post("/api/health-metrics")
@app.post("/health-metrics")
async def calculate_health_metrics(
    weight_kg: float = Form(...),
    height_cm: float = Form(...),
    age: int = Form(...),
    gender: str = Form("unspecified"),
    activity_level: str = Form("moderate"),
):
    """Computes BMI, BMR, TDEE, optimal hydration, and target heart rate zones."""
    if not (10 <= weight_kg <= 400):
        raise HTTPException(status_code=400, detail="Weight must be between 10 and 400 kg.")
    if not (40 <= height_cm <= 260):
        raise HTTPException(status_code=400, detail="Height must be between 40 and 260 cm.")
    if not (1 <= age <= 115):
        raise HTTPException(status_code=400, detail="Age must be between 1 and 115 years.")

    height_m = height_cm / 100.0
    bmi = round(weight_kg / (height_m * height_m), 1)
    if bmi < 18.5:
        bmi_category = "Underweight"
    elif bmi < 25.0:
        bmi_category = "Normal (Healthy Weight)"
    elif bmi < 30.0:
        bmi_category = "Overweight"
    else:
        bmi_category = "Obesity Range"

    gender_norm = gender.strip().lower()
    if gender_norm == "male":
        bmr = round(10 * weight_kg + 6.25 * height_cm - 5 * age + 5)
    elif gender_norm == "female":
        bmr = round(10 * weight_kg + 6.25 * height_cm - 5 * age - 161)
    else:
        bmr = round(10 * weight_kg + 6.25 * height_cm - 5 * age - 78)

    multipliers = {
        "sedentary": 1.2,
        "light": 1.375,
        "moderate": 1.55,
        "active": 1.725,
        "very_active": 1.9,
    }
    multiplier = multipliers.get(activity_level.strip().lower(), 1.55)
    tdee = round(bmr * multiplier)

    max_hr = max(100, 220 - age)
    fat_burn_hr = f"{int(max_hr * 0.50)} - {int(max_hr * 0.70)} bpm"
    aerobic_hr = f"{int(max_hr * 0.70)} - {int(max_hr * 0.85)} bpm"
    water_liters = round((weight_kg * 0.035), 1)

    return {
        "bmi": bmi,
        "bmi_category": bmi_category,
        "bmr_calories": bmr,
        "tdee_calories": tdee,
        "daily_water_liters": water_liters,
        "max_heart_rate": max_hr,
        "fat_burn_zone": fat_burn_hr,
        "aerobic_zone": aerobic_hr,
    }


# ── Multimodal AI Chat Endpoint ──────────────────────────────────────────
def _resolve_mime_type(file: UploadFile) -> str:
    raw_mime = (file.content_type or "").lower().strip()
    if raw_mime == "image/jpg":
        return "image/jpeg"
    if raw_mime and raw_mime != "application/octet-stream":
        return raw_mime
    guessed, _ = mimetypes.guess_type(file.filename or "")
    return guessed or "image/jpeg"


@app.post("/api/chat")
@app.post("/chat")
async def chat_with_agent(
    request: Request,
    message: str = Form(""),
    mode: str = Form("general"),
    history: str = Form("[]"),
    file: Optional[UploadFile] = File(None),
):
    """
    Multimodal health chat endpoint powered by Gemini models with built-in clinical fallback.
    Unauthenticated/demo requests are capped and restricted from lab/image file uploads.
    """
    clean_message = message.strip()[:8000] if message else ""

    for red_flag in CRITICAL_EMERGENCY_KEYWORDS:
        if red_flag in clean_message.lower():
            return {
                "reply": (
                    "URGENT CRISIS ADVISORY: If you or someone around you is in life-threatening distress, "
                    "having thoughts of self-harm, or experiencing a severe medical emergency, please contact emergency services now:\n\n"
                    "- US / Canada: Call or text 988 or call 911\n"
                    "- India: Call 112 (Emergency) or 14416 (Tele-MANAS 24/7)\n"
                    "- UK: Call 999 or 111 (NHS)\n"
                    "- Australia: Call 000 or 13 11 14\n\n"
                    "HealthCatch AI cannot substitute for emergency response teams. Help is available right now."
                ),
                "model": "safety-triage",
                "source": "safety-triage",
            }

    caller = await _optional_firebase_user(request)
    is_demo_caller = caller is None
    has_attachment = bool(file and hasattr(file, "filename") and file.filename)

    if is_demo_caller and has_attachment:
        raise HTTPException(
            status_code=403,
            detail="Lab PDF and prescription image uploads require a signed-in account. Sign in or create a free account to analyze files.",
        )

    demo_meta = {}
    if is_demo_caller:
        rem = _consume_demo_quota(
            demo_chat_requests,
            _client_ip(request),
            DEMO_CHAT_LIMIT,
            f"Demo AI limit reached ({DEMO_CHAT_LIMIT} free messages). Sign in or create a free account for unlimited AI chat.",
        )
        demo_meta = {"demo_mode": True, "demo_remaining": rem}

    if not GEMINI_API_KEY:
        fallback_reply = generate_offline_fallback_response(clean_message, mode=mode)
        return {
            "reply": fallback_reply,
            "model": "offline-clinical-advisor",
            "source": "fallback",
            "notice": "Gemini API key not configured; built-in clinical guidance is active.",
            **demo_meta,
        }

    try:
        system_prompts = {
            "mental_health": (
                "You are Calm Wellness Counselor, an empathetic, emotionally attuned mental wellness companion inside HealthCatch AI. "
                "Adopt a warm, gentle, unhurried counseling voice: validate feelings first without jumping straight into dry medical bullet lists, "
                "ask 1 supportive reflective question, suggest a practical grounding, CBT reframing, or breathing step when helpful, "
                "and remind users gently that you are a supportive AI companion rather than a licensed therapist."
            ),
            "symptoms": (
                "You are Clinical Symptom Specialist inside HealthCatch AI. "
                "Adopt a focused, structured clinical triage persona: organize every reply with (1) brief clarification questions "
                "(onset, duration, severity, associated signs) if incomplete, (2) common non-diagnostic possibilities in plain language, "
                "(3) safe self-care notes and specific questions to ask a doctor, and (4) clear urgent care red-flag signs."
            ),
            "nutrition": (
                "You are Preventive Nutrition Coach inside HealthCatch AI. "
                "Adopt an encouraging, practical dietitian-coach persona focused on whole-food meals, protein/fiber balance, glycemic stability, "
                "realistic snack swaps, and daily hydration targets tailored to lifestyle. Keep plans actionable with concrete food portions, and avoid extreme fads."
            ),
            "general": (
                "You are HealthCatch AI General Health Assistant. "
                "Adopt a clear, calm holistic wellness educator persona for vitals, sleep, preventive routines, medications, and plain-language lab report review. "
                "Advise confirming any medication or treatment adjustments with a licensed clinician."
            ),
        }

        clean_mode = (mode or "general").strip().lower()
        system_instruction = system_prompts.get(clean_mode, system_prompts["general"])
        parts = [{"text": clean_message if clean_message else "Please review and explain the attached medical file."}]

        if file and hasattr(file, "filename") and file.filename:
            allowed_mimes = {"image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"}
            mime_type = _resolve_mime_type(file)
            if mime_type not in allowed_mimes:
                return {
                    "reply": "Unsupported file format. Please upload a JPG, PNG, WebP, GIF image, or PDF document.",
                    "model": "validation",
                    "source": "validation",
                }

            file_bytes = await file.read()
            max_bytes = 4 * 1024 * 1024  # Safe under Vercel serverless 4.5 MB payload limit
            if len(file_bytes) > max_bytes:
                return {
                    "reply": "Uploaded file exceeds the 4 MB serverless upload limit. Please attach a smaller image or PDF.",
                    "model": "validation",
                    "source": "validation",
                }

            base64_data = base64.b64encode(file_bytes).decode("utf-8")
            parts.append({"inline_data": {"mime_type": mime_type, "data": base64_data}})

        contents = []
        try:
            parsed_history = json.loads(history or "[]")
            if isinstance(parsed_history, list):
                for turn in parsed_history[-8:]:
                    if not isinstance(turn, dict):
                        continue
                    role = "user" if turn.get("role") == "user" else "model"
                    text = str(turn.get("text") or "").strip()[:1200]
                    if text:
                        contents.append({"role": role, "parts": [{"text": text}]})
        except Exception:
            pass

        contents.append({"role": "user", "parts": parts})

        payload = {
            "system_instruction": {"parts": [{"text": system_instruction}]},
            "contents": contents,
            "generationConfig": {
                "temperature": 0.6,
                "topP": 0.95,
                "maxOutputTokens": 450 if is_demo_caller else 1024,
            },
        }

        headers = {"Content-Type": "application/json"}
        last_error = None

        for model_id in MODELS_TO_TRY:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent"
            try:
                response = await asyncio.to_thread(
                    requests.post,
                    url,
                    headers=headers,
                    params={"key": GEMINI_API_KEY},
                    json=payload,
                    timeout=8,
                )
                response_json = response.json()
            except requests.exceptions.Timeout:
                last_error = "timeout"
                continue
            except Exception as req_err:
                last_error = str(req_err)
                continue

            candidates = response_json.get("candidates")
            if candidates:
                try:
                    reply_parts = candidates[0]["content"]["parts"]
                    reply = "".join(p.get("text", "") for p in reply_parts if isinstance(p, dict)).strip()
                    if reply:
                        return {"reply": reply, "model": model_id, "source": "gemini", **demo_meta}
                except (KeyError, IndexError, TypeError):
                    finish_reason = candidates[0].get("finishReason", "unknown")
                    last_error = f"finishReason: {finish_reason}"
                    continue
            else:
                err_obj = response_json.get("error", response_json)
                last_error = err_obj.get("message") if isinstance(err_obj, dict) else str(err_obj)
                continue

        offline_reply = generate_offline_fallback_response(clean_message, mode=mode)
        return {
            "reply": offline_reply,
            "model": "offline-clinical-advisor",
            "source": "fallback",
            "notice": "Gemini API unavailable; built-in clinical guidance served.",
            "error_detail": str(last_error) if last_error else None,
            **demo_meta,
        }

    except Exception as exc:
        fallback_reply = generate_offline_fallback_response(clean_message, mode=mode)
        return {
            "reply": fallback_reply,
            "model": "offline-clinical-advisor",
            "source": "fallback",
            "notice": "Temporary server issue; built-in clinical guidance served.",
            "error_detail": str(exc),
            **demo_meta,
        }


# ── AI Fake-Email & Disposable Domain Guard ─────────────────────────────
_EMAIL_SYNTAX_RE = re.compile(
    r"^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$"
)
_EMAIL_CACHE_TTL_SECONDS = 3600
_DOMAIN_DNS_CACHE: dict[str, tuple[float, dict]] = {}
_AI_EMAIL_CACHE: dict[str, tuple[float, dict]] = {}

TRUSTED_EMAIL_DOMAINS = {
    "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com",
    "yahoo.com", "yahoo.co.in", "yahoo.co.uk", "ymail.com", "icloud.com", "me.com", "mac.com",
    "proton.me", "protonmail.com", "pm.me", "tuta.com", "tuta.io", "tutanota.com",
    "zoho.com", "zohomail.in", "aol.com", "gmx.com", "gmx.net", "fastmail.com", "hey.com",
    "rediffmail.com",
}

RESERVED_FAKE_TLDS = {
    "local", "localhost", "internal", "test", "invalid", "example", "onion",
    "lan", "home", "corp", "arpa",
}

RESERVED_FAKE_DOMAINS = {
    "example.com", "example.org", "example.net", "test.com", "test.org", "test.net",
    "fake.com", "fakemail.com", "asdf.com", "none.com", "null.com", "invalid.com",
    "localhost.com", "domain.com", "email.com",
}

TYPO_DOMAIN_SUGGESTIONS = {
    "gmial.com": "gmail.com",
    "gmal.com": "gmail.com",
    "gmai.com": "gmail.com",
    "gmaill.com": "gmail.com",
    "gamil.com": "gmail.com",
    "gimail.com": "gmail.com",
    "gnail.com": "gmail.com",
    "gmaul.com": "gmail.com",
    "gmail.co": "gmail.com",
    "gmail.con": "gmail.com",
    "gmail.cm": "gmail.com",
    "gmail.om": "gmail.com",
    "gmail.cpm": "gmail.com",
    "gmail.xom": "gmail.com",
    "gmail.cim": "gmail.com",
    "googlemail.con": "gmail.com",
    "outlok.com": "outlook.com",
    "outloo.com": "outlook.com",
    "outllok.com": "outlook.com",
    "outlook.con": "outlook.com",
    "outlook.co": "outlook.com",
    "outlook.cm": "outlook.com",
    "hotmal.com": "hotmail.com",
    "hotmai.com": "hotmail.com",
    "hotmial.com": "hotmail.com",
    "hotmaill.com": "hotmail.com",
    "hotmail.con": "hotmail.com",
    "hotmail.co": "hotmail.com",
    "hotmail.cm": "hotmail.com",
    "yaho.com": "yahoo.com",
    "yahooo.com": "yahoo.com",
    "yhoo.com": "yahoo.com",
    "yaoo.com": "yahoo.com",
    "yhaoo.com": "yahoo.com",
    "yahoo.con": "yahoo.com",
    "yahoo.co": "yahoo.com",
    "yahoo.cm": "yahoo.com",
    "icoud.com": "icloud.com",
    "iclod.com": "icloud.com",
    "icloud.con": "icloud.com",
    "icloud.co": "icloud.com",
    "protonmial.com": "proton.me",
    "protonmal.com": "proton.me",
    "protonmail.con": "protonmail.com",
    "proton.con": "proton.me",
}

DISPOSABLE_EMAIL_DOMAINS = {
    "10minutemail.com", "10minutemail.net", "10minutemail.org", "10minutemail.co.uk",
    "10minmail.com", "tenminute-mail.com", "20minutemail.com", "anonbox.net",
    "armyspy.com", "bouncr.com", "burnermail.io", "byom.de", "cmail.org",
    "cool.fr.nf", "courriel.fr.nf", "crazymailing.com", "cuvox.de", "dayrep.com",
    "deadaddress.com", "discard.email", "discardmail.com", "discardmail.de",
    "dispostable.com", "dropmail.me", "einrot.com", "emailfake.com",
    "emailondeck.com", "emailtemporar.ro", "etempmail.com", "fakeinbox.com",
    "fakemailgenerator.com", "filzmail.com", "fleckens.hu", "generator.email",
    "getnada.com", "gishpuppy.com", "grr.la", "guerrillamail.biz",
    "guerrillamail.com", "guerrillamail.de", "guerrillamail.info", "guerrillamail.net",
    "guerrillamail.org", "guerrillamailblock.com", "gustr.com", "haltospam.com",
    "harakirimail.com", "ihateyoualot.info", "inboxbear.com", "inboxkitten.com",
    "incognitomail.com", "incognitomail.org", "instant-mail.de", "jetable.fr.nf",
    "jetable.org", "jourrapide.com", "kasmail.com", "klzlk.com", "koszmail.pl",
    "kurzepost.de", "lackmail.net", "lifebyfood.com", "linshi-email.com",
    "lookugly.com", "lortemail.dk", "mail.gw", "mail.tm", "mail7.io",
    "mailbidon.com", "mailblocks.com", "mailcatch.com", "maildrop.cc", "maildx.com",
    "maileater.com", "mailexpire.com", "mailforspam.com", "mailfreeonline.com",
    "mailin8r.com", "mailinator.com", "mailinator.net", "mailinator2.com",
    "mailinator2.net", "mailme.lv", "mailmetrash.com", "mailmoat.com",
    "mailnesia.com", "mailnull.com", "mailpoof.com", "mailsac.com", "mailshell.com",
    "mailsiphon.com", "mailzilla.com", "mbx.cc", "meltmail.com",
    "messagebeamer.de", "mintemail.com", "moakt.cc", "moakt.com", "mohmal.com",
    "mohmal.im", "mohmal.in", "moncourrier.fr.nf", "monemail.fr.nf",
    "monmail.fr.nf", "mt2009.com", "mt2014.com", "mvrht.net", "my10minutemail.com",
    "mypartyclip.de", "mytemp.email", "mytrashmail.com", "nada.email", "nada.ltd",
    "nervmich.net", "nervtmich.net", "netmails.net", "neverbox.com", "no-spam.ws",
    "nobulk.com", "noclickemail.com", "nogmailspam.info", "nomail.xl.cx",
    "nomail2me.com", "nospam.ze.tc", "nospam4.us", "nospamfor.us",
    "nowmymail.com", "nurfuerspam.de", "objectmail.com", "oneoffemail.com",
    "onewaymail.com", "otherinbox.com", "owlpic.com", "owlymail.com", "pjjkp.com",
    "plexolan.de", "pokemail.net", "pookmail.com", "privacy.net", "proxymail.eu",
    "put2.net", "quickinbox.com", "rcpt.at", "recode.me", "regbypass.com",
    "rhyta.com", "rmqkr.net", "rppkn.com", "rtrtr.com", "s0ny.net",
    "safetymail.info", "safetypost.de", "sandelf.de", "saynotospams.com",
    "selfdestructingmail.com", "sendspamhere.com", "sharklasers.com",
    "shiftmail.com", "shortmail.net", "skeefmail.com", "slaskpost.se",
    "slopsbox.com", "smellfear.com", "snakemail.com", "snapmail.cc",
    "sneakemail.com", "sofimail.com", "sogetthis.com", "soodonims.com", "spam.la",
    "spam.su", "spam4.me", "spamavert.com", "spambox.us", "spambog.com",
    "spambog.de", "spambog.ru", "spamcannon.com", "spamcannon.net", "spamcon.org",
    "spamcorptastic.com", "spamcowboy.com", "spamcowboy.net", "spamcowboy.org",
    "spamday.com", "spamex.com", "spamfighter.cf", "spamfighter.ga",
    "spamfighter.gq", "spamfighter.ml", "spamfighter.tk", "spamfree24.org",
    "spamgourmet.com", "spamhole.com", "spamify.com", "spaminator.de",
    "spamkill.info", "spaml.com", "spaml.de", "spammotel.com", "spamobox.com",
    "spamspot.com", "spamthis.co.uk", "spamtrail.com", "speed.1s.fr",
    "supergreatmail.com", "supermailer.jp", "superrito.com", "suremail.info",
    "teewars.org", "teleworm.com", "teleworm.us", "temp-mail.de", "temp-mail.io",
    "temp-mail.org", "temp-mail.ru", "tempail.com", "tempalias.com",
    "tempe-mail.com", "tempemail.biz", "tempemail.co.za", "tempemail.com",
    "tempemail.net", "tempinbox.co.uk", "tempinbox.com", "tempm.com",
    "tempmail.com", "tempmail.de", "tempmail.net", "tempmail.org",
    "tempmail.plus", "tempmail2.com", "tempmailaddress.com", "tempmailo.com",
    "tempomail.com", "tempomail.fr", "temporaryemail.net",
    "temporaryforwarding.com", "temporaryinbox.com", "thankyou2010.com",
    "thisisnotmyrealemail.com", "throwaway.email", "throwawaymail.com",
    "tilien.com", "tmail.com", "tmail.ws", "tmailor.com", "tmpmail.net",
    "tmpmail.org", "tradermail.info", "trash-mail.com", "trash2009.com",
    "trashemail.de", "trashmail.com", "trashmail.de", "trashmail.me",
    "trashmail.net", "trashmail.org", "trashmailer.com", "trashymail.com",
    "trbvm.com", "tyldd.com", "uggsrock.com", "upliftnow.com", "uplipht.com",
    "venompen.com", "veryrealemail.com", "viditag.com", "viewcastmedia.com",
    "viewcastmedia.net", "webm4il.info", "wegwerfemail.de", "wegwerfmail.de",
    "wh4f.org", "whyspam.me", "willselfdestruct.com", "winemaven.info",
    "wronghead.com", "wuzupmail.net", "xagloo.com", "xemaps.com", "xents.com",
    "xmaily.com", "xoxy.net", "yep.it", "yogamaven.com", "yopmail.com",
    "yopmail.fr", "yopmail.net", "yuurok.com", "zehnminutenmail.de",
    "zetmail.com", "zippymail.info", "zoemail.org",
}

_DISPOSABLE_DOMAIN_KEYWORDS = (
    "tempmail", "temp-mail", "10minmail", "10minutemail", "tenminutemail",
    "throwaway", "fakemail", "fake-mail", "trashmail", "trash-mail",
    "burnermail", "disposable", "guerrillamail", "mailinator", "yopmail",
    "maildrop", "sharklasers", "mohmal", "getnada", "tempinbox",
)

_BOGUS_LOCAL_TOKENS = (
    "fakemail", "fakeuser", "tempemail", "tempuser", "throwaway", "burnermail", "spammail",
)


def _match_domain_set(domain: str, candidates: set[str]) -> Optional[str]:
    if domain in candidates:
        return domain
    for item in candidates:
        if domain.endswith(f".{item}"):
            return item
    return None


def _analyze_local_part(local: str) -> tuple[bool, bool]:
    """Returns (hard_block_system_role, ai_review_suspicious)."""
    base_local = local.split("+", 1)[0]
    if base_local in {"noreply", "no-reply", "donotreply", "do-not-reply", "mailer-daemon", "postmaster"}:
        return True, True
    if any(tok in base_local for tok in _BOGUS_LOCAL_TOKENS):
        return False, True
    if re.match(r"^(fake|temp|spam|trash|dummy|burner)\d*$", base_local):
        return False, True
    if re.search(r"[bcdfghjklmnpqrstvwxyz]{7,}", base_local) or re.search(r"(.)\1{4,}", base_local):
        return False, True
    return False, False


def _fast_email_screen(email_raw: str) -> tuple[Optional[dict], str, str, bool]:
    """Deterministic syntax, reserved, typo, and disposable check (no network)."""
    email_norm = (email_raw or "").strip().lower()
    if (
        not email_norm
        or len(email_norm) > 254
        or not _EMAIL_SYNTAX_RE.match(email_norm)
        or ".." in email_norm
    ):
        return (
            {
                "allowed": False,
                "risk_level": "high",
                "reason": "Enter a valid email address (for example, name@gmail.com).",
                "source": "syntax-guard",
                "suggested_email": None,
            },
            email_norm,
            "",
            False,
        )

    local, domain = email_norm.split("@", 1)
    if local.startswith(".") or local.endswith(".") or len(domain) > 253:
        return (
            {
                "allowed": False,
                "risk_level": "high",
                "reason": "Enter a valid email address without leading or trailing dots.",
                "source": "syntax-guard",
                "suggested_email": None,
            },
            email_norm,
            domain,
            False,
        )

    labels = domain.split(".")
    tld = labels[-1]
    if len(tld) < 2 or not tld.isalpha() or any(len(lbl) == 0 or lbl.startswith("-") or lbl.endswith("-") for lbl in labels):
        return (
            {
                "allowed": False,
                "risk_level": "high",
                "reason": "The email domain is not validly formatted.",
                "source": "syntax-guard",
                "suggested_email": None,
            },
            email_norm,
            domain,
            False,
        )

    if tld in RESERVED_FAKE_TLDS or domain in RESERVED_FAKE_DOMAINS:
        return (
            {
                "allowed": False,
                "risk_level": "high",
                "reason": "Placeholder or local test email domains cannot be used. Enter your real email address.",
                "source": "syntax-guard",
                "suggested_email": None,
            },
            email_norm,
            domain,
            False,
        )

    hard_block_local, local_suspicious = _analyze_local_part(local)
    if hard_block_local:
        return (
            {
                "allowed": False,
                "risk_level": "high",
                "reason": "System or no-reply placeholder addresses are not allowed.",
                "source": "syntax-guard",
                "suggested_email": None,
            },
            email_norm,
            domain,
            True,
        )

    if domain in TYPO_DOMAIN_SUGGESTIONS:
        fixed_domain = TYPO_DOMAIN_SUGGESTIONS[domain]
        suggested = f"{local}@{fixed_domain}"
        return (
            {
                "allowed": False,
                "risk_level": "high",
                "reason": f"Did you mean {suggested}? Please correct the email domain typo.",
                "source": "typo-guard",
                "suggested_email": suggested,
            },
            email_norm,
            domain,
            local_suspicious,
        )

    if _match_domain_set(domain, DISPOSABLE_EMAIL_DOMAINS) or any(
        kw in domain for kw in _DISPOSABLE_DOMAIN_KEYWORDS
    ):
        return (
            {
                "allowed": False,
                "risk_level": "high",
                "reason": "Temporary or disposable email addresses are blocked. Please use a permanent personal, work, or school email.",
                "source": "disposable-blocklist",
                "suggested_email": None,
            },
            email_norm,
            domain,
            local_suspicious,
        )

    return None, email_norm, domain, local_suspicious


def _query_doh_record(domain: str, rtype: str) -> Optional[dict]:
    endpoints = (
        ("https://cloudflare-dns.com/dns-query", {"name": domain, "type": rtype}),
        ("https://dns.google/resolve", {"name": domain, "type": rtype}),
    )
    for url, params in endpoints:
        try:
            resp = requests.get(
                url,
                params=params,
                headers={"Accept": "application/dns-json"},
                timeout=2.5,
            )
            if resp.status_code == 200:
                data = resp.json()
                if isinstance(data, dict) and "Status" in data:
                    return data
        except Exception:
            continue
    return None


def _lookup_domain_dns_sync(domain: str) -> dict:
    now = time.time()
    cached = _DOMAIN_DNS_CACHE.get(domain)
    if cached and (now - cached[0]) < _EMAIL_CACHE_TTL_SECONDS:
        return cached[1]

    if len(_DOMAIN_DNS_CACHE) > 512:
        _DOMAIN_DNS_CACHE.clear()

    result = {
        "exists": None,
        "has_mx": None,
        "has_a": None,
        "null_mx": False,
        "mx_hosts": [],
        "disposable_mx": False,
    }

    mx_data = _query_doh_record(domain, "MX")
    if mx_data is not None:
        dns_status = mx_data.get("Status")
        if dns_status == 3:
            result["exists"] = False
            result["has_mx"] = False
            _DOMAIN_DNS_CACHE[domain] = (now, result)
            return result

        if dns_status == 0:
            result["exists"] = True
            answers = mx_data.get("Answer") or []
            mx_hosts = []
            for ans in answers:
                if ans.get("type") != 15:
                    continue
                raw_mx = str(ans.get("data") or "").strip()
                parts = raw_mx.split()
                host = parts[-1].rstrip(".").lower() if parts else ""
                if raw_mx in {"0 .", "0"} or host in {"", "."}:
                    result["null_mx"] = True
                elif host:
                    mx_hosts.append(host)
                    if _match_domain_set(host, DISPOSABLE_EMAIL_DOMAINS) or any(
                        kw in host for kw in _DISPOSABLE_DOMAIN_KEYWORDS
                    ):
                        result["disposable_mx"] = True

            result["mx_hosts"] = mx_hosts[:5]
            result["has_mx"] = bool(mx_hosts)

            if not result["has_mx"] and not result["null_mx"]:
                a_data = _query_doh_record(domain, "A")
                if a_data is not None and a_data.get("Status") == 3:
                    result["exists"] = False
                    result["has_a"] = False
                elif a_data is not None and a_data.get("Status") == 0:
                    a_answers = [ans for ans in (a_data.get("Answer") or []) if ans.get("type") in (1, 5)]
                    result["has_a"] = bool(a_answers)

    _DOMAIN_DNS_CACHE[domain] = (now, result)
    return result


def _parse_ai_json(raw_text: str) -> Optional[dict]:
    cleaned = (raw_text or "").strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned).strip()
    match = re.search(r"\{.*\}", cleaned, re.DOTALL)
    if not match:
        return None
    try:
        parsed = json.loads(match.group(0))
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


def _assess_email_with_gemini_sync(
    email_norm: str,
    domain: str,
    full_name: str,
    dns_info: dict,
    local_suspicious: bool,
) -> Optional[dict]:
    if not GEMINI_API_KEY:
        return None

    local_part = email_norm.split("@", 1)[0]
    cache_key = f"{domain}:{local_part if local_suspicious else '*'}"
    now = time.time()
    cached = _AI_EMAIL_CACHE.get(cache_key)
    if cached and (now - cached[0]) < _EMAIL_CACHE_TTL_SECONDS:
        return cached[1]

    if len(_AI_EMAIL_CACHE) > 512:
        _AI_EMAIL_CACHE.clear()

    system_prompt = (
        "You are an anti-abuse and email authenticity specialist for HealthCatch AI, a patient healthcare platform. "
        "Decide if an email should be allowed for registration. "
        "BLOCK ONLY: temporary/disposable/burner email services, obscure throwaway domains, obvious typos of major providers, "
        "or unmistakable bot/fake placeholder addresses (like fake1234 or keyboard mash). "
        "ALLOW: legitimate personal custom domains, corporate/employer domains, universities (.edu/.ac), healthcare organizations, "
        "and ordinary personal handles with numbers or initials. "
        "Return strict JSON only with keys: "
        '{"verdict":"allow"|"block","risk_level":"low"|"medium"|"high","reason":"short 1-sentence reason for the user","suggested_domain":null|"string"}.'
    )
    user_summary = json.dumps({
        "email": email_norm,
        "domain": domain,
        "full_name": (full_name or "").strip()[:80],
        "dns_exists": dns_info.get("exists"),
        "mx_hosts": dns_info.get("mx_hosts", []),
        "flagged_suspicious_local": local_suspicious,
    })

    payload = {
        "system_instruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": user_summary}]}],
        "generationConfig": {
            "temperature": 0.1,
            "maxOutputTokens": 220,
            "responseMimeType": "application/json",
        },
    }

    for model_id in MODELS_TO_TRY[:4]:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent"
        try:
            resp = requests.post(
                url,
                headers={"Content-Type": "application/json"},
                params={"key": GEMINI_API_KEY},
                json=payload,
                timeout=3.5,
            )
            if resp.status_code in (401, 403, 429):
                break
            if resp.status_code >= 400:
                continue
            data = resp.json()
            candidates = data.get("candidates") or []
            if not candidates:
                continue
            parts = candidates[0].get("content", {}).get("parts") or []
            raw_reply = "".join(p.get("text", "") for p in parts if isinstance(p, dict)).strip()
            parsed = _parse_ai_json(raw_reply)
            if not parsed or parsed.get("verdict") not in ("allow", "block"):
                continue

            verdict_block = parsed["verdict"] == "block"
            suggested_dom = str(parsed.get("suggested_domain") or "").strip().lower() or None
            if suggested_dom and ("@" in suggested_dom or "." not in suggested_dom):
                suggested_dom = None
            suggested_email = f"{local_part}@{suggested_dom}" if verdict_block and suggested_dom else None
            verdict = {
                "allowed": not verdict_block,
                "risk_level": str(parsed.get("risk_level") or ("high" if verdict_block else "low")).lower(),
                "reason": str(parsed.get("reason") or (
                    "This email was flagged by HealthCatch AI as temporary or synthetic."
                    if verdict_block
                    else "Verified by HealthCatch AI."
                )).strip(),
                "source": "gemini-ai",
                "suggested_email": suggested_email,
            }
            _AI_EMAIL_CACHE[cache_key] = (now, verdict)
            return verdict
        except Exception:
            continue

    return None


def _assess_email_authenticity_sync(email_raw: str, full_name: str = "") -> dict:
    """Combines syntax/typo/disposable screening, live DNS MX checks, and Gemini AI risk scoring."""
    blocked, email_norm, domain, local_suspicious = _fast_email_screen(email_raw)
    if blocked:
        return blocked

    is_trusted_domain = domain in TRUSTED_EMAIL_DOMAINS
    if is_trusted_domain and not local_suspicious:
        return {
            "allowed": True,
            "risk_level": "low",
            "reason": "Trusted email provider verified.",
            "source": "trusted-provider",
            "suggested_email": None,
        }

    dns_info = {"exists": True, "has_mx": True, "has_a": True, "null_mx": False, "mx_hosts": [], "disposable_mx": False}
    if not is_trusted_domain:
        dns_info = _lookup_domain_dns_sync(domain)
        if dns_info.get("exists") is False:
            return {
                "allowed": False,
                "risk_level": "high",
                "reason": f"The domain '{domain}' does not exist. Check for typos and enter a valid email address.",
                "source": "dns-mx",
                "suggested_email": None,
            }
        if dns_info.get("null_mx"):
            return {
                "allowed": False,
                "risk_level": "high",
                "reason": f"The domain '{domain}' is configured to reject all incoming mail.",
                "source": "dns-mx",
                "suggested_email": None,
            }
        if dns_info.get("disposable_mx"):
            return {
                "allowed": False,
                "risk_level": "high",
                "reason": "This email domain routes to a temporary or disposable mail service, which is not permitted.",
                "source": "dns-mx",
                "suggested_email": None,
            }
        if dns_info.get("has_mx") is False and dns_info.get("has_a") is False:
            return {
                "allowed": False,
                "risk_level": "high",
                "reason": f"No active mail server (MX record) was found for '{domain}'. Use a real email address that can receive mail.",
                "source": "dns-mx",
                "suggested_email": None,
            }

    ai_verdict = _assess_email_with_gemini_sync(email_norm, domain, full_name, dns_info, local_suspicious)
    if ai_verdict is not None:
        if ai_verdict["allowed"] and not is_trusted_domain and dns_info.get("has_mx"):
            ai_verdict = {**ai_verdict, "source": "dns-mx+gemini-ai"}
        return ai_verdict

    if local_suspicious:
        base_local = email_norm.split("@", 1)[0].split("+", 1)[0]
        if any(tok in base_local for tok in _BOGUS_LOCAL_TOKENS) or re.match(
            r"^(fake|temp|spam|trash|dummy|burner)\d*$", base_local
        ):
            return {
                "allowed": False,
                "risk_level": "high",
                "reason": "Fake or throwaway placeholder email addresses are not permitted.",
                "source": "heuristic-guard",
                "suggested_email": None,
            }

    return {
        "allowed": True,
        "risk_level": "low",
        "reason": "Mail server verified." if not is_trusted_domain and dns_info.get("has_mx") else "Email format verified.",
        "source": "dns-mx" if not is_trusted_domain and dns_info.get("has_mx") else "trusted-provider",
        "suggested_email": None,
    }


async def _assess_email_authenticity_async(email_raw: str, full_name: str = "") -> dict:
    return await asyncio.to_thread(_assess_email_authenticity_sync, email_raw, full_name)


# ── Stateless 6-Digit Email OTP Verification ─────────────────────────────
OTP_TTL_SECONDS = 600


def _sign_otp_payload(payload_dict: dict, secret: str = OTP_SECRET) -> str:
    raw = json.dumps(payload_dict, separators=(",", ":"), sort_keys=True).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("utf-8").rstrip("=")
    sig = hmac.new(secret.encode("utf-8"), b64.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def _verify_otp_token_signature(token: str, secret: str = OTP_SECRET) -> Optional[dict]:
    if not token or "." not in token:
        return None
    b64, sig = token.split(".", 1)
    expected_sig = hmac.new(secret.encode("utf-8"), b64.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected_sig):
        return None
    padded = b64 + "=" * (-len(b64) % 4)
    try:
        return json.loads(base64.urlsafe_b64decode(padded.encode("utf-8")).decode("utf-8"))
    except Exception:
        return None


def _hash_otp_code(email_norm: str, uid: str, nonce: str, otp: str) -> str:
    msg = f"{email_norm}:{uid}:{nonce}:{otp}".encode("utf-8")
    return hmac.new(OTP_SECRET.encode("utf-8"), msg, hashlib.sha256).hexdigest()


def _deliver_otp_email(to_email: str, full_name: str, otp_code: str) -> str:
    greeting_name = full_name.strip() or "Member"
    subject = f"{otp_code} is your HealthCatch AI verification code"
    text_body = (
        f"Hello {greeting_name},\n\n"
        f"Your 6-digit HealthCatch AI verification code is: {otp_code}\n\n"
        "This code expires in 10 minutes. If you did not request this, you can ignore this email.\n"
    )
    html_body = (
        f"<div style='font-family:sans-serif;max-width:480px;padding:24px'>"
        f"<h2 style='margin:0 0 12px;color:#0f766e'>HealthCatch AI Verification</h2>"
        f"<p>Hello {greeting_name},</p>"
        f"<p>Enter the 6-digit code below to verify your email address and unlock your dashboard:</p>"
        f"<div style='font-size:28px;font-weight:600;letter-spacing:6px;padding:16px 20px;"
        f"background:#f0f1eb;border-radius:8px;text-align:center;margin:16px 0'>{otp_code}</div>"
        f"<p style='color:#4d5752;font-size:13px'>This code expires in 10 minutes.</p></div>"
    )

    resend_error = None
    if RESEND_API_KEY:
        try:
            resp = requests.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": f"Bearer {RESEND_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={
                    "from": RESEND_FROM,
                    "to": [to_email],
                    "subject": subject,
                    "text": text_body,
                    "html": html_body,
                },
                timeout=10,
            )
            if resp.status_code < 400:
                return "resend"
            resend_error = f"Resend delivery failed ({resp.status_code}): {resp.text[:200]}"
        except Exception as exc:
            resend_error = f"Resend request error: {exc}"

    if SMTP_HOST and SMTP_USER and SMTP_PASS:
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = SMTP_FROM
        msg["To"] = to_email
        msg.set_content(text_body)
        msg.add_alternative(html_body, subtype="html")
        if SMTP_PORT == 465:
            with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=10) as server:
                server.login(SMTP_USER, SMTP_PASS)
                server.send_message(msg)
        else:
            with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=10) as server:
                server.starttls()
                server.login(SMTP_USER, SMTP_PASS)
                server.send_message(msg)
        return "smtp"

    if resend_error:
        raise HTTPException(
            status_code=502,
            detail=(
                f"{resend_error}. Resend free tier requires verifying your own custom domain "
                "(free .vercel.app domains cannot be verified). Configure Gmail/Brevo SMTP in backend/.env "
                "or verify with Firebase Email Verification."
            ),
        )

    raise HTTPException(
        status_code=503,
        detail="Email OTP delivery is not configured on the server. Set SMTP_HOST/SMTP_USER/SMTP_PASS (Gmail App Password or Brevo) or use Firebase Email Verification.",
    )


@app.post("/api/auth/check-email")
@app.post("/auth/check-email")
async def check_email_authenticity(
    email: str = Form(...),
    full_name: str = Form(""),
    context: str = Form("signup"),
):
    """Screens signup/reset/OTP emails using syntax, disposable lists, DNS MX lookup, and Gemini AI."""
    _ = context
    return await _assess_email_authenticity_async(email, full_name)


@app.post("/api/auth/send-otp")
@app.post("/auth/send-otp")
async def send_email_otp(
    email: str = Form(...),
    uid: str = Form(...),
    full_name: str = Form(""),
):
    """Generates a signed 6-digit OTP challenge and emails it via Resend or SMTP."""
    email_norm = email.strip().lower()
    clean_uid = uid.strip()
    if not email_norm or "@" not in email_norm or not clean_uid:
        raise HTTPException(status_code=400, detail="Valid email and user ID are required.")

    email_verdict = await _assess_email_authenticity_async(email_norm, full_name)
    if not email_verdict.get("allowed", True):
        raise HTTPException(status_code=400, detail=email_verdict.get("reason") or "Disposable or invalid email addresses are not permitted.")

    otp_code = f"{secrets.randbelow(900000) + 100000}"
    nonce = secrets.token_hex(12)
    expires_at = int(time.time()) + OTP_TTL_SECONDS

    try:
        provider_used = await asyncio.to_thread(_deliver_otp_email, email_norm, full_name, otp_code)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Could not deliver OTP email: {exc}")

    challenge_token = _sign_otp_payload({
        "email": email_norm,
        "uid": clean_uid,
        "nonce": nonce,
        "exp": expires_at,
        "hash": _hash_otp_code(email_norm, clean_uid, nonce, otp_code),
    })

    return {
        "sent": True,
        "provider": provider_used,
        "challenge_token": challenge_token,
        "expires_in_seconds": OTP_TTL_SECONDS,
    }


@app.post("/api/auth/verify-otp")
@app.post("/auth/verify-otp")
async def verify_email_otp(
    email: str = Form(...),
    uid: str = Form(...),
    otp: str = Form(...),
    challenge_token: str = Form(...),
):
    """Verifies a 6-digit OTP code against the HMAC-signed challenge token."""
    email_norm = email.strip().lower()
    clean_uid = uid.strip()
    clean_otp = otp.strip()

    payload = _verify_otp_token_signature(challenge_token.strip())
    if not payload:
        raise HTTPException(status_code=400, detail="Invalid verification challenge. Request a new OTP.")

    if int(time.time()) > int(payload.get("exp", 0)):
        raise HTTPException(status_code=400, detail="Verification code expired. Request a new OTP.")

    if payload.get("email") != email_norm or payload.get("uid") != clean_uid:
        raise HTTPException(status_code=400, detail="Verification token does not match this account.")

    expected_hash = _hash_otp_code(email_norm, clean_uid, payload.get("nonce", ""), clean_otp)
    if not hmac.compare_digest(expected_hash, payload.get("hash", "")):
        raise HTTPException(status_code=400, detail="Incorrect 6-digit verification code.")

    return {"verified": True, "email": email_norm, "uid": clean_uid}


# ── Supabase Account Governance & Stealth Admin APIs ─────────────────────
def _supabase_configured() -> bool:
    return bool(SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY)


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _parse_iso_utc(raw: Optional[str]) -> Optional[datetime]:
    if not raw or not isinstance(raw, str):
        return None
    try:
        normalized = raw.replace("Z", "+00:00")
        dt = datetime.fromisoformat(normalized)
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except Exception:
        return None


def _compute_cooldown_fields(row: Optional[dict]) -> dict:
    if not row:
        return {}
    out = dict(row)
    purge_dt = _parse_iso_utc(row.get("scheduled_purge_at"))
    if row.get("status") == "pending_deletion" and purge_dt:
        remaining_sec = max(0, int((purge_dt - _now_utc()).total_seconds()))
        out["seconds_remaining"] = remaining_sec
        out["days_remaining"] = max(1, (remaining_sec + 86399) // 86400) if remaining_sec > 0 else 0
    else:
        out["seconds_remaining"] = 0
        out["days_remaining"] = 0
    return out


def _supabase_request(
    method: str,
    path: str,
    json_body=None,
    prefer: str = "return=representation",
):
    if not _supabase_configured():
        raise HTTPException(
            status_code=503,
            detail="Supabase is not connected on the backend. Connect Supabase in Vercel and set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.",
        )

    url = f"{SUPABASE_URL}/rest/v1/{path}"
    headers = {
        "apikey": SUPABASE_SERVICE_ROLE_KEY,
        "Authorization": f"Bearer {SUPABASE_SERVICE_ROLE_KEY}",
        "Content-Type": "application/json",
        "Prefer": prefer,
    }
    resp = requests.request(method, url, headers=headers, json=json_body, timeout=10)
    if resp.status_code >= 400:
        err_text = resp.text[:300]
        if "PGRST205" in err_text or "Could not find the table" in err_text:
            raise HTTPException(
                status_code=503,
                detail="Required Supabase table not found. Run supabase/schema.sql in the Supabase SQL Editor.",
            )
        raise HTTPException(status_code=502, detail=f"Supabase request error ({resp.status_code}): {err_text}")

    if not resp.text.strip():
        return None
    return resp.json()


def _verify_firebase_token_sync(id_token: str) -> dict:
    if not FIREBASE_WEB_API_KEY:
        raise HTTPException(
            status_code=503,
            detail="Server Firebase Web API key not configured. Set VITE_FIREBASE_API_KEY or FIREBASE_WEB_API_KEY.",
        )

    resp = requests.post(
        f"https://identitytoolkit.googleapis.com/v1/accounts:lookup?key={FIREBASE_WEB_API_KEY}",
        json={"idToken": id_token},
        timeout=10,
    )
    if resp.status_code >= 400:
        raise HTTPException(status_code=401, detail="Invalid or expired Firebase authentication session.")

    users = resp.json().get("users") or []
    if not users:
        raise HTTPException(status_code=401, detail="Authenticated user not found.")

    user = users[0]
    if user.get("disabled"):
        raise HTTPException(status_code=403, detail="This account has been disabled.")

    providers = [p.get("providerId") for p in user.get("providerUserInfo", []) if p.get("providerId")]
    return {
        "uid": user.get("localId", ""),
        "email": (user.get("email") or "").strip().lower(),
        "display_name": (user.get("displayName") or "").strip(),
        "email_verified": bool(user.get("emailVerified")),
        "providers": providers,
    }


async def _require_firebase_user(request: Request) -> dict:
    auth_header = request.headers.get("authorization", "").strip()
    if not auth_header.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Missing Firebase bearer token.")
    id_token = auth_header[7:].strip()
    if not id_token:
        raise HTTPException(status_code=401, detail="Empty Firebase bearer token.")
    return await asyncio.to_thread(_verify_firebase_token_sync, id_token)


def _purge_account_row_sync(uid: str, reason: str = "14-day cooldown expired") -> Optional[dict]:
    now_iso = _now_utc().isoformat()
    safe_hash = hashlib.sha256(uid.encode("utf-8")).hexdigest()[:12]
    payload = {
        "status": "purged",
        "email": f"purged+{safe_hash}@deleted.local",
        "full_name": "Purged account",
        "phone": "",
        "dob": "",
        "age": None,
        "blood_group": "",
        "deletion_reason": reason[:240],
        "updated_at": now_iso,
    }
    rows = _supabase_request("PATCH", f"hc_accounts?uid=eq.{quote(uid)}", json_body=payload)
    return rows[0] if isinstance(rows, list) and rows else payload


def _sweep_expired_deletions_sync() -> int:
    if not _supabase_configured():
        return 0
    now_iso = _now_utc().isoformat()
    expired = _supabase_request(
        "GET",
        f"hc_accounts?status=eq.pending_deletion&scheduled_purge_at=lte.{quote(now_iso)}&select=uid",
    )
    if not isinstance(expired, list) or not expired:
        return 0

    count = 0
    for row in expired:
        row_uid = row.get("uid")
        if row_uid:
            _purge_account_row_sync(row_uid, "14-day recovery window expired")
            count += 1
    return count


def _fetch_account_row_sync(uid: str) -> Optional[dict]:
    rows = _supabase_request("GET", f"hc_accounts?uid=eq.{quote(uid)}&limit=1")
    if not isinstance(rows, list) or not rows:
        return None
    row = rows[0]
    purge_dt = _parse_iso_utc(row.get("scheduled_purge_at"))
    if row.get("status") == "pending_deletion" and purge_dt and _now_utc() >= purge_dt:
        purged = _purge_account_row_sync(uid, "14-day recovery window expired")
        return _compute_cooldown_fields(purged)
    return _compute_cooldown_fields(row)


@app.post("/api/account/sync")
@app.post("/account/sync")
async def sync_account_profile(
    request: Request,
    full_name: str = Form(""),
    phone: str = Form(""),
    dob: str = Form(""),
    age: str = Form(""),
    gender: str = Form(""),
    blood_group: str = Form(""),
    auth_provider: str = Form(""),
    verified: str = Form("false"),
    verified_method: str = Form(""),
):
    """Synchronizes verified member metadata to Supabase without overwriting lock/deletion status."""
    caller = await _require_firebase_user(request)
    if not _supabase_configured():
        return {"supabase_configured": False, "status": "active"}

    def _sync():
        uid = caller["uid"]
        existing = _fetch_account_row_sync(uid)
        if not existing and caller["email"]:
            blocked, _, _, _ = _fast_email_screen(caller["email"])
            if blocked:
                raise HTTPException(status_code=400, detail=blocked["reason"])
        now_iso = _now_utc().isoformat()

        parsed_age = None
        if age.strip().isdigit():
            val = int(age.strip())
            if 1 <= val <= 115:
                parsed_age = val

        is_verified = verified.strip().lower() in ("true", "1", "yes")
        if existing and existing.get("status") == "purged":
            return {"supabase_configured": True, "account": existing}

        merged_verified = bool(existing.get("verified")) if existing else False
        merged_method = (existing.get("verified_method") or "") if existing else ""
        if is_verified:
            merged_verified = True
            if verified_method.strip():
                merged_method = verified_method.strip()

        record = {
            "uid": uid,
            "email": caller["email"] or (existing or {}).get("email", ""),
            "full_name": full_name.strip() or (existing or {}).get("full_name") or caller["display_name"],
            "phone": phone.strip() or (existing or {}).get("phone", ""),
            "dob": dob.strip() or (existing or {}).get("dob", ""),
            "age": parsed_age if parsed_age is not None else (existing or {}).get("age"),
            "gender": (gender.strip() or (existing or {}).get("gender") or "unspecified"),
            "blood_group": (blood_group.strip() or (existing or {}).get("blood_group", "")),
            "auth_provider": (auth_provider.strip() or (existing or {}).get("auth_provider") or "password"),
            "verified": merged_verified,
            "verified_method": merged_method,
            "status": (existing or {}).get("status", "active"),
            "deletion_requested_at": (existing or {}).get("deletion_requested_at"),
            "scheduled_purge_at": (existing or {}).get("scheduled_purge_at"),
            "deletion_reason": (existing or {}).get("deletion_reason", ""),
            "last_seen_at": now_iso,
            "updated_at": now_iso,
        }
        rows = _supabase_request(
            "POST",
            "hc_accounts?on_conflict=uid",
            json_body=record,
            prefer="resolution=merge-duplicates,return=representation",
        )
        saved = rows[0] if isinstance(rows, list) and rows else record
        return {"supabase_configured": True, "account": _compute_cooldown_fields(saved)}

    return await asyncio.to_thread(_sync)


@app.get("/api/account/status")
@app.get("/account/status")
async def get_account_status(request: Request):
    """Returns live account governance state (active, 14-day cooldown, suspended, or purged)."""
    caller = await _require_firebase_user(request)
    if not _supabase_configured():
        return {"supabase_configured": False, "status": "active"}

    def _check():
        row = _fetch_account_row_sync(caller["uid"])
        return {
            "supabase_configured": True,
            "status": row.get("status", "active") if row else "active",
            "account": row,
        }

    return await asyncio.to_thread(_check)


@app.post("/api/account/request-deletion")
@app.post("/account/request-deletion")
async def request_account_deletion(
    request: Request,
    reason: str = Form(""),
):
    """Places account into a 14-day deletion recovery cooldown before permanent purge."""
    caller = await _require_firebase_user(request)
    if not _supabase_configured():
        raise HTTPException(
            status_code=503,
            detail="Supabase database is required for account deletion lifecycle tracking.",
        )

    def _schedule():
        uid = caller["uid"]
        existing = _fetch_account_row_sync(uid)
        if existing and existing.get("status") == "purged":
            raise HTTPException(status_code=410, detail="Account has already been purged.")
        if existing and existing.get("status") == "suspended":
            raise HTTPException(status_code=403, detail="Suspended accounts must contact support before changes.")

        now = _now_utc()
        purge_at = now + timedelta(days=DELETION_COOLDOWN_DAYS)
        payload = {
            "uid": uid,
            "email": caller["email"] or (existing or {}).get("email", ""),
            "full_name": (existing or {}).get("full_name") or caller["display_name"],
            "status": "pending_deletion",
            "deletion_requested_at": now.isoformat(),
            "scheduled_purge_at": purge_at.isoformat(),
            "deletion_reason": reason.strip()[:240],
            "updated_at": now.isoformat(),
        }
        rows = _supabase_request(
            "POST",
            "hc_accounts?on_conflict=uid",
            json_body=payload,
            prefer="resolution=merge-duplicates,return=representation",
        )
        saved = rows[0] if isinstance(rows, list) and rows else payload
        return {"scheduled": True, "account": _compute_cooldown_fields(saved)}

    return await asyncio.to_thread(_schedule)


@app.post("/api/account/recover")
@app.post("/account/recover")
async def recover_account_from_deletion(request: Request):
    """Cancels a 14-day pending deletion and restores active member access if window hasn't expired."""
    caller = await _require_firebase_user(request)
    if not _supabase_configured():
        raise HTTPException(status_code=503, detail="Supabase is not connected on the backend.")

    def _recover():
        uid = caller["uid"]
        existing = _fetch_account_row_sync(uid)
        if not existing:
            return {"recovered": True, "status": "active", "account": None}

        if existing.get("status") == "purged":
            raise HTTPException(status_code=410, detail="14-day recovery period expired; account was permanently purged.")
        if existing.get("status") == "suspended":
            raise HTTPException(status_code=403, detail="Suspended accounts cannot self-recover. Contact an administrator.")

        now_iso = _now_utc().isoformat()
        rows = _supabase_request(
            "PATCH",
            f"hc_accounts?uid=eq.{quote(uid)}",
            json_body={
                "status": "active",
                "deletion_requested_at": None,
                "scheduled_purge_at": None,
                "deletion_reason": "",
                "updated_at": now_iso,
            },
        )
        saved = rows[0] if isinstance(rows, list) and rows else existing
        return {"recovered": True, "account": _compute_cooldown_fields(saved)}

    return await asyncio.to_thread(_recover)


def _require_admin_config():
    if not ADMIN_EMAILS or not ADMIN_PASSKEY:
        raise HTTPException(
            status_code=503,
            detail="Admin access is disabled on the server. Configure ADMIN_EMAILS and ADMIN_PASSKEY.",
        )


def _record_admin_failure(client_ip: str):
    now = time.time()
    recent = [ts for ts in admin_failed_unlocks[client_ip] if now - ts < ADMIN_LOCKOUT_WINDOW_SECONDS]
    recent.append(now)
    admin_failed_unlocks[client_ip] = recent


def _is_authorized_admin_email_sync(email_norm: str) -> bool:
    if not email_norm:
        return False
    if email_norm in ADMIN_EMAILS:
        return True
    if not _supabase_configured():
        return False
    try:
        rows = _supabase_request("GET", f"hc_admins?email=eq.{quote(email_norm)}&limit=1")
        return bool(isinstance(rows, list) and rows)
    except HTTPException as exc:
        if exc.status_code == 503:
            return False
        raise


def _fetch_admin_roster_sync() -> tuple[list[dict], bool]:
    """Returns merged (bootstrap env + panel-managed) admin emails and whether hc_admins exists."""
    roster_map: dict[str, dict] = {}
    for env_email in sorted(ADMIN_EMAILS):
        roster_map[env_email] = {
            "email": env_email,
            "source": "env",
            "protected": True,
            "added_by": "Server environment",
            "note": "Primary bootstrap admin",
            "created_at": None,
        }

    schema_ready = True
    if _supabase_configured():
        try:
            rows = _supabase_request("GET", "hc_admins?order=created_at.asc&limit=200") or []
            for row in rows:
                em = (row.get("email") or "").strip().lower()
                if not em:
                    continue
                if em in roster_map:
                    continue
                roster_map[em] = {
                    "email": em,
                    "source": "panel",
                    "protected": False,
                    "added_by": row.get("added_by", ""),
                    "note": row.get("note", ""),
                    "created_at": row.get("created_at"),
                }
        except HTTPException as exc:
            if exc.status_code == 503 and "hc_admins" not in exc.detail and "not found" in exc.detail.lower():
                schema_ready = False
            elif exc.status_code == 503 and "schema.sql" in exc.detail:
                schema_ready = False
            else:
                raise

    return list(roster_map.values()), schema_ready


async def _require_admin_session(request: Request) -> dict:
    _require_admin_config()
    caller = await _require_firebase_user(request)
    is_admin = await asyncio.to_thread(_is_authorized_admin_email_sync, caller["email"])
    if not is_admin:
        raise HTTPException(status_code=403, detail="Access denied.")

    admin_token = request.headers.get("x-admin-session", "").strip()
    payload = _verify_otp_token_signature(admin_token, secret=ADMIN_TOKEN_SECRET)
    if (
        not payload
        or payload.get("role") != "admin"
        or payload.get("sub") != caller["uid"]
        or payload.get("email") != caller["email"]
        or int(time.time()) > int(payload.get("exp", 0))
    ):
        raise HTTPException(status_code=403, detail="Admin session missing or expired.")
    return caller


@app.post("/api/admin/route-match")
@app.post("/admin/route-match")
async def match_admin_route(request: Request):
    """Checks whether a requested client path matches server ADMIN_PATH without exposing the secret path."""
    path_val = ""
    hash_val = ""
    try:
        body = await request.json()
        if isinstance(body, dict):
            path_val = str(body.get("path") or "")
            hash_val = str(body.get("hash") or "")
    except Exception:
        pass
    norm_path = (path_val.strip().rstrip("/") or "/")
    norm_hash = hash_val.strip().rstrip("/")
    matched = hmac.compare_digest(norm_path, ADMIN_ROUTE_PATH) or hmac.compare_digest(
        norm_hash, f"#{ADMIN_ROUTE_PATH}"
    )
    return JSONResponse(content={"matched": bool(matched)}, headers={"Cache-Control": "no-store"})


@app.post("/api/admin/unlock")
@app.post("/admin/unlock")
async def unlock_admin_console(
    request: Request,
    passkey: str = Form(...),
):
    """Dual-factor admin gate: verified Firebase admin email + server passkey + lockout protection."""
    _require_admin_config()
    if not _supabase_configured():
        raise HTTPException(status_code=503, detail="Supabase connection is required for the Admin Console.")

    ip = _client_ip(request)
    now = time.time()
    admin_failed_unlocks[ip] = [ts for ts in admin_failed_unlocks[ip] if now - ts < ADMIN_LOCKOUT_WINDOW_SECONDS]
    if len(admin_failed_unlocks[ip]) >= ADMIN_MAX_FAILED_UNLOCKS:
        raise HTTPException(status_code=429, detail="Too many failed unlock attempts. Try again in 15 minutes.")

    caller = await _require_firebase_user(request)
    is_admin = await asyncio.to_thread(_is_authorized_admin_email_sync, caller["email"])
    if not is_admin:
        _record_admin_failure(ip)
        raise HTTPException(status_code=403, detail="Access denied.")

    if not hmac.compare_digest(passkey.strip(), ADMIN_PASSKEY):
        _record_admin_failure(ip)
        raise HTTPException(status_code=403, detail="Access denied.")

    admin_failed_unlocks.pop(ip, None)
    token = _sign_otp_payload(
        {
            "role": "admin",
            "sub": caller["uid"],
            "email": caller["email"],
            "exp": int(now) + ADMIN_SESSION_TTL_SECONDS,
            "nonce": secrets.token_hex(8),
        },
        secret=ADMIN_TOKEN_SECRET,
    )
    return {
        "unlocked": True,
        "admin_token": token,
        "expires_in_seconds": ADMIN_SESSION_TTL_SECONDS,
        "email": caller["email"],
    }


@app.get("/api/admin/accounts")
@app.get("/admin/accounts")
async def admin_list_accounts(request: Request):
    """Returns all Supabase member accounts and governance summary for authenticated admins."""
    await _require_admin_session(request)

    def _list():
        purged_now = _sweep_expired_deletions_sync()
        rows = _supabase_request("GET", "hc_accounts?order=updated_at.desc&limit=500") or []
        accounts = [_compute_cooldown_fields(r) for r in rows]
        counts = {"total": len(accounts), "active": 0, "pending_deletion": 0, "suspended": 0, "purged": 0}
        for acc in accounts:
            st = acc.get("status", "active")
            if st in counts:
                counts[st] += 1
        return {"accounts": accounts, "counts": counts, "auto_purged_now": purged_now}

    return await asyncio.to_thread(_list)


@app.post("/api/admin/accounts/{target_uid}/action")
@app.post("/admin/accounts/{target_uid}/action")
async def admin_account_action(
    target_uid: str,
    request: Request,
    action: str = Form(...),
    reason: str = Form(""),
):
    """Executes administrative account actions (restore, activate, suspend, verify, schedule_delete, purge_now)."""
    admin = await _require_admin_session(request)
    clean_uid = target_uid.strip()
    clean_action = action.strip().lower()
    if not clean_uid:
        raise HTTPException(status_code=400, detail="Target account UID is required.")

    if clean_uid == admin["uid"] and clean_action in ("suspend", "schedule_delete", "purge_now"):
        raise HTTPException(status_code=400, detail="Cannot lock or purge the active admin account.")

    def _apply():
        now = _now_utc()
        now_iso = now.isoformat()
        if clean_action in ("restore", "activate"):
            patch = {
                "status": "active",
                "deletion_requested_at": None,
                "scheduled_purge_at": None,
                "deletion_reason": "",
                "updated_at": now_iso,
            }
        elif clean_action == "suspend":
            patch = {
                "status": "suspended",
                "deletion_reason": reason.strip()[:240] or "Suspended by administrator",
                "updated_at": now_iso,
            }
        elif clean_action == "verify":
            patch = {"verified": True, "verified_method": "admin_override", "updated_at": now_iso}
        elif clean_action == "schedule_delete":
            patch = {
                "status": "pending_deletion",
                "deletion_requested_at": now_iso,
                "scheduled_purge_at": (now + timedelta(days=DELETION_COOLDOWN_DAYS)).isoformat(),
                "deletion_reason": reason.strip()[:240] or "Scheduled by administrator",
                "updated_at": now_iso,
            }
        elif clean_action == "purge_now":
            updated = _purge_account_row_sync(clean_uid, reason.strip() or "Purged immediately by administrator")
            return {"updated": True, "account": _compute_cooldown_fields(updated)}
        else:
            raise HTTPException(status_code=400, detail="Unsupported admin action.")

        rows = _supabase_request("PATCH", f"hc_accounts?uid=eq.{quote(clean_uid)}", json_body=patch)
        if not rows:
            raise HTTPException(status_code=404, detail="Target account not found.")
        return {"updated": True, "account": _compute_cooldown_fields(rows[0])}

    return await asyncio.to_thread(_apply)


@app.get("/api/admin/admins")
@app.get("/admin/admins")
async def admin_list_admins(request: Request):
    """Lists all authorized admin emails (protected env bootstrap + panel-managed)."""
    await _require_admin_session(request)
    admins, schema_ready = await asyncio.to_thread(_fetch_admin_roster_sync)
    return {"admins": admins, "schema_ready": schema_ready}


@app.post("/api/admin/admins")
@app.post("/admin/admins")
async def admin_add_admins(
    request: Request,
    emails: str = Form(...),
    note: str = Form(""),
):
    """Adds one or more (comma/whitespace separated) admin emails into Supabase hc_admins."""
    admin = await _require_admin_session(request)
    raw_tokens = [tok.strip().lower() for tok in re.split(r"[\s,;]+", emails or "") if tok.strip()]
    unique_emails = list(dict.fromkeys(raw_tokens))
    if not unique_emails:
        raise HTTPException(status_code=400, detail="Enter at least one valid email address.")
    if len(unique_emails) > 25:
        raise HTTPException(status_code=400, detail="Add up to 25 admin emails per request.")

    for em in unique_emails:
        blocked, _, _, _ = _fast_email_screen(em)
        if blocked:
            raise HTTPException(status_code=400, detail=f"Rejected '{em}': {blocked['reason']}")

    def _save():
        existing_rows, schema_ready = _fetch_admin_roster_sync()
        if not schema_ready:
            raise HTTPException(
                status_code=503,
                detail="Supabase table hc_admins is missing. Run the latest supabase/schema.sql in your Supabase SQL Editor first.",
            )
        existing_set = {item["email"] for item in existing_rows}
        now_iso = _now_utc().isoformat()
        clean_note = (note or "").strip()[:160]

        to_insert = []
        already_present = []
        for em in unique_emails:
            if em in existing_set:
                already_present.append(em)
            else:
                to_insert.append({
                    "email": em,
                    "added_by": admin["email"],
                    "note": clean_note,
                    "updated_at": now_iso,
                })

        if to_insert:
            _supabase_request(
                "POST",
                "hc_admins?on_conflict=email",
                json_body=to_insert,
                prefer="resolution=merge-duplicates,return=representation",
            )

        updated_roster, ready_after = _fetch_admin_roster_sync()
        return {
            "added": [row["email"] for row in to_insert],
            "already_present": already_present,
            "admins": updated_roster,
            "schema_ready": ready_after,
        }

    return await asyncio.to_thread(_save)


@app.post("/api/admin/admins/remove")
@app.post("/admin/admins/remove")
async def admin_remove_admin(
    request: Request,
    email: str = Form(...),
):
    """Removes a panel-added admin email while protecting primary .env ADMIN_EMAILS."""
    admin = await _require_admin_session(request)
    clean_email = (email or "").strip().lower()
    if not clean_email or "@" not in clean_email:
        raise HTTPException(status_code=400, detail="Valid admin email is required.")
    if clean_email in ADMIN_EMAILS:
        raise HTTPException(
            status_code=400,
            detail="Primary .env ADMIN_EMAILS are protected and must be changed in server environment variables.",
        )
    if clean_email == admin["email"]:
        raise HTTPException(status_code=400, detail="Cannot remove the currently active admin account.")

    def _remove():
        _supabase_request("DELETE", f"hc_admins?email=eq.{quote(clean_email)}")
        updated_roster, ready_after = _fetch_admin_roster_sync()
        return {"removed": clean_email, "admins": updated_roster, "schema_ready": ready_after}

    return await asyncio.to_thread(_remove)


@app.post("/api/admin/purge-expired")
@app.post("/admin/purge-expired")
async def admin_purge_expired(request: Request):
    """Purges all accounts whose 14-day deletion recovery cooldown has elapsed."""
    await _require_admin_session(request)
    count = await asyncio.to_thread(_sweep_expired_deletions_sync)
    return {"purged_count": count}


@app.get("/api/cron/purge-deleted-accounts")
async def cron_purge_expired_accounts(request: Request):
    """Scheduled endpoint for Vercel Cron to purge accounts past their 14-day cooldown."""
    if not CRON_SECRET:
        raise HTTPException(status_code=503, detail="CRON_SECRET not configured.")
    auth_header = request.headers.get("authorization", "").strip()
    expected = f"Bearer {CRON_SECRET}"
    if not hmac.compare_digest(auth_header, expected):
        raise HTTPException(status_code=403, detail="Forbidden.")
    count = await asyncio.to_thread(_sweep_expired_deletions_sync)
    return {"ok": True, "purged_count": count}


# ── Lab Report OCR Extraction (Gemini Multimodal) ────────────────────────
_LAB_MARKER_IDS = {
    "glucose_fasting": ("Fasting Glucose", "mg/dL"),
    "hba1c": ("HbA1c", "%"),
    "total_cholesterol": ("Total Cholesterol", "mg/dL"),
    "ldl": ("LDL Cholesterol", "mg/dL"),
    "hdl": ("HDL Cholesterol", "mg/dL"),
    "tsh": ("TSH", "mIU/L"),
    "hemoglobin": ("Hemoglobin", "g/dL"),
    "wbc": ("WBC Count", "10^3/µL"),
    "vitamin_d": ("Vitamin D (25-OH)", "ng/mL"),
}


@app.post("/api/labs/extract")
@app.post("/labs/extract")
async def extract_lab_report(
    request: Request,
    file: UploadFile = File(...),
):
    """Extracts structured lab markers from an uploaded report PDF or image via Gemini."""
    await _require_firebase_user(request)
    if not file or not file.filename:
        raise HTTPException(status_code=400, detail="Attach a lab report PDF or image file.")

    allowed_mimes = {"image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"}
    mime_type = _resolve_mime_type(file)
    if mime_type not in allowed_mimes:
        raise HTTPException(status_code=400, detail="Unsupported file format. Upload a JPG, PNG, WebP, GIF, or PDF.")

    file_bytes = await file.read()
    if len(file_bytes) > 4 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Uploaded lab report exceeds the 4 MB limit.")

    if not GEMINI_API_KEY:
        return {
            "extracted": [],
            "source": "unavailable",
            "notice": "Gemini API key is not configured on the server. Enter values manually below.",
        }

    prompt = (
        "Extract numeric clinical lab test values from the attached lab report. "
        "Only map clearly visible results to these exact marker keys: "
        f"{', '.join(_LAB_MARKER_IDS.keys())}. "
        "Return strict JSON only: "
        '{"report_date":"YYYY-MM-DD or empty","readings":[{"marker":"key","value":number,"unit":"string"}]}. '
        "If no markers are clearly readable, return {\"report_date\":\"\",\"readings\":[]}."
    )
    payload = {
        "contents": [{
            "role": "user",
            "parts": [
                {"text": prompt},
                {"inline_data": {"mime_type": mime_type, "data": base64.b64encode(file_bytes).decode("utf-8")}},
            ],
        }],
        "generationConfig": {
            "temperature": 0.1,
            "maxOutputTokens": 512,
            "responseMimeType": "application/json",
        },
    }

    last_error = None
    for model_id in MODELS_TO_TRY[:4]:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent"
        try:
            resp = await asyncio.to_thread(
                requests.post,
                url,
                headers={"Content-Type": "application/json"},
                params={"key": GEMINI_API_KEY},
                json=payload,
                timeout=12,
            )
            if resp.status_code >= 400:
                last_error = f"HTTP {resp.status_code}"
                continue
            data = resp.json()
            candidates = data.get("candidates") or []
            if not candidates:
                continue
            parts = candidates[0].get("content", {}).get("parts") or []
            raw_text = "".join(p.get("text", "") for p in parts if isinstance(p, dict)).strip()
            parsed = _parse_ai_json(raw_text)
            if not parsed:
                continue
            report_date = str(parsed.get("report_date") or "").strip()[:10]
            cleaned = []
            for item in (parsed.get("readings") or []):
                if not isinstance(item, dict):
                    continue
                marker = str(item.get("marker") or "").strip().lower()
                if marker not in _LAB_MARKER_IDS:
                    continue
                try:
                    val = float(item.get("value"))
                except (TypeError, ValueError):
                    continue
                if not (0 <= val <= 100000):
                    continue
                label, default_unit = _LAB_MARKER_IDS[marker]
                cleaned.append({
                    "marker": marker,
                    "label": label,
                    "value": round(val, 2),
                    "unit": str(item.get("unit") or default_unit).strip()[:20],
                    "date": report_date or _now_utc().strftime("%Y-%m-%d"),
                })
            return {
                "extracted": cleaned,
                "report_date": report_date,
                "source": model_id,
                "disclaimer": "Always verify extracted values against the original lab PDF and review abnormalities with a clinician.",
            }
        except Exception as exc:
            last_error = str(exc)
            continue

    return {
        "extracted": [],
        "source": "fallback",
        "notice": f"Could not extract markers automatically ({last_error or 'parser unavailable'}). Enter values manually below.",
    }


# ── Secure Time-Limited Vault Document Sharing ───────────────────────────
VAULT_SHARE_REGISTRY: dict[str, dict] = {}
VAULT_SHARE_MAX_ENTRIES = 1000
VAULT_SHARE_TTL_OPTIONS = {
    "1h": 3600,
    "24h": 86400,
    "7d": 7 * 86400,
}


def _hash_share_pin(share_id: str, pin: str) -> str:
    return hmac.new(
        OTP_SECRET.encode("utf-8"),
        f"hc-share:{share_id}:{pin}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


@app.post("/api/vault/share")
@app.post("/vault/share")
async def create_vault_share(
    request: Request,
    doc_name: str = Form(...),
    doc_category: str = Form("Record"),
    doc_date: str = Form(""),
    doc_size: str = Form(""),
    doc_summary: str = Form(""),
    doc_content: str = Form(""),
    ttl: str = Form("24h"),
    pin: str = Form(""),
    recipient_label: str = Form(""),
):
    """Creates an HMAC-signed, expiring, optionally PIN-protected vault share link."""
    caller = await _require_firebase_user(request)
    clean_name = doc_name.strip()[:120]
    if not clean_name:
        raise HTTPException(status_code=400, detail="Document name is required.")

    clean_pin = pin.strip()
    if clean_pin and not (4 <= len(clean_pin) <= 8 and clean_pin.isdigit()):
        raise HTTPException(status_code=400, detail="PIN must be 4 to 8 numeric digits (or leave empty).")

    ttl_key = ttl.strip().lower()
    ttl_seconds = VAULT_SHARE_TTL_OPTIONS.get(ttl_key, 86400)
    share_id = secrets.token_hex(6)
    now_ts = int(time.time())
    expires_at_ts = now_ts + ttl_seconds
    expires_iso = datetime.fromtimestamp(expires_at_ts, tz=timezone.utc).isoformat()

    token_payload = {
        "sid": share_id,
        "owner": caller["uid"],
        "owner_name": (caller["display_name"] or caller["email"].split("@")[0] or "Member")[:60],
        "exp": expires_at_ts,
        "pin_hash": _hash_share_pin(share_id, clean_pin) if clean_pin else "",
        "rec": recipient_label.strip()[:60],
        "doc": {
            "name": clean_name,
            "category": doc_category.strip()[:40] or "Record",
            "date": doc_date.strip()[:20],
            "size": doc_size.strip()[:24],
            "summary": doc_summary.strip()[:600],
            "content": doc_content.strip()[:2400],
        },
    }
    signed_token = _sign_otp_payload(token_payload)

    if len(VAULT_SHARE_REGISTRY) >= VAULT_SHARE_MAX_ENTRIES:
        oldest_key = next(iter(VAULT_SHARE_REGISTRY))
        VAULT_SHARE_REGISTRY.pop(oldest_key, None)

    VAULT_SHARE_REGISTRY[share_id] = {
        "share_id": share_id,
        "owner_uid": caller["uid"],
        "doc_name": clean_name,
        "recipient_label": token_payload["rec"],
        "has_pin": bool(clean_pin),
        "created_at": _now_utc().isoformat(),
        "expires_at": expires_iso,
        "revoked": False,
        "revoked_at": None,
        "audit": [],
    }

    return {
        "share_id": share_id,
        "token": signed_token,
        "has_pin": bool(clean_pin),
        "expires_at": expires_iso,
        "ttl": ttl_key if ttl_key in VAULT_SHARE_TTL_OPTIONS else "24h",
        "recipient_label": token_payload["rec"],
        "revoked": False,
        "audit": [],
    }


@app.post("/api/vault/share/access")
@app.post("/vault/share/access")
async def access_vault_share(
    request: Request,
    token: str = Form(...),
    pin: str = Form(""),
    viewer_note: str = Form(""),
):
    """Validates signature, expiry, revocation status, and optional PIN before returning shared document."""
    payload = _verify_otp_token_signature(token.strip())
    if not payload or not payload.get("sid") or not isinstance(payload.get("doc"), dict):
        raise HTTPException(status_code=400, detail="Invalid or tampered share link.")

    share_id = str(payload["sid"])
    if int(time.time()) > int(payload.get("exp", 0)):
        raise HTTPException(status_code=410, detail="This shared link has expired.")

    record = VAULT_SHARE_REGISTRY.get(share_id)
    if record and record.get("revoked"):
        raise HTTPException(status_code=410, detail="This shared link has been revoked by its owner.")

    expected_pin_hash = payload.get("pin_hash") or ""
    if expected_pin_hash:
        clean_pin = pin.strip()
        if not clean_pin:
            return {
                "pin_required": True,
                "share_id": share_id,
                "doc_name": payload["doc"].get("name", "Shared document"),
                "owner_name": payload.get("owner_name", "Member"),
                "expires_at": datetime.fromtimestamp(int(payload["exp"]), tz=timezone.utc).isoformat(),
            }
        actual_hash = _hash_share_pin(share_id, clean_pin)
        if not hmac.compare_digest(actual_hash, expected_pin_hash):
            if record is not None:
                record["audit"].append({
                    "time": _now_utc().isoformat(),
                    "event": "pin_failed",
                    "viewer": viewer_note.strip()[:60] or _client_ip(request)[:24],
                })
                record["audit"] = record["audit"][-25:]
            raise HTTPException(status_code=403, detail="Incorrect PIN for this shared document.")

    if record is not None:
        record["audit"].append({
            "time": _now_utc().isoformat(),
            "event": "viewed",
            "viewer": viewer_note.strip()[:60] or _client_ip(request)[:24],
        })
        record["audit"] = record["audit"][-25:]

    return {
        "pin_required": False,
        "share_id": share_id,
        "owner_name": payload.get("owner_name", "Member"),
        "recipient_label": payload.get("rec", ""),
        "expires_at": datetime.fromtimestamp(int(payload["exp"]), tz=timezone.utc).isoformat(),
        "document": payload["doc"],
    }


@app.post("/api/vault/share/revoke")
@app.post("/vault/share/revoke")
async def revoke_vault_share(
    request: Request,
    share_id: str = Form(...),
):
    """Revokes a previously created vault share link for the authenticated owner."""
    caller = await _require_firebase_user(request)
    clean_id = share_id.strip()
    record = VAULT_SHARE_REGISTRY.get(clean_id)
    if record:
        if record.get("owner_uid") != caller["uid"]:
            raise HTTPException(status_code=403, detail="Only the document owner can revoke this link.")
        record["revoked"] = True
        record["revoked_at"] = _now_utc().isoformat()
        return {"revoked": True, "share_id": clean_id, "revoked_at": record["revoked_at"]}

    VAULT_SHARE_REGISTRY[clean_id] = {
        "share_id": clean_id,
        "owner_uid": caller["uid"],
        "revoked": True,
        "revoked_at": _now_utc().isoformat(),
        "audit": [],
    }
    return {"revoked": True, "share_id": clean_id, "revoked_at": VAULT_SHARE_REGISTRY[clean_id]["revoked_at"]}


@app.get("/api/vault/share/{share_id}/audit")
@app.get("/vault/share/{share_id}/audit")
async def get_vault_share_audit(share_id: str, request: Request):
    """Returns access audit events and revocation state for a share link owner."""
    caller = await _require_firebase_user(request)
    record = VAULT_SHARE_REGISTRY.get(share_id.strip())
    if not record:
        return {"share_id": share_id.strip(), "revoked": False, "audit": []}
    if record.get("owner_uid") != caller["uid"]:
        raise HTTPException(status_code=403, detail="Only the document owner can inspect this audit log.")
    return {
        "share_id": record["share_id"],
        "revoked": bool(record.get("revoked")),
        "revoked_at": record.get("revoked_at"),
        "audit": record.get("audit", []),
    }
