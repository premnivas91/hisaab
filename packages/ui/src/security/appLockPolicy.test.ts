import assert from 'node:assert/strict';
import { DEFAULT_LOCK_PREFS, lockScopeKey, shouldLockOnColdStart, shouldLockOnResume } from './appLockPolicy';

const enabled = {
  ...DEFAULT_LOCK_PREFS,
  biometricEnabled: true,
  sessionProtected: true,
  requireOnRestart: true,
  autoLock: true,
  timeoutMs: 30000 as const,
};

assert.equal(lockScopeKey('a', 'CUSTOMER'), 'a_CUSTOMER');
assert.notEqual(lockScopeKey('a', 'CUSTOMER'), lockScopeKey('a', 'SHOP_OWNER'));
assert.equal(shouldLockOnResume(enabled, 0, 29999), false);
assert.equal(shouldLockOnResume(enabled, 0, 30000), true);
assert.equal(shouldLockOnResume({ ...enabled, autoLock: false }, 0, 999999), false);
assert.equal(shouldLockOnResume(DEFAULT_LOCK_PREFS, 0, 999999), false);
assert.equal(shouldLockOnColdStart(enabled), true);
assert.equal(shouldLockOnColdStart({ ...enabled, requireOnRestart: false }), false);
assert.equal(shouldLockOnColdStart({ ...enabled, sessionProtected: false }), false);

console.log('appLockPolicy tests passed');
