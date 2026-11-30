import React, { createContext, useContext, useState, useEffect } from 'react';
import { Platform } from 'react-native';
import { UserProfile, UpgradeToShopOwnerPayload } from '@hisaab/contracts';
import { fetchCurrentUser, logoutUser, logoutAllSessions, switchAccountMode, upgradeToShopOwner } from '../services/client';
import { tokenStorage } from '../storage/tokenStorage';
import { modeStorage } from '../storage/modeStorage';
import {
  disableBiometric,
  enableBiometric,
  getBiometricUserId,
  isBiometricEnabledFor,
  promptDeviceAuth,
} from '../services/biometricAuth';

interface AuthContextType {
  user: UserProfile | null;
  isLoading: boolean;
  isSessionExpired: boolean;
  biometricEnabled: boolean;
  biometricLocked: boolean;
  setUser: (user: UserProfile | null) => void;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshUser: () => Promise<void>;
  switchMode: (targetMode: 'CUSTOMER' | 'SHOP_OWNER') => Promise<UserProfile>;
  upgradeAccount: (payload: UpgradeToShopOwnerPayload) => Promise<UserProfile>;
  enableBiometricLogin: () => Promise<boolean>;
  disableBiometricLogin: () => Promise<boolean>;
  unlockWithBiometric: () => Promise<boolean>;
  continueWithPin: () => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  isLoading: true,
  isSessionExpired: false,
  biometricEnabled: false,
  biometricLocked: false,
  setUser: () => {},
  logout: async () => {},
  logoutAll: async () => {},
  refreshProfile: async () => {},
  refreshUser: async () => {},
  switchMode: async () => { throw new Error('AuthContext not initialized'); },
  upgradeAccount: async () => { throw new Error('AuthContext not initialized'); },
  enableBiometricLogin: async () => false,
  disableBiometricLogin: async () => false,
  unlockWithBiometric: async () => false,
  continueWithPin: () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSessionExpired, setIsSessionExpired] = useState<boolean>(false);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [biometricLocked, setBiometricLocked] = useState(false);

  const refreshProfile = async (): Promise<boolean> => {
    try {
      const hadTokens = !!(await tokenStorage.getAccessToken() || await tokenStorage.getRefreshToken());
      const res = await fetchCurrentUser();
      if (res.success) {
        const enabledForUser = await isBiometricEnabledFor(res.data.id);
        const storedUserId = await getBiometricUserId();
        if (storedUserId && storedUserId !== res.data.id) {
          await disableBiometric();
          setBiometricEnabled(false);
        } else {
          setBiometricEnabled(enabledForUser);
        }
        setUser(res.data);
        setBiometricLocked(false);
        setIsSessionExpired(false);
        return true;
      } else {
        if (hadTokens && (res.error?.code === 'UNAUTHORIZED' || res.error?.code === 'HTTP_401')) {
          setIsSessionExpired(true);
        }
        setUser(null);
        setBiometricLocked(false);
        await tokenStorage.clearTokens();
        await modeStorage.clearLastActiveMode();
      }
    } catch {
      setUser(null);
      setBiometricLocked(false);
    } finally {
      setIsLoading(false);
    }
    return false;
  };

  useEffect(() => {
    let active = true;
    const boot = async () => {
      const refreshToken = await tokenStorage.getRefreshToken();
      const biometricUserId = await getBiometricUserId();
      if (active && biometricUserId && refreshToken) {
        setBiometricEnabled(true);
        setBiometricLocked(true);
        setIsLoading(false);
        return;
      }
      if (active) {
        await refreshProfile();
      }
    };
    boot();
    return () => {
      active = false;
    };
  }, []);

  const handleSetUser = (newUser: UserProfile | null) => {
    setUser(newUser);
    if (newUser) {
      setIsSessionExpired(false);
    }
  };

  const handleLogout = async () => {
    await logoutUser();
    await disableBiometric();
    await modeStorage.clearLastActiveMode();
    setBiometricEnabled(false);
    setIsSessionExpired(false);
    setBiometricLocked(false);
    setUser(null);
  };

  const handleLogoutAll = async () => {
    await logoutAllSessions();
    await disableBiometric();
    await modeStorage.clearLastActiveMode();
    setBiometricEnabled(false);
    setBiometricLocked(false);
    setIsSessionExpired(false);
    setUser(null);
  };

  const enableBiometricLogin = async (): Promise<boolean> => {
    if (!user) return false;
    const ok = await enableBiometric(user.id);
    if (ok) setBiometricEnabled(true);
    return ok;
  };

  const disableBiometricLogin = async (): Promise<boolean> => {
    if (Platform.OS !== 'web') {
      const confirmed = await promptDeviceAuth('Turn off biometric unlock for Hisaab');
      if (!confirmed) return false;
    }
    await disableBiometric();
    setBiometricEnabled(false);
    return true;
  };

  const unlockWithBiometric = async (): Promise<boolean> => {
    const confirmed = await promptDeviceAuth('Unlock your Hisaab session');
    if (!confirmed) return false;
    return refreshProfile();
  };

  const continueWithPin = () => {
    setBiometricLocked(false);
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
        biometricEnabled,
        biometricLocked,
        setUser: handleSetUser,
        enableBiometricLogin,
        disableBiometricLogin,
        unlockWithBiometric,
        continueWithPin,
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
