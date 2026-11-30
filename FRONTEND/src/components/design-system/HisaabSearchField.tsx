import React from 'react';
import {
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
  ViewStyle,
  StyleProp,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Icon } from '../primitives/Icon';

export interface HisaabSearchFieldProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  fillMaxWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  autoFocus?: boolean;
}

export const HisaabSearchField: React.FC<HisaabSearchFieldProps> = ({
  value,
  onChangeText,
  placeholder = 'Search by name or mobile number...',
  fillMaxWidth = true,
  style,
  autoFocus = false,
}) => {
  const { colors, typography, radius } = useTheme();

  return (
    <View
      style={[
        styles.searchContainer,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radius.input,
          width: fillMaxWidth ? '100%' : undefined,
        },
        style,
      ]}
    >
      <View style={styles.searchIconBox}>
        <Icon name="search" size={16} color={colors.textSecondary} />
      </View>

      <TextInput
        style={[
          styles.searchInput,
          {
            color: colors.text,
            fontSize: typography.bodyMedium.fontSize,
          },
        ]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.placeholder}
        autoFocus={autoFocus}
        accessibilityRole="search"
        accessibilityLabel={placeholder}
        returnKeyType="search"
        clearButtonMode="while-editing"
      />

      {value.length > 0 && (
        <TouchableOpacity
          onPress={() => onChangeText('')}
          style={styles.clearBtn}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Icon name="close" size={14} color={colors.textSecondary} />
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    height: 44,
    paddingHorizontal: 12,
  },
  searchIconBox: {
    marginRight: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchInput: {
    flex: 1,
    height: '100%',
    paddingVertical: 0,
    fontWeight: '500',
  },
  clearBtn: {
    padding: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
