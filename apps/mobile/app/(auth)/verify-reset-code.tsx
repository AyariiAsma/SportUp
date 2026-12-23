import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { verifyResetCodeSchema, type VerifyResetCodeInput } from '@sportup/shared';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../src/theme';
import { AppTextInput, FormScreen, StickyActionBar } from '../../src/components/common';
import { authService } from '../../src/services/auth.service';

const RESEND_COOLDOWN_SEC = 60;

export default function VerifyResetCodeScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string; locale?: 'en' | 'fr' | 'ar' }>();
  const email = (params.email || '').trim().toLowerCase();
  const locale = params.locale;

  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SEC);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<VerifyResetCodeInput>({
    resolver: zodResolver(verifyResetCodeSchema),
    defaultValues: { email, code: '' },
  });

  const handleResend = async () => {
    if (cooldown > 0 || isResending || !email) return;
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      setIsResending(true);
      await authService.forgotPassword({ email, locale });
      setCooldown(RESEND_COOLDOWN_SEC);
      setInfoMsg('A fresh 6-digit verification code has been sent.');
    } catch (error: any) {
      setErrorMsg(
        error?.response?.data?.message ||
          'Could not resend code. Please wait a moment and try again.'
      );
    } finally {
      setIsResending(false);
    }
  };

  const onSubmit = async (data: VerifyResetCodeInput) => {
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      setIsLoading(true);
      await authService.verifyResetCode({
        email: data.email,
        code: data.code.trim(),
      });
      router.push({
        pathname: '/(auth)/reset-password',
        params: { email: data.email, code: data.code.trim() },
      } as any);
    } catch (error: any) {
      setErrorMsg(
        error?.response?.data?.message || 'Invalid or expired verification code.'
      );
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
          <Text style={styles.stepIndicator} maxFontSizeMultiplier={1.3}>
            Step 2 of 3
          </Text>
          <View style={{ width: 40 }} />
        </View>
      }
      footer={
        <StickyActionBar
          primaryButton={{
            title: 'Verify Code',
            onPress: handleSubmit(onSubmit),
            isLoading,
            disabled: isLoading,
          }}
          secondaryButton={{
            title: 'Change Email',
            variant: 'outline',
            disabled: isLoading,
            onPress: () => router.back(),
          }}
        />
      }
    >
      <View style={styles.iconCircle}>
        <Ionicons name="shield-checkmark-outline" size={28} color={theme.colors.primary} />
      </View>

      <Text style={styles.title} maxFontSizeMultiplier={1.3}>
        Enter Verification Code
      </Text>
      <Text style={styles.subtitle} maxFontSizeMultiplier={1.3}>
        We sent a 6-digit code to <Text style={styles.emailHighlight}>{email || 'your email'}</Text>. Enter it below to continue.
      </Text>

      {errorMsg ? (
        <View style={styles.errorBanner}>
          <Ionicons name="alert-circle" size={18} color={theme.colors.error} />
          <Text style={styles.errorBannerText} maxFontSizeMultiplier={1.3}>
            {errorMsg}
          </Text>
        </View>
      ) : null}

      {infoMsg ? (
        <View style={styles.successBanner}>
          <Ionicons name="checkmark-circle" size={18} color="#22C55E" />
          <Text style={styles.successBannerText} maxFontSizeMultiplier={1.3}>
            {infoMsg}
          </Text>
        </View>
      ) : null}

      <Controller
        control={control}
        name="code"
        render={({ field: { onChange, onBlur, value } }) => (
          <AppTextInput
            label="6-Digit Code"
            placeholder="000000"
            keyboardType="number-pad"
            maxLength={6}
            autoComplete="one-time-code"
            returnKeyType="done"
            onSubmitEditing={() => { void handleSubmit(onSubmit)(); }}
            onBlur={onBlur}
            onChangeText={(txt) => {
              setErrorMsg(null);
              onChange(txt.replace(/[^0-9]/g, ''));
            }}
            value={value}
            error={errors.code?.message}
          />
        )}
      />

      <View style={styles.resendRow}>
        <Text style={styles.resendLabel} maxFontSizeMultiplier={1.3}>
          Didn&apos;t receive the email?
        </Text>
        <TouchableOpacity
          onPress={handleResend}
          disabled={cooldown > 0 || isResending}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text
            style={[
              styles.resendLink,
              (cooldown > 0 || isResending) && styles.resendLinkDisabled,
            ]}
            maxFontSizeMultiplier={1.3}
          >
            {isResending
              ? 'Sending...'
              : cooldown > 0
                ? `Resend code in ${cooldown}s`
                : 'Resend Code'}
          </Text>
        </TouchableOpacity>
      </View>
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
  stepIndicator: {
    color: theme.colors.textMuted,
    fontSize: theme.typography.size.xs,
    fontFamily: theme.typography.fontFamily.semiBold,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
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
  emailHighlight: {
    color: theme.colors.text,
    fontWeight: '700',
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
  resendRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: theme.spacing.sm,
  },
  resendLabel: {
    color: theme.colors.textMuted,
    fontSize: theme.typography.size.sm,
  },
  resendLink: {
    color: theme.colors.primary,
    fontSize: theme.typography.size.sm,
    fontFamily: theme.typography.fontFamily.bold,
  },
  resendLinkDisabled: {
    color: theme.colors.textMuted,
  },
});
