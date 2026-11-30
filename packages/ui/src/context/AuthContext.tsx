import React, { createContext, useContext, useState, useEffect } from 'react';
import { UserProfile, UpgradeToShopOwnerPayload } from '@hisaab/contracts';
import { fetchCurrentUser, logoutUser, logoutAllSessions, switchAccountMode, upgradeToShopOwner } from '../api/client';
import { tokenStorage } from '../storage/tokenStorage';
import { modeStorage } from '../storage/modeStorage';
import { clearProtectedRefreshToken } from '../security/appLockStorage';
import { runPushLogoutHook } from '../notifications/pushSession';

interface AuthContextType {
  user: UserProfile | null;
  isLoading: boolean;
  isSessionExpired: boolean;
  setUser: (user: UserProfile | null) => void;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshUser: () => Promise<void>;
  switchMode: (targetMode: 'CUSTOMER' | 'SHOP_OWNER') => Promise<UserProfile>;
  upgradeAccount: (payload: UpgradeToShopOwnerPayload) => Promise<UserProfile>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  isLoading: true,
  isSessionExpired: false,
  setUser: () => {},
  logout: async () => {},
  logoutAll: async () => {},
  refreshProfile: async () => {},
  refreshUser: async () => {},
  switchMode: async () => { throw new Error('AuthContext not initialized'); },
  upgradeAccount: async () => { throw new Error('AuthContext not initialized'); },
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSessionExpired, setIsSessionExpired] = useState<boolean>(false);

  const refreshProfile = async () => {
    try {
      const hadTokens = await tokenStorage.hasSession();
      if (!hadTokens) {
        setUser(null);
        setIsSessionExpired(false);
        return;
      }
      const res = await fetchCurrentUser();
      if (res.success) {
        setUser(res.data);
        setIsSessionExpired(false);
      } else {
        if (hadTokens && (res.error?.code === 'UNAUTHORIZED' || res.error?.code === 'HTTP_401')) {
          setIsSessionExpired(true);
        }
        setUser(null);
        await tokenStorage.clearTokens();
        await modeStorage.clearLastActiveMode();
      }
    } catch {
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshProfile();
  }, []);

  const handleSetUser = (newUser: UserProfile | null) => {
    setUser(newUser);
    if (newUser) {
      setIsSessionExpired(false);
    }
  };

  const clearLockSecrets = async () => {
    if (!user?.id) return;
    const role = user.activeMode === 'SHOP_OWNER' ? 'SHOP_OWNER' : 'CUSTOMER';
    await clearProtectedRefreshToken(user.id, role);
    await clearProtectedRefreshToken(user.id, 'ADMIN');
  };

  const handleLogout = async () => {
    await runPushLogoutHook();
    await clearLockSecrets();
    await logoutUser();
    await modeStorage.clearLastActiveMode();
    setIsSessionExpired(false);
    setUser(null);
  };

  const handleLogoutAll = async () => {
    await runPushLogoutHook();
    await clearLockSecrets();
    await logoutAllSessions();
    await modeStorage.clearLastActiveMode();
    setIsSessionExpired(false);
    setUser(null);
  };

  const handleSwitchMode = async (targetMode: 'CUSTOMER' | 'SHOP_OWNER'): Promise<UserProfile> => {
    const res = await switchAccountMode(targetMode);
    if (!res.success) {
      throw new Error(res.error.message || 'Failed to switch operating mode.');
    }
    await modeStorage.setLastActiveMode(targetMode);
    setUser(res.data.user);
    return res.data.user;
  };

  const handleUpgradeAccount = async (payload: UpgradeToShopOwnerPayload): Promise<UserProfile> => {
    const res = await upgradeToShopOwner(payload);
    if (!res.success) {
      throw new Error(res.error.message || 'Failed to upgrade account.');
    }
    await modeStorage.setLastActiveMode('SHOP_OWNER');
    setUser(res.data.user);
    return res.data.user;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isSessionExpired,
        setUser: handleSetUser,
        logout: handleLogout,
        logoutAll: handleLogoutAll,
        refreshProfile,
        refreshUser: refreshProfile,
        switchMode: handleSwitchMode,
        upgradeAccount: handleUpgradeAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
