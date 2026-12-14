import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../../src/theme';
import { growthService } from '../../../src/services/growth.service';

const FALLBACK_DOCS = {
  privacy: {
    title: 'Privacy Policy',
    updatedAt: '2026-12-14',
    sections: [
      {
        title: '1. Location & Privacy Zones',
        body: 'Home Privacy Zones trim the start and finish of non-private GPS tracks. You control visibility per workout (Everyone, Followers, Only Me, or Hide Map).',
      },
      {
        title: '2. Live Beacon Safety Sharing',
        body: 'Live Beacon shares temporary GPS location only with up to 3 trusted contacts you select and automatically stops on expiry or activity completion.',
      },
      {
        title: '3. Export & Deletion',
        body: 'You can export your activity archive (JSON or GPX) and permanently delete your account from Settings.',
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    updatedAt: '2026-12-14',
    sections: [
      {
        title: '1. Authentic Activities & Fair Play',
        body: 'SportUp leaderboards and per-sport points reward real athletic participation. Manipulated tracks may be voided by administrators.',
      },
      {
        title: '2. Safety Disclaimer',
        body: 'Live Beacon and weather forecasts are informational tools only and do not replace local emergency services.',
      },
    ],
  },
};

export default function LegalScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [activeTab, setActiveTab] = useState<'privacy' | 'terms'>(
    params.tab === 'terms' ? 'terms' : 'privacy'
  );

  const { data, isLoading } = useQuery({
    queryKey: ['legal-doc', activeTab],
    queryFn: () => growthService.getLegalDocument(activeTab),
    retry: 1,
  });

  const doc = data || FALLBACK_DOCS[activeTab];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Legal & Policies</Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={styles.tabs}>
        {(['privacy', 'terms'] as const).map((t) => (
          <TouchableOpacity
            key={t}
            style={[styles.tabBtn, activeTab === t && styles.tabBtnActive]}
            onPress={() => setActiveTab(t)}
          >
            <Text style={[styles.tabText, activeTab === t && styles.tabTextActive]}>
              {t === 'privacy' ? 'Privacy Policy' : 'Terms of Service'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {isLoading && <ActivityIndicator color={theme.colors.primary} style={{ marginBottom: 12 }} />}
        <Text style={styles.docTitle}>{doc.title}</Text>
        <Text style={styles.docUpdated}>Last updated: {doc.updatedAt}</Text>
        {doc.sections.map((sec) => (
          <View key={sec.title} style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>{sec.title}</Text>
            <Text style={styles.sectionBody}>{sec.body}</Text>
          </View>
        ))}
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
  },
  backBtn: { width: 36, height: 36, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { color: theme.colors.text, fontSize: 17, fontWeight: '800' },
  tabs: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  tabBtn: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  tabBtnActive: { borderBottomWidth: 2, borderBottomColor: theme.colors.primary },
  tabText: { color: theme.colors.textMuted, fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: theme.colors.primary, fontWeight: '700' },
  content: { padding: theme.spacing.md, gap: 12, paddingBottom: 32 },
  docTitle: { color: theme.colors.text, fontSize: 22, fontWeight: '800' },
  docUpdated: { color: theme.colors.textMuted, fontSize: 12, marginBottom: 4 },
  sectionCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    padding: 14,
    gap: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  sectionTitle: { color: theme.colors.primary, fontSize: 15, fontWeight: '700' },
  sectionBody: { color: theme.colors.textSecondary, fontSize: 13, lineHeight: 20 },
});
