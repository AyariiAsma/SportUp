import { api } from './api';
import {
  InviteTargetType,
  ReviewPromptCheckInput,
  SubmitFeedbackInput,
} from '@sportup/shared';

export interface AppFeedbackItem {
  id: string;
  category: 'BUG' | 'FEATURE' | 'GENERAL';
  subject: string;
  message: string;
  status: 'NEW' | 'IN_REVIEW' | 'RESOLVED' | 'CLOSED';
  adminNotes?: string | null;
  createdAt: string;
}

export interface LegalDocumentData {
  title: string;
  updatedAt: string;
  sections: Array<{ title: string; body: string }>;
}

export const growthService = {
  async submitFeedback(input: SubmitFeedbackInput): Promise<AppFeedbackItem> {
    const res = await api.post('/growth/feedback', input);
    return res.data.data;
  },

  async getMyFeedback(): Promise<AppFeedbackItem[]> {
    const res = await api.get('/growth/feedback/mine');
    return res.data.data;
  },

  async checkReviewPrompt(
    trigger: ReviewPromptCheckInput['trigger'],
    recordPrompt = false
  ): Promise<{
    eligible: boolean;
    lastPromptedAt: string | null;
    nextEligibleAt: string | null;
  }> {
    const res = await api.post('/growth/review-prompt/check', {
      trigger,
      recordPrompt,
    });
    return res.data.data;
  },

  async getInvitePreview(type: InviteTargetType, id: string): Promise<{
    type: InviteTargetType;
    target: any;
    links: { deepLink: string; webUrl: string; shareMessage: string };
  }> {
    const res = await api.get(`/growth/invite/${type}/${encodeURIComponent(id)}`);
    return res.data.data;
  },

  async getStoreHelpers(): Promise<{
    screenshotChecklist: Array<{ id: string; title: string; detail: string }>;
    listingCopy: Record<'en' | 'fr' | 'ar', { name: string; shortDescription: string; keywords: string }>;
    legalPaths: { privacy: string; terms: string };
  }> {
    const res = await api.get('/growth/store-helpers');
    return res.data.data;
  },

  async getLegalDocument(kind: 'privacy' | 'terms'): Promise<LegalDocumentData> {
    const res = await api.get(`/${'legal'}/${kind}?format=json`, {
      baseURL: api.defaults.baseURL?.replace(/\/api\/v1\/?$/, ''),
    });
    return res.data.data;
  },
};
