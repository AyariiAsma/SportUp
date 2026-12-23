import { Platform, TurboModuleRegistry } from 'react-native';
import Constants from 'expo-constants';

export type GoogleClientErrorCode =
  | 'CANCELLED'
  | 'NETWORK_ERROR'
  | 'PLAY_SERVICES_MISSING'
  | 'DEVELOPER_ERROR'
  | 'MISSING_CONFIG'
  | 'EXPO_GO_UNSUPPORTED'
  | 'UNKNOWN';

export class GoogleSignInClientError extends Error {
  code: GoogleClientErrorCode;

  constructor(code: GoogleClientErrorCode, message: string) {
    super(message);
    this.name = 'GoogleSignInClientError';
    this.code = code;
  }
}

let isConfigured = false;

function getGoogleSigninModule(): any | null {
  if (Platform.OS === 'web') return null;
  // Never evaluate @react-native-google-signin/google-signin in Expo Go or when native binary lacks RNGoogleSignin
  if (Constants.appOwnership === 'expo') return null;
  try {
    if (!TurboModuleRegistry.get('RNGoogleSignin')) {
      return null;
    }
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('@react-native-google-signin/google-signin');
    return mod;
  } catch {
    return null;
  }
}

/**
 * Triggers native Google Sign-In and returns a fresh Google ID token for backend verification.
 */
export async function promptGoogleIdToken(): Promise<string> {
  if (Platform.OS === 'web') {
    throw new GoogleSignInClientError(
      'EXPO_GO_UNSUPPORTED',
      'Native Google Sign-In is available in Android/iOS builds. Please use email login on web.'
    );
  }

  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
  if (!webClientId) {
    throw new GoogleSignInClientError(
      'MISSING_CONFIG',
      'Google Sign-In is missing EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID in the app environment.'
    );
  }

  const mod = getGoogleSigninModule();
  if (!mod || !mod.GoogleSignin) {
    throw new GoogleSignInClientError(
      'EXPO_GO_UNSUPPORTED',
      'Google Sign-In requires an EAS development or preview build (not Expo Go).'
    );
  }

  const { GoogleSignin, statusCodes } = mod;

  try {
    if (!isConfigured) {
      GoogleSignin.configure({
        webClientId,
        iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim() || undefined,
        offlineAccess: false,
      });
      isConfigured = true;
    }

    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });

    const response = await GoogleSignin.signIn();

    // @react-native-google-signin/google-signin v13+ returns { type, data }
    if (response && typeof response === 'object' && 'type' in response) {
      if (response.type === 'cancelled') {
        throw new GoogleSignInClientError('CANCELLED', 'Google Sign-In was cancelled.');
      }
      const idToken = response.data?.idToken;
      if (!idToken) {
        throw new GoogleSignInClientError(
          'MISSING_CONFIG',
          'No ID token returned by Google. Confirm EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is your Web Client ID.'
        );
      }
      return idToken;
    }

    // Legacy shape fallback
    const legacyToken = response?.idToken || response?.user?.idToken;
    if (!legacyToken) {
      throw new GoogleSignInClientError('UNKNOWN', 'Google did not return an ID token.');
    }
    return legacyToken;
  } catch (err: any) {
    if (err instanceof GoogleSignInClientError) {
      throw err;
    }

    const code = String(err?.code ?? '');
    const msg = String(err?.message ?? '');

    if (
      code === String(statusCodes?.SIGN_IN_CANCELLED) ||
      code === '12501' ||
      msg.toLowerCase().includes('cancelled')
    ) {
      throw new GoogleSignInClientError('CANCELLED', 'Google Sign-In was cancelled.');
    }

    if (code === String(statusCodes?.PLAY_SERVICES_NOT_AVAILABLE)) {
      throw new GoogleSignInClientError(
        'PLAY_SERVICES_MISSING',
        'Google Play Services is unavailable or outdated on this device.'
      );
    }

    if (code === '7' || msg.toLowerCase().includes('network')) {
      throw new GoogleSignInClientError(
        'NETWORK_ERROR',
        'No network connection. Please check your internet and try again.'
      );
    }

    if (code === '10' || msg.includes('DEVELOPER_ERROR')) {
      throw new GoogleSignInClientError(
        'DEVELOPER_ERROR',
        'Google configuration mismatch (DEVELOPER_ERROR). Verify your Android SHA-1 fingerprint from eas credentials and Web Client ID in Google Cloud Console.'
      );
    }

    if (msg.includes('TurboModuleRegistry') || msg.includes('RNGoogleSignin')) {
      throw new GoogleSignInClientError(
        'EXPO_GO_UNSUPPORTED',
        'Google Sign-In requires an EAS development or preview build (not Expo Go).'
      );
    }

    throw new GoogleSignInClientError(
      'UNKNOWN',
      msg || 'Google Sign-In failed. Please try again.'
    );
  }
}

export async function signOutGoogleSafely(): Promise<void> {
  try {
    const mod = getGoogleSigninModule();
    if (mod?.GoogleSignin) {
      await mod.GoogleSignin.signOut();
    }
  } catch {
    // Non-fatal if user wasn't signed in natively
  }
}
