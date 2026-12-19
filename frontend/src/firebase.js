import { initializeApp, getApps } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";

function cleanEnv(value) {
  return typeof value === "string" ? value.trim().replace(/^["']|["']$/g, "") : "";
}

function cleanAuthDomain(value) {
  return cleanEnv(value).replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
}

let app = null;
let auth = null;
let provider = null;
let initPromise = null;

function initFirebaseFromConfig(cfg) {
  if (!cfg?.apiKey) return false;
  const firebaseConfig = {
    apiKey: cleanEnv(cfg.apiKey),
    authDomain: cleanAuthDomain(cfg.authDomain),
    projectId: cleanEnv(cfg.projectId),
    storageBucket: cleanEnv(cfg.storageBucket),
    messagingSenderId: cleanEnv(cfg.messagingSenderId),
    appId: cleanEnv(cfg.appId),
    measurementId: cleanEnv(cfg.measurementId),
  };
  try {
    app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
    auth = getAuth(app);
    provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    return true;
  } catch (error) {
    console.warn("[HealthCatch] Firebase initialization caught error:", error);
    return false;
  }
}

// Optional fast-path if VITE_FIREBASE_* was injected at build time; default loads from backend /api/client-config
if (import.meta.env.VITE_FIREBASE_API_KEY) {
  initFirebaseFromConfig({
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
  });
}

export async function ensureFirebaseInitialized() {
  if (auth) return { app, auth, provider };
  if (!initPromise) {
    const base = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
    initPromise = fetch(`${base}/api/client-config`, {
      cache: "no-store",
      ...(controller ? { signal: controller.signal } : {}),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.firebase?.apiKey) {
          initFirebaseFromConfig(data.firebase);
        } else {
          console.warn("[HealthCatch] Firebase client config is unset on backend; running in Guest/Demo mode.");
        }
        return { app, auth, provider };
      })
      .catch(() => {
        console.warn("[HealthCatch] Backend client config unreachable; running in Guest/Demo mode.");
        return { app, auth, provider };
      })
      .finally(() => {
        if (timer) clearTimeout(timer);
        if (!auth) initPromise = null;
      });
  }
  return initPromise;
}

export { auth, provider, app };
