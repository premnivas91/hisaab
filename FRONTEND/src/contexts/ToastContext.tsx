import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import {
  Animated,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTheme } from './ThemeContext';
import { Icon, IconName } from '../components/primitives/Icon';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastOptions {
  id?: string;
  type?: ToastType;
  title?: string;
  message: string;
  duration?: number;
}

interface ToastItem extends ToastOptions {
  id: string;
}

interface ToastContextValue {
  show: (options: ToastOptions) => void;
  success: (message: string, title?: string, duration?: number) => void;
  error: (message: string, title?: string, duration?: number) => void;
  warning: (message: string, title?: string, duration?: number) => void;
  info: (message: string, title?: string, duration?: number) => void;
  hide: (id?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { colors, typography, radius, spacing, shadows } = useTheme();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timeoutsRef = useRef<Record<string, any>>({});

  const hide = useCallback((id?: string) => {
    setToasts((prev) => {
      if (!id) return prev.slice(1);
      return prev.filter((t) => t.id !== id);
    });
    if (id && timeoutsRef.current[id]) {
      clearTimeout(timeoutsRef.current[id]);
      delete timeoutsRef.current[id];
    }
  }, []);

  const show = useCallback(
    ({ id, type = 'info', title, message, duration = 4000 }: ToastOptions) => {
      const toastId = id || Math.random().toString(36).substring(2, 9);
      const newToast: ToastItem = { id: toastId, type, title, message, duration };

      setToasts((prev) => [...prev.filter((t) => t.id !== toastId), newToast]);

      if (duration > 0) {
        if (timeoutsRef.current[toastId]) {
          clearTimeout(timeoutsRef.current[toastId]);
        }
        timeoutsRef.current[toastId] = setTimeout(() => {
          hide(toastId);
        }, duration);
      }
    },
    [hide]
  );

  const success = useCallback(
    (message: string, title?: string, duration?: number) => {
      show({ type: 'success', title: title || 'Success', message, duration });
    },
    [show]
  );

  const error = useCallback(
    (message: string, title?: string, duration?: number) => {
      show({ type: 'error', title: title || 'Error', message, duration });
    },
    [show]
  );

  const warning = useCallback(
    (message: string, title?: string, duration?: number) => {
      show({ type: 'warning', title: title || 'Warning', message, duration });
    },
    [show]
  );

  const info = useCallback(
    (message: string, title?: string, duration?: number) => {
      show({ type: 'info', title, message, duration });
    },
    [show]
  );

  const getToastColors = (type: ToastType) => {
    switch (type) {
      case 'success':
        return {
          bg: colors.surfaceElevated,
          border: colors.success,
          accent: colors.success,
          icon: 'check-circle' as IconName,
        };
      case 'error':
        return {
          bg: colors.surfaceElevated,
          border: colors.danger,
          accent: colors.danger,
          icon: 'alert-circle' as IconName,
        };
      case 'warning':
        return {
          bg: colors.surfaceElevated,
          border: colors.warning,
          accent: colors.warning,
          icon: 'alert' as IconName,
        };
      case 'info':
      default:
        return {
          bg: colors.surfaceElevated,
          border: colors.primary,
          accent: colors.primary,
          icon: 'info' as IconName,
        };
    }
  };

  return (
    <ToastContext.Provider value={{ show, success, error, warning, info, hide }}>
      {children}
      {/* Toast Overlay Container */}
      <View
        pointerEvents="box-none"
        style={[
          styles.toastContainer,
          {
            top: Platform.OS === 'web' ? 24 : 44,
          },
        ]}
      >
        {toasts.map((toast) => {
          const cfg = getToastColors(toast.type || 'info');
          return (
            <View
              key={toast.id}
              style={[
                styles.toastCard,
                {
                  backgroundColor: cfg.bg,
                  borderColor: cfg.border,
                  borderLeftColor: cfg.accent,
                  borderLeftWidth: 4,
                  borderRadius: radius.md,
                  padding: spacing[12],
                  marginVertical: 4,
                  ...shadows.lg,
                },
              ]}
            >
              <Icon
                name={cfg.icon}
                size={20}
                color={cfg.accent}
                style={{ marginRight: spacing[8], marginTop: 2 }}
              />
              <View style={styles.textContainer}>
                {toast.title && (
                  <Text
                    style={[
                      styles.title,
                      {
                        fontSize: typography.body.fontSize,
                        fontWeight: '700',
                        color: colors.text,
                        marginBottom: 2,
                      },
                    ]}
                  >
                    {toast.title}
                  </Text>
                )}
                <Text
                  style={[
                    styles.message,
                    {
                      fontSize: typography.supporting.fontSize,
                      color: colors.textSecondary,
                    },
                  ]}
                >
                  {toast.message}
                </Text>
              </View>

              <TouchableOpacity
                onPress={() => hide(toast.id)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={{ padding: spacing[4], marginLeft: spacing[8] }}
                accessibilityLabel="Close notification"
              >
                <Icon name="close" size={16} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
          );
        })}
      </View>
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    // Graceful fallback if invoked outside ToastProvider
    return {
      show: () => {},
      success: () => {},
      error: () => {},
      warning: () => {},
      info: () => {},
      hide: () => {},
    };
  }
  return context;
}

const styles = StyleSheet.create({
  toastContainer: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 99999,
  },
  toastCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    width: '100%',
    maxWidth: 440,
    borderWidth: 1,
  },
  textContainer: {
    flex: 1,
  },
  title: {},
  message: {},
});
