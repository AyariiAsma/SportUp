import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Share } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { STORE_LISTING_COPY, STORE_SCREENSHOT_CHECKLIST } from '@sportup/shared';
import { theme } from '../../../src/theme';

export default function StoreLaunchHelpersScreen() {
  const router = useRouter();
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [lang, setLang] = useState<'en' | 'fr' | 'ar'>('en');

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const copy = STORE_LISTING_COPY[lang];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Store Launch Helpers</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Screenshot Checklist */}
        <Text style={styles.sectionTitle}>
          Screenshot Checklist ({checkedIds.length}/{STORE_SCREENSHOT_CHECKLIST.length})
        </Text>
        <View style={styles.card}>
          {STORE_SCREENSHOT_CHECKLIST.map((item) => {
            const done = checkedIds.includes(item.id);
            return (
              <TouchableOpacity
                key={item.id}
                style={styles.checkRow}
                onPress={() => toggleCheck(item.id)}
              >
                <Ionicons
                  name={done ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={done ? theme.colors.success : theme.colors.primary}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemTitle}>{item.title}</Text>
                  <Text style={styles.itemDetail}>{item.detail}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Localized Short Descriptions */}
        <Text style={styles.sectionTitle}>Store Listing Copy (EN / FR / AR)</Text>
        <View style={styles.langRow}>
          {(['en', 'fr', 'ar'] as const).map((l) => (
            <TouchableOpacity
              key={l}
              style={[styles.langChip, lang === l && styles.langChipActive]}
              onPress={() => setLang(l)}
            >
              <Text style={[styles.langText, lang === l && styles.langTextActive]}>
                {l.toUpperCase()}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>App Name</Text>
          <Text style={styles.fieldVal}>{copy.name}</Text>
          <Text style={styles.fieldLabel}>Short Description</Text>
          <Text style={styles.fieldVal}>{copy.shortDescription}</Text>
          <Text style={styles.fieldLabel}>Keywords</Text>
          <Text style={styles.fieldVal}>{copy.keywords}</Text>
          <TouchableOpacity
            style={styles.shareCopyBtn}
            onPress={() =>
              Share.share({
                message: `${copy.name}\n\n${copy.shortDescription}\n\nKeywords: ${copy.keywords}`,
              })
            }
          >
            <Ionicons name="share-outline" size={16} color="#fff" />
            <Text style={styles.shareCopyText}>Share Copy</Text>
          </TouchableOpacity>
        </View>

        {/* Legal URLs */}
        <Text style={styles.sectionTitle}>Privacy Policy & Terms</Text>
        <View style={styles.card}>
          <TouchableOpacity
            style={styles.linkRow}
            onPress={() => router.push('/(app)/settings/legal?tab=privacy' as any)}
          >
            <Text style={styles.linkLabel}>Open Privacy Policy (/legal/privacy)</Text>
            <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.linkRow}
            onPress={() => router.push('/(app)/settings/legal?tab=terms' as any)}
          >
            <Text style={styles.linkLabel}>Open Terms of Service (/legal/terms)</Text>
            <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
          </TouchableOpacity>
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
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: { width: 36, height: 36, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { color: theme.colors.text, fontSize: 17, fontWeight: '800' },
  content: { padding: 16, gap: 10, paddingBottom: 40 },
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
    gap: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  itemTitle: { color: theme.colors.text, fontSize: 13, fontWeight: '700' },
  itemDetail: { color: theme.colors.textMuted, fontSize: 12, marginTop: 2 },
  langRow: { flexDirection: 'row', gap: 8 },
  langChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: theme.colors.surface,
  },
  langChipActive: { backgroundColor: theme.colors.primary },
  langText: { color: theme.colors.textMuted, fontSize: 12, fontWeight: '700' },
  langTextActive: { color: '#fff' },
  fieldLabel: { color: theme.colors.textMuted, fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  fieldVal: { color: theme.colors.text, fontSize: 13, lineHeight: 19 },
  shareCopyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: theme.colors.primary,
    paddingVertical: 10,
    borderRadius: 12,
    marginTop: 4,
  },
  shareCopyText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  linkRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
  },
  linkLabel: { color: theme.colors.primary, fontSize: 13, fontWeight: '700' },
});
