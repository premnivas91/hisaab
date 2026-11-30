import React, { useState } from 'react';
import {
  ActivityIndicator,
  ReturnKeyTypeOptions,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Icon } from './Icon';

export interface SearchFieldProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  onClear?: () => void;
  onSubmitEditing?: () => void;
  loading?: boolean;
  returnKeyType?: ReturnKeyTypeOptions;
  autoFocus?: boolean;
  containerStyle?: ViewStyle;
}

export const SearchField: React.FC<SearchFieldProps> = ({
  value,
  onChangeText,
  placeholder = 'Search...',
  onClear,
  onSubmitEditing,
  loading = false,
  returnKeyType = 'search',
  autoFocus = false,
  containerStyle,
}) => {
  const { colors, typography, radius, spacing } = useTheme();
  const [isFocused, setIsFocused] = useState(false);

  const handleClear = () => {
    onChangeText('');
    if (onClear) onClear();
  };

  return (
    <View
      style={[
        styles.wrapper,
        {
          backgroundColor: isFocused ? colors.surface : colors.surfaceHighlight,
          borderColor: isFocused ? colors.primary : colors.border,
          borderRadius: radius.full,
          paddingHorizontal: spacing[12],
          paddingVertical: spacing[8],
        },
        containerStyle,
      ]}
    >
      <Icon
        name="search"
        size={18}
        color={isFocused ? colors.primary : colors.textSecondary}
        style={{ marginRight: spacing[8] }}
      />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.placeholder}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        onSubmitEditing={onSubmitEditing}
        returnKeyType={returnKeyType}
        autoFocus={autoFocus}
        accessibilityRole="search"
        accessibilityLabel={placeholder}
        style={[
          styles.input,
          {
            fontSize: typography.body.fontSize,
            color: colors.text,
          },
        ]}
      />

      {loading && (
        <ActivityIndicator
          size="small"
          color={colors.primary}
          style={{ marginRight: spacing[4] }}
        />
      )}

      {value.length > 0 && !loading && (
        <TouchableOpacity
          onPress={handleClear}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={{ padding: spacing[4] }}
          accessibilityLabel="Clear search text"
        >
          <Icon name="close" size={16} color={colors.textSecondary} />
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    width: '100%',
  },
  input: {
    flex: 1,
    padding: 0,
  },
});
