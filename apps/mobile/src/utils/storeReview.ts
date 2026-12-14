import { Platform } from 'react-native';
import * as StoreReview from 'expo-store-review';
import { storage } from './storage';
import { growthService } from '../services/growth.service';

const LOCAL_KEY = '@sportup_last_review_prompt_ms';
const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * Triggers expo-store-review ONLY after positive milestones (PR, finished event, 7-day streak),
 * never after errors, and strictly at most once per 90 days across device & server.
 */
export async function maybeRequestStoreReview(
  trigger: 'PR' | 'EVENT_FINISHED' | 'STREAK_7D'
): Promise<boolean> {
  try {
    if (Platform.OS === 'web') return false;

    const cached = await storage.getItem(LOCAL_KEY);
    if (cached) {
      const lastMs = Number(cached);
      if (!Number.isNaN(lastMs) && Date.now() - lastMs < NINETY_DAYS_MS) {
        return false;
      }
    }

    const available = await StoreReview.isAvailableAsync();
    if (!available) return false;

    const check = await growthService.checkReviewPrompt(trigger, false);
    if (!check.eligible) {
      if (check.lastPromptedAt) {
        await storage.setItem(LOCAL_KEY, String(new Date(check.lastPromptedAt).getTime()));
      }
      return false;
    }

    await StoreReview.requestReview();
    await growthService.checkReviewPrompt(trigger, true);
    await storage.setItem(LOCAL_KEY, String(Date.now()));
    return true;
  } catch {
    // Never interrupt or fail user flow after a celebratory milestone
    return false;
  }
}
