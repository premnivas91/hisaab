import assert from 'node:assert/strict';
import { normalizePhoneNumber } from '../../../../apps/client/src/services/firebaseConfig.ts';
import {
  INDIAN_MOBILE_EXTRA,
  INDIAN_MOBILE_INCOMPLETE,
  INDIAN_MOBILE_INVALID_START,
  applyIndianMobileEdit,
  indianMobileFeedback,
  isLoginSubmitEnabled,
  isPhoneContinueEnabled,
  isValidIndianMobile,
} from './indianMobile.ts';

function feedback(raw: string, interacted = true) {
  const edit = applyIndianMobileEdit(raw);
  return {
    edit,
    feedback: indianMobileFeedback(edit.value, {
      interacted,
      rejectedExtra: edit.rejectedExtra,
    }),
  };
}

// Empty input: silent before interaction, incomplete after the user leaves the field.
assert.deepEqual(indianMobileFeedback('', { interacted: false, rejectedExtra: false }), { tone: 'none' });
assert.deepEqual(feedback('', true).feedback, { tone: 'error', message: INDIAN_MOBILE_INCOMPLETE });

// 9 digits stay quiet until the field blurs, including when focus moves to the PIN field.
{
  const typed = applyIndianMobileEdit('904751228');
  assert.equal(typed.value, '904751228');
  assert.deepEqual(
    indianMobileFeedback(typed.value, { interacted: false, rejectedExtra: false }),
    { tone: 'none' },
  );
  assert.deepEqual(
    indianMobileFeedback(typed.value, { interacted: true, rejectedExtra: false }),
    { tone: 'error', message: 'Enter a valid 10-digit mobile number.' },
  );
  assert.equal(isLoginSubmitEnabled({ nationalDigits: typed.value, pin: '123456' }), false);
}

// 8 digits warn on blur.
{
  const eight = applyIndianMobileEdit('90475122');
  assert.equal(eight.value.length, 8);
  assert.deepEqual(
    indianMobileFeedback(eight.value, { interacted: true, rejectedExtra: false }),
    { tone: 'error', message: INDIAN_MOBILE_INCOMPLETE },
  );
}

// Correcting 9 digits to a valid 10-digit number clears the warning immediately.
{
  const corrected = applyIndianMobileEdit('9047512281');
  assert.equal(corrected.value, '9047512281');
  assert.equal(
    indianMobileFeedback(corrected.value, { interacted: true, rejectedExtra: false }).tone,
    'valid',
  );
  assert.equal(isLoginSubmitEnabled({ nationalDigits: corrected.value, pin: '123456' }), true);
  assert.equal(isLoginSubmitEnabled({ nationalDigits: corrected.value, pin: '12345' }), false);
}

// Valid 10-digit numbers for 6, 7, 8 and 9.
for (const sample of ['9876543210', '6123456789', '7123456789', '8123456789', '9123456789']) {
  const result = feedback(sample);
  assert.equal(result.edit.value, sample);
  assert.equal(result.feedback.tone, 'valid');
  assert.equal(isValidIndianMobile(sample), true);
  assert.equal(isPhoneContinueEnabled(sample), true);
  assert.equal(normalizePhoneNumber(sample, '+91'), `+91${sample}`);
}

// Invalid starting digit.
{
  const result = feedback('5123456789');
  assert.equal(result.edit.value, '5123456789');
  assert.deepEqual(result.feedback, {
    tone: 'error',
    message: 'Indian mobile numbers must start with 6, 7, 8 or 9.',
  });
  assert.equal(isPhoneContinueEnabled('5123456789'), false);
  assert.equal(feedback('1234567890').feedback.tone, 'error');
}

// Letters and symbols are stripped and do not become part of the number.
{
  const letters = applyIndianMobileEdit('98ab76543210');
  assert.equal(letters.value, '9876543210');
  assert.equal(letters.rejectedExtra, false);
  const symbols = applyIndianMobileEdit('98-765 43210');
  assert.equal(symbols.value, '9876543210');
  assert.equal(applyIndianMobileEdit('abc').value, '');
}

// 11th digit is blocked. The stored value stays at 10 digits and the extra-digit warning shows.
{
  const typed = applyIndianMobileEdit('98765432101');
  assert.equal(typed.value, '9876543210');
  assert.equal(typed.rejectedExtra, true);
  assert.deepEqual(
    indianMobileFeedback(typed.value, { interacted: false, rejectedExtra: true }),
    { tone: 'none' },
  );
  assert.deepEqual(
    indianMobileFeedback(typed.value, { interacted: true, rejectedExtra: true }),
    { tone: 'error', message: 'Mobile number must contain only 10 digits.' },
  );
  assert.equal(isPhoneContinueEnabled(typed.value) && !typed.rejectedExtra, false);
}

// Paste of a formatted number.
{
  const pasted = applyIndianMobileEdit('98 765-43210');
  assert.equal(pasted.value, '9876543210');
  assert.equal(pasted.rejectedExtra, false);
}

// +91 / 91 prefix is removed and is not stored inside the 10 digits.
{
  assert.deepEqual(applyIndianMobileEdit('+919876543210'), { value: '9876543210', rejectedExtra: false });
  assert.deepEqual(applyIndianMobileEdit('+91 98765 43210'), { value: '9876543210', rejectedExtra: false });
  assert.deepEqual(applyIndianMobileEdit('919876543210'), { value: '9876543210', rejectedExtra: false });
  assert.deepEqual(applyIndianMobileEdit('00919876543210'), { value: '9876543210', rejectedExtra: false });
  // A real mobile number that starts with 91 is kept.
  assert.deepEqual(applyIndianMobileEdit('9123456789'), { value: '9123456789', rejectedExtra: false });
  const normalized = normalizePhoneNumber('9876543210', '+91');
  assert.equal(normalized, '+919876543210');
  assert.equal(normalized.includes('+9191'), false);
}

// Buttons.
assert.equal(isLoginSubmitEnabled({ nationalDigits: '', pin: '123456' }), false);
assert.equal(isLoginSubmitEnabled({ nationalDigits: '987654321', pin: '123456' }), false);
assert.equal(isLoginSubmitEnabled({ nationalDigits: '5123456789', pin: '123456' }), false);
assert.equal(isLoginSubmitEnabled({ nationalDigits: '9876543210', pin: '12345' }), false);
assert.equal(isLoginSubmitEnabled({ nationalDigits: '9876543210', pin: '123456', loading: true }), false);
assert.equal(isLoginSubmitEnabled({ nationalDigits: '9876543210', pin: '123456', lockoutSeconds: 5 }), false);
assert.equal(isLoginSubmitEnabled({ nationalDigits: '9876543210', pin: '123456' }), true);
assert.equal(isPhoneContinueEnabled('9876543210', true), false);
assert.equal(isPhoneContinueEnabled('8123456789'), true);

// Login and registration still hand the national number to the existing normalizer.
const loginNumber = applyIndianMobileEdit('+91 8123456789').value;
const registerNumber = applyIndianMobileEdit('7123456789').value;
assert.equal(normalizePhoneNumber(loginNumber, '+91'), '+918123456789');
assert.equal(normalizePhoneNumber(registerNumber, '+91'), '+917123456789');
assert.equal(isLoginSubmitEnabled({ nationalDigits: loginNumber, pin: '654321' }), true);
assert.equal(isPhoneContinueEnabled(registerNumber), true);

console.log('indian mobile validation tests passed');
