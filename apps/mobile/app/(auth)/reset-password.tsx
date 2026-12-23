import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../src/theme';
import { AppTextInput, FormScreen, StickyActionBar } from '../../src/components/common';
import { authService } from '../../src/services/auth.service';

const resetFormSchema = z
  .object({
    newPassword: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Z]/, 'Include at least one uppercase letter')
      .regex(/[0-9]/, 'Include at least one number'),
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((vals) => vals.newPassword === vals.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

type ResetFormValues = z.infer<typeof resetFormSchema>;

export default function ResetPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string; code?: string }>();
  const email = (params.email || '').trim().toLowerCase();
  const code = (params.code || '').trim();

  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetFormValues>({
    resolver: zodResolver(resetFormSchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
  });

  const onSubmit = async (data: ResetFormValues) => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!email || !code) {
      setErrorMsg('Reset session expired. Please request a new verification code.');
      return;
    }

    try {
      setIsLoading(true);
      await authService.resetPassword({
        email,
        code,
        newPassword: data.newPassword,
      });
      setSuccessMsg('Password updated! Redirecting you to login...');
      redirectTimerRef.current = setTimeout(() => {
        router.replace('/(auth)/login');
      }, 1500);
    } catch (error: any) {
      setErrorMsg(
        error?.response?.data?.message ||
          'Could not reset password. Your code may have expired.'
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
            Step 3 of 3
          </Text>
          <View style={{ width: 40 }} />
        </View>
      }
      footer={
        <StickyActionBar
          primaryButton={{
            title: successMsg ? 'Go to Login' : 'Save New Password',
            onPress: successMsg
              ? () => router.replace('/(auth)/login')
              : handleSubmit(onSubmit),
            isLoading,
            disabled: isLoading,
          }}
        />
      }
    >
      <View style={styles.iconCircle}>
        <Ionicons name="lock-closed-outline" size={28} color={theme.colors.primary} />
      </View>

      <Text style={styles.title} maxFontSizeMultiplier={1.3}>
        Create New Password
      </Text>
      <Text style={styles.subtitle} maxFontSizeMultiplier={1.3}>
        Choose a strong password (at least 8 characters, 1 uppercase letter, and 1 number). All other active sessions will be signed out.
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
        name="newPassword"
        render={({ field: { onChange, onBlur, value } }) => (
          <AppTextInput
            label="New Password"
            placeholder="••••••••"
            secureTextEntry={!showPassword}
            autoComplete="new-password"
            returnKeyType="next"
            onBlur={onBlur}
            onChangeText={(txt) => {
              setErrorMsg(null);
              onChange(txt);
            }}
            value={value}
            error={errors.newPassword?.message}
            rightIcon={
              <TouchableOpacity
                onPress={() => setShowPassword((prev) => !prev)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color="#94A3B8"
                />
              </TouchableOpacity>
            }
          />
        )}
      />

      <Controller
        control={control}
        name="confirmPassword"
        render={({ field: { onChange, onBlur, value } }) => (
          <AppTextInput
            label="Confirm New Password"
            placeholder="••••••••"
            secureTextEntry={!showPassword}
            autoComplete="new-password"
            returnKeyType="done"
            onSubmitEditing={() => { void handleSubmit(onSubmit)(); }}
            onBlur={onBlur}
            onChangeText={(txt) => {
              setErrorMsg(null);
              onChange(txt);
            }}
            value={value}
            error={errors.confirmPassword?.message}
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
