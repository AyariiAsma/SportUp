import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../src/theme';
import { useAuthStore } from '../../src/stores/auth.store';
import { authService } from '../../src/services/auth.service';
import { promptGoogleIdToken, GoogleSignInClientError } from '../../src/utils/googleAuth';
import { setLanguage } from '../../src/i18n';
import { useTranslation } from 'react-i18next';

export default function SettingsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, logout } = useAuthStore();
  const { t, i18n } = useTranslation();

  const [googleBusy, setGoogleBusy] = useState(false);
  const { data: connectedData, isLoading: loadingConnected } = useQuery({
    queryKey: ['connected-accounts'],
    queryFn: () => authService.getConnectedAccounts(),
  });

  const googleAccount = connectedData?.accounts?.find((a) => a.provider === 'google');
  const otherOAuthCount =
    connectedData?.accounts?.filter((a) => a.provider !== 'google').length || 0;
  const canUnlinkGoogle = Boolean(connectedData?.hasPassword || otherOAuthCount > 0);

  const handleLinkGoogle = async () => {
    if (googleBusy) return;
    setGoogleBusy(true);
    try {
      const idToken = await promptGoogleIdToken();
      await authService.linkGoogleAccount(idToken);
      await queryClient.invalidateQueries({ queryKey: ['connected-accounts'] });
      Alert.alert('Connected', 'Your Google account is now linked.');
    } catch (err: any) {
      if (err instanceof GoogleSignInClientError && err.code === 'CANCELLED') {
        return;
      }
      Alert.alert(
        'Google Link Failed',
        err?.response?.data?.message || err?.message || 'Could not link Google account.'
      );
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleUnlinkGoogle = () => {
    if (!canUnlinkGoogle) {
      Alert.alert(
        'Cannot Unlink Google',
        'Google is your only sign-in method. Please set a password using Forgot Password before unlinking.'
      );
      return;
    }

    Alert.alert(
      'Unlink Google Account',
      'Are you sure you want to disconnect Google from your SportUp account?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unlink',
          style: 'destructive',
          onPress: async () => {
            try {
              setGoogleBusy(true);
              await authService.unlinkGoogleAccount();
              await queryClient.invalidateQueries({ queryKey: ['connected-accounts'] });
              Alert.alert('Unlinked', 'Google account disconnected.');
            } catch (err: any) {
              Alert.alert(
                'Unlink Failed',
                err?.response?.data?.message || err?.message || 'Could not unlink Google.'
              );
            } finally {
              setGoogleBusy(false);
            }
          },
        },
      ]
    );
  };

  const [units, setUnits] = useState<'metric' | 'imperial'>('metric');
  const [notifyKudos, setNotifyKudos] = useState(true);
  const [notifyComments, setNotifyComments] = useState(true);
  const [notifyEvents, setNotifyEvents] = useState(true);
  const [notifyChallenges, setNotifyChallenges] = useState(true);

  const handleLanguageChange = async (lng: 'en' | 'fr' | 'ar') => {
    await setLanguage(lng);
    Alert.alert(
      lng === 'ar' ? 'تم تغيير اللغة' : lng === 'fr' ? 'Langue modifiée' : 'Language Changed',
      lng === 'ar'
        ? 'قد يتطلب تطبيق اتجاه RTL بالكامل إعادة تشغيل التطبيق.'
        : lng === 'fr'
        ? 'La langue a été changée avec succès.'
        : 'Language successfully updated.'
    );
  };

  const handleSignOut = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          await logout();
          router.replace('/(auth)/login');
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('settings.title')}</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Units Preference */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>{t('settings.units')}</Text>
          <View style={styles.card}>
            <TouchableOpacity
              style={styles.row}
              onPress={() => setUnits('metric')}
            >
              <Text style={styles.rowLabel}>{t('settings.metric')}</Text>
              {units === 'metric' && (
                <Ionicons name="checkmark-circle" size={20} color={theme.colors.primary} />
              )}
            </TouchableOpacity>
            <View style={styles.divider} />
            <TouchableOpacity
              style={styles.row}
              onPress={() => setUnits('imperial')}
            >
              <Text style={styles.rowLabel}>{t('settings.imperial')}</Text>
              {units === 'imperial' && (
                <Ionicons name="checkmark-circle" size={20} color={theme.colors.primary} />
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Language Selection */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>{t('settings.language')}</Text>
          <View style={styles.card}>
            <TouchableOpacity
              style={styles.row}
              onPress={() => handleLanguageChange('en')}
            >
              <Text style={styles.rowLabel}>English</Text>
              {i18n.language === 'en' && (
                <Ionicons name="checkmark-circle" size={20} color={theme.colors.primary} />
              )}
            </TouchableOpacity>
            <View style={styles.divider} />
            <TouchableOpacity
              style={styles.row}
              onPress={() => handleLanguageChange('fr')}
            >
              <Text style={styles.rowLabel}>Français</Text>
              {i18n.language === 'fr' && (
                <Ionicons name="checkmark-circle" size={20} color={theme.colors.primary} />
              )}
            </TouchableOpacity>
            <View style={styles.divider} />
            <TouchableOpacity
              style={styles.row}
              onPress={() => handleLanguageChange('ar')}
            >
              <Text style={styles.rowLabel}>العربية (Arabic - RTL)</Text>
              {i18n.language === 'ar' && (
                <Ionicons name="checkmark-circle" size={20} color={theme.colors.primary} />
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Notifications */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>{t('settings.notifications')}</Text>
          <View style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Activity Kudos</Text>
              <Switch
                value={notifyKudos}
                onValueChange={setNotifyKudos}
                trackColor={{ false: 'rgba(255,255,255,0.1)', true: theme.colors.primary }}
              />
            </View>
            <View style={styles.divider} />
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Comments & Replies</Text>
              <Switch
                value={notifyComments}
                onValueChange={setNotifyComments}
                trackColor={{ false: 'rgba(255,255,255,0.1)', true: theme.colors.primary }}
              />
            </View>
            <View style={styles.divider} />
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Event Reminders</Text>
              <Switch
                value={notifyEvents}
                onValueChange={setNotifyEvents}
                trackColor={{ false: 'rgba(255,255,255,0.1)', true: theme.colors.primary }}
              />
            </View>
            <View style={styles.divider} />
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Challenge Progress</Text>
              <Switch
                value={notifyChallenges}
                onValueChange={setNotifyChallenges}
                trackColor={{ false: 'rgba(255,255,255,0.1)', true: theme.colors.primary }}
              />
            </View>
          </View>
        </View>

        {/* Privacy */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>Privacy</Text>
          <View style={styles.card}>
            <TouchableOpacity
              style={styles.row}
              onPress={() => router.push('/(app)/settings/privacy-zones')}
            >
              <View style={styles.rowLeft}>
                <Ionicons name="shield-outline" size={18} color={theme.colors.secondary} />
                <Text style={styles.rowLabel}>{t('settings.privacyZones')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Connected Accounts */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>Connected Accounts</Text>
          <View style={styles.card}>
            <View style={styles.row}>
              <View style={[styles.rowLeft, { flex: 1 }]}>
                <Ionicons name="logo-google" size={18} color="#FFFFFF" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowLabel} maxFontSizeMultiplier={1.3}>
                    Google
                  </Text>
                  <Text style={styles.connectedSub} maxFontSizeMultiplier={1.3} numberOfLines={1}>
                    {loadingConnected
                      ? 'Checking...'
                      : googleAccount
                        ? `Connected${googleAccount.email ? ` (${googleAccount.email})` : ''}`
                        : 'Not connected'}
                  </Text>
                </View>
              </View>

              {googleBusy ? (
                <ActivityIndicator size="small" color={theme.colors.primary} />
              ) : googleAccount ? (
                <TouchableOpacity
                  onPress={handleUnlinkGoogle}
                  style={[
                    styles.linkBadgeBtn,
                    !canUnlinkGoogle && styles.linkBadgeBtnMuted,
                  ]}
                >
                  <Text
                    style={[
                      styles.linkBadgeText,
                      !canUnlinkGoogle && styles.linkBadgeTextMuted,
                    ]}
                    maxFontSizeMultiplier={1.3}
                  >
                    {canUnlinkGoogle ? 'Unlink' : 'Primary'}
                  </Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity onPress={handleLinkGoogle} style={styles.connectBtn}>
                  <Text style={styles.connectBtnText} maxFontSizeMultiplier={1.3}>
                    Connect
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>

        {/* Administration (SUPER_ADMIN only) */}
        {user?.role === 'SUPER_ADMIN' ? (
          <View style={styles.section}>
            <Text style={styles.sectionHeader}>Administration</Text>
            <View style={styles.card}>
              <TouchableOpacity
                style={styles.row}
                onPress={() => router.push('/(app)/admin' as any)}
              >
                <View style={styles.rowLeft}>
                  <Ionicons name="shield-checkmark-outline" size={18} color={theme.colors.primary} />
                  <View>
                    <Text style={styles.rowLabel} maxFontSizeMultiplier={1.3}>
                      Admin Panel
                    </Text>
                    <Text style={styles.connectedSub} maxFontSizeMultiplier={1.3}>
                      Users, Clubs, Sports, Reports, Points & Audit Log
                    </Text>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {/* Account Actions */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>{t('settings.account')}</Text>
          <View style={styles.card}>
            <TouchableOpacity style={styles.row} onPress={handleSignOut}>
              <View style={styles.rowLeft}>
                <Ionicons name="log-out-outline" size={18} color={theme.colors.warning} />
                <Text style={[styles.rowLabel, { color: theme.colors.warning }]}>
                  {t('settings.signOut')}
                </Text>
              </View>
            </TouchableOpacity>
            <View style={styles.divider} />
            <TouchableOpacity
              style={styles.row}
              onPress={() =>
                Alert.alert(
                  'Delete Account',
                  'Are you sure you want to delete your account? This action cannot be undone.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Delete', style: 'destructive', onPress: handleSignOut },
                  ]
                )
              }
            >
              <View style={styles.rowLeft}>
                <Ionicons name="trash-outline" size={18} color={theme.colors.error} />
                <Text style={[styles.rowLabel, { color: theme.colors.error }]}>
                  {t('settings.deleteAccount')}
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: {
    fontSize: theme.typography.size.lg,
    fontFamily: theme.typography.fontFamily.bold,
    color: theme.colors.text,
    fontWeight: '700',
  },
  content: { padding: theme.spacing.md, gap: theme.spacing.lg, paddingBottom: 40 },
  section: { gap: 6 },
  sectionHeader: {
    fontSize: theme.typography.size.xs,
    color: theme.colors.textMuted,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginLeft: 4,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.border.radius.lg,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 14,
  },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowLabel: { fontSize: theme.typography.size.sm, color: theme.colors.text, fontWeight: '500' },
  connectedSub: { fontSize: 12, color: theme.colors.textMuted, marginTop: 2 },
  connectBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 14,
    backgroundColor: theme.colors.primary,
  },
  connectBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  linkBadgeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.45)',
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
  },
  linkBadgeBtnMuted: {
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  linkBadgeText: { color: '#FCA5A5', fontSize: 12, fontWeight: '700' },
  linkBadgeTextMuted: { color: theme.colors.textMuted },
  divider: { height: 1, backgroundColor: 'rgba(255,255,255,0.04)' },
});
