import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useServerStatusStore } from '../../stores/serverStatus.store';
import { useOfflineSyncStore } from '../../stores/offlineSync.store';
import { theme } from '../../theme';

export function ServerWakeBanner() {
  const isWakingUp = useServerStatusStore((s) => s.isWakingUp);
  const setWakingUp = useServerStatusStore((s) => s.setWakingUp);
  const { pendingCount, isSyncing, flushOfflineQueue } = useOfflineSyncStore();

  if (!isWakingUp && pendingCount === 0) return null;

  return (
    <View style={styles.wrapper}>
      {isWakingUp && (
        <View style={styles.banner}>
          <ActivityIndicator size="small" color={theme.colors.primary} />
          <Text style={styles.text} numberOfLines={2}>
            Waking up server… free tier cold start can take ~15s.
          </Text>
          <TouchableOpacity onPress={() => setWakingUp(false)} hitSlop={8}>
            <Ionicons name="close" size={16} color={theme.colors.textMuted} />
          </TouchableOpacity>
        </View>
      )}
      {pendingCount > 0 && (
        <TouchableOpacity
          style={[styles.banner, styles.syncBanner]}
          onPress={() => flushOfflineQueue()}
          disabled={isSyncing}
        >
          <Ionicons
            name={isSyncing ? 'sync' : 'cloud-upload-outline'}
            size={16}
            color="#F59E0B"
          />
          <Text style={styles.text}>
            {isSyncing
              ? `Syncing ${pendingCount} queued workout(s)...`
              : `${pendingCount} offline workout(s) waiting to sync — tap to retry`}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: 14,
    paddingTop: 6,
    gap: 6,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255, 107, 53, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 53, 0.35)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  syncBanner: {
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderColor: 'rgba(245, 158, 11, 0.35)',
  },
  text: {
    flex: 1,
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '600',
  },
});
