import React from 'react';
import {
  StyleSheet,
  ViewStyle,
  StyleProp,
} from 'react-native';
import { SafeAreaView, Edge } from 'react-native-safe-area-context';
import {
  KeyboardAvoidingView,
  KeyboardAwareScrollView,
  KeyboardToolbar,
} from 'react-native-keyboard-controller';
import { theme } from '../../theme';

export interface FormScreenProps {
  children: React.ReactNode;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  edges?: Edge[];
  keyboardVerticalOffset?: number;
  bottomOffset?: number;
  extraKeyboardSpace?: number;
  showKeyboardToolbar?: boolean;
}

export function FormScreen({
  children,
  header,
  footer,
  contentContainerStyle,
  style,
  edges = ['top', 'left', 'right'],
  keyboardVerticalOffset = 0,
  bottomOffset,
  extraKeyboardSpace = 24,
  showKeyboardToolbar = false,
}: FormScreenProps) {
  const effectiveBottomOffset = bottomOffset ?? (footer ? 112 : 28);

  return (
    <SafeAreaView edges={edges} style={[styles.safeArea, style] as any}>
      {header}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior="padding"
        keyboardVerticalOffset={keyboardVerticalOffset}
      >
        <KeyboardAwareScrollView
          style={styles.flex}
          contentContainerStyle={[styles.scrollContent, contentContainerStyle] as any}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          bottomOffset={effectiveBottomOffset}
          extraKeyboardSpace={extraKeyboardSpace}
        >
          {children}
        </KeyboardAwareScrollView>
        {footer}
      </KeyboardAvoidingView>
      {showKeyboardToolbar && !footer ? <KeyboardToolbar doneText="Done" /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: theme.spacing.md,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.xl,
  },
});
