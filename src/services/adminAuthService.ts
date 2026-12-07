import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import crypto from 'crypto';

const SESSION_COOKIE_NAME = 'hc_admin_session';
const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days in seconds

export interface AdminUser {
  email: string;
  name: string;
  role: 'admin';
}

export interface AdminSession {
  authenticated: boolean;
  user: AdminUser | null;
}

/**
 * Derives a consistent secret key for HMAC session signing from existing environment secrets.
 */
function getSigningSecret(): string {
  const secret =
    process.env.ADMIN_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.STRIPE_SECRET_KEY ||
    process.env.RESEND_API_KEY;

  if (!secret) {
    throw new Error(
      '[adminAuth] No session signing secret found. Please configure ADMIN_SESSION_SECRET, SUPABASE_SERVICE_ROLE_KEY, STRIPE_SECRET_KEY, or RESEND_API_KEY.'
    );
  }

  return secret;
}

/**
 * Creates a cryptographically signed session token.
 */
function createSignedToken(payload: object): string {
  const secret = getSigningSecret();
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

/**
 * Verifies and decodes a signed session token.
 */
function verifySignedToken<T = Record<string, unknown>>(token: string): T | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encodedPayload, signature] = parts;
    const secret = getSigningSecret();
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(encodedPayload)
      .digest('base64url');

    if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature))) {
      return null;
    }

    const jsonString = Buffer.from(encodedPayload, 'base64url').toString('utf-8');
    const data = JSON.parse(jsonString);

    // Check expiration
    if (data.exp && Date.now() > data.exp) {
      return null;
    }

    return data as T;
  } catch {
    return null;
  }
}

/**
 * Authenticate the configured admin using the same Supabase Auth account used
 * by the password-change and password-reset flows.
 */
export async function authenticateAdmin(
  email: string,
  password: string
): Promise<{ success: boolean; error?: string; user?: AdminUser }> {
  if (typeof email !== 'string' || typeof password !== 'string') {
    return { success: false, error: 'Email and password are required.' };
  }

  const cleanEmail = email.trim().toLowerCase();

  if (!cleanEmail || !password) {
    return { success: false, error: 'Email and password are required.' };
  }

  const configuredAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!configuredAdminEmail) {
    return {
      success: false,
      error: 'Admin authentication is misconfigured: ADMIN_EMAIL is not set.',
    };
  }

  if (cleanEmail !== configuredAdminEmail) {
    return {
      success: false,
      error: 'Invalid email or password. Please verify your admin credentials.',
    };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return {
      success: false,
      error:
        'Admin authentication is misconfigured: set NEXT_PUBLIC_SUPABASE_URL and either NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY.',
    };
  }

  let user: AdminUser;
  try {
    const supabase = getSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (error || !data.user) {
      return {
        success: false,
        error: 'Invalid email or password. Please verify your admin credentials.',
      };
    }

    user = {
      email: data.user.email || cleanEmail,
      name: data.user.user_metadata?.full_name || 'Admin Manager',
      role: 'admin',
    };
  } catch {
    console.error('[adminAuth] Supabase Auth sign-in failed.');
    return {
      success: false,
      error: 'Unable to reach Supabase Auth. Please try again later.',
    };
  }

  await setSessionCookie(user);
  return { success: true, user };
}

/**
 * Store the authenticated session in a secure, HTTP-only cookie.
 */
async function setSessionCookie(user: AdminUser) {
  const cookieStore = await cookies();
  const payload = {
    user,
    exp: Date.now() + SESSION_MAX_AGE * 1000,
  };
  const token = createSignedToken(payload);

  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSION_MAX_AGE,
    path: '/',
  });
}

/**
 * Check if the current request has a valid admin session.
 */
export async function getAdminSession(): Promise<AdminSession> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

    if (!token) {
      return { authenticated: false, user: null };
    }

    const payload = verifySignedToken<{ user: AdminUser }>(token);
    const configuredAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    if (
      !payload ||
      !payload.user ||
      !configuredAdminEmail ||
      typeof payload.user.email !== 'string' ||
      payload.user.email.trim().toLowerCase() !== configuredAdminEmail ||
      payload.user.role !== 'admin'
    ) {
      return { authenticated: false, user: null };
    }

    return {
      authenticated: true,
      user: payload.user,
    };
  } catch {
    return { authenticated: false, user: null };
  }
}

/**
 * Server-side guard: Requires admin authentication or redirects to /admin/login.
 */
export async function requireAdminSession(): Promise<AdminUser> {
  const session = await getAdminSession();
  if (!session.authenticated || !session.user) {
    const headersList = await headers();
    const host = headersList.get('host') || '';
    const isSubdomain = host.startsWith('admin.') || host.includes('admin.handcleaned');
    redirect(isSubdomain ? '/login' : '/admin/login');
  }
  return session.user;
}

/**
 * Clear session cookie and sign out.
 */
export async function logoutAdmin(): Promise<void> {
  try {
    const supabase = getSupabaseServerClient();
    await supabase.auth.signOut();
  } catch {
    // Ignore signOut error
  }

  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}
