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
  Modal,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { ActivityVisibility } from '@sportup/shared';
import { FeatureGate } from '../../src/components/common/FeatureGate';
import { theme } from '../../src/theme';
import { useAuthStore } from '../../src/stores/auth.store';
import { authService } from '../../src/services/auth.service';
import { privacyService } from '../../src/services/privacy.service';
import { notificationService } from '../../src/services/notification.service';
import { userSearchService } from '../../src/services/user.service';
import { activityService } from '../../src/services/activity.service';
import { storage } from '../../src/utils/storage';
import { AppTextInput, StickyActionBar, ActivityVisibilityPicker } from '../../src/components/common';
import { promptGoogleIdToken, GoogleSignInClientError } from '../../src/utils/googleAuth';
import { setLanguage } from '../../src/i18n';
import { useTranslation } from 'react-i18next';

export default function SettingsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, logout } = useAuthStore();
  const { t, i18n } = useTranslation();

  const [googleBusy, setGoogleBusy] = useState(false);
  const [exportingData, setExportingData] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const { data: privacySettings, refetch: refetchPrivacy } = useQuery({
    queryKey: ['privacy-settings'],
    queryFn: () => privacyService.getPrivacySettings(),
  });

  const [aliasInput, setAliasInput] = useState('');
  const [savingLeaderboardPrivacy, setSavingLeaderboardPrivacy] = useState(false);

  const handleDefaultVisibilityChange = async (next: ActivityVisibility) => {
    try {
      await privacyService.updatePrivacySettings({ defaultActivityVisibility: next });
      await refetchPrivacy();
    } catch {
      Alert.alert('Error', 'Could not update default activity visibility.');
    }
  };

  const handleToggleLeaderboardVisibility = async (showOnLeaderboard: boolean) => {
    try {
      await privacyService.updatePrivacySettings({ showOnLeaderboard });
      await refetchPrivacy();
    } catch {
      Alert.alert('Error', 'Could not update leaderboard visibility.');
    }
  };

  const handleSaveLeaderboardAlias = async () => {
    setSavingLeaderboardPrivacy(true);
    try {
      await privacyService.updatePrivacySettings({
        leaderboardAlias: aliasInput.trim() || null,
      });
      await refetchPrivacy();
      Alert.alert('Saved', 'Leaderboard display alias updated.');
    } catch {
      Alert.alert('Error', 'Could not save display alias.');
    } finally {
      setSavingLeaderboardPrivacy(false);
    }
  };

  const handleExportData = async () => {
    if (exportingData) return;
    setExportingData(true);
    try {
      const payload = await userSearchService.exportMyData();
      const jsonText = JSON.stringify(payload, null, 2);

      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const blob = new Blob([jsonText], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'sportup-data-export.json';
        a.click();
        URL.revokeObjectURL(url);
        Alert.alert('Export Ready', 'Your SportUp data download has started.');
        return;
      }

      const file = new File(Paths.cache, 'sportup-data-export.json');
      file.create({ overwrite: true });
      file.write(jsonText);

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'application/json',
          dialogTitle: 'Export SportUp Data',
        });
      } else {
        Alert.alert('Export Saved', `Data saved to ${file.uri}`);
      }
    } catch (err: any) {
      Alert.alert('Export Failed', err?.response?.data?.message || 'Could not export your data.');
    } finally {
      setExportingData(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      Alert.alert('Confirmation Required', 'Please type DELETE to confirm.');
      return;
    }
    setDeletingAccount(true);
    try {
      await userSearchService.deleteMyAccount('DELETE');
      await activityService.clearActiveSessionSnapshot();
      await storage.deleteItem('access_token');
      await storage.deleteItem('refresh_token');
      queryClient.clear();
      setDeleteModalOpen(false);
      await logout();
      router.replace('/(auth)/welcome');
    } catch (err: any) {
      Alert.alert(
        'Deletion Failed',
        err?.response?.data?.message || err?.message || 'Could not delete account.'
      );
    } finally {
      setDeletingAccount(false);
    }
  };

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
  const { data: notifSettings, refetch: refetchNotifSettings } = useQuery({
    queryKey: ['notification-settings'],
    queryFn: () => notificationService.getSettings(),
  });

  const notifyKudos = notifSettings?.notifyKudos !== false;
  const notifyComments = notifSettings?.notifyComments !== false;
  const notifyEventReminder = notifSettings?.notifyEventReminder !== false;
  const notifyChallenges = notifSettings?.notifyChallenges !== false;
  const notifyWeeklyRecap = notifSettings?.notifyWeeklyRecap !== false;
  const quietHoursEnabled = Boolean(notifSettings?.quietHoursEnabled);
  const quietHoursStart = String(notifSettings?.quietHoursStart || '22:00');
  const quietHoursEnd = String(notifSettings?.quietHoursEnd || '07:00');

  const updateNotifSetting = async (patch: Record<string, boolean | string | number>) => {
    try {
      const timezoneOffsetMin = -new Date().getTimezoneOffset();
      await notificationService.updateSettings({ ...patch, timezoneOffsetMin } as any);
      await refetchNotifSettings();
    } catch {
      Alert.alert('Error', 'Could not update notification settings.');
    }
  };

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
                onValueChange={(v) => updateNotifSetting({ notifyKudos: v })}
                trackColor={{ false: 'rgba(255,255,255,0.1)', true: theme.colors.primary }}
              />
            </View>
            <View style={styles.divider} />
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Comments & Replies</Text>
              <Switch
                value={notifyComments}
                onValueChange={(v) => updateNotifSetting({ notifyComments: v })}
                trackColor={{ false: 'rgba(255,255,255,0.1)', true: theme.colors.primary }}
              />
            </View>
            <View style={styles.divider} />
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Event Reminders</Text>
              <Switch
                value={notifyEventReminder}
                onValueChange={(v) => updateNotifSetting({ notifyEventReminder: v })}
                trackColor={{ false: 'rgba(255,255,255,0.1)', true: theme.colors.primary }}
              />
            </View>
            <View style={styles.divider} />
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Challenge & Badge Progress</Text>
              <Switch
                value={notifyChallenges}
                onValueChange={(v) => updateNotifSetting({ notifyChallenges: v })}
                trackColor={{ false: 'rgba(255,255,255,0.1)', true: theme.colors.primary }}
              />
            </View>
            <View style={styles.divider} />
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Weekly Recap Push</Text>
              <Switch
                value={notifyWeeklyRecap}
                onValueChange={(v) => updateNotifSetting({ notifyWeeklyRecap: v })}
                trackColor={{ false: 'rgba(255,255,255,0.1)', true: theme.colors.primary }}
              />
            </View>
            <View style={styles.divider} />
            <View style={styles.row}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={styles.rowLabel}>Quiet Hours</Text>
                <Text style={styles.connectedSub}>
                  Mute push alerts between {quietHoursStart} and {quietHoursEnd}
                </Text>
              </View>
              <Switch
                value={quietHoursEnabled}
                onValueChange={(v) => updateNotifSetting({ quietHoursEnabled: v })}
                trackColor={{ false: 'rgba(255,255,255,0.1)', true: theme.colors.primary }}
              />
            </View>
            {quietHoursEnabled && (
              <View style={[styles.row, { paddingTop: 4, gap: 8 }]}>
                {[
                  { label: '22:00 – 07:00', start: '22:00', end: '07:00' },
                  { label: '23:00 – 08:00', start: '23:00', end: '08:00' },
                  { label: '21:00 – 06:00', start: '21:00', end: '06:00' },
                ].map((preset) => {
                  const active = quietHoursStart === preset.start && quietHoursEnd === preset.end;
                  return (
                    <TouchableOpacity
                      key={preset.label}
                      style={[
                        styles.linkBadgeBtn,
                        !active && styles.linkBadgeBtnMuted,
                        active && { borderColor: theme.colors.primary, backgroundColor: 'rgba(255, 90, 54, 0.16)' },
                      ]}
                      onPress={() =>
                        updateNotifSetting({
                          quietHoursStart: preset.start,
                          quietHoursEnd: preset.end,
                        })
                      }
                    >
                      <Text
                        style={[
                          styles.linkBadgeText,
                          !active && styles.linkBadgeTextMuted,
                          active && { color: theme.colors.primary },
                        ]}
                      >
                        {preset.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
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
            <View style={styles.divider} />
            <View style={{ paddingHorizontal: theme.spacing.md, paddingVertical: 12 }}>
              <ActivityVisibilityPicker
                label="Default Activity Visibility"
                value={privacySettings?.defaultActivityVisibility ?? ActivityVisibility.PUBLIC}
                onChange={handleDefaultVisibilityChange}
              />
            </View>
            <View style={styles.divider} />
            <View style={styles.row}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={styles.rowLabel}>Show Me on Public Leaderboards</Text>
                <Text style={styles.connectedSub}>
                  When off, you are hidden from others but still see your own rank.
                </Text>
              </View>
              <Switch
                value={privacySettings?.showOnLeaderboard ?? true}
                onValueChange={handleToggleLeaderboardVisibility}
                trackColor={{ false: 'rgba(255,255,255,0.1)', true: theme.colors.primary }}
              />
            </View>
            <View style={styles.divider} />
            <View style={{ paddingHorizontal: theme.spacing.md, paddingVertical: 12, gap: 8 }}>
              <AppTextInput
                label="Anonymous Leaderboard Name (optional)"
                value={aliasInput || privacySettings?.leaderboardAlias || ''}
                onChangeText={setAliasInput}
                placeholder="e.g. Swift Gazelle (leave blank to use profile name)"
              />
              <TouchableOpacity
                style={[styles.connectBtn, { alignSelf: 'flex-start' }]}
                onPress={handleSaveLeaderboardAlias}
                disabled={savingLeaderboardPrivacy}
              >
                <Text style={styles.connectBtnText}>
                  {savingLeaderboardPrivacy ? 'Saving...' : 'Save Alias'}
                </Text>
              </TouchableOpacity>
            </View>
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
                      Users, Clubs, Sports, Reports, Feedback & Store Helpers
                    </Text>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {/* SportUp Pro (Optional Premium) */}
        <FeatureGate feature="premium">
          <View style={styles.section}>
            <Text style={styles.sectionHeader}>SportUp Pro (Optional)</Text>
            <View style={styles.card}>
              <TouchableOpacity
                style={styles.row}
                onPress={() => router.push('/(app)/premium' as any)}
              >
                <View style={styles.rowLeft}>
                  <Ionicons name="sparkles-outline" size={18} color="#FBBF24" />
                  <View>
                    <Text style={styles.rowLabel}>Manage Subscription & Pro Extras</Text>
                    <Text style={styles.connectedSub}>
                      Advanced load, heatmap, route builder · Core basics always free
                    </Text>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
              </TouchableOpacity>
            </View>
          </View>
        </FeatureGate>

        {/* Support & Legal */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>Support & Legal</Text>
          <View style={styles.card}>
            <FeatureGate feature="feedbackInbox">
              <TouchableOpacity
                style={styles.row}
                onPress={() => router.push('/(app)/settings/feedback' as any)}
              >
                <View style={styles.rowLeft}>
                  <Ionicons name="bug-outline" size={18} color={theme.colors.primary} />
                  <Text style={styles.rowLabel}>Send Feedback / Report a Bug</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
              </TouchableOpacity>
              <View style={styles.divider} />
            </FeatureGate>
            <TouchableOpacity
              style={styles.row}
              onPress={() => router.push('/(app)/settings/legal?tab=privacy' as any)}
            >
              <View style={styles.rowLeft}>
                <Ionicons name="shield-outline" size={18} color={theme.colors.secondary} />
                <Text style={styles.rowLabel}>Privacy Policy</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
            </TouchableOpacity>
            <View style={styles.divider} />
            <TouchableOpacity
              style={styles.row}
              onPress={() => router.push('/(app)/settings/legal?tab=terms' as any)}
            >
              <View style={styles.rowLeft}>
                <Ionicons name="document-text-outline" size={18} color={theme.colors.textMuted} />
                <Text style={styles.rowLabel}>Terms of Service</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Account Actions */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>{t('settings.account')}</Text>
          <View style={styles.card}>
            <TouchableOpacity
              style={styles.row}
              onPress={handleExportData}
              disabled={exportingData}
            >
              <View style={styles.rowLeft}>
                <Ionicons name="download-outline" size={18} color={theme.colors.secondary} />
                <Text style={styles.rowLabel}>
                  {exportingData ? 'Preparing Data Export...' : 'Export My Data (JSON)'}
                </Text>
              </View>
              {exportingData ? (
                <ActivityIndicator size="small" color={theme.colors.primary} />
              ) : (
                <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
              )}
            </TouchableOpacity>
            <View style={styles.divider} />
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
              onPress={() => {
                setDeleteConfirmText('');
                setDeleteModalOpen(true);
              }}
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

      <Modal
        visible={deleteModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => { if (!deletingAccount) setDeleteModalOpen(false); }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Delete Account Permanently?</Text>
            <Text style={styles.modalSub}>
              This removes your profile, activities, clubs, posts, and messages. Type DELETE below to confirm.
            </Text>
            <AppTextInput
              label="Confirmation"
              value={deleteConfirmText}
              onChangeText={setDeleteConfirmText}
              placeholder="Type DELETE"
              autoCapitalize="characters"
            />
            <StickyActionBar
              includeSafeAreaBottom={false}
              secondaryButton={{
                label: 'Cancel',
                variant: 'outline',
                disabled: deletingAccount,
                onPress: () => setDeleteModalOpen(false),
              }}
              primaryButton={{
                label: 'Delete Forever',
                isLoading: deletingAccount,
                disabled: deleteConfirmText.trim().toUpperCase() !== 'DELETE' || deletingAccount,
                onPress: handleConfirmDeleteAccount,
              }}
            />
          </View>
        </View>
      </Modal>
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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
    padding: theme.spacing.md,
  },
  modalCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 18,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    gap: 10,
  },
  modalTitle: {
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: '800',
  },
  modalSub: {
    color: theme.colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
  },
});
