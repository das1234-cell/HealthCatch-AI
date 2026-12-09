import os
import time
import base64
import asyncio
import hashlib
import hmac
import json
import mimetypes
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

# Load local .env files if present without overwriting non-empty platform env vars
_existing_key = os.getenv("GEMINI_API_KEY", "").strip()
load_dotenv(dotenv_path=os.path.join(BASE_DIR, ".env"), override=not bool(_existing_key))
load_dotenv(dotenv_path=os.path.join(ROOT_DIR, ".env"), override=False)
load_dotenv(dotenv_path=os.path.join(ROOT_DIR, "frontend", ".env"), override=False)

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip().strip('"').strip("'")
GEMINI_MODEL_OVERRIDE = os.getenv("GEMINI_MODEL", "").strip().strip('"').strip("'")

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
FIREBASE_WEB_API_KEY = (
    os.getenv("FIREBASE_WEB_API_KEY", "").strip()
    or os.getenv("FIREBASE_API_KEY", "").strip()
    or os.getenv("VITE_FIREBASE_API_KEY", "").strip()
).strip('"').strip("'")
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

    if mode == "mental_health" or any(k in msg_lower for k in ["anxiety", "anxious", "panic", "stress", "overwhelmed", "scared"]):
        return (
            "That sounds heavy to carry right now. Try pacing your breath for a minute to steady your nervous system:\n\n"
            "4-7-8 Breathing Exercise\n"
            "1. Inhale quietly through your nose for 4 seconds.\n"
            "2. Hold gently for 7 seconds.\n"
            "3. Exhale slowly through your mouth for 8 seconds.\n"
            "4. Repeat for 3 to 4 cycles.\n\n"
            "If you want to talk through what brought this on today, share as much or as little as feels comfortable."
        )

    if mode == "symptoms" or any(k in msg_lower for k in ["headache", "fever", "cold", "flu", "cough", "throat", "pain"]):
        return (
            "Thank you for noting these symptoms. Helpful first steps while you monitor how things progress:\n\n"
            "- Hydration: Sip water, broth, or electrolyte solutions regularly.\n"
            "- Rest: Prioritize uninterrupted sleep and avoid strenuous exertion.\n"
            "- Tracking: Note your temperature and whether symptoms ease or worsen over 48 hours.\n\n"
            "Clinical notice: Use over-the-counter medications only per label directions or a clinician's advice. "
            "Seek prompt medical care if a fever rises above 39°C (102°F), lasts more than 3 days, or brings neck stiffness, confusion, or shortness of breath."
        )

    if mode == "nutrition" or any(k in msg_lower for k in ["diet", "food", "nutrition", "protein", "weight", "calories", "meal"]):
        return (
            "Steady nutrition supports daily energy, recovery, and metabolic balance:\n\n"
            "- Plate balance: Fill half your plate with non-starchy vegetables, one quarter with lean protein, and one quarter with whole-food complex carbohydrates.\n"
            "- Daily hydration: Target roughly 30 to 35 ml of fluids per kg of body weight.\n"
            "- Protein baseline: Roughly 1.2 to 1.6 g per kg of body weight supports recovery for active adults.\n\n"
            "Share your specific goal or dietary restrictions to narrow this down further."
        )

    return (
        f"Received your note: \"{message[:100]}\".\n\n"
        "You can switch between General, Symptoms, Counselor, and Nutrition modes above, or attach a lab report or prescription image for review. "
        "Note: Live Gemini model responses require GEMINI_API_KEY to be configured on the server; built-in guidance is active."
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
        "admin_configured": bool(ADMIN_EMAILS and ADMIN_PASSKEY),
        "primary_model": MODELS_TO_TRY[0] if GEMINI_API_KEY else "offline-clinical-advisor",
        "models_available": [*MODELS_TO_TRY, "offline-clinical-advisor"],
        "rate_limiter_active": True,
        "timestamp": time.time(),
    }


@app.get("/api/emergency-hotlines")
@app.get("/emergency-hotlines")
async def get_emergency_hotlines():
    """Provides regional crisis lines and emergency contact numbers."""
    return {"countries": CRISIS_HOTLINES_GLOBAL}


# ── Symptom Triage Assessment Endpoint ───────────────────────────────────
@app.post("/api/symptom-triage")
@app.post("/symptom-triage")
async def triage_symptoms(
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

    if severity_1_to_10 >= 7 or (has_fever and duration_days >= 3):
        return {
            "tier": "URGENT_CARE",
            "urgency": "Urgent Medical Evaluation Recommended (Within 12-24 hours)",
            "risk_score": 7,
            "recommendation": "Schedule an urgent consultation with a clinic or telehealth clinician for a full evaluation.",
            "home_care_suitable": False,
        }

    if duration_days >= 5 or severity_1_to_10 >= 5:
        return {
            "tier": "PRIMARY_CARE",
            "urgency": "Standard Outpatient Appointment Recommended",
            "risk_score": 4,
            "recommendation": "Book a routine appointment with your general physician to review persistent symptoms.",
            "home_care_suitable": True,
        }

    return {
        "tier": "HOME_OBSERVATION",
        "urgency": "Mild / Home Care & Observation",
        "risk_score": 2,
        "recommendation": "Maintain hydration, rest, and symptom tracking. Seek medical care if symptoms worsen or persist beyond 72 hours.",
        "home_care_suitable": True,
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
    message: str = Form(""),
    mode: str = Form("general"),
    file: Optional[UploadFile] = File(None),
):
    """
    Multimodal health chat endpoint powered by Gemini models with built-in clinical fallback.
    Supports general guidance, symptom context, mental health support, and nutrition coaching.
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

    if not GEMINI_API_KEY:
        fallback_reply = generate_offline_fallback_response(clean_message, mode=mode)
        return {
            "reply": fallback_reply,
            "model": "offline-clinical-advisor",
            "source": "fallback",
            "notice": "Gemini API key not configured; built-in clinical guidance is active.",
        }

    try:
        system_prompts = {
            "mental_health": (
                "You are an empathetic, clinically grounded mental wellness assistant for HealthCatch AI. "
                "Acknowledge the user's experience calmly, offer practical cognitive-behavioral or breathing techniques, "
                "and remind them clearly that you are an AI assistant, not a licensed therapist. Keep formatting clean plain text without excessive markdown."
            ),
            "symptoms": (
                "You are a clinical triage information assistant for HealthCatch AI. "
                "Explain medical terms plainly, outline common possibilities without diagnosing, suggest specific questions to ask a doctor, "
                "and clearly note red-flag signs that warrant urgent evaluation."
            ),
            "nutrition": (
                "You are a preventive nutrition coach for HealthCatch AI. "
                "Provide practical, whole-food dietary guidance, hydration targets, and balanced habits. "
                "Avoid extreme diets or unproven supplements."
            ),
            "general": (
                "You are a knowledgeable, calm health assistant for HealthCatch AI. "
                "Keep responses clear, structured, and concise. When reviewing an attached lab report or prescription, "
                "explain terms in plain language and advise confirming changes with the prescribing clinician."
            ),
        }

        system_instruction = system_prompts.get(mode, system_prompts["general"])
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

        payload = {
            "system_instruction": {"parts": [{"text": system_instruction}]},
            "contents": [{"role": "user", "parts": parts}],
            "generationConfig": {
                "temperature": 0.6,
                "topP": 0.95,
                "maxOutputTokens": 1024,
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
                        return {"reply": reply, "model": model_id, "source": "gemini"}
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
        }

    except Exception as exc:
        fallback_reply = generate_offline_fallback_response(clean_message, mode=mode)
        return {
            "reply": fallback_reply,
            "model": "offline-clinical-advisor",
            "source": "fallback",
            "notice": "Temporary server issue; built-in clinical guidance served.",
            "error_detail": str(exc),
        }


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

    if RESEND_API_KEY:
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
        if resp.status_code >= 400:
            raise RuntimeError(f"Resend delivery failed ({resp.status_code}): {resp.text[:200]}")
        return "resend"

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

    raise HTTPException(
        status_code=503,
        detail="Email OTP delivery is not configured on the server. Set RESEND_API_KEY or SMTP_HOST/SMTP_USER/SMTP_PASS.",
    )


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
                detail="Supabase table hc_accounts not found. Run supabase/schema.sql in the Supabase SQL Editor.",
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


async def _require_admin_session(request: Request) -> dict:
    _require_admin_config()
    caller = await _require_firebase_user(request)
    if not caller["email"] or caller["email"] not in ADMIN_EMAILS:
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
    if not caller["email"] or caller["email"] not in ADMIN_EMAILS:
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
