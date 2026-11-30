import React, { useState } from 'react';
import {
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { useResponsive } from '../../hooks/useResponsive';
import { Icon, IconName } from './Icon';
import { SearchField } from './SearchField';

export interface DropdownOption<T = string | number> {
  label: string;
  value: T;
  icon?: IconName;
  description?: string;
}

export interface DropdownProps<T = string | number> {
  label?: string;
  placeholder?: string;
  value?: T;
  options: DropdownOption<T>[];
  onSelect: (value: T) => void;
  disabled?: boolean;
  error?: string;
  required?: boolean;
  searchable?: boolean;
  containerStyle?: ViewStyle;
}

export function Dropdown<T extends string | number>({
  label,
  placeholder = 'Select an option',
  value,
  options,
  onSelect,
  disabled = false,
  error,
  required = false,
  searchable = false,
  containerStyle,
}: DropdownProps<T>) {
  const { colors, typography, radius, spacing, shadows } = useTheme();
  const { isMobile } = useResponsive();
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const selectedOption = options.find((opt) => opt.value === value);

  const filteredOptions = searchable && searchQuery.trim()
    ? options.filter((opt) =>
        opt.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (opt.description && opt.description.toLowerCase().includes(searchQuery.toLowerCase()))
      )
    : options;

  const handleSelect = (val: T) => {
    onSelect(val);
    setIsOpen(false);
    setSearchQuery('');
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

      {/* Trigger Button */}
      <TouchableOpacity
        onPress={() => !disabled && setIsOpen(true)}
        activeOpacity={0.7}
        disabled={disabled}
        accessibilityRole="combobox"
        accessibilityLabel={label || placeholder}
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
          {selectedOption?.icon && (
            <Icon
              name={selectedOption.icon}
              size={18}
              color={colors.primary}
              style={{ marginRight: spacing[8] }}
            />
          )}
          <Text
            numberOfLines={1}
            style={[
              styles.triggerText,
              {
                fontSize: typography.body.fontSize,
                color: selectedOption ? colors.text : colors.placeholder,
                fontWeight: selectedOption ? '500' : '400',
              },
            ]}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </Text>
        </View>

        <Icon
          name={isOpen ? 'chevron-up' : 'chevron-down'}
          size={18}
          color={colors.textSecondary}
        />
      </TouchableOpacity>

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

      {/* Option Selection Modal */}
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
                  isMobile ? styles.sheetMobile : styles.modalDesktop,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.border,
                    borderWidth: 1,
                    maxHeight: isMobile ? '80%' : 480,
                    borderRadius: radius.xl,
                    ...(isMobile && {
                      borderBottomLeftRadius: 0,
                      borderBottomRightRadius: 0,
                    }),
                    ...shadows.lg,
                  },
                ]}
              >
                {/* Header */}
                <View
                  style={[
                    styles.modalHeader,
                    {
                      paddingHorizontal: spacing[20],
                      paddingVertical: spacing[16],
                      borderBottomColor: colors.border,
                      borderBottomWidth: StyleSheet.hairlineWidth,
                    },
                  ]}
                >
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
                    {label || placeholder}
                  </Text>
                  <TouchableOpacity
                    onPress={() => setIsOpen(false)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityLabel="Close selection"
                  >
                    <Icon name="close" size={20} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>

                {/* Optional Search filter */}
                {searchable && (
                  <View style={{ paddingHorizontal: spacing[16], paddingTop: spacing[12] }}>
                    <SearchField
                      value={searchQuery}
                      onChangeText={setSearchQuery}
                      placeholder="Search options..."
                      autoFocus
                    />
                  </View>
                )}

                {/* Options List */}
                <FlatList
                  data={filteredOptions}
                  keyExtractor={(item) => String(item.value)}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{
                    paddingHorizontal: spacing[12],
                    paddingVertical: spacing[8],
                  }}
                  renderItem={({ item }) => {
                    const isSelected = item.value === value;
                    return (
                      <TouchableOpacity
                        onPress={() => handleSelect(item.value)}
                        activeOpacity={0.7}
                        style={[
                          styles.optionItem,
                          {
                            backgroundColor: isSelected
                              ? colors.primaryLight
                              : 'transparent',
                            borderRadius: radius.md,
                            paddingHorizontal: spacing[12],
                            paddingVertical: spacing[12],
                          },
                        ]}
                      >
                        <View style={styles.optionLeft}>
                          {item.icon && (
                            <Icon
                              name={item.icon}
                              size={18}
                              color={isSelected ? colors.primary : colors.textSecondary}
                              style={{ marginRight: spacing[8] }}
                            />
                          )}
                          <View>
                            <Text
                              style={[
                                styles.optionLabel,
                                {
                                  fontSize: typography.body.fontSize,
                                  color: isSelected ? colors.primary : colors.text,
                                  fontWeight: isSelected ? '700' : '500',
                                },
                              ]}
                            >
                              {item.label}
                            </Text>
                            {item.description && (
                              <Text
                                style={[
                                  styles.optionDesc,
                                  {
                                    fontSize: typography.caption.fontSize,
                                    color: colors.textSecondary,
                                    marginTop: 2,
                                  },
                                ]}
                              >
                                {item.description}
                              </Text>
                            )}
                          </View>
                        </View>

                        {isSelected && (
                          <Icon name="check" size={18} color={colors.primary} />
                        )}
                      </TouchableOpacity>
                    );
                  }}
                  ListEmptyComponent={
                    <View style={{ padding: spacing[24], alignItems: 'center' }}>
                      <Text style={{ color: colors.textSecondary, fontSize: typography.body.fontSize }}>
                        No options found
                      </Text>
                    </View>
                  }
                />
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </View>
  );
}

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
    justifyContent: 'space-between',
    borderWidth: 1.5,
  },
  triggerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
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
  sheetMobile: {
    width: '100%',
    overflow: 'hidden',
  },
  modalDesktop: {
    width: '90%',
    maxWidth: 440,
    overflow: 'hidden',
    alignSelf: 'center',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {},
  optionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 2,
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  optionLabel: {},
  optionDesc: {},
});
