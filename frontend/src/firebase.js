import { initializeApp, getApps } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";

function cleanEnv(value) {
  return typeof value === "string" ? value.trim().replace(/^["']|["']$/g, "") : "";
}

function cleanAuthDomain(value) {
  return cleanEnv(value).replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
}

const firebaseConfig = {
  apiKey: cleanEnv(import.meta.env.VITE_FIREBASE_API_KEY),
  authDomain: cleanAuthDomain(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN),
  projectId: cleanEnv(import.meta.env.VITE_FIREBASE_PROJECT_ID),
  storageBucket: cleanEnv(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET),
  messagingSenderId: cleanEnv(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID),
  appId: cleanEnv(import.meta.env.VITE_FIREBASE_APP_ID),
  measurementId: cleanEnv(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID),
};

let app = null;
let auth = null;
let provider = null;

try {
  if (firebaseConfig.apiKey) {
    app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
    auth = getAuth(app);
    provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
  } else {
    console.warn(
      "[HealthCatch] Firebase API Key is not set in frontend/.env. App will support Guest/Demo mode."
    );
  }
} catch (error) {
  console.warn("[HealthCatch] Firebase initialization caught error:", error);
}

export { auth, provider, app };
