import { ShopDTO } from '@hisaab/contracts';

export function userHasShopOwnerRole(user: { roles?: readonly string[] } | null | undefined): boolean {
  return !!user?.roles?.includes('SHOP_OWNER');
}

export function httpStatusFromApiCode(code: string | undefined): number | undefined {
  if (!code) return undefined;
  if (code === 'FORBIDDEN') return 403;
  if (code === 'UNAUTHORIZED' || code === 'TOKEN_EXPIRED' || code === 'SESSION_REVOKED') return 401;
  const match = /^HTTP_(\d{3})$/.exec(code);
  return match ? Number(match[1]) : undefined;
}

export function errorWithHttpStatus(message: string, status?: number): Error & { status?: number } {
  const error = new Error(message) as Error & { status?: number };
  if (status) error.status = status;
  return error;
}

export function shopsVisibleToUser(isShopOwner: boolean, data: ShopDTO[] | undefined): ShopDTO[] {
  return isShopOwner ? (data ?? []) : [];
}
