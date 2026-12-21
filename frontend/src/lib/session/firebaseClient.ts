import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  GoogleAuthProvider,
  connectAuthEmulator,
  getAuth,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from "firebase/auth";
import {
  connectFirestoreEmulator,
  doc,
  getDoc,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from "firebase/firestore";
import { getDesktopBridge, isDesktopApp } from "@/lib/desktop";
import type { StudioUser } from "@/types/auth";
import { roleForAccount, toStudioUser } from "./roles";

/**
 * Firebase for Option A, set up the way mostafaelsheikh.com does it: public web config from
 * NEXT_PUBLIC_FIREBASE_* (inlined at build time), one owner email, emulators only on localhost.
 * Keep each process.env read literal so Next inlines it.
 */
function readConfig() {
  return {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() ?? "",
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() ?? "",
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() ?? "",
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim() ?? "",
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?.trim() ?? "",
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim() ?? "",
  };
}

export function isFirebaseConfigured(): boolean {
  const c = readConfig();
  return Boolean(c.apiKey && c.authDomain && c.projectId && c.appId);
}

export function getOwnerEmail(): string {
  return (process.env.NEXT_PUBLIC_OWNER_EMAIL ?? "").trim().toLowerCase();
}

export interface FirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

let services: FirebaseServices | null = null;

export function getFirebaseServices(): FirebaseServices | null {
  if (!isFirebaseConfigured()) return null;
  if (services) return services;
  const app = getApps().length ? getApp() : initializeApp(readConfig());
  const auth = getAuth(app);
  // Lessons carry optional fields; Firestore rejects undefined unless told to drop it.
  // The Mac app also keeps a persistent cache, so courses open and edits queue while offline.
  const db = initializeFirestore(app, {
    ignoreUndefinedProperties: true,
    ...(isDesktopApp() ? { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) } : {}),
  });
  if (process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS === "1") {
    if (typeof window !== "undefined" && !["localhost", "127.0.0.1"].includes(window.location.hostname)) {
      throw new Error("Firebase emulators may only be used on localhost.");
    }
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
  }
  services = { app, auth, db };
  return services;
}

/** Resolves the signed-in Firebase user to a studio user, or null when signed out or unverified. */
export async function studioUserFor(user: User, db: Firestore): Promise<StudioUser | null> {
  const email = user.email?.toLowerCase() ?? "";
  let assigned: unknown = null;
  if (email && user.emailVerified) {
    try {
      const snap = await getDoc(doc(db, "studio_roles", email));
      assigned = snap.exists() ? snap.data().role : null;
    } catch {
      assigned = null; // Rules deny the read when no role was assigned: treat as learner.
    }
  }
  const role = roleForAccount({ email: user.email, emailVerified: user.emailVerified }, getOwnerEmail(), assigned);
  return role ? toStudioUser(user, role) : null;
}

export function watchStudioUser(
  onChange: (user: StudioUser | null, state: "signed-out" | "unverified" | "signed-in") => void
): () => void {
  const s = getFirebaseServices();
  if (!s) {
    onChange(null, "signed-out");
    return () => {};
  }
  return onAuthStateChanged(s.auth, async (fbUser) => {
    if (!fbUser) return onChange(null, "signed-out");
    const studioUser = await studioUserFor(fbUser, s.db);
    onChange(studioUser, studioUser ? "signed-in" : "unverified");
  });
}

export async function signInWithGoogle(): Promise<void> {
  const s = getFirebaseServices();
  if (!s) throw new Error("Firebase is not configured.");
  // Google blocks sign-in inside app windows: the Mac app signs in through the system browser
  // and hands back the Google ID token (desktop/src/googleAuth.js).
  const desktop = getDesktopBridge();
  if (desktop) {
    const { idToken, accessToken } = await desktop.googleSignIn();
    await signInWithCredential(s.auth, GoogleAuthProvider.credential(idToken, accessToken ?? undefined));
    return;
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  await signInWithPopup(s.auth, provider);
}

export async function signOutFirebase(): Promise<void> {
  const s = getFirebaseServices();
  if (s) await signOut(s.auth);
}
