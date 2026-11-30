import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  ViewStyle,
  StyleProp,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Icon, IconName } from '../primitives/Icon';

export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP' | string;

export interface HisaabAmountCardProps {
  label: string;
  amountMinor: number; // in smallest unit (e.g. paise or cents)
  currency?: CurrencyCode;
  variant?: 'outstanding' | 'credit' | 'payment' | 'neutral';
  badgeLabel?: string;
  subtitle?: string;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}

export function formatCurrencyAmount(
  amountMinor: number,
  currency: CurrencyCode = 'INR',
  showSign: boolean = false
): { symbol: string; formatted: string; isNegative: boolean } {
  const isNegative = amountMinor < 0;
  const absAmount = Math.abs(amountMinor) / 100;

  let symbol = '₹';
  let locale = 'en-IN';

  if (currency === 'USD') {
    symbol = '$';
    locale = 'en-US';
  } else if (currency === 'EUR') {
    symbol = '€';
    locale = 'de-DE';
  } else if (currency === 'GBP') {
    symbol = '£';
    locale = 'en-GB';
  }

  const formatted = absAmount.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const sign = showSign ? (isNegative ? '- ' : '+ ') : (isNegative ? '- ' : '');

  return {
    symbol,
    formatted: `${sign}${formatted}`,
    isNegative,
  };
}

export const HisaabAmountCard: React.FC<HisaabAmountCardProps> = ({
  label,
  amountMinor,
  currency = 'INR',
  variant = 'neutral',
  badgeLabel,
  subtitle,
  icon,
  style,
}) => {
  const { colors, typography, radius, shadows, isDark } = useTheme();

  const { symbol, formatted } = formatCurrencyAmount(amountMinor, currency);

  // Variant Styling
  let cardBg = isDark ? colors.surfaceSecondary : colors.surfaceElevated;
  let borderColor = colors.border;
  let amountColor = colors.text;
  let badgeBg = colors.surfaceHighlight;
  let badgeColor = colors.textSecondary;

  if (variant === 'outstanding') {
    cardBg = isDark ? colors.surface : '#FFF5F6';
    borderColor = isDark ? colors.border : '#FCE2E5';
    amountColor = colors.text;
    badgeBg = colors.primary;
    badgeColor = '#FFFFFF';
  } else if (variant === 'credit') {
    cardBg = isDark ? colors.surfaceSecondary : '#FFF8F8';
    borderColor = isDark ? colors.border : '#FDE8EA';
    amountColor = colors.danger;
    badgeBg = colors.dangerLight;
    badgeColor = colors.danger;
  } else if (variant === 'payment') {
    cardBg = isDark ? colors.surfaceSecondary : '#F4FBF7';
    borderColor = isDark ? colors.border : '#DCF5E8';
    amountColor = colors.success;
    badgeBg = colors.successLight;
    badgeColor = colors.success;
  }

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: cardBg,
          borderColor,
          borderRadius: radius.card,
          ...shadows.sm,
        },
        style,
      ]}
    >
      {/* Header Row: Label, Icon, and Badge */}
      <View style={styles.headerRow}>
        <View style={styles.labelCol}>
          {icon && (
            <Icon
              name={icon}
              size={13}
              color={variant === 'credit' ? colors.danger : variant === 'payment' ? colors.success : colors.primary}
              style={{ marginRight: 6 }}
            />
          )}
          <Text
            style={[
              styles.labelText,
              {
                color: colors.textSecondary,
                fontSize: typography.caption.fontSize,
              },
            ]}
            numberOfLines={1}
          >
            {label}
          </Text>
        </View>

        {badgeLabel && (
          <View
            style={[
              styles.badgePill,
              {
                backgroundColor: badgeBg,
                borderRadius: radius.full,
              },
            ]}
          >
            <Text
              style={[
                styles.badgeText,
                {
                  color: badgeColor,
                  fontSize: 10,
                },
              ]}
            >
              {badgeLabel}
            </Text>
          </View>
        )}
      </View>

      {/* Amount Display with Dynamic Scaling */}
      <View style={styles.amountRow}>
        <Text
          style={[
            styles.symbolText,
            {
              color: amountColor,
              fontSize: typography.sectionHeading.fontSize,
            },
          ]}
        >
          {symbol}
        </Text>
        <Text
          style={[
            styles.amountText,
            {
              color: amountColor,
              fontSize: variant === 'outstanding' ? typography.displayLarge.fontSize : typography.currencyAmount.fontSize,
            },
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.65}
        >
          {formatted}
        </Text>
      </View>

      {/* Subtitle / Footer info */}
      {subtitle && (
        <Text
          style={[
            styles.subtitleText,
            {
              color: colors.textSecondary,
              fontSize: typography.caption.fontSize,
            },
          ]}
          numberOfLines={1}
        >
          {subtitle}
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    padding: 16,
    width: '100%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  labelCol: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 6,
  },
  labelText: {
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginVertical: 2,
    flexWrap: 'nowrap',
  },
  symbolText: {
    fontWeight: '800',
    marginRight: 4,
  },
  amountText: {
    fontWeight: '900',
    letterSpacing: -0.5,
    flexShrink: 1,
  },
  subtitleText: {
    marginTop: 6,
    fontWeight: '500',
  },
});
