import axios from 'axios';
import { Platform } from 'react-native';
import { storage } from '../utils/storage';
import { useServerStatusStore } from '../stores/serverStatus.store';

import Constants from 'expo-constants';

export const getApiUrl = (): string => {
  if (Platform.OS === 'web') {
    return 'http://localhost:3000/api/v1';
  }

  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }

  const hostUri = Constants.expoConfig?.hostUri || (Constants as any).manifest2?.extra?.expoGo?.developer?.inputs?.find((i: any) => i.type === 'emulator')?.value;
  if (hostUri) {
    const hostIp = hostUri.split(':')[0];
    if (hostIp) {
      return `http://${hostIp}:3000/api/v1`;
    }
  }

  return 'https://sportup-api.onrender.com/api/v1';
};

export const api = axios.create({
  baseURL: getApiUrl(),
  timeout: 45000,
  headers: {
    'Content-Type': 'application/json',
  },
});

let isRefreshing = false;
let failedQueue: Array<{
  resolve: (value?: unknown) => void;
  reject: (reason?: any) => void;
}> = [];

const processQueue = (error: any, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

// In-memory access token cache to avoid async SecureStore IPC on every request
let cachedAccessToken: string | null | undefined = undefined;

export function setCachedAccessToken(token: string | null): void {
  cachedAccessToken = token;
}

export function clearCachedAccessToken(): void {
  cachedAccessToken = null;
}

// Request interceptor: attach token and track slow cold starts
api.interceptors.request.use(
  async (config: any) => {
    if (cachedAccessToken === undefined) {
      cachedAccessToken = await storage.getItem('access_token');
    }
    if (cachedAccessToken) {
      config.headers.Authorization = `Bearer ${cachedAccessToken}`;
    }
    config._wakeTimer = setTimeout(() => {
      useServerStatusStore.getState().setWakingUp(true);
    }, 3500);
    return config;
  },
  (error) => Promise.reject(error)
);

const clearWakeTimer = (config: any) => {
  if (config?._wakeTimer) {
    clearTimeout(config._wakeTimer);
    config._wakeTimer = undefined;
  }
};

// Response interceptor: handle cold starts & token refresh
api.interceptors.response.use(
  (response) => {
    clearWakeTimer(response.config);
    useServerStatusStore.getState().setWakingUp(false);
    return response;
  },
  async (error) => {
    const originalRequest = error.config || {};
    clearWakeTimer(originalRequest);

    const status = error.response?.status;
    const isColdStartError =
      status === 502 ||
      status === 503 ||
      error.code === 'ECONNABORTED' ||
      error.message === 'Network Error';

    if (
      isColdStartError &&
      originalRequest.method?.toLowerCase() === 'get' &&
      !originalRequest._wakeRetried
    ) {
      originalRequest._wakeRetried = true;
      useServerStatusStore.getState().setWakingUp(true);
      await new Promise((r) => setTimeout(r, 2500));
      return api(originalRequest);
    }

    if (status === 401 && !originalRequest._retry) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return api(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshToken = await storage.getItem('refresh_token');
        if (!refreshToken) {
          throw new Error('No refresh token available');
        }

        const { data } = await axios.post(`${getApiUrl()}/auth/refresh`, { refreshToken });
        
        const newAccessToken = data.data.tokens.accessToken;
        const newRefreshToken = data.data.tokens.refreshToken;

        await storage.setItem('access_token', newAccessToken);
        await storage.setItem('refresh_token', newRefreshToken);
        cachedAccessToken = newAccessToken;

        api.defaults.headers.common.Authorization = `Bearer ${newAccessToken}`;
        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;

        processQueue(null, newAccessToken);
        return api(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        // Clear tokens on failed refresh
        cachedAccessToken = null;
        await storage.deleteItem('access_token');
        await storage.deleteItem('refresh_token');
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);
