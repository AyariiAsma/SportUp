import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ActivityVisibility } from '@sportup/shared';
import { theme } from '../../theme';

const OPTIONS = [
  { key: ActivityVisibility.PUBLIC, label: 'Everyone', icon: 'globe-outline' as const },
  { key: ActivityVisibility.FOLLOWERS, label: 'Followers', icon: 'people-outline' as const },
  { key: ActivityVisibility.ONLY_ME, label: 'Only Me', icon: 'lock-closed-outline' as const },
];

export function ActivityVisibilityPicker({
  value,
  onChange,
  label = 'Visibility',
}: {
  value: ActivityVisibility;
  onChange: (next: ActivityVisibility) => void;
  label?: string;
}) {
  return (
    <View style={styles.wrapper}>
      {label ? (
        <Text style={styles.label} maxFontSizeMultiplier={1.3}>
          {label}
        </Text>
      ) : null}
      <View style={styles.row}>
        {OPTIONS.map((item) => {
          const selected = value === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              style={[styles.btn, selected && styles.btnActive]}
              onPress={() => onChange(item.key)}
            >
              <Ionicons
                name={item.icon}
                size={15}
                color={selected ? '#fff' : theme.colors.textMuted}
                style={{ marginRight: 5 }}
              />
              <Text
                style={[styles.text, selected && styles.textActive]}
                maxFontSizeMultiplier={1.3}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 8,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.textMuted,
    marginBottom: 6,
    letterSpacing: 0.5,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  btn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  btnActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  text: {
    color: theme.colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  textActive: {
    color: '#fff',
    fontWeight: '700',
  },
});
