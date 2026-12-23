import { api, setCachedAccessToken, clearCachedAccessToken } from './api';
import { storage } from '../utils/storage';
import { signOutGoogleSafely } from '../utils/googleAuth';
import { useAuthStore } from '../stores/auth.store';
import { useOnboardingStore } from '../stores/onboarding.store';
import type {
  LoginInput,
  RegisterInput,
  ForgotPasswordInput,
  VerifyResetCodeInput,
  ResetPasswordInput,
  AuthResponse,
  ConnectedAccountsResponse,
  ApiResponse,
  UserProfile,
} from '@sportup/shared';

export const authService = {
  async login(data: LoginInput): Promise<AuthResponse> {
    const response = await api.post<ApiResponse<AuthResponse>>('/auth/login', data);
    const { user, tokens } = response.data.data;
    
    await storage.setItem('access_token', tokens.accessToken);
    await storage.setItem('refresh_token', tokens.refreshToken);
    setCachedAccessToken(tokens.accessToken);
    
    useAuthStore.getState().setUser(user);
    return response.data.data;
  },

  async register(data: RegisterInput): Promise<AuthResponse> {
    const response = await api.post<ApiResponse<AuthResponse>>('/auth/register', data);
    const { user, tokens } = response.data.data;
    
    await storage.setItem('access_token', tokens.accessToken);
    await storage.setItem('refresh_token', tokens.refreshToken);
    setCachedAccessToken(tokens.accessToken);
    
    // Ensure onboarding state is reset for a brand new user
    await storage.deleteItem('onboarding_completed');
    useOnboardingStore.getState().resetOnboardingState();

    useAuthStore.getState().setUser(user);
    return response.data.data;
  },

  async logout(): Promise<void> {
    try {
      const refreshToken = await storage.getItem('refresh_token');
      if (refreshToken) {
        await api.post('/auth/logout', { refreshToken });
      }
    } catch (error) {
      console.error('Logout failed:', error);
    } finally {
      clearCachedAccessToken();
      await storage.deleteItem('access_token');
      await storage.deleteItem('refresh_token');
      await signOutGoogleSafely();
      useAuthStore.getState().logout();
    }
  },

  async getMe(): Promise<UserProfile> {
    const response = await api.get<ApiResponse<UserProfile>>('/users/me');
    useAuthStore.getState().setUser(response.data.data);
    return response.data.data;
  },

  async loginWithGoogle(idToken: string): Promise<AuthResponse> {
    const response = await api.post<ApiResponse<AuthResponse>>('/auth/google', { idToken });
    const { user, tokens, isNewUser } = response.data.data;

    await storage.setItem('access_token', tokens.accessToken);
    await storage.setItem('refresh_token', tokens.refreshToken);
    setCachedAccessToken(tokens.accessToken);

    if (isNewUser) {
      await storage.deleteItem('onboarding_completed');
      useOnboardingStore.getState().resetOnboardingState();
    }

    useAuthStore.getState().setUser(user);
    return response.data.data;
  },

  async getConnectedAccounts(): Promise<ConnectedAccountsResponse> {
    const response = await api.get<ApiResponse<ConnectedAccountsResponse>>(
      '/auth/connected-accounts'
    );
    return response.data.data;
  },

  async linkGoogleAccount(idToken: string): Promise<{ provider: string; email?: string }> {
    const response = await api.post<ApiResponse<{ provider: string; email?: string }>>(
      '/auth/google/link',
      { idToken }
    );
    return response.data.data;
  },

  async unlinkGoogleAccount(): Promise<void> {
    await api.delete('/auth/google/unlink');
    await signOutGoogleSafely();
  },

  async forgotPassword(data: ForgotPasswordInput): Promise<{ message: string }> {
    const response = await api.post<ApiResponse<unknown> & { message?: string }>(
      '/auth/forgot-password',
      data
    );
    return {
      message:
        response.data.message ||
        'If an account exists with this email, a 6-digit verification code has been sent.',
    };
  },

  async verifyResetCode(data: VerifyResetCodeInput): Promise<{ message: string }> {
    const response = await api.post<ApiResponse<unknown> & { message?: string }>(
      '/auth/verify-reset-code',
      data
    );
    return {
      message: response.data.message || 'Verification code verified.',
    };
  },

  async resetPassword(data: ResetPasswordInput): Promise<{ message: string }> {
    const response = await api.post<ApiResponse<unknown> & { message?: string }>(
      '/auth/reset-password',
      data
    );
    return {
      message: response.data.message || 'Password reset successfully.',
    };
  },

  async initializeAuth(): Promise<void> {
    const store = useAuthStore.getState();
    store.setLoading(true);
    try {
      const token = await storage.getItem('access_token');
      if (token) {
        await this.getMe();
      }
    } catch (error) {
      console.error('Failed to initialize auth:', error);
      await storage.deleteItem('access_token');
      await storage.deleteItem('refresh_token');
    } finally {
      store.setLoading(false);
    }
  }
};
