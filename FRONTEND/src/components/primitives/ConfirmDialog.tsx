import React from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { useResponsive } from '../../hooks/useResponsive';
import { Button } from './Button';
import { Icon, IconName } from './Icon';

export interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  severity?: 'danger' | 'warning' | 'info';
  loading?: boolean;
  icon?: IconName;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  visible,
  title,
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  severity = 'danger',
  loading = false,
  icon,
  onConfirm,
  onCancel,
}) => {
  const { colors, typography, radius, spacing, shadows } = useTheme();
  const { isMobile } = useResponsive();

  const getSeverityConfig = () => {
    switch (severity) {
      case 'danger':
        return {
          icon: icon || ('trash' as IconName),
          iconColor: colors.danger,
          iconBg: colors.dangerLight,
          buttonVariant: 'danger' as const,
        };
      case 'warning':
        return {
          icon: icon || ('alert' as IconName),
          iconColor: colors.warning,
          iconBg: colors.warningLight,
          buttonVariant: 'primary' as const,
        };
      case 'info':
      default:
        return {
          icon: icon || ('info' as IconName),
          iconColor: colors.primary,
          iconBg: colors.primaryLight,
          buttonVariant: 'primary' as const,
        };
    }
  };

  const config = getSeverityConfig();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <TouchableWithoutFeedback onPress={onCancel}>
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
                  maxWidth: isMobile ? '92%' : 440,
                  width: '100%',
                  padding: spacing[20],
                  ...shadows.lg,
                },
              ]}
            >
              {/* Icon badge */}
              <View
                style={[
                  styles.iconContainer,
                  {
                    backgroundColor: config.iconBg,
                    borderRadius: radius.full,
                    marginBottom: spacing[16],
                  },
                ]}
              >
                <Icon name={config.icon} size={24} color={config.iconColor} />
              </View>

              {/* Title & Message */}
              <Text
                style={[
                  styles.title,
                  {
                    fontSize: typography.sectionTitle.fontSize,
                    lineHeight: typography.sectionTitle.lineHeight,
                    color: colors.text,
                    marginBottom: spacing[8],
                  },
                ]}
              >
                {title}
              </Text>
              <Text
                style={[
                  styles.message,
                  {
                    fontSize: typography.body.fontSize,
                    lineHeight: typography.body.lineHeight,
                    color: colors.textSecondary,
                    marginBottom: spacing[24],
                  },
                ]}
              >
                {message}
              </Text>

              {/* Actions */}
              <View style={styles.actionRow}>
                <Button
                  title={cancelText}
                  onPress={onCancel}
                  variant="outline"
                  disabled={loading}
                  style={styles.actionButton}
                />
                <View style={{ width: spacing[12] }} />
                <Button
                  title={confirmText}
                  onPress={onConfirm}
                  variant={config.buttonVariant}
                  loading={loading}
                  style={styles.actionButton}
                />
              </View>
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
    alignItems: 'center',
    overflow: 'hidden',
  },
  iconContainer: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontWeight: '700',
    textAlign: 'center',
  },
  message: {
    textAlign: 'center',
  },
  actionRow: {
    flexDirection: 'row',
    width: '100%',
    justifyContent: 'space-between',
  },
  actionButton: {
    flex: 1,
  },
});
