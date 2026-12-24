import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
  type Auth,
} from 'firebase/auth';

const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
];

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let inMemoryGoogleToken: string | null = null;

export function getInMemoryGoogleToken(): string | null {
  return inMemoryGoogleToken;
}

export function clearInMemoryGoogleToken(): void {
  inMemoryGoogleToken = null;
}

export async function loadWorkspaceFirebaseConfig(): Promise<{
  configured: boolean;
  config?: Record<string, string>;
}> {
  const res = await fetch('/api/workspace/firebase-config', { credentials: 'include' });
  if (!res.ok) return { configured: false };
  return (await res.json()) as { configured: boolean; config?: Record<string, string> };
}

async function ensureFirebaseAuth(): Promise<Auth> {
  if (cachedAuth) return cachedAuth;

  const { configured, config } = await loadWorkspaceFirebaseConfig();
  if (!configured || !config || !config['apiKey']) {
    throw new Error(
      'خدمات Google Workspace غير مفعّلة بعد في المشروع (ملف firebase-applet-config.json غير متوفر).'
    );
  }

  cachedApp = getApps().length > 0 ? getApp() : initializeApp(config);
  cachedAuth = getAuth(cachedApp);
  return cachedAuth;
}

export async function signInWithGoogleWorkspace(options?: {
  alreadyLinked?: boolean;
  loginHint?: string;
}): Promise<{
  googleEmail: string;
  googleName: string;
  googleAvatar: string;
}> {
  const auth = await ensureFirebaseAuth();
  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  const customParams: Record<string, string> = {
    prompt: options?.alreadyLinked ? 'select_account' : 'consent',
  };
  if (options?.loginHint) {
    customParams.login_hint = options.loginHint;
  }
  provider.setCustomParameters(customParams);

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken;
  if (!accessToken) {
    throw new Error('لم يصدر رمز وصول Google OAuth. يرجى المحاولة مجدداً والموافقة على الصلاحيات.');
  }

  inMemoryGoogleToken = accessToken;

  const res = await fetch('/api/workspace/connect', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      accessToken,
      uid: result.user.uid,
    }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    googleEmail?: string;
    googleName?: string;
    googleAvatar?: string;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'تعذر ربط حساب Google مع الخادم.');
  }

  return {
    googleEmail: data.googleEmail || result.user.email || '',
    googleName: data.googleName || result.user.displayName || '',
    googleAvatar: data.googleAvatar || result.user.photoURL || '',
  };
}

export async function disconnectGoogleWorkspace(): Promise<void> {
  inMemoryGoogleToken = null;
  if (cachedAuth) {
    await signOut(cachedAuth).catch(() => {});
  }
  await fetch('/api/workspace/disconnect', {
    method: 'POST',
    credentials: 'include',
  });
}
