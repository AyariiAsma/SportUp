import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  I18nManager,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { forgotPasswordSchema, type ForgotPasswordInput } from '@sportup/shared';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../src/theme';
import { AppTextInput, FormScreen, StickyActionBar } from '../../src/components/common';
import { authService } from '../../src/services/auth.service';

const LOCALES: Array<{ id: 'en' | 'fr' | 'ar'; label: string }> = [
  { id: 'en', label: 'EN' },
  { id: 'fr', label: 'FR' },
  { id: 'ar', label: 'AR' },
];

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const [locale, setLocale] = useState<'en' | 'fr' | 'ar'>(
    I18nManager.isRTL ? 'ar' : 'en'
  );
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: params.email || '', locale },
  });

  const onSubmit = async (data: ForgotPasswordInput) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      setIsLoading(true);
      const res = await authService.forgotPassword({
        email: data.email,
        locale,
      });
      setSuccessMsg(res.message);
      router.push({
        pathname: '/(auth)/verify-reset-code',
        params: { email: data.email.trim().toLowerCase(), locale },
      } as any);
    } catch (error: any) {
      const msg =
        error?.response?.data?.message ||
        error?.message ||
        'Could not send reset code. Please check your connection and try again.';
      setErrorMsg(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <FormScreen
      contentContainerStyle={styles.scrollContent}
      header={
        <View style={styles.topBar}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backBtn}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
          </TouchableOpacity>
          <View style={styles.localeRow}>
            {LOCALES.map((item) => {
              const active = locale === item.id;
              return (
                <TouchableOpacity
                  key={item.id}
                  onPress={() => setLocale(item.id)}
                  style={[styles.localeChip, active && styles.localeChipActive]}
                >
                  <Text
                    style={[styles.localeText, active && styles.localeTextActive]}
                    maxFontSizeMultiplier={1.3}
                  >
                    {item.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      }
      footer={
        <StickyActionBar
          primaryButton={{
            title: 'Send 6-Digit Code',
            onPress: handleSubmit(onSubmit),
            isLoading,
            disabled: isLoading,
          }}
          secondaryButton={{
            title: 'Back to Login',
            variant: 'outline',
            disabled: isLoading,
            onPress: () => router.replace('/(auth)/login'),
          }}
        />
      }
    >
      <View style={styles.iconCircle}>
        <Ionicons name="mail-open-outline" size={28} color={theme.colors.primary} />
      </View>

      <Text style={styles.title} maxFontSizeMultiplier={1.3}>
        Forgot Password?
      </Text>
      <Text style={styles.subtitle} maxFontSizeMultiplier={1.3}>
        Enter the email linked to your SportUp account and we will send you a 6-digit verification code valid for 10 minutes.
      </Text>

      {errorMsg ? (
        <View style={styles.errorBanner}>
          <Ionicons name="alert-circle" size={18} color={theme.colors.error} />
          <Text style={styles.errorBannerText} maxFontSizeMultiplier={1.3}>
            {errorMsg}
          </Text>
        </View>
      ) : null}

      {successMsg ? (
        <View style={styles.successBanner}>
          <Ionicons name="checkmark-circle" size={18} color="#22C55E" />
          <Text style={styles.successBannerText} maxFontSizeMultiplier={1.3}>
            {successMsg}
          </Text>
        </View>
      ) : null}

      <Controller
        control={control}
        name="email"
        render={({ field: { onChange, onBlur, value } }) => (
          <AppTextInput
            label="Email Address"
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            returnKeyType="done"
            onSubmitEditing={() => { void handleSubmit(onSubmit)(); }}
            onBlur={onBlur}
            onChangeText={(val) => {
              setErrorMsg(null);
              onChange(val);
            }}
            value={value}
            error={errors.email?.message}
          />
        )}
      />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.xl,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.spacing.xs,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  localeRow: {
    flexDirection: 'row',
    gap: 6,
  },
  localeChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: '#223147',
  },
  localeChipActive: {
    backgroundColor: 'rgba(255, 107, 53, 0.16)',
    borderColor: theme.colors.primary,
  },
  localeText: {
    color: theme.colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  localeTextActive: {
    color: theme.colors.primary,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255, 107, 53, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.spacing.md,
  },
  title: {
    fontSize: theme.typography.size.xxl,
    fontFamily: theme.typography.fontFamily.bold,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  subtitle: {
    fontSize: theme.typography.size.md,
    fontFamily: theme.typography.fontFamily.regular,
    color: theme.colors.textMuted,
    lineHeight: 22,
    marginBottom: theme.spacing.lg,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    borderRadius: theme.border.radius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  errorBannerText: {
    flex: 1,
    color: '#FCA5A5',
    fontSize: theme.typography.size.sm,
    lineHeight: 19,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(34, 197, 94, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.35)',
    borderRadius: theme.border.radius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  successBannerText: {
    flex: 1,
    color: '#86EFAC',
    fontSize: theme.typography.size.sm,
    lineHeight: 19,
  },
});
