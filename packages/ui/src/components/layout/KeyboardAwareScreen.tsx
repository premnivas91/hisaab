import React, { forwardRef, useImperativeHandle, useRef, useEffect } from 'react';
import {
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  View,
  ViewStyle,
  StyleProp,
  Platform,
  TouchableWithoutFeedback,
  Keyboard,
  ScrollViewProps,
} from 'react-native';
import { useKeyboard } from '../../hooks/useKeyboard';
import { useResponsive } from '../../hooks/useResponsive';

export interface KeyboardAwareScreenRef {
  scrollToEnd: (options?: { animated?: boolean }) => void;
  scrollTo: (options: { x?: number; y?: number; animated?: boolean }) => void;
  dismissKeyboard: () => void;
}

export interface KeyboardAwareScreenProps extends Omit<ScrollViewProps, 'style' | 'contentContainerStyle'> {
  children: React.ReactNode;
  /** Style for outer container */
  style?: StyleProp<ViewStyle>;
  /** Style for inner scrollable content container */
  contentContainerStyle?: StyleProp<ViewStyle>;
  /**
   * If true, centers content vertically when keyboard is closed (useful for Auth/Login forms).
   * When keyboard opens, dynamically switches to flex-start and adds bottom padding so buttons stay visible.
   */
  centerContent?: boolean;
  /** Extra bottom padding added when keyboard is active (default 24dp) */
  extraScrollHeight?: number;
  /** If true, tapping outside inputs dismisses keyboard (default true) */
  dismissKeyboardOnTapOutside?: boolean;
  /** Optional sticky/fixed header above the scroll area */
  header?: React.ReactNode;
  /** Optional sticky/fixed footer below the scroll area */
  footer?: React.ReactNode;
}

export const KeyboardAwareScreen = forwardRef<KeyboardAwareScreenRef, KeyboardAwareScreenProps>(
  (
    {
      children,
      style,
      contentContainerStyle,
      centerContent = false,
      extraScrollHeight = 32,
      dismissKeyboardOnTapOutside = true,
      keyboardShouldPersistTaps = 'handled',
      showsVerticalScrollIndicator = false,
      header,
      footer,
      ...scrollViewProps
    },
    ref
  ) => {
    const scrollViewRef = useRef<any>(null);
    const { isKeyboardVisible, keyboardHeight, dismissKeyboard } = useKeyboard();
    const { insets, isMobile } = useResponsive();

    useImperativeHandle(ref, () => ({
      scrollToEnd: (options) => {
        scrollViewRef.current?.scrollToEnd(options);
      },
      scrollTo: (options) => {
        scrollViewRef.current?.scrollTo(options);
      },
      dismissKeyboard,
    }));

    const effectiveKeyboardHeight = isKeyboardVisible
      ? (keyboardHeight > 0 ? keyboardHeight : (isMobile ? 300 : 0))
      : 0;

    const bottomPadding = isKeyboardVisible
      ? (Platform.OS === 'ios' ? 24 : effectiveKeyboardHeight) + extraScrollHeight
      : insets.bottom + 16;

    const dynamicContentStyle: ViewStyle = {
      flexGrow: 1,
      justifyContent: centerContent && !isKeyboardVisible ? 'center' : 'flex-start',
      alignItems: 'center',
      paddingBottom: bottomPadding,
    };

    const scrollContent = (
      <ScrollView
        ref={scrollViewRef}
        style={styles.scrollView}
        contentContainerStyle={[contentContainerStyle, dynamicContentStyle]}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={showsVerticalScrollIndicator}
        {...scrollViewProps}
      >
        {children}
      </ScrollView>
    );

    const innerLayout = (
      <View style={[styles.root, style]}>
        {header}
        {dismissKeyboardOnTapOutside && Platform.OS !== 'web' ? (
          <TouchableWithoutFeedback
            onPress={dismissKeyboard}
            accessible={false}
            touchSoundDisabled={true}
          >
            <View style={styles.touchableWrapper}>{scrollContent}</View>
          </TouchableWithoutFeedback>
        ) : (
          scrollContent
        )}
        {footer}
      </View>
    );

    // On iOS, KeyboardAvoidingView with behavior="padding" handles native view resizing
    if (Platform.OS === 'ios') {
      return (
        <KeyboardAvoidingView
          style={styles.keyboardAvoidingView}
          behavior="padding"
          keyboardVerticalOffset={Platform.select({ ios: insets.top, default: 0 })}
        >
          {innerLayout}
        </KeyboardAvoidingView>
      );
    }

    // On Android and Web, window resize handles root height; our dynamic padding ensures scrolling
    return innerLayout;
  }
);

KeyboardAwareScreen.displayName = 'KeyboardAwareScreen';

const styles = StyleSheet.create({
  keyboardAvoidingView: {
    flex: 1,
  },
  root: {
    flex: 1,
    width: '100%',
  },
  touchableWrapper: {
    flex: 1,
    width: '100%',
  },
  scrollView: {
    flex: 1,
    width: '100%',
  },
});
