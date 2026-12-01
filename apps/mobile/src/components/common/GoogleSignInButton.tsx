import React, { useState } from 'react';
import {
  TouchableOpacity,
  Text,
  StyleSheet,
  ActivityIndicator,
  Alert,
  View,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../theme';
import { authService } from '../../services/auth.service';
import { promptGoogleIdToken, GoogleSignInClientError } from '../../utils/googleAuth';

interface GoogleSignInButtonProps {
  label?: string;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  onSuccess?: () => void;
}

export function GoogleSignInButton({
  label = 'Continue with Google',
  style,
  disabled = false,
  onSuccess,
}: GoogleSignInButtonProps) {
  const [loading, setLoading] = useState(false);

  const handlePress = async () => {
    if (loading || disabled) return;
    setLoading(true);
    try {
      const idToken = await promptGoogleIdToken();
      await authService.loginWithGoogle(idToken);
      onSuccess?.();
    } catch (err: any) {
      if (err instanceof GoogleSignInClientError && err.code === 'CANCELLED') {
        return;
      }
      const message =
        err?.response?.data?.message ||
        err?.message ||
        'Could not sign in with Google. Please try again.';
      Alert.alert('Google Sign-In', message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <TouchableOpacity
      style={[styles.button, (loading || disabled) && styles.disabled, style]}
      onPress={handlePress}
      disabled={loading || disabled}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {loading ? (
        <ActivityIndicator color={theme.colors.text} size="small" />
      ) : (
        <View style={styles.content}>
          <Ionicons name="logo-google" size={18} color="#FFFFFF" />
          <Text style={styles.text} maxFontSizeMultiplier={1.3}>
            {label}
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    borderRadius: theme.border.radius.lg,
    backgroundColor: '#1B263B',
    borderWidth: 1.5,
    borderColor: '#2E3A52',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.md,
  },
  disabled: {
    opacity: 0.6,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  text: {
    color: '#FFFFFF',
    fontSize: theme.typography.size.md,
    fontFamily: theme.typography.fontFamily.semiBold,
    fontWeight: '600',
  },
});
