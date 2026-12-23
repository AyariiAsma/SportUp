import React, { useState } from 'react';
import {
  View,
  TextInput as RNTextInput,
  Text,
  StyleSheet,
  TextInputProps as RNTextInputProps,
  TouchableOpacity,
  I18nManager,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../theme';

export interface AppTextInputProps extends RNTextInputProps {
  label?: string;
  error?: string;
  helperText?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  showClearButton?: boolean;
  onClear?: () => void;
  containerStyle?: object;
  maxHeight?: number;
  minHeight?: number;
}

export const AppTextInput = React.forwardRef<RNTextInput, AppTextInputProps>(
  (
    {
      label,
      error,
      helperText,
      leftIcon,
      rightIcon,
      showClearButton = true,
      onClear,
      containerStyle,
      style,
      value,
      onChangeText,
      onFocus,
      onBlur,
      multiline,
      maxHeight = 140,
      minHeight = 48,
      editable = true,
      ...props
    },
    ref
  ) => {
    const [isFocused, setIsFocused] = useState(false);
    const [contentHeight, setContentHeight] = useState(minHeight);
    const isRTL = I18nManager.isRTL;

    const handleClear = () => {
      onChangeText?.('');
      onClear?.();
    };

    const hasValue = Boolean(value && value.length > 0);
    const canClear = showClearButton && hasValue && editable && !multiline;

    return (
      <View style={[styles.container, containerStyle]}>
        {label ? (
          <Text
            style={[
              styles.label,
              isFocused && styles.labelFocused,
              Boolean(error) && styles.labelError,
              { textAlign: isRTL ? 'right' : 'left' },
            ]}
            maxFontSizeMultiplier={1.3}
          >
            {label}
          </Text>
        ) : null}

        <View
          style={[
            styles.inputContainer,
            { minHeight },
            multiline && {
              height: Math.min(Math.max(minHeight, contentHeight), maxHeight),
              alignItems: 'flex-start',
            },
            isFocused && styles.inputFocused,
            Boolean(error) && styles.inputError,
            !editable && styles.inputDisabled,
          ]}
        >
          {leftIcon ? <View style={styles.leftIconContainer}>{leftIcon}</View> : null}

          <RNTextInput
            ref={ref as any}
            style={[
              styles.input,
              {
                minHeight,
                textAlign: isRTL ? 'right' : 'left',
                textAlignVertical: multiline ? 'top' : 'center',
              },
              multiline && {
                height: '100%',
                paddingTop: Platform.OS === 'ios' ? 12 : 8,
                paddingBottom: Platform.OS === 'ios' ? 12 : 8,
              },
              style,
            ]}
            placeholderTextColor="#94A3B8" // High contrast placeholder against dark surface
            value={value}
            onChangeText={onChangeText}
            editable={editable}
            multiline={multiline}
            scrollEnabled={Boolean(multiline)}
            maxFontSizeMultiplier={1.3}
            onContentSizeChange={(e) => {
              if (multiline) {
                setContentHeight(e.nativeEvent.contentSize.height + (Platform.OS === 'ios' ? 24 : 16));
              }
            }}
            onFocus={(e) => {
              setIsFocused(true);
              onFocus?.(e);
            }}
            onBlur={(e) => {
              setIsFocused(false);
              onBlur?.(e);
            }}
            {...props}
          />

          {canClear ? (
            <TouchableOpacity
              onPress={handleClear}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              style={styles.clearButton}
              accessibilityLabel="Clear input"
              accessibilityRole="button"
            >
              <Ionicons name="close-circle" size={18} color="#94A3B8" />
            </TouchableOpacity>
          ) : null}

          {rightIcon ? <View style={styles.rightIconContainer}>{rightIcon}</View> : null}
        </View>

        {error ? (
          <View style={[styles.messageRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
            <Ionicons name="alert-circle" size={14} color={theme.colors.error} style={styles.errorIcon} />
            <Text style={styles.errorText} maxFontSizeMultiplier={1.3}>
              {error}
            </Text>
          </View>
        ) : helperText ? (
          <Text
            style={[styles.helperText, { textAlign: isRTL ? 'right' : 'left' }]}
            maxFontSizeMultiplier={1.3}
          >
            {helperText}
          </Text>
        ) : null}
      </View>
    );
  }
);

AppTextInput.displayName = 'AppTextInput';

const styles = StyleSheet.create({
  container: {
    marginBottom: theme.spacing.md,
    width: '100%',
  },
  label: {
    color: '#E0E1DD',
    fontSize: theme.typography.size.sm,
    fontFamily: theme.typography.fontFamily.medium,
    fontWeight: '500',
    marginBottom: 6,
  },
  labelFocused: {
    color: theme.colors.primary,
  },
  labelError: {
    color: theme.colors.error,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1B263B',
    borderRadius: theme.border.radius.lg,
    borderWidth: 1.5,
    borderColor: '#2E3A52',
    paddingHorizontal: theme.spacing.sm,
  },
  inputFocused: {
    borderColor: theme.colors.primary,
    backgroundColor: '#202F48',
  },
  inputError: {
    borderColor: theme.colors.error,
  },
  inputDisabled: {
    opacity: 0.6,
    backgroundColor: '#151F30',
  },
  input: {
    flex: 1,
    color: '#FFFFFF',
    fontFamily: theme.typography.fontFamily.regular,
    fontSize: 16,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: Platform.OS === 'ios' ? 12 : 8,
  },
  leftIconContainer: {
    paddingLeft: theme.spacing.xs,
    paddingRight: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rightIconContainer: {
    paddingRight: theme.spacing.xs,
    paddingLeft: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  clearButton: {
    paddingHorizontal: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  messageRow: {
    alignItems: 'center',
    marginTop: 5,
    gap: 4,
  },
  errorIcon: {
    marginRight: 2,
  },
  errorText: {
    color: theme.colors.error,
    fontSize: theme.typography.size.xs,
    fontFamily: theme.typography.fontFamily.medium,
    fontWeight: '500',
    flex: 1,
  },
  helperText: {
    color: '#94A3B8',
    fontSize: theme.typography.size.xs,
    fontFamily: theme.typography.fontFamily.regular,
    marginTop: 4,
  },
});
