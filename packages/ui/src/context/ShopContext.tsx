import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { ShopDTO, UpdateShopPayload, DeleteShopResponse } from '@hisaab/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../query/queryKeys';
import {
  fetchMyShops,
  updateShop as updateShopApi,
  deleteShop as deleteShopApi,
  setPrimaryShop as setPrimaryShopApi,
} from '../api/client';
import { useAuth } from './AuthContext';
import { shopStorage } from '../storage/shopStorage';
import {
  errorWithHttpStatus,
  httpStatusFromApiCode,
  shopsVisibleToUser,
  userHasShopOwnerRole,
} from './shopQueryPolicy';
export {
  errorWithHttpStatus,
  httpStatusFromApiCode,
  shopsVisibleToUser,
  userHasShopOwnerRole,
} from './shopQueryPolicy';

interface ShopContextType {
  shops: ShopDTO[];
  selectedShop: ShopDTO | null;
  selectedShopId: string | null;
  setSelectedShopId: (id: string) => void;
  isLoading: boolean;
  refetchShops: () => void;
  updateShop: (shopId: string, payload: UpdateShopPayload) => Promise<ShopDTO>;
  deleteShop: (shopId: string) => Promise<DeleteShopResponse>;
  setPrimaryShop: (shopId: string) => Promise<ShopDTO>;
}

const ShopContext = createContext<ShopContextType>({
  shops: [],
  selectedShop: null,
  selectedShopId: null,
  setSelectedShopId: () => {},
  isLoading: false,
  refetchShops: () => {},
  updateShop: async () => {
    throw new Error('Not implemented');
  },
  deleteShop: async () => {
    throw new Error('Not implemented');
  },
  setPrimaryShop: async () => {
    throw new Error('Not implemented');
  },
});

export function ShopProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [selectedShopId, setSelectedShopIdState] = useState<string | null>(null);
  const [storageLoaded, setStorageLoaded] = useState(false);
  const isShopOwner = userHasShopOwnerRole(user);

  const { data: shopsData, isLoading: queryLoading, refetch } = useQuery({
    queryKey: [...queryKeys.myShops, user?.id ?? 'signed-out'],
    queryFn: async () => {
      const res = await fetchMyShops();
      if (!res.success) {
        throw errorWithHttpStatus(res.error.message, httpStatusFromApiCode(res.error.code));
      }
      return res.data ?? [];
    },
    enabled: isShopOwner,
  });

  const shops = shopsVisibleToUser(isShopOwner, shopsData);
  const isLoading = isShopOwner && queryLoading;

  const setSelectedShopId = useCallback((id: string) => {
    setSelectedShopIdState(id);
    shopStorage.setSelectedShopId(id).catch(() => {});
  }, []);

  // On mount or user change: attempt to restore previously selected shop from storage
  useEffect(() => {
    let isMounted = true;
    if (!isShopOwner) {
      setSelectedShopIdState(null);
      setStorageLoaded(true);
      return () => {
        isMounted = false;
      };
    }
    (async () => {
      try {
        const storedId = await shopStorage.getSelectedShopId();
        if (isMounted && storedId) {
          setSelectedShopIdState(storedId);
        }
      } catch {
        // Fallback to memory
      } finally {
        if (isMounted) setStorageLoaded(true);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [user?.id, isShopOwner]);

  // Once shops are loaded and storage is checked, determine active selection
  useEffect(() => {
    if (!storageLoaded || isLoading || shops.length === 0) return;

    // Filter to active shops (excluding archived)
    const activeShops = shops.filter((s) => s.status !== 'ARCHIVED');
    if (activeShops.length === 0) {
      if (selectedShopId !== null) {
        setSelectedShopIdState(null);
        shopStorage.setSelectedShopId(null).catch(() => {});
      }
      return;
    }

    // Check if current selectedShopId exists and is active
    const currentIsValid = activeShops.some((s) => s.id === selectedShopId);
    if (!currentIsValid) {
      // Priority 1: User's designated primary store (isPrimary === true)
      // Priority 2: User profile primaryShopId match
      // Priority 3: First active store
      const primaryShop =
        activeShops.find((s) => s.isPrimary) ||
        (user?.primaryShopId ? activeShops.find((s) => s.id === user.primaryShopId) : null) ||
        activeShops[0];

      if (primaryShop) {
        setSelectedShopId(primaryShop.id);
      }
    }
  }, [shops, selectedShopId, storageLoaded, isLoading, user?.primaryShopId, setSelectedShopId]);

  const updateShop = async (shopId: string, payload: UpdateShopPayload): Promise<ShopDTO> => {
    const res = await updateShopApi(shopId, payload);
    if (!res.success) {
      throw new Error(res.error.message || 'Failed to update store.');
    }
    await refetch();
    queryClient.invalidateQueries({ queryKey: queryKeys.myShops });
    queryClient.invalidateQueries({ queryKey: queryKeys.shopDashboard(shopId) });
    return res.data;
  };

  const deleteShop = async (shopId: string): Promise<DeleteShopResponse> => {
    const res = await deleteShopApi(shopId);
    if (!res.success) {
      throw new Error(res.error.message || 'Failed to delete store.');
    }
    const deleteData = res.data;

    // Invalidate shop queries
    await refetch();
    queryClient.invalidateQueries({ queryKey: queryKeys.myShops });

    // If the deleted/archived shop was the currently selected one, select the new primary or first active
    if (selectedShopId === shopId) {
      if (deleteData.primaryShopId) {
        setSelectedShopId(deleteData.primaryShopId);
      } else {
        const remaining = shops.filter((s) => s.id !== shopId && s.status !== 'ARCHIVED');
        if (remaining.length > 0) {
          setSelectedShopId(remaining[0].id);
        } else {
          setSelectedShopIdState(null);
          shopStorage.setSelectedShopId(null).catch(() => {});
        }
      }
    }
    return deleteData;
  };

  const setPrimaryShop = async (shopId: string): Promise<ShopDTO> => {
    const res = await setPrimaryShopApi(shopId);
    if (!res.success) {
      throw new Error(res.error.message || 'Failed to designate primary store.');
    }
    await refetch();
    queryClient.invalidateQueries({ queryKey: queryKeys.myShops });
    return res.data;
  };

  const selectedShop = shops.find((s) => s.id === selectedShopId) || null;

  return (
    <ShopContext.Provider
      value={{
        shops,
        selectedShop,
        selectedShopId,
        setSelectedShopId,
        isLoading,
        refetchShops: () => {
          if (isShopOwner) void refetch();
        },
        updateShop,
        deleteShop,
        setPrimaryShop,
      }}
    >
      {children}
    </ShopContext.Provider>
  );
}

export const useShop = () => useContext(ShopContext);
