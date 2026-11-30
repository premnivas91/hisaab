import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { useResponsive } from '../../hooks/useResponsive';
import { Icon } from '../primitives/Icon';
import { HisaabPrimaryButton } from './HisaabPrimaryButton';
import { HisaabSecondaryButton } from './HisaabSecondaryButton';

export interface HisaabBottomSheetAction {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
}

export interface HisaabBottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  primaryAction?: HisaabBottomSheetAction;
  secondaryAction?: HisaabBottomSheetAction;
  maxHeight?: number | string;
  style?: ViewStyle;
}

export const HisaabBottomSheet: React.FC<HisaabBottomSheetProps> = ({
  visible,
  onClose,
  title,
  subtitle,
  children,
  primaryAction,
  secondaryAction,
  maxHeight = '88%',
  style,
}) => {
  const { colors, typography, radius, shadows, spacing } = useTheme();
  const { isMobile, insets } = useResponsive();
  const bottomInset = Math.max(insets.bottom, 12);

  return (
    <Modal
      visible={visible}
      transparent
      animationType={isMobile ? 'slide' : 'fade'}
      onRequestClose={onClose}
    >
      <TouchableWithoutFeedback onPress={onClose}>
        <View
          style={[
            styles.backdrop,
            {
              backgroundColor: colors.backdrop,
              justifyContent: isMobile ? 'flex-end' : 'center',
            },
          ]}
        >
          <TouchableWithoutFeedback onPress={(e) => e.stopPropagation()}>
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
              style={[
                isMobile ? styles.sheetMobile : styles.sheetDesktop,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                  borderWidth: 1,
                  maxHeight,
                  ...shadows.lg,
                  ...(isMobile
                    ? {
                        borderTopLeftRadius: radius.bottomSheet,
                        borderTopRightRadius: radius.bottomSheet,
                        borderBottomLeftRadius: 0,
                        borderBottomRightRadius: 0,
                      }
                    : {
                        borderRadius: radius.card,
                        maxWidth: 540,
                        width: '92%',
                      }),
                },
                style,
              ]}
            >
              {/* Drag Handle Indicator on Mobile */}
              {isMobile && (
                <View style={styles.handleContainer}>
                  <View
                    style={[
                      styles.handleBar,
                      {
                        backgroundColor: colors.border,
                        borderRadius: radius.full,
                      },
                    ]}
                  />
                </View>
              )}

              {/* Header */}
              {title && (
                <View
                  style={[
                    styles.header,
                    {
                      paddingHorizontal: spacing.large,
                      paddingTop: isMobile ? 4 : spacing.large,
                      paddingBottom: spacing.small,
                      borderBottomColor: colors.border,
                      borderBottomWidth: StyleSheet.hairlineWidth,
                    },
                  ]}
                >
                  <View style={styles.titleContainer}>
                    <Text
                      style={[
                        styles.title,
                        {
                          fontSize: typography.cardHeading.fontSize,
                          fontWeight: '700',
                          color: colors.text,
                        },
                      ]}
                    >
                      {title}
                    </Text>
                    {subtitle && (
                      <Text
                        style={[
                          styles.subtitle,
                          {
                            fontSize: typography.caption.fontSize,
                            color: colors.textSecondary,
                            marginTop: 2,
                          },
                        ]}
                      >
                        {subtitle}
                      </Text>
                    )}
                  </View>

                  <TouchableOpacity
                    onPress={onClose}
                    style={[
                      styles.closeBtn,
                      {
                        backgroundColor: colors.surfaceHighlight,
                        borderRadius: radius.full,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Close bottom sheet"
                  >
                    <Icon name="close" size={14} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>
              )}

              {/* Scrollable Content */}
              <ScrollView
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{
                  paddingHorizontal: spacing.large,
                  paddingVertical: spacing.large,
                  paddingBottom: !(primaryAction || secondaryAction) && isMobile ? bottomInset + spacing.large : spacing.large,
                }}
                showsVerticalScrollIndicator={false}
              >
                {children}
              </ScrollView>

              {/* Action Footer */}
              {(primaryAction || secondaryAction) && (
                <View
                  style={[
                    styles.footer,
                    {
                      paddingHorizontal: spacing.large,
                      paddingTop: spacing.medium,
                      paddingBottom: spacing.medium + (isMobile ? bottomInset : 0),
                      borderTopColor: colors.border,
                      borderTopWidth: StyleSheet.hairlineWidth,
                      backgroundColor: colors.surfaceHighlight,
                    },
                  ]}
                >
                  {secondaryAction && (
                    <View style={styles.footerBtn}>
                      <HisaabSecondaryButton
                        title={secondaryAction.label}
                        onPress={secondaryAction.onPress}
                        loading={secondaryAction.loading}
                        disabled={secondaryAction.disabled}
                        size="md"
                      />
                    </View>
                  )}
                  {primaryAction && (
                    <View style={styles.footerBtn}>
                      <HisaabPrimaryButton
                        title={primaryAction.label}
                        onPress={primaryAction.onPress}
                        loading={primaryAction.loading}
                        disabled={primaryAction.disabled}
                        size="md"
                      />
                    </View>
                  )}
                </View>
              )}
            </KeyboardAvoidingView>
          </TouchableWithoutFeedback>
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
  sheetMobile: {
    width: '100%',
    overflow: 'hidden',
  },
  sheetDesktop: {
    alignSelf: 'center',
    overflow: 'hidden',
  },
  handleContainer: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: 10,
  },
  handleBar: {
    width: 44,
    height: 5,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleContainer: {
    flex: 1,
    paddingRight: 12,
  },
  title: {
    letterSpacing: -0.2,
  },
  subtitle: {},
  closeBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  footerBtn: {
    flex: 1,
  },
});
