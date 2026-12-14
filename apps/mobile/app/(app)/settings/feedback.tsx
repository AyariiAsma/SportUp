import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { theme } from '../../../src/theme';
import { AppTextInput, FormScreen, StickyActionBar } from '../../../src/components/common';
import { growthService } from '../../../src/services/growth.service';

const CATEGORIES = [
  { key: 'BUG' as const, label: 'Report a Bug', icon: 'bug-outline' as const },
  { key: 'FEATURE' as const, label: 'Feature Idea', icon: 'bulb-outline' as const },
  { key: 'GENERAL' as const, label: 'General', icon: 'chatbox-ellipses-outline' as const },
];

export default function FeedbackScreen() {
  const router = useRouter();
  const qc = useQueryClient();

  const [category, setCategory] = useState<'BUG' | 'FEATURE' | 'GENERAL'>('BUG');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  const { data: myFeedback = [] } = useQuery({
    queryKey: ['my-feedback'],
    queryFn: () => growthService.getMyFeedback(),
  });

  const submitMutation = useMutation({
    mutationFn: () =>
      growthService.submitFeedback({
        category,
        subject: subject.trim(),
        message: message.trim(),
        appVersion: Constants.expoConfig?.version || '1.1.0',
        deviceInfo: {
          os: Platform.OS,
          osVersion: String(Platform.Version),
        },
      }),
    onSuccess: () => {
      setSubject('');
      setMessage('');
      qc.invalidateQueries({ queryKey: ['my-feedback'] });
      Alert.alert('Thank You', 'Your feedback has been sent to the SportUp team.');
    },
    onError: (err: any) => {
      Alert.alert(
        'Could Not Send',
        err?.response?.data?.message || 'Please enter a clear subject and details.'
      );
    },
  });

  const canSubmit = subject.trim().length >= 3 && message.trim().length >= 5;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Send Feedback</Text>
        <View style={{ width: 36 }} />
      </View>

      <FormScreen>
        <Text style={styles.sectionLabel}>Category</Text>
        <View style={styles.catRow}>
          {CATEGORIES.map((c) => {
            const active = category === c.key;
            return (
              <TouchableOpacity
                key={c.key}
                style={[styles.catChip, active && styles.catChipActive]}
                onPress={() => setCategory(c.key)}
              >
                <Ionicons
                  name={c.icon}
                  size={15}
                  color={active ? '#fff' : theme.colors.textMuted}
                />
                <Text style={[styles.catText, active && styles.catTextActive]}>{c.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <AppTextInput
          label="Subject"
          placeholder="Short summary (e.g. GPS paused on hill)"
          value={subject}
          onChangeText={setSubject}
          maxLength={120}
        />

        <AppTextInput
          label="Details"
          placeholder="Describe what happened or what you'd like to see…"
          value={message}
          onChangeText={setMessage}
          multiline
          numberOfLines={5}
          style={{ minHeight: 110, textAlignVertical: 'top' }}
          maxLength={4000}
        />

        {myFeedback.length > 0 && (
          <View style={styles.historyBlock}>
            <Text style={styles.sectionLabel}>Your Previous Submissions</Text>
            {myFeedback.map((item) => (
              <View key={item.id} style={styles.ticketCard}>
                <View style={styles.ticketTop}>
                  <Text style={styles.ticketCat}>{item.category}</Text>
                  <Text style={styles.ticketStatus}>{item.status}</Text>
                </View>
                <Text style={styles.ticketSubject}>{item.subject}</Text>
                {Boolean(item.adminNotes) && (
                  <Text style={styles.adminReply}>Team reply: {item.adminNotes}</Text>
                )}
              </View>
            ))}
          </View>
        )}
      </FormScreen>

      <StickyActionBar
        secondaryButton={{
          title: 'Cancel',
          variant: 'outline',
          onPress: () => router.back(),
        }}
        primaryButton={{
          title: 'Send to Team',
          disabled: !canSubmit || submitMutation.isPending,
          isLoading: submitMutation.isPending,
          onPress: () => submitMutation.mutate(),
        }}
      />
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
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: theme.colors.text, fontSize: 17, fontWeight: '800' },
  sectionLabel: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
    marginTop: 8,
  },
  catRow: { flexDirection: 'row', gap: 8, marginBottom: 14, flexWrap: 'wrap' },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  catChipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  catText: { color: theme.colors.textMuted, fontSize: 12, fontWeight: '600' },
  catTextActive: { color: '#fff', fontWeight: '700' },
  historyBlock: { marginTop: 20, gap: 8 },
  ticketCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 12,
    gap: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  ticketTop: { flexDirection: 'row', justifyContent: 'space-between' },
  ticketCat: { color: theme.colors.primary, fontSize: 10, fontWeight: '800' },
  ticketStatus: { color: theme.colors.secondary, fontSize: 10, fontWeight: '800' },
  ticketSubject: { color: theme.colors.text, fontSize: 14, fontWeight: '700' },
  adminReply: { color: theme.colors.textSecondary, fontSize: 12, marginTop: 4 },
});
