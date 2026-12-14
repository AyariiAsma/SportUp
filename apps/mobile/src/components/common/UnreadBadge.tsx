import React from 'react';
import { View, Text, StyleSheet, I18nManager } from 'react-native';
import { theme } from '../../theme';

export function UnreadBadge({
  count,
  style,
}: {
  count: number;
  style?: any;
}) {
  if (!count || count <= 0) return null;
  const label = count > 99 ? '99+' : String(count);

  return (
    <View
      style={[
        styles.badge,
        I18nManager.isRTL ? styles.posRtl : styles.posLtr,
        style,
      ]}
      accessibilityLabel={`${count} unread messages`}
      accessibilityRole="text"
    >
      <Text style={styles.text} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    top: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: theme.colors.background,
  },
  posLtr: {
    right: -4,
  },
  posRtl: {
    left: -4,
  },
  text: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    includeFontPadding: false,
  },
});
