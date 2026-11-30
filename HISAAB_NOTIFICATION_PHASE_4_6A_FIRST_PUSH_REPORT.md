# Hisaab Phase 4.6A — First controlled push

Stopped before any invitation, token write, or ledger change. No dedicated test-account credentials are in the project, and production users were not queried or used.

## Results

| Check | Status |
| --- | --- |
| Dedicated shop test account, registered and active | BLOCKED |
| Dedicated customer test account, registered and active | BLOCKED |
| Android package `com.hisaab` | PASS — installed, versionName 1.0.0, last updated 2026-11-27 16:26 local |
| Notification permission | PASS — `POST_NOTIFICATIONS` granted |
| Firebase Messaging client in that APK | PASS — the 16:26 build includes the Android Messaging client and permission handling |
| Production API URL | PASS — `https://hisaab.hitasoft.com`, unchanged |
| Sign-in, FCM token, `{ registered: true }`, database row | NOT TESTED |
| Invitation inbox row | NOT TESTED |
| Firebase Messaging on the production dispatch path | NOT TESTED |
| Dispatch result | NOT TESTED |
| Notification visible on the phone | NOT TESTED |
| Tap opens the expected screen | NOT TESTED |
| Foreground, background, terminated | NOT TESTED |
| Inbox remains if dispatch fails | NOT TESTED |

Provide two active test accounts that are not real customers: one shop owner and one customer who already exists on that shop, plus a way to sign in on the phone. The invitation test can run after that without creating balances.
