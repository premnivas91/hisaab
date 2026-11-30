import assert from 'node:assert/strict';
import {
  errorWithHttpStatus,
  httpStatusFromApiCode,
  shopsVisibleToUser,
  userHasShopOwnerRole,
} from './shopQueryPolicy';
import { shouldRetryQuery } from '../query/queryClient';

const customer = { id: 'c1', roles: ['CUSTOMER'] };
const owner = { id: 'o1', roles: ['CUSTOMER', 'SHOP_OWNER'] };
const adminOnly = { id: 'a1', roles: ['ADMIN'], adminRole: 'SUPER_ADMIN' };

assert.equal(userHasShopOwnerRole(null), false);
assert.equal(userHasShopOwnerRole(undefined), false);
assert.equal(userHasShopOwnerRole(customer), false);
assert.equal(userHasShopOwnerRole(adminOnly), false);
assert.equal(userHasShopOwnerRole(owner), true);

assert.deepEqual(shopsVisibleToUser(false, [{ id: 'shop-a' } as never]), []);
assert.deepEqual(shopsVisibleToUser(true, []), []);
assert.deepEqual(shopsVisibleToUser(true, undefined), []);
assert.equal(shopsVisibleToUser(true, [{ id: 'shop-a' } as never]).length, 1);

assert.equal(httpStatusFromApiCode('FORBIDDEN'), 403);
assert.equal(httpStatusFromApiCode('UNAUTHORIZED'), 401);
assert.equal(httpStatusFromApiCode('HTTP_404'), 404);
assert.equal(errorWithHttpStatus('denied', 403).status, 403);

assert.equal(shouldRetryQuery(0, { status: 403 }), false);
assert.equal(shouldRetryQuery(0, { status: 401 }), false);
assert.equal(shouldRetryQuery(0, { status: 404 }), false);
assert.equal(shouldRetryQuery(0, { status: 500 }), true);
assert.equal(shouldRetryQuery(2, { status: 500 }), false);

const previousOwnerShops = [{ id: 'old-shop' } as never];
assert.deepEqual(shopsVisibleToUser(userHasShopOwnerRole(customer), previousOwnerShops), []);
assert.equal(userHasShopOwnerRole(customer) === userHasShopOwnerRole(owner), false);

console.log('shopContext role tests passed');
