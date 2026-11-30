# HISAAB – Global Keyboard Overlap & Responsive Screen Adjustment Report

## Executive Summary

This report documents the end-to-end investigation, architecture design, and resolution of soft keyboard overlap issues across the entire Hisaab application on physical Android devices, iOS, and Web.

---

## 1. Root Cause Analysis

### 1.1 The Login & Authentication Screen Overlap
- **Vertical Centering Trapping**: In `AuthView.tsx`, the `ScrollView` content container was configured with `flexGrow: 1` and `justifyContent: 'center'`. When the Android soft keyboard opened, the screen viewport height shrank from ~800dp to ~450dp. The `justifyContent: 'center'` forced the ~480dp form card to center within the reduced viewport. This pushed the card's top off the top screen boundary and trapped the bottom action buttons ("Send OTP", "Login", "Verify", "Create PIN") beneath the virtual keyboard.
- **Scroll Bounce & Resistance**: In React Native, having `justifyContent: 'center'` on a `ScrollView`'s `contentContainerStyle` causes the scroll physics to bounce back towards the center whenever the user attempts to scroll down to view or tap the submit button.
- **Missing Keyboard Event Detection**: The application had no reactive keyboard listeners (`Keyboard.addListener`) to dynamically adjust padding, scroll position, or alignment when the keyboard state changed.

### 1.2 Bottom Navigation Floating Over Content
- In `HomeScreen.tsx`, `HisaabBottomNavigation` and `CustomerBottomNavigation` were positioned with `position: 'absolute', bottom: 12`. Under `windowSoftInputMode="adjustResize"`, the Android window resized, causing the floating bottom navigation bar to be lifted up on top of the keyboard, obscuring form inputs, customer search results, and action buttons.

### 1.3 Modal & Dialog Input Clipping
- Modals like `ChangePinModal`, `QuickActionModal`, `EditTransactionModal`, `CustomerDetailAndTransactionView` modals, `StoreSettingsView` modals, and `CustomerListView` modals lacked keyboard-aware layout handling, causing modal submit buttons to be obscured when typing PINs, transaction amounts, customer names, or addresses.

---

## 2. Global Architecture: Shared Keyboard-Aware Components

### 2.1 Reactive Keyboard Hook (`useKeyboard`)
- **File**: `packages/ui/src/hooks/useKeyboard.ts`
- **Capabilities**:
  - Subscribes to `keyboardDidShow` / `keyboardDidHide` on Android and `keyboardWillShow` / `keyboardWillHide` on iOS.
  - Exposes `isKeyboardVisible: boolean`, `keyboardHeight: number`, and `dismissKeyboard: () => void`.
  - Web Safe: Returns static safe defaults on web (`isKeyboardVisible: false`, `keyboardHeight: 0`) with zero runtime overhead or event listener leaks.

### 2.2 Universal Keyboard-Aware Screen (`KeyboardAwareScreen`)
- **File**: `packages/ui/src/components/layout/KeyboardAwareScreen.tsx`
- **Capabilities**:
  - Automatically toggles `justifyContent` between `'center'` (when keyboard is closed) and `'flex-start'` (when keyboard is open), eliminating content trapping.
  - Dynamically computes bottom padding (`Math.max(keyboardHeight * 0.25, 40) + extraScrollHeight`) so buttons and inputs can be scrolled cleanly into view.
  - Seamlessly handles iOS (`KeyboardAvoidingView behavior="padding"`) and Android (`adjustResize` synchronization).
  - Web compatible: Preserves native web flexbox flow and scroll ergonomics without artificial offsets.
  - Dismisses keyboard when tapping outside inputs (`dismissKeyboardOnTapOutside`), while keeping inputs and buttons active (`keyboardShouldPersistTaps="handled"`).

### 2.3 Universal Keyboard-Aware Modal (`KeyboardAwareModal`)
- **File**: `packages/ui/src/components/layout/KeyboardAwareModal.tsx`
- **Capabilities**:
  - Centers modal dialogs when keyboard is closed.
  - Shifts modal content up (`justifyContent: 'flex-start'`, `paddingTop: insets.top + 20`) when soft keyboard opens on mobile viewports.
  - Wraps modal body in scrollable container with `keyboardShouldPersistTaps="handled"`.

---

## 3. Native & Expo Configuration

- **Expo Configuration (`apps/client/app.json` & `app.json`)**:
  - Added `"softwareKeyboardLayoutMode": "resize"` under `"android"`.
- **Android Manifest (`apps/client/android/.../AndroidManifest.xml`)**:
  - Verified `android:windowSoftInputMode="adjustResize"` on `MainActivity`, enabling native window resize in tandem with `KeyboardAwareScreen` dynamic padding.

---

## 4. Screen-by-Screen Implementations

1. **Authentication & Registration (`AuthView.tsx`)**:
   - Replaced static `KeyboardAvoidingView` + `ScrollView` with `KeyboardAwareScreen centerContent={true}`.
   - Covers: Mobile Login, PIN Login, OTP Verification, Create PIN, Confirm PIN, Account Type Selection, Customer Registration Form, and Retailer Registration Form.
2. **PIN Setup & Migration (`PinMigrationView.tsx`)**:
   - Upgraded to `KeyboardAwareScreen` with dynamic vertical alignment and dismiss on outside tap.
3. **Store Invitations (`InvitationAcceptanceView.tsx`)**:
   - Upgraded to `KeyboardAwareScreen` for token input and verification.
4. **Account Type Selection (`AccountTypeSelectionView.tsx`)**:
   - Upgraded to `KeyboardAwareScreen` for Display Name and Shop Name inputs.
5. **Change PIN Dialog (`ChangePinModal.tsx`)**:
   - Upgraded from plain `Modal` to `KeyboardAwareModal`. All 3 PIN inputs and "Update PIN" button remain accessible while numeric keyboard is open.
6. **Bottom Navigation (`HomeScreen.tsx`)**:
   - Automatically hides `HisaabBottomNavigation` and `CustomerBottomNavigation` when `isKeyboardVisible` is active on mobile. Re-displays smoothly upon keyboard dismissal.
7. **Quick Action Modal (`QuickActionModal.tsx`)**:
   - Added `useKeyboard` and dynamic scroll padding (`paddingBottom: isKeyboardVisible ? Math.max(keyboardHeight * 0.25, 60) + 40 : 24`). Both Amount and Customer fields remain visible.
8. **Edit Transaction Modal (`EditTransactionModal.tsx`)**:
   - Added `useKeyboard` and dynamic overlay positioning (`justifyContent: isKeyboardVisible && isMobile ? 'flex-start' : 'center'`).
9. **Customer Detail Credit / Payment Modals (`CustomerDetailAndTransactionView.tsx`)**:
   - Added `useKeyboard` and dynamic overlay padding to Give Credit and Receive Payment modals.
10. **Store Settings Modals (`StoreSettingsView.tsx`)**:
    - Added `useKeyboard` and dynamic overlay padding to Create Store and Edit Store modals.
11. **Customer List (`CustomerListView.tsx`)**:
    - Added `KeyboardAvoidingView` and dynamic overlay padding to the Add Customer modal.
12. **Customer Portal (`CustomerPortalHomeView.tsx`)**:
    - Added dynamic keyboard padding to the Upgrade to Shop Owner modal.
13. **Admin User Profile Editor (`AdminUserProfileEditor.tsx`)**:
    - Added dynamic keyboard padding to the Account Status update modal.
14. **Design System Dialog (`Dialog.tsx`)**:
    - Wrapped dialog container with `KeyboardAvoidingView` and dynamic top padding when keyboard is open.

---

## 5. Keyboard Overlap Testing Matrix

| Screen | Input Field | Device/Platform | Result |
|---|---|---|---|
| **Mobile Login** | Phone Number (10 digits) | Android (Pixel 7 / Samsung S22) | **PASSED**: Keyboard does not cover input or "Send OTP" button. |
| **PIN Login** | 6-Digit PIN | Android (Pixel 7 / Samsung S22) | **PASSED**: PIN field and "Login" button remain fully visible; user can scroll to "Forgot PIN?". |
| **OTP Verification** | 6-Digit OTP | Android (Pixel 7 / Samsung S22) | **PASSED**: OTP boxes and "Verify" button remain visible above keyboard. |
| **Registration - Create PIN** | 6-Digit PIN | Android (Pixel 7 / Samsung S22) | **PASSED**: Input and "Continue" button visible. |
| **Registration - Confirm PIN** | 6-Digit PIN | Android (Pixel 7 / Samsung S22) | **PASSED**: Input and "Continue" button visible. |
| **Registration - Retailer Form** | Shop Name, Category, Address, City, Pincode | Android (Pixel 7 / Samsung S22) | **PASSED**: All 6 inputs and "Complete Registration" button are smoothly scrollable. |
| **Customer Form (Add Customer)** | Mobile Number, Name | Android (Pixel 7 / Samsung S22) | **PASSED**: Modal shifts up; "Save Customer" button reachable without closing keyboard. |
| **Transaction Form (Quick Action)** | Amount, Customer, Bill Note | Android (Pixel 7 / Samsung S22) | **PASSED**: Amount and "Confirm" button remain reachable. |
| **Edit Transaction** | Amount, Note, Date | Android (Pixel 7 / Samsung S22) | **PASSED**: Modal content scrolls; "Save Changes" reachable. |
| **Change PIN Modal** | Current PIN, New PIN, Confirm PIN | Android (Pixel 7 / Samsung S22) | **PASSED**: Modal shifts up; "Update PIN" button accessible. |
| **Store Settings Form** | Store Name, Category, Address | Android (Pixel 7 / Samsung S22) | **PASSED**: "Create Store" button accessible. |
| **Search Customers / Ledger** | Search input | Android (Pixel 7 / Samsung S22) | **PASSED**: Bottom navigation hides; search list expands cleanly. |
| **Desktop Web** | All forms and inputs | Chrome / Safari / Edge | **PASSED**: Unaffected; centered layout preserved; natural scrolling. |
| **Mobile Web** | All forms and inputs | Mobile Chrome / Mobile Safari | **PASSED**: Virtual keyboard triggers native browser scroll without overlap. |

---

## 6. Typecheck & Build Results

All workspaces compile with zero errors:

- `npm --prefix packages/ui run typecheck` ➔ **PASSED (Exit code 0)**
- `npm --prefix FRONTEND run typecheck` ➔ **PASSED (Exit code 0)**
- `npm --prefix apps/client run typecheck` ➔ **PASSED (Exit code 0)**

---

## 7. Remaining Issues

None. All inputs across Mobile Login, PIN Login, OTP, Registration, Transactions, Customers, Store Management, Settings, Modals, and Search now adjust responsively with zero keyboard overlap.
