import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../../src/theme';
import { adminService } from '../../../src/services/admin.service';
import { useAuthStore } from '../../../src/stores/auth.store';

export default function AdminDashboardScreen() {
  const router = useRouter();
  const { user } = useAuthStore();

  const { data: stats, isLoading, isRefetching, refetch } = useQuery({
    queryKey: ['admin-stats'],
    queryFn: () => adminService.getStats(),
    enabled: user?.role === 'SUPER_ADMIN',
  });

  const { data: mailDiag } = useQuery({
    queryKey: ['admin-mail-diag'],
    queryFn: () => adminService.getMailDiagnostics(),
    enabled: user?.role === 'SUPER_ADMIN',
  });

  if (user?.role !== 'SUPER_ADMIN') {
    return (
      <SafeAreaView style={styles.centered}>
        <Ionicons name="lock-closed" size={44} color={theme.colors.error} />
        <Text style={styles.deniedTitle}>Admin Access Required</Text>
        <Text style={styles.deniedSub}>Only SUPER_ADMIN accounts can view this section.</Text>
        <TouchableOpacity onPress={() => router.back()} style={styles.backPill}>
          <Text style={styles.backPillText}>Go Back</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const sections = [
    {
      title: 'Users & Points Ledger',
      subtitle: 'Search, suspend, roles, force password reset & void points',
      icon: 'people-outline' as const,
      route: '/(app)/admin/users',
    },
    {
      title: 'Clubs Management',
      subtitle: 'Create, edit, delete clubs & assign club admins',
      icon: 'ribbon-outline' as const,
      route: '/(app)/admin/clubs',
    },
    {
      title: 'Sports Registry',
      subtitle: 'Add sports and enable/disable sport categories',
      icon: 'football-outline' as const,
      route: '/(app)/admin/sports',
    },
    {
      title: 'Content Moderation',
      subtitle: 'Review reports, remove posts, comments, events & chat reports',
      icon: 'flag-outline' as const,
      route: '/(app)/admin/reports',
      badge: stats?.pendingReportsCount || 0,
    },
    {
      title: 'Feature Flags',
      subtitle: 'Toggle secondary features, rollout %, presets & audit history',
      icon: 'options-outline' as const,
      route: '/(app)/admin/features',
    },
    {
      title: 'Audit Log',
      subtitle: 'Immutable log of every admin mutation',
      icon: 'document-text-outline' as const,
      route: '/(app)/admin/audit-log',
    },
    {
      title: 'Feedback Inbox',
      subtitle: 'Review user bug reports & feature requests',
      icon: 'mail-unread-outline' as const,
      route: '/(app)/admin/feedback',
    },
    {
      title: 'Store Launch Helpers',
      subtitle: 'Screenshot checklist, ASO copy (EN/FR/AR) & legal URLs',
      icon: 'rocket-outline' as const,
      route: '/(app)/admin/store-checklist',
    },
  ];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Admin Dashboard</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => { void refetch(); }}
            tintColor={theme.colors.primary}
          />
        }
      >
        {/* Mail Provider Diagnostic */}
        <View style={styles.diagCard}>
          <Ionicons
            name={mailDiag?.configured ? 'mail-outline' : 'warning-outline'}
            size={20}
            color={mailDiag?.configured ? '#22C55E' : theme.colors.warning}
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.diagTitle} maxFontSizeMultiplier={1.3}>
              Mail Provider: {mailDiag ? (mailDiag.configured ? `Configured (${mailDiag.mode})` : 'Not configured') : 'Checking...'}
            </Text>
            {mailDiag ? (
              <Text style={styles.diagSub} maxFontSizeMultiplier={1.3}>
                From: {mailDiag.from} {mailDiag.sandboxSender ? '· Sandbox mode' : ''}
              </Text>
            ) : null}
          </View>
        </View>

        {/* Stats Grid */}
        {isLoading ? (
          <ActivityIndicator color={theme.colors.primary} style={{ marginVertical: 20 }} />
        ) : stats ? (
          <View style={styles.statsGrid}>
            {[
              { label: 'Total Users', value: stats.usersCount },
              { label: 'Active Users', value: stats.activeUsersCount },
              { label: 'Activities', value: stats.activitiesCount },
              { label: 'Events', value: stats.eventsCount },
              { label: 'Clubs', value: stats.clubsCount },
              { label: 'Pending Reports', value: stats.pendingReportsCount, highlight: stats.pendingReportsCount > 0 },
            ].map((item) => (
              <View key={item.label} style={styles.statCard}>
                <Text
                  style={[styles.statVal, item.highlight && { color: theme.colors.primary }]}
                  maxFontSizeMultiplier={1.3}
                >
                  {item.value}
                </Text>
                <Text style={styles.statLabel} maxFontSizeMultiplier={1.3}>
                  {item.label}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {/* Navigation Sections */}
        <Text style={styles.sectionHeader}>Management Tools</Text>
        <View style={styles.menuList}>
          {sections.map((s) => (
            <TouchableOpacity
              key={s.route}
              style={styles.menuCard}
              onPress={() => router.push(s.route as any)}
              activeOpacity={0.8}
            >
              <View style={styles.menuIconWrap}>
                <Ionicons name={s.icon} size={22} color={theme.colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.menuTitleRow}>
                  <Text style={styles.menuTitle} maxFontSizeMultiplier={1.3}>
                    {s.title}
                  </Text>
                  {s.badge ? (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{s.badge}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.menuSub} maxFontSizeMultiplier={1.3}>
                  {s.subtitle}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  centered: {
    flex: 1,
    backgroundColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  deniedTitle: { color: theme.colors.text, fontSize: 18, fontWeight: '700' },
  deniedSub: { color: theme.colors.textMuted, textAlign: 'center' },
  backPill: {
    marginTop: 8,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
  },
  backPillText: { color: '#fff', fontWeight: '700' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: theme.colors.text, fontSize: theme.typography.size.lg, fontWeight: '700' },
  content: { padding: theme.spacing.md, gap: theme.spacing.md, paddingBottom: 32 },
  diagCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.md,
    borderRadius: theme.border.radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  diagTitle: { color: theme.colors.text, fontSize: 13, fontWeight: '700' },
  diagSub: { color: theme.colors.textMuted, fontSize: 11, marginTop: 2 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: {
    width: '31%',
    flexGrow: 1,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.border.radius.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  statVal: { color: theme.colors.text, fontSize: 20, fontWeight: '800' },
  statLabel: { color: theme.colors.textMuted, fontSize: 11, marginTop: 2 },
  sectionHeader: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 4,
  },
  menuList: { gap: 10 },
  menuCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.md,
    borderRadius: theme.border.radius.lg,
  },
  menuIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 107, 53, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  menuTitle: { color: theme.colors.text, fontSize: 15, fontWeight: '700' },
  menuSub: { color: theme.colors.textMuted, fontSize: 12, marginTop: 2 },
  badge: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 10,
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
});
