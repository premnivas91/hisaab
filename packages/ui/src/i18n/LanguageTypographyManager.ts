import { Platform, TextStyle, I18nManager } from 'react-native';
import { SupportedLanguageCode, LanguageMetadata } from './types';
import { LANGUAGE_MAP, DEFAULT_LANGUAGE_CODE } from './languages';

export class LanguageTypographyManager {
  private currentLanguage: SupportedLanguageCode = DEFAULT_LANGUAGE_CODE;

  constructor(initialLanguage: SupportedLanguageCode = DEFAULT_LANGUAGE_CODE) {
    this.currentLanguage = initialLanguage;
  }

  setLanguage(code: SupportedLanguageCode) {
    this.currentLanguage = code;
    this.applyRTL();
  }

  getLanguageMetadata(): LanguageMetadata {
    return LANGUAGE_MAP.get(this.currentLanguage) || LANGUAGE_MAP.get(DEFAULT_LANGUAGE_CODE)!;
  }

  isRTL(): boolean {
    return this.getLanguageMetadata().isRTL;
  }

  getDirection(): 'ltr' | 'rtl' {
    return this.isRTL() ? 'rtl' : 'ltr';
  }

  /**
   * Applies RTL layout changes globally where applicable
   */
  applyRTL() {
    const isRTL = this.isRTL();
    if (Platform.OS === 'web') {
      try {
        if (typeof document !== 'undefined') {
          document.documentElement.dir = isRTL ? 'rtl' : 'ltr';
          document.documentElement.lang = this.currentLanguage;
        }
      } catch {
        // Ignore in non-browser environments
      }
    } else {
      try {
        // Native React Native I18nManager
        if (I18nManager.isRTL !== isRTL) {
          I18nManager.allowRTL(isRTL);
          // Note: forceRTL requires app restart on native, so in-app views also use directional styling
        }
      } catch {
        // Ignore
      }
    }
  }

  /**
   * Returns the native script font family stack
   */
  getFontFamily(): string {
    const meta = this.getLanguageMetadata();
    if (Platform.OS === 'web') {
      return meta.fontFamilyFallback;
    }
    // On Android/iOS, the system font renderer handles Indic fonts if installed,
    // or falls back to system font
    return Platform.select({
      android: meta.fontFamilyFallback.includes('sans-serif') ? 'sans-serif' : 'Roboto',
      ios: 'System',
      default: 'System',
    });
  }

  /**
   * Dynamic line-height multiplier to prevent tall Indic vowel-signs / matras
   * (e.g. Tamil, Telugu, Kannada, Malayalam, Devanagari) from clipping.
   */
  getLineHeightMultiplier(): number {
    return this.getLanguageMetadata().lineHeightMultiplier;
  }

  /**
   * Wraps text style with script-adaptive line-height, font-family, and RTL text alignment.
   */
  adaptTextStyle(baseStyle: TextStyle = {}): TextStyle {
    const meta = this.getLanguageMetadata();
    const isRTL = meta.isRTL;
    const mult = meta.lineHeightMultiplier;

    let lineHeight = baseStyle.lineHeight;
    if (baseStyle.fontSize && !baseStyle.lineHeight) {
      lineHeight = Math.round(baseStyle.fontSize * 1.35 * mult);
    } else if (baseStyle.lineHeight) {
      lineHeight = Math.round(baseStyle.lineHeight * mult);
    }

    const textAlign = isRTL && !baseStyle.textAlign ? ('right' as const) : baseStyle.textAlign;

    return {
      ...baseStyle,
      ...(lineHeight !== undefined ? { lineHeight } : {}),
      ...(textAlign !== undefined ? { textAlign } : {}),
    };
  }

  /**
   * Text alignment helper for directional layout
   */
  getTextAlign(defaultAlign: 'left' | 'right' | 'center' = 'left'): 'left' | 'right' | 'center' {
    if (defaultAlign === 'center') return 'center';
    if (this.isRTL()) {
      return defaultAlign === 'left' ? 'right' : 'left';
    }
    return defaultAlign;
  }

  /**
   * Flex direction helper for directional layout
   */
  getFlexDirection(defaultDir: 'row' | 'row-reverse' = 'row'): 'row' | 'row-reverse' {
    if (this.isRTL()) {
      return defaultDir === 'row' ? 'row-reverse' : 'row';
    }
    return defaultDir;
  }
}
