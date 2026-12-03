import { useEffect } from 'react';
import { Platform } from 'react-native';
import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { queryClient, QueryClientProvider, AuthProvider, ShopProvider, ThemeProvider, ToastProvider, LanguageProvider, useTheme, useAuth, setPushLogoutHook, trackPageView } from '@hisaab/ui';
import { listenForPushMessages, listenForPushTokenRefresh, publishRefreshedToken, registerDevicePushToken, removeDevicePushToken } from '../src/push/registerPush';

function PushController() {
  const { user } = useAuth();

  useEffect(() => {
    setPushLogoutHook(removeDevicePushToken);
    return () => setPushLogoutHook(null);
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android' || !user) return;
    let stopRefresh: () => void = () => undefined;
    let stopMessages: () => void = () => undefined;
    try {
      stopRefresh = listenForPushTokenRefresh((token) => {
        publishRefreshedToken(token).catch((error) => {
          console.warn('FCM token refresh registration failed', error);
        });
      });
      stopMessages = listenForPushMessages();
    } catch (error) {
      console.warn('FCM listener setup failed', error);
    }
    registerDevicePushToken().catch((error) => {
      console.warn('FCM registration failed', error);
    });
    return () => {
      stopRefresh();
      stopMessages();
    };
  }, [user?.id]);

  return null;
}

function ThemedNavigation() {
  const { colors, isDark } = useTheme();
  const pathname = usePathname();

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const active = document.activeElement as HTMLElement | null;
      if (active && typeof active.blur === 'function') {
        active.blur();
      }
      const timer = setTimeout(() => {
        trackPageView(pathname);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [pathname]);

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.surface, flex: 1, height: '100%' },
        }}
      />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <ThemeProvider>
            <ToastProvider>
              <AuthProvider>
                <ShopProvider>
                  <PushController />
                  <ThemedNavigation />
                </ShopProvider>
              </AuthProvider>
            </ToastProvider>
          </ThemeProvider>
        </LanguageProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
