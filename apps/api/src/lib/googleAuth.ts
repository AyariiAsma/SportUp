import { OAuth2Client, type TokenPayload } from 'google-auth-library';

export interface VerifiedGoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  picture?: string;
}

type GoogleTokenVerifier = (idToken: string) => Promise<VerifiedGoogleProfile>;

let testGoogleTokenVerifier: GoogleTokenVerifier | null = null;
let cachedOAuthClient: OAuth2Client | null = null;

/**
 * Overrides Google ID token verification during automated tests.
 */
export function setGoogleTokenVerifierForTests(verifier: GoogleTokenVerifier | null): void {
  testGoogleTokenVerifier = verifier;
}

/**
 * Collects all configured Google OAuth Client IDs (Web, Android, iOS) for audience verification.
 */
export function getConfiguredGoogleClientIds(): string[] {
  const rawList = [
    process.env.GOOGLE_CLIENT_IDS || '',
    process.env.GOOGLE_WEB_CLIENT_ID || '',
    process.env.GOOGLE_ANDROID_CLIENT_ID || '',
    process.env.GOOGLE_IOS_CLIENT_ID || '',
  ]
    .join(',')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

  return Array.from(new Set(rawList));
}

export class GoogleAuthConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoogleAuthConfigError';
  }
}

export class GoogleTokenInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoogleTokenInvalidError';
  }
}

/**
 * Verifies a Google ID token via google-auth-library against configured client IDs.
 */
export async function verifyGoogleIdToken(idToken: string): Promise<VerifiedGoogleProfile> {
  if (testGoogleTokenVerifier) {
    return testGoogleTokenVerifier(idToken);
  }

  const audiences = getConfiguredGoogleClientIds();
  if (audiences.length === 0) {
    throw new GoogleAuthConfigError(
      'Google Sign-In is not configured on the server (set GOOGLE_CLIENT_IDS or GOOGLE_WEB_CLIENT_ID).'
    );
  }

  if (!cachedOAuthClient) {
    cachedOAuthClient = new OAuth2Client();
  }

  let payload: TokenPayload | undefined;
  try {
    const ticket = await cachedOAuthClient.verifyIdToken({
      idToken,
      audience: audiences,
    });
    payload = ticket.getPayload();
  } catch (err: any) {
    throw new GoogleTokenInvalidError(err?.message || 'Invalid or expired Google ID token');
  }

  if (!payload || !payload.sub || !payload.email) {
    throw new GoogleTokenInvalidError('Google token is missing required user claims');
  }

  if (!payload.email_verified) {
    throw new GoogleTokenInvalidError('Google account email is not verified');
  }

  return {
    sub: payload.sub,
    email: payload.email.trim().toLowerCase(),
    emailVerified: Boolean(payload.email_verified),
    name: payload.name?.trim() || payload.email.split('@')[0] || 'SportUp Athlete',
    picture: payload.picture || undefined,
  };
}
