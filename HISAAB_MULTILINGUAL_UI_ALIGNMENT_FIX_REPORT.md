# HISAAB – Support & Legal Pages & Multilingual UI Alignment Report

## Executive Summary

This report documents the verification and implementation of the dedicated **Support & Legal** pages, footer link routing and styling, and the multilingual responsive UI alignment fixes for the Hisaab platform across Web and Android mobile.

---

## 1. Support & Legal: Dedicated Pages & Footer Navigation

### Visual Alignment (User Reference Screenshot)
In accordance with the footer specification:
```
SUPPORT & LEGAL
- Help & Support
- Privacy Policy
- Terms & Conditions
- Account Deletion
```

### Route Map & Dedicated URL Endpoints
Every Support & Legal option now has a dedicated, directly accessible web page with standalone SEO titles, back-to-home navigation, interactive tabs to switch between policies, and phone/email action buttons:

| Section | Primary Web Route | Alias Routes | Description |
|---|---|---|---|
| **Privacy Policy** | `/privacy-policy` | `/privacy`, `/legal` | Zero-monetization guarantee, data encryption (AES-256, TLS 1.3), DPDP Act compliance, grievance officer contact details. |
| **Terms & Conditions** | `/terms-and-conditions` | `/terms` | Digital bookkeeping platform terms, retail credit agreements, PIN security obligations, dispute resolution in Madurai, TN. |
| **Help & Support** | `/help-support` | `/help`, `/help-and-support` | Multi-channel assistance: direct phone support (+91-7708006856), email support (support@hitasoft.com), office address. |
| **Account Deletion** | `/account-deletion` | `/deletion` | Google Play & DPDP compliance: step-by-step account closure, ledger balance clearance prerequisites, verification steps. |

### Footer Link Styling & Accessibility
- **Heading**: Rendered in uppercase bold white (`#FFFFFF`) with letter spacing: `SUPPORT & LEGAL`.
- **Link Text**: Styled in distinct hyperlink blue (`#60A5FA`), visually indicating clickability matching user mockups.
- **Web Semantics**: Added `accessibilityRole="link"` and web `href` properties so hover states, pointer cursor, browser status URL preview, and right-click "Open link in new tab" function seamlessly.

---

## 2. Multilingual Responsive UI & Text Wrapping Corrections

### Root Causes Identified
1. **Vertical Column Text Compression (Screenshot 1)**:
   - In `packages/ui/src/components/MoreSectionView.tsx`, `menuItemRow` was defined as `flexDirection: 'row'`, `justifyContent: 'space-between'` with no `flexWrap: 'wrap'`.
   - The right-hand segmented `themeSelectorBar` (260px+) forced the left-hand text container (`menuItemInfo`) to compress into a narrow width (<60px) on mobile viewports.
   - Compound Tamil words could not fit and collapsed word-by-word into a vertical tower.
   - **Resolution**: Added `flexWrap: 'wrap'`, `rowGap: 8`, and protected `menuItemInfo` with `minWidth: 180`, allowing the segmented theme bar to wrap neatly below the description on narrow viewports without compressing text.

2. **Android Blank Space & Floating Theme Controls (Screenshot 2)**:
   - In `packages/ui/src/screens/HomeScreen.tsx`, `mainContentArea`, `mainContainer`, and `bodyContainer` were defined with both `flex: 1` AND `height: '100%'` / `maxHeight: '100%'`.
   - Under React Native Android (Yoga flex layout), specifying `height: '100%'` inside a column that already has a `topBar` and `modeSwitcherBar` causes the container to calculate 100% of the parent screen height, creating an oversized blank space or pushing content down.
   - **Resolution**: Removed `height: '100%'` and `maxHeight: '100%'` from `mainContentArea`, `mainContainer`, and `bodyContainer`, relying on clean flexbox hierarchy (`flex: 1`, `minHeight: 0`).

3. **Bottom Navigation Truncation**:
   - `HisaabBottomNavigation.tsx` and `CustomerBottomNavigation.tsx` were forcing `numberOfLines={1}` on tab labels, clipping long Indic words like "வாடிக்கையாளர்கள்" (Customers) and "பரிவர்த்தனைகள்" (Transactions).
   - **Resolution**: Updated tab labels to `numberOfLines={2}`, centered text alignment, and adjusted container height to 64px (`minHeight: 64`) to accommodate clean 2-line wrapped text without vertical clipping.

---

## 3. Files Modified & Created

1. `packages/ui/src/screens/LandingPageView.tsx`:
   - Updated **SUPPORT & LEGAL** footer links with `#60A5FA` hyperlink color, `accessibilityRole="link"`, and direct web `href` attributes.
2. `packages/ui/src/components/MoreSectionView.tsx`:
   - Added responsive wrapping (`flexWrap: 'wrap'`, `rowGap: 8`) to `menuItemRow` and `clickableMenuRow`.
   - Protected `menuItemInfo` with `minWidth: 180` and `flexWrap: 'wrap'`.
   - Added `flexWrap: 'wrap'` and `marginTop: 4` to `themeSelectorBar`.
3. `packages/ui/src/screens/HomeScreen.tsx`:
   - Removed conflicting `height: '100%'` and `maxHeight: '100%'` from `mainContentArea`, `mainContainer`, and `bodyContainer`.
4. `packages/ui/src/components/design-system/HisaabBottomNavigation.tsx`:
   - Enabled `numberOfLines={2}` on all tabs, centered labels with `lineHeight: 12`, set `minHeight: 64`.
5. `packages/ui/src/components/design-system/CustomerBottomNavigation.tsx`:
   - Enabled `numberOfLines={2}` on all tabs, centered labels with `lineHeight: 12`, set `minHeight: 64`.
6. `FRONTEND/app/deletion.tsx`:
   - Alias route for `/deletion` pointing to `account-deletion`.
7. `FRONTEND/app/help-and-support.tsx`:
   - Alias route for `/help-and-support` pointing to `help-support`.
8. `FRONTEND/app/legal.tsx`:
   - Alias route for `/legal` pointing to `privacy-policy`.

---

## 4. Verification & Validation

All packages were typechecked using their respective TypeScript compilers:
- `npm --prefix packages/ui run typecheck` ➔ **PASSED (Exit code 0)**
- `npm --prefix FRONTEND run typecheck` ➔ **PASSED (Exit code 0)**
- `npm --prefix apps/client run typecheck` ➔ **PASSED (Exit code 0)**
