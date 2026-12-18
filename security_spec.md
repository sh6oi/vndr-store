# Fender Store Security Specification (Phase 0)

## 1. Data Invariants & Access Model
- **Admin RBAC (`goosiq10@gmail.com`)**: Only an authenticated user with verified email `request.auth.token.email == 'goosiq10@gmail.com'` and `request.auth.token.email_verified == true` has admin privileges (`isAdmin()`).
- **Customer Account, Non-Withdrawable Wallet & PII Isolation**:
  - `/users/{userId}` holds non-PII account summary (`uid`, `displayName`, `photoUrl`, `role: 'customer'`, `referralCode`, `walletBalanceIqd`, `firstOrderUsed`, `lastWalletOrderId`).
  - Users initialize `walletBalanceIqd: 0` and `firstOrderUsed: false` on registration and **cannot** increase their own `walletBalanceIqd`. Decrements (`walletUsedIqd > 0`) are strictly coupled via `existsAfter` / `getAfter` to a simultaneous `/orders/{orderId}` creation (`lastWalletOrderId`). Only `isAdmin()` can credit referral earnings into `walletBalanceIqd`.
  - `/users/{userId}/private/delivery` holds sensitive PII (phone, Iraqi governorate, district, fullAddress) gated strictly to owner (`isOwner(userId)`) or `isAdmin()`, and requires parent `/users/{userId}` existence (Master Gate).
- **Friend Referral Codes (`/referrals/{code}`)**:
  - Registered users create one unique `FN...` 5% referral code doc owned by their UID (`totalUses: 0`, `totalEarnedIqd: 0`, `percent: 5`).
  - Self-referral is blocked in rules on `/orders/{orderId}` create (`get(/referrals/{code}).ownerId != request.auth.uid`). Only `isAdmin()` can update `totalUses` / `totalEarnedIqd` upon verifying deposit.
- **Carts (`/carts/{userId}`)**: Strictly owner-only read/write, max 40 bounded items.
- **Orders (`/orders/{orderId}`)**:
  - Customers create `pending` orders for themselves (`ownerId == request.auth.uid`), with `shippingFeeIqd == 0` (free Iraq-wide shipping), verified Iraqi phone/governorate, first-order 10% guard (`firstOrderUsed == false -> true`), non-self referral code check, atomic wallet deduction check, 25% integer deposit (`depositAmountIqd`), valid payment method (`zain_cash`, `super_qi`, `asiacell`, or `wallet` only when fully covered by store wallet balance).
  - Customers can edit delivery address fields (`customerName`, `phone`, `governorate`, `district`, `fullAddress`, `notes`) ONLY on their own `pending` orders, and **cannot cancel** an order once submitted with deposit.
  - Only `isAdmin()` can transition orders through `deposit_verified`, `confirmed`, `shipped`, `delivered`, `cancelled`, set `depositConfirmedAt`, set `referralCredited`, or update `adminNotes`.
- **Coupons (`/coupons/{code}`)**: Single-document lookup (`get`) allowed; listing & mutations strictly `isAdmin()`.
- **Products (`/products/{productId}`)**: Public `get`, scoped `list` (`resource.data.active == true || isAdmin()`), mutations strictly `isAdmin()`.
- **Store Settings (`/settings/store`)**: Public `get`; mutations strictly `isAdmin()`.
