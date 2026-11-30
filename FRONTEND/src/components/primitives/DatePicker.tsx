import React, { useState } from 'react';
import {
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { useResponsive } from '../../hooks/useResponsive';
import { Button } from './Button';
import { Icon } from './Icon';

export interface DatePickerProps {
  label?: string;
  value?: string; // YYYY-MM-DD or ISO date string
  onChange: (dateStr: string) => void;
  placeholder?: string;
  disabled?: boolean;
  error?: string;
  required?: boolean;
  showPresets?: boolean;
  containerStyle?: ViewStyle;
}

export const DatePicker: React.FC<DatePickerProps> = ({
  label,
  value,
  onChange,
  placeholder = 'Select date',
  disabled = false,
  error,
  required = false,
  showPresets = true,
  containerStyle,
}) => {
  const { colors, typography, radius, spacing, shadows } = useTheme();
  const { isMobile } = useResponsive();
  const [isOpen, setIsOpen] = useState(false);

  // Normalize YYYY-MM-DD
  const formatIsoDate = (d: Date) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const getToday = () => formatIsoDate(new Date());

  const getYesterday = () => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return formatIsoDate(d);
  };

  const getLast7Days = () => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return formatIsoDate(d);
  };

  const getFirstOfMonth = () => {
    const d = new Date();
    d.setDate(1);
    return formatIsoDate(d);
  };

  const displayDate = value ? value.split('T')[0] : '';

  const formatReadableDate = (dateStr: string) => {
    if (!dateStr) return placeholder;
    try {
      const [year, month, day] = dateStr.split('T')[0].split('-');
      if (!year || !month || !day) return dateStr;
      const months = [
        'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
        'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
      ];
      return `${parseInt(day, 10)} ${months[parseInt(month, 10) - 1]} ${year}`;
    } catch {
      return dateStr;
    }
  };

  const handleSelectPreset = (dateStr: string) => {
    onChange(dateStr);
    setIsOpen(false);
  };

  return (
    <View style={[styles.container, containerStyle]}>
      {label && (
        <View style={styles.labelRow}>
          <Text
            style={[
              styles.label,
              {
                fontSize: typography.supporting.fontSize,
                color: colors.text,
                fontWeight: '600',
                marginBottom: spacing[4],
              },
            ]}
          >
            {label}
            {required && <Text style={{ color: colors.danger }}> *</Text>}
          </Text>
        </View>
      )}

      {/* Web native date input overlay for seamless calendar picker */}
      {Platform.OS === 'web' ? (
        <View
          style={[
            styles.trigger,
            {
              backgroundColor: disabled ? colors.disabled : colors.surface,
              borderColor: error ? colors.danger : colors.border,
              borderRadius: radius.md,
              paddingHorizontal: spacing[12],
              paddingVertical: spacing[8],
              position: 'relative',
            },
          ]}
        >
          <Icon
            name="calendar"
            size={18}
            color={displayDate ? colors.primary : colors.textSecondary}
            style={{ marginRight: spacing[8] }}
          />
          <Text
            style={[
              styles.triggerText,
              {
                fontSize: typography.body.fontSize,
                color: displayDate ? colors.text : colors.placeholder,
                flex: 1,
              },
            ]}
          >
            {formatReadableDate(displayDate)}
          </Text>

          {/* Invisible HTML5 date input overlay for native web calendar dialog */}
          <input
            type="date"
            disabled={disabled}
            value={displayDate}
            onChange={(e) => onChange(e.target.value)}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              opacity: 0,
              cursor: disabled ? 'not-allowed' : 'pointer',
            }}
          />
        </View>
      ) : (
        /* Mobile Native Trigger Button */
        <TouchableOpacity
          onPress={() => !disabled && setIsOpen(true)}
          disabled={disabled}
          activeOpacity={0.7}
          style={[
            styles.trigger,
            {
              backgroundColor: disabled ? colors.disabled : colors.surface,
              borderColor: error ? colors.danger : isOpen ? colors.primary : colors.border,
              borderRadius: radius.md,
              paddingHorizontal: spacing[12],
              paddingVertical: spacing[12],
            },
          ]}
        >
          <View style={styles.triggerContent}>
            <Icon
              name="calendar"
              size={18}
              color={displayDate ? colors.primary : colors.textSecondary}
              style={{ marginRight: spacing[8] }}
            />
            <Text
              style={[
                styles.triggerText,
                {
                  fontSize: typography.body.fontSize,
                  color: displayDate ? colors.text : colors.placeholder,
                  fontWeight: displayDate ? '500' : '400',
                },
              ]}
            >
              {formatReadableDate(displayDate)}
            </Text>
          </View>
          <Icon name="chevron-down" size={18} color={colors.textSecondary} />
        </TouchableOpacity>
      )}

      {error ? (
        <View style={styles.errorRow}>
          <Icon
            name="alert-circle"
            size={13}
            color={colors.danger}
            style={{ marginRight: 4, marginTop: 2 }}
          />
          <Text
            style={[
              styles.helperText,
              {
                fontSize: typography.caption.fontSize,
                color: colors.danger,
                marginTop: spacing[4],
              },
            ]}
          >
            {error}
          </Text>
        </View>
      ) : null}

      {/* Native Preset Selection Modal */}
      {Platform.OS !== 'web' && (
        <Modal
          visible={isOpen}
          transparent
          animationType={isMobile ? 'slide' : 'fade'}
          onRequestClose={() => setIsOpen(false)}
        >
          <TouchableWithoutFeedback onPress={() => setIsOpen(false)}>
            <View
              style={[
                styles.modalBackdrop,
                {
                  backgroundColor: colors.backdrop,
                  justifyContent: isMobile ? 'flex-end' : 'center',
                },
              ]}
            >
              <TouchableWithoutFeedback onPress={(e) => e.stopPropagation()}>
                <View
                  style={[
                    styles.modalContainer,
                    {
                      backgroundColor: colors.surfaceElevated,
                      borderColor: colors.border,
                      borderWidth: 1,
                      borderRadius: radius.xl,
                      padding: spacing[20],
                      ...shadows.lg,
                    },
                  ]}
                >
                  <View style={styles.modalHeader}>
                    <Text
                      style={[
                        styles.modalTitle,
                        {
                          fontSize: typography.sectionTitle.fontSize,
                          fontWeight: '700',
                          color: colors.text,
                        },
                      ]}
                    >
                      {label || 'Select Date'}
                    </Text>
                    <TouchableOpacity onPress={() => setIsOpen(false)}>
                      <Icon name="close" size={20} color={colors.textSecondary} />
                    </TouchableOpacity>
                  </View>

                  {showPresets && (
                    <View style={styles.presetContainer}>
                      {[
                        { label: 'Today', date: getToday() },
                        { label: 'Yesterday', date: getYesterday() },
                        { label: '7 Days Ago', date: getLast7Days() },
                        { label: '1st of Month', date: getFirstOfMonth() },
                      ].map((item) => (
                        <TouchableOpacity
                          key={item.label}
                          onPress={() => handleSelectPreset(item.date)}
                          style={[
                            styles.presetChip,
                            {
                              backgroundColor:
                                displayDate === item.date
                                  ? colors.primary
                                  : colors.surfaceHighlight,
                              borderRadius: radius.md,
                              borderColor: colors.border,
                              borderWidth: 1,
                              paddingVertical: spacing[8],
                              paddingHorizontal: spacing[12],
                              marginBottom: spacing[8],
                            },
                          ]}
                        >
                          <Text
                            style={{
                              color:
                                displayDate === item.date
                                  ? '#FFFFFF'
                                  : colors.text,
                              fontSize: typography.body.fontSize,
                              fontWeight: '600',
                            }}
                          >
                            {item.label} ({formatReadableDate(item.date)})
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}

                  <Button
                    title="Done"
                    onPress={() => setIsOpen(false)}
                    variant="outline"
                    style={{ marginTop: spacing[12] }}
                  />
                </View>
              </TouchableWithoutFeedback>
            </View>
          </TouchableWithoutFeedback>
        </Modal>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  label: {
    letterSpacing: -0.1,
  },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
  },
  triggerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  triggerText: {},
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  helperText: {
    letterSpacing: -0.1,
  },
  modalBackdrop: {
    flex: 1,
    alignItems: 'center',
  },
  modalContainer: {
    width: '90%',
    maxWidth: 400,
    alignSelf: 'center',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  modalTitle: {},
  presetContainer: {
    width: '100%',
  },
  presetChip: {
    width: '100%',
    alignItems: 'center',
  },
});
