import React from 'react';
import {
  Modal,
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
import { IconButton } from './IconButton';
import { Button } from './Button';

export interface DialogAction {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
  loading?: boolean;
}

export interface DialogProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  primaryAction?: DialogAction;
  secondaryAction?: DialogAction;
  maxWidth?: number;
  style?: ViewStyle;
}

export const Dialog: React.FC<DialogProps> = ({
  visible,
  onClose,
  title,
  subtitle,
  children,
  primaryAction,
  secondaryAction,
  maxWidth = 520,
  style,
}) => {
  const { colors, typography, radius, spacing, shadows } = useTheme();
  const { isMobile } = useResponsive();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={[styles.backdrop, { backgroundColor: colors.backdrop }]}>
          <TouchableWithoutFeedback onPress={(e) => e.stopPropagation()}>
            <View
              style={[
                styles.dialogContainer,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderRadius: radius.xl,
                  borderColor: colors.border,
                  borderWidth: 1,
                  maxWidth: isMobile ? '92%' : maxWidth,
                  width: '100%',
                  ...shadows.lg,
                },
                style,
              ]}
            >
              {/* Header */}
              <View
                style={[
                  styles.header,
                  {
                    paddingHorizontal: spacing[20],
                    paddingTop: spacing[20],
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
                        lineHeight: typography.sectionTitle.lineHeight,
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
                  accessibilityLabel="Close dialog"
                />
              </View>

              {/* Body */}
              <ScrollView
                style={[
                  styles.body,
                  {
                    paddingHorizontal: spacing[20],
                    paddingVertical: spacing[16],
                    maxHeight: 460,
                  },
                ]}
              >
                {children}
              </ScrollView>

              {/* Footer */}
              {(primaryAction || secondaryAction) && (
                <View
                  style={[
                    styles.footer,
                    {
                      paddingHorizontal: spacing[20],
                      paddingVertical: spacing[16],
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
                      style={{ marginRight: spacing[12] }}
                    />
                  )}
                  {primaryAction && (
                    <Button
                      title={primaryAction.label}
                      onPress={primaryAction.onPress}
                      variant={primaryAction.variant || 'primary'}
                      loading={primaryAction.loading}
                    />
                  )}
                </View>
              )}
            </View>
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
    justifyContent: 'center',
  },
  dialogContainer: {
    overflow: 'hidden',
    alignSelf: 'center',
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
  body: {},
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
});
