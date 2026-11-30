import React from 'react';
import { View, StyleSheet, StyleProp, ViewStyle, Text, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from './Button';
import { theme } from '../../theme';

export interface ActionButtonConfig {
  title?: string;
  label?: string;
  onPress: () => void;
  isLoading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost';
  icon?: React.ReactNode;
}

export interface StickyActionBarProps {
  primaryButton?: ActionButtonConfig;
  secondaryButton?: ActionButtonConfig;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  includeSafeAreaBottom?: boolean;
}

export function StickyActionBar({
  primaryButton,
  secondaryButton,
  children,
  style,
  containerStyle,
  includeSafeAreaBottom = true,
}: StickyActionBarProps) {
  const insets = useSafeAreaInsets();
  const bottomInset = includeSafeAreaBottom ? Math.max(insets.bottom, 12) : 12;

  return (
    <View style={[styles.wrapper, { paddingBottom: bottomInset }, containerStyle]}>
      <View style={[styles.contentRow, style]}>
        {secondaryButton ? (
          <Button
            title={secondaryButton.title || secondaryButton.label || ''}
            onPress={secondaryButton.onPress}
            disabled={secondaryButton.disabled}
            variant={secondaryButton.variant || 'outline'}
            style={[styles.button, styles.secondaryButton]}
          />
        ) : null}

        {primaryButton ? (
          <Button
            title={primaryButton.title || primaryButton.label || ''}
            onPress={primaryButton.onPress}
            isLoading={primaryButton.isLoading}
            disabled={primaryButton.disabled}
            variant={primaryButton.variant || 'primary'}
            style={[styles.button, secondaryButton ? styles.primaryWithSecondary : styles.fullWidthButton]}
          />
        ) : null}

        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: '#0D1B2A',
    borderTopWidth: 1,
    borderTopColor: '#223147',
    paddingHorizontal: theme.spacing.md,
    paddingTop: theme.spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 8,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  button: {
    minHeight: 48,
  },
  fullWidthButton: {
    flex: 1,
  },
  primaryWithSecondary: {
    flex: 2,
  },
  secondaryButton: {
    flex: 1,
  },
});
