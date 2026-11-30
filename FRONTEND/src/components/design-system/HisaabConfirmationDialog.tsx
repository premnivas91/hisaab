import React from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Icon, IconName } from '../primitives/Icon';
import { HisaabPrimaryButton } from './HisaabPrimaryButton';
import { HisaabSecondaryButton } from './HisaabSecondaryButton';

export interface HisaabConfirmationDialogProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  variant?: 'danger' | 'warning' | 'info';
  icon?: IconName;
  loading?: boolean;
}

export const HisaabConfirmationDialog: React.FC<HisaabConfirmationDialogProps> = ({
  visible,
  onClose,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onConfirm,
  variant = 'warning',
  icon,
  loading = false,
}) => {
  const { colors, typography, radius, shadows } = useTheme();

  const iconName: IconName =
    icon || (variant === 'danger' ? 'trash' : variant === 'warning' ? 'alert' : 'info');

  const iconColor =
    variant === 'danger'
      ? colors.danger
      : variant === 'warning'
      ? colors.warning
      : colors.primary;

  const iconBg =
    variant === 'danger'
      ? colors.dangerLight
      : variant === 'warning'
      ? colors.warningLight
      : colors.primaryLight;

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
                styles.dialogCard,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                  borderRadius: radius.dialog,
                  ...shadows.lg,
                },
              ]}
              accessibilityRole="alertdialog"
              accessibilityLabel={title}
            >
              {/* Header Icon */}
              <View
                style={[
                  styles.iconCircle,
                  {
                    backgroundColor: iconBg,
                    borderRadius: radius.full,
                  },
                ]}
              >
                <Icon name={iconName} size={24} color={iconColor} />
              </View>

              {/* Title and Message */}
              <Text
                style={[
                  styles.title,
                  {
                    color: colors.text,
                    fontSize: typography.cardHeading.fontSize,
                  },
                ]}
              >
                {title}
              </Text>

              <Text
                style={[
                  styles.message,
                  {
                    color: colors.textSecondary,
                    fontSize: typography.bodyMedium.fontSize,
                  },
                ]}
              >
                {message}
              </Text>

              {/* Action Buttons */}
              <View style={styles.actionRow}>
                <View style={styles.btnHalf}>
                  <HisaabSecondaryButton
                    title={cancelLabel}
                    onPress={onClose}
                    disabled={loading}
                    size="md"
                  />
                </View>
                <View style={styles.btnHalf}>
                  <HisaabPrimaryButton
                    title={confirmLabel}
                    onPress={onConfirm}
                    loading={loading}
                    size="md"
                    style={variant === 'danger' ? { backgroundColor: colors.danger } : undefined}
                  />
                </View>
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
    padding: 20,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 420,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
  },
  iconCircle: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 8,
    letterSpacing: -0.2,
  },
  message: {
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    width: '100%',
  },
  btnHalf: {
    flex: 1,
  },
});
