import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  ModalProps,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableWithoutFeedback,
  View,
  ViewStyle,
  StyleProp,
} from 'react-native';
import { useKeyboard } from '../../hooks/useKeyboard';
import { useResponsive } from '../../hooks/useResponsive';
import { useTheme } from '../../context/ThemeContext';

export interface KeyboardAwareModalProps extends ModalProps {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  /** Style applied to the inner card */
  cardStyle?: StyleProp<ViewStyle>;
  /** Max width for the card (defaults to 520) */
  maxWidth?: number;
  /** If true, modal aligns to bottom on mobile (bottom-sheet style) */
  bottomSheetOnMobile?: boolean;
}

export const KeyboardAwareModal: React.FC<KeyboardAwareModalProps> = ({
  visible,
  onClose,
  children,
  cardStyle,
  maxWidth = 520,
  bottomSheetOnMobile = false,
  animationType = 'fade',
  ...modalProps
}) => {
  const { colors, radius, shadows } = useTheme();
  const { isKeyboardVisible, keyboardHeight } = useKeyboard();
  const { isMobile, insets, height } = useResponsive();

  const isSheet = bottomSheetOnMobile && isMobile;

  return (
    <Modal
      visible={visible}
      transparent
      animationType={isSheet ? 'slide' : animationType}
      onRequestClose={onClose}
      {...modalProps}
    >
      <TouchableWithoutFeedback onPress={onClose}>
        <View
          style={[
            styles.backdrop,
            {
              backgroundColor: colors.backdrop || 'rgba(0,0,0,0.55)',
              justifyContent: isSheet
                ? 'flex-end'
                : isKeyboardVisible && isMobile
                ? 'flex-start'
                : 'center',
              paddingTop: isKeyboardVisible && isMobile && !isSheet ? Math.max(insets.top, 16) : 0,
              paddingBottom: isSheet && isKeyboardVisible && isMobile && Platform.OS !== 'ios'
                ? keyboardHeight
                : (isKeyboardVisible && isMobile ? 16 : 0),
            },
          ]}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? (isSheet ? 'padding' : 'position') : undefined}
            style={[
              styles.avoidingView,
              isSheet
                ? styles.avoidingViewSheet
                : { maxWidth: isMobile ? '94%' : maxWidth, width: '100%' },
            ]}
          >
            <TouchableWithoutFeedback onPress={(e) => e.stopPropagation()}>
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.surfaceElevated || colors.surface,
                    borderColor: colors.border,
                    borderRadius: isSheet ? radius.xl : radius.xl,
                    maxHeight: isKeyboardVisible && isMobile
                      ? Math.max(height - keyboardHeight - insets.top - (isSheet ? 20 : 36), 260)
                      : '90%',
                    ...(isSheet
                      ? {
                          borderBottomLeftRadius: 0,
                          borderBottomRightRadius: 0,
                          paddingBottom: Math.max(insets.bottom, 16),
                        }
                      : {}),
                    ...shadows.lg,
                  },
                  cardStyle,
                ]}
              >
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                  bounces={false}
                  contentContainerStyle={styles.scrollContent}
                >
                  {children}
                </ScrollView>
              </View>
            </TouchableWithoutFeedback>
          </KeyboardAvoidingView>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
  },
  avoidingView: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  avoidingViewSheet: {
    width: '100%',
    justifyContent: 'flex-end',
  },
  card: {
    width: '100%',
    borderWidth: 1,
    overflow: 'hidden',
  },
  scrollContent: {
    flexGrow: 1,
  },
});
