import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableWithoutFeedback,
  View,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { useResponsive } from '../../hooks/useResponsive';
import { Button } from './Button';
import { IconButton } from './IconButton';

export interface BottomSheetAction {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
}

export interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  primaryAction?: BottomSheetAction;
  secondaryAction?: BottomSheetAction;
  maxHeight?: number | string;
  style?: ViewStyle;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  visible,
  onClose,
  title,
  subtitle,
  children,
  primaryAction,
  secondaryAction,
  maxHeight = '85%',
  style,
}) => {
  const { colors, typography, radius, spacing, shadows } = useTheme();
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
                        borderTopLeftRadius: radius.xl,
                        borderTopRightRadius: radius.xl,
                        borderBottomLeftRadius: 0,
                        borderBottomRightRadius: 0,
                      }
                    : {
                        borderRadius: radius.xl,
                        maxWidth: 560,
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
                      paddingHorizontal: spacing[20],
                      paddingTop: isMobile ? spacing[8] : spacing[20],
                      paddingBottom: spacing[12],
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
                          fontSize: typography.sectionTitle.fontSize,
                          fontWeight: '600',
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
                            fontSize: typography.supporting.fontSize,
                            color: colors.textSecondary,
                            marginTop: 2,
                          },
                        ]}
                      >
                        {subtitle}
                      </Text>
                    )}
                  </View>
                  <IconButton
                    icon="close"
                    size="sm"
                    variant="ghost"
                    onPress={onClose}
                    accessibilityLabel="Close bottom sheet"
                  />
                </View>
              )}

              {/* Scrollable Content */}
              <ScrollView
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{
                  paddingHorizontal: spacing[20],
                  paddingVertical: spacing[16],
                  paddingBottom: !(primaryAction || secondaryAction) && isMobile ? bottomInset + spacing[16] : spacing[16],
                }}
              >
                {children}
              </ScrollView>

              {/* Action Footer */}
              {(primaryAction || secondaryAction) && (
                <View
                  style={[
                    styles.footer,
                    {
                      paddingHorizontal: spacing[20],
                      paddingTop: spacing[16],
                      paddingBottom: spacing[16] + (isMobile ? bottomInset : 0),
                      borderTopColor: colors.border,
                      borderTopWidth: StyleSheet.hairlineWidth,
                      backgroundColor: colors.surfaceHighlight,
                    },
                  ]}
                >
                  {secondaryAction && (
                    <Button
                      title={secondaryAction.label}
                      onPress={secondaryAction.onPress}
                      variant={secondaryAction.variant || 'outline'}
                      loading={secondaryAction.loading}
                      disabled={secondaryAction.disabled}
                      style={{ flex: 1, marginRight: spacing[12] }}
                    />
                  )}
                  {primaryAction && (
                    <Button
                      title={primaryAction.label}
                      onPress={primaryAction.onPress}
                      variant={primaryAction.variant || 'primary'}
                      loading={primaryAction.loading}
                      disabled={primaryAction.disabled}
                      style={{ flex: 1 }}
                    />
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
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
});
