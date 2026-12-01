import React, { useEffect, useState } from 'react';
import {
  View,
  StyleSheet,
  StyleProp,
  ViewStyle,
  Text,
  TouchableOpacity,
  Keyboard,
  Platform,
  I18nManager,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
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
  showKeyboardDoneBar?: boolean;
  doneLabel?: string;
}

export function StickyActionBar({
  primaryButton,
  secondaryButton,
  children,
  style,
  containerStyle,
  includeSafeAreaBottom = true,
  showKeyboardDoneBar = true,
  doneLabel = 'Done',
}: StickyActionBarProps) {
  const insets = useSafeAreaInsets();
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardOpen(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardOpen(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // When the software keyboard is open, bottom navigation/safe-area inset is covered by the keyboard.
  const bottomInset = keyboardOpen
    ? 8
    : includeSafeAreaBottom
      ? Math.max(insets.bottom, 12)
      : 12;

  return (
    <View style={[styles.wrapper, { paddingBottom: bottomInset }, containerStyle]}>
      {showKeyboardDoneBar && keyboardOpen ? (
        <View
          style={[
            styles.doneRow,
            { justifyContent: I18nManager.isRTL ? 'flex-start' : 'flex-end' },
          ]}
        >
          <TouchableOpacity
            onPress={() => Keyboard.dismiss()}
            style={styles.doneButton}
            hitSlop={{ top: 8, bottom: 8, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Dismiss keyboard"
          >
            <Ionicons name="chevron-down" size={16} color={theme.colors.primary} />
            <Text style={styles.doneText} maxFontSizeMultiplier={1.3}>
              {doneLabel}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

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
  doneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 6,
    marginBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#223147',
  },
  doneButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: theme.border.radius.round,
    backgroundColor: 'rgba(255, 107, 53, 0.14)',
  },
  doneText: {
    color: theme.colors.primary,
    fontSize: theme.typography.size.xs,
    fontWeight: '700',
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
