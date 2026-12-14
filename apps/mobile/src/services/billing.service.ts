import { Platform } from 'react-native';
import { PremiumStatusResponse } from '@sportup/shared';
import { api } from './api';

let rcModule: any = null;
let rcInitialized = false;

function getRevenueCatSdk(): any | null {
  if (Platform.OS === 'web') return null;
  if (rcModule) return rcModule;
  try {
    // Lazy require avoids crashing in Expo Go when native RNPurchases is absent
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    rcModule = require('react-native-purchases')?.default ?? require('react-native-purchases');
    return rcModule;
  } catch {
    return null;
  }
}

export const billingService = {
  async getStatus(): Promise<PremiumStatusResponse> {
    const res = await api.get('/billing/status');
    return res.data.data;
  },

  async syncEntitlement(revenueCatAppUserId?: string): Promise<PremiumStatusResponse> {
    const res = await api.post('/billing/sync-entitlement', {
      revenueCatAppUserId,
    });
    return res.data.data;
  },

  async configureSdk(appUserId: string): Promise<boolean> {
    const Purchases = getRevenueCatSdk();
    const apiKey =
      Platform.OS === 'ios'
        ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY
        : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY;

    if (!Purchases || !apiKey) return false;
    try {
      if (!rcInitialized) {
        await Purchases.configure({ apiKey, appUserID: appUserId });
        rcInitialized = true;
      } else {
        await Purchases.logIn(appUserId);
      }
      return true;
    } catch {
      return false;
    }
  },

  async purchasePlan(
    appUserId: string,
    billingPeriod: 'monthly' | 'annual'
  ): Promise<{ purchased: boolean; status: PremiumStatusResponse; message?: string }> {
    const ready = await billingService.configureSdk(appUserId);
    const Purchases = getRevenueCatSdk();

    if (ready && Purchases) {
      try {
        const offerings = await Purchases.getOfferings();
        const pkg =
          billingPeriod === 'annual'
            ? offerings?.current?.annual
            : offerings?.current?.monthly;
        if (pkg) {
          await Purchases.purchasePackage(pkg);
          const synced = await billingService.syncEntitlement(appUserId);
          return { purchased: synced.isPremium, status: synced };
        }
      } catch (err: any) {
        if (err?.userCancelled) {
          const current = await billingService.getStatus();
          return { purchased: false, status: current, message: 'Purchase cancelled.' };
        }
        throw err;
      }
    }

    const current = await billingService.getStatus();
    return {
      purchased: false,
      status: current,
      message:
        'In-app store purchases require an EAS dev/store build configured with EXPO_PUBLIC_REVENUECAT_* keys.',
    };
  },

  async restorePurchases(appUserId: string): Promise<PremiumStatusResponse> {
    const ready = await billingService.configureSdk(appUserId);
    const Purchases = getRevenueCatSdk();
    if (ready && Purchases) {
      await Purchases.restorePurchases().catch(() => {});
    }
    return billingService.syncEntitlement(appUserId);
  },
};
