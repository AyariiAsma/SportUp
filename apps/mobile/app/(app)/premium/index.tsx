import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { FREE_FOREVER_FEATURES } from '@sportup/shared';
import { theme } from '../../../src/theme';
import { billingService } from '../../../src/services/billing.service';
import { useAuthStore } from '../../../src/stores/auth.store';
import { StickyActionBar } from '../../../src/components/common';

const PRO_PERKS = [
  {
    icon: 'pulse-outline' as const,
    title: 'Advanced Analytics & ACWR Load',
    desc: '28-day Acute:Chronic workload ratio and multi-week pace progression.',
  },
  {
    icon: 'flame-outline' as const,
    title: 'Personal Multi-Year Heatmap',
    desc: 'Visualize every street and trail you have covered on one map.',
  },
  {
    icon: 'time-outline' as const,
    title: 'Unlimited Activity History',
    desc: 'Browse & analyze your complete archive beyond the 90-day free window.',
  },
  {
    icon: 'map-outline' as const,
    title: 'Custom Route Builder Extras',
    desc: 'Plot custom map routes with pace estimates & one-tap GPX export.',
  },
];

export default function PremiumScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const { user } = useAuthStore();
  const [selectedPlan, setSelectedPlan] = useState<'monthly' | 'annual'>('annual');
  const [busy, setBusy] = useState(false);

  const { data: status, isLoading, refetch } = useQuery({
    queryKey: ['billing-status'],
    queryFn: () => billingService.getStatus(),
  });

  const handleSubscribe = async () => {
    if (!user?.id) return;
    setBusy(true);
    try {
      const res = await billingService.purchasePlan(user.id, selectedPlan);
      qc.invalidateQueries({ queryKey: ['billing-status'] });
      qc.invalidateQueries({ queryKey: ['analytics-dashboard'] });
      qc.invalidateQueries({ queryKey: ['my-runs'] });
      if (res.purchased) {
        Alert.alert('Welcome to SportUp Pro!', 'All optional pro analytics and route tools are unlocked.');
      } else if (res.message) {
        Alert.alert('Store Checkout', res.message);
      }
    } catch (err: any) {
      Alert.alert('Purchase Error', err?.message || 'Could not complete purchase');
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async () => {
    if (!user?.id) return;
    setBusy(true);
    try {
      const next = await billingService.restorePurchases(user.id);
      await refetch();
      Alert.alert(
        next.isPremium ? 'Subscription Restored' : 'No Active Subscription Found',
        next.isPremium
          ? 'Your SportUp Pro entitlement is active.'
          : 'No prior active RevenueCat / store purchase matched this account.'
      );
    } catch {
      Alert.alert('Restore Failed', 'Could not contact billing server.');
    } finally {
      setBusy(false);
    }
  };

  const isPremium = Boolean(status?.isPremium);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>SportUp Pro</Text>
        <View style={{ width: 36 }} />
      </View>

      {isLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={theme.colors.primary} size="large" />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {/* Status Hero */}
          <View style={styles.heroCard}>
            <View style={styles.proPill}>
              <Ionicons name="sparkles" size={14} color="#FBBF24" />
              <Text style={styles.proPillText}>
                {isPremium ? 'SPORTUP PRO ACTIVE' : 'OPTIONAL UPGRADE'}
              </Text>
            </View>
            <Text style={styles.heroTitle}>
              {isPremium ? 'Thanks for supporting SportUp!' : 'Deeper Insights, Zero Pressure'}
            </Text>
            <Text style={styles.heroSub}>
              Core tracking, points, leaderboards, clubs, chat, events, privacy zones, and Live Beacon safety sharing stay 100% free forever.
            </Text>
          </View>

          {/* Optional Pro Features */}
          <Text style={styles.sectionTitle}>What SportUp Pro Unlocks</Text>
          <View style={styles.card}>
            {PRO_PERKS.map((p) => (
              <View key={p.title} style={styles.perkRow}>
                <View style={styles.perkIcon}>
                  <Ionicons name={p.icon} size={18} color={theme.colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.perkTitle}>{p.title}</Text>
                  <Text style={styles.perkDesc}>{p.desc}</Text>
                </View>
              </View>
            ))}
          </View>

          {/* Free Forever Promise */}
          <Text style={styles.sectionTitle}>Always Free (Never Paywalled)</Text>
          <View style={styles.card}>
            {FREE_FOREVER_FEATURES.map((item) => (
              <View key={item} style={styles.freeRow}>
                <Ionicons name="checkmark-circle" size={16} color={theme.colors.success} />
                <Text style={styles.freeText}>{item}</Text>
              </View>
            ))}
          </View>

          {/* Plan Selection */}
          {!isPremium && (
            <>
              <Text style={styles.sectionTitle}>Choose a Plan</Text>
              <View style={styles.plansRow}>
                {(status?.offerings ?? []).map((off) => {
                  const active = selectedPlan === off.billingPeriod;
                  return (
                    <TouchableOpacity
                      key={off.id}
                      style={[styles.planCard, active && styles.planCardActive]}
                      onPress={() => setSelectedPlan(off.billingPeriod)}
                    >
                      {off.badge && <Text style={styles.planBadge}>{off.badge}</Text>}
                      <Text style={styles.planName}>{off.billingPeriod === 'annual' ? 'Annual' : 'Monthly'}</Text>
                      <Text style={styles.planPrice}>{off.priceLabel}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          )}
        </ScrollView>
      )}

      <StickyActionBar
        secondaryButton={{
          title: 'Restore Purchases',
          variant: 'outline',
          disabled: busy,
          onPress: handleRestore,
        }}
        primaryButton={
          isPremium
            ? {
                title: 'Open Route Builder',
                onPress: () => router.push('/(app)/routes/builder' as any),
              }
            : {
                title: selectedPlan === 'annual' ? 'Upgrade · $39.99/yr' : 'Upgrade · $4.99/mo',
                isLoading: busy,
                disabled: busy,
                onPress: handleSubscribe,
              }
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: { width: 36, height: 36, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { color: theme.colors.text, fontSize: 17, fontWeight: '800' },
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  heroCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 20,
    padding: 18,
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 90, 54, 0.35)',
  },
  proPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  proPillText: { color: '#FBBF24', fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  heroTitle: { color: theme.colors.text, fontSize: 20, fontWeight: '800' },
  heroSub: { color: theme.colors.textSecondary, fontSize: 13, lineHeight: 19 },
  sectionTitle: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 6,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 16,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  perkRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  perkIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 90, 54, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  perkTitle: { color: theme.colors.text, fontSize: 14, fontWeight: '700' },
  perkDesc: { color: theme.colors.textMuted, fontSize: 12, marginTop: 2 },
  freeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  freeText: { color: theme.colors.textSecondary, fontSize: 13, fontWeight: '500' },
  plansRow: { flexDirection: 'row', gap: 10 },
  planCard: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.08)',
    gap: 4,
  },
  planCardActive: {
    borderColor: theme.colors.primary,
    backgroundColor: 'rgba(255, 90, 54, 0.10)',
  },
  planBadge: {
    color: '#FBBF24',
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  planName: { color: theme.colors.text, fontSize: 15, fontWeight: '800' },
  planPrice: { color: theme.colors.textSecondary, fontSize: 13, fontWeight: '600' },
});
