# Fender Store Security Specification (Hardened Production)

## 1. Data Invariants & Access Model
- **Admin RBAC (`goosiq10@gmail.com`)**: Only an authenticated non-anonymous user with verified email `request.auth.token.email.lower() == 'goosiq10@gmail.com'` and `request.auth.token.email_verified == true` has admin privileges (`isAdmin()`).
- **Customer Account, Non-Withdrawable Wallet & PII Isolation**:
  - `/users/{userId}` holds non-PII account summary (`uid`, `displayName`, `photoUrl`, `role: 'customer'`, `referralCode`, `walletBalanceIqd`, `firstOrderUsed`, `lastWalletOrderId`).
  - Users initialize `walletBalanceIqd: 0` and `firstOrderUsed: false` on registration and **cannot** increase their own `walletBalanceIqd` or reset `firstOrderUsed`. Decrements (`walletUsedIqd > 0`) are strictly coupled via `!exists(...)`, `existsAfter(...)`, and `getAfter(...)` to a brand-new simultaneous `/orders/{orderId}` creation (`lastWalletOrderId`) so old order IDs can never be replayed. Only `isAdmin()` can credit referral earnings (3% after order confirmation, deposit verification, and shipment) or manual/compensation balances into `walletBalanceIqd` alongside immutable entries in `/users/{userId}/walletLogs/{logId}`.
  - `/users/{userId}/private/delivery` holds sensitive PII (phone, Iraqi governorate, district, fullAddress) gated strictly to owner (`isOwner(userId)`) or `isAdmin()`, and requires parent `/users/{userId}` existence (Master Gate).
  - `/users/{userId}/private/referralStats` holds private referral usage count and cumulative IQD earnings (`totalUses`, `totalEarnedIqd`), readable only by the account owner or `isAdmin()` and writable only by `isAdmin()`.
- **Friend Referral Codes (`/referrals/{code}`)**:
  - Registered verified users create one unique `FN...` referral code doc owned by their UID (`percent: 5` friend discount, `active: true`) without exposing personal display names or private earnings totals to third-party shoppers.
  - `allow get` requires `isVerifiedUser()`; `allow list` is restricted to `isAdmin()` or `resource.data.ownerId == request.auth.uid`.
  - Self-referral is blocked in rules on `/orders/{orderId}` create (`get(/referrals/{code}).ownerId != request.auth.uid`).
- **Carts (`/carts/{userId}`)**: Strictly owner-only read/write, max 40 bounded items.
- **Orders (`/orders/{orderId}`)**:
  - Customers create `pending` orders for themselves (`ownerId == request.auth.uid`), with `shippingFeeIqd == 0`, verified Iraqi phone/governorate, first-order 10% guard (`firstOrderUsed == false -> true`), verified active promo coupon check (when `promoCode` is supplied) mutually exclusive with `referralCode`, non-self active referral code check with capped 3% `referralRewardIqd`, atomic wallet deduction check, non-zero check (`totalAfterDiscountIqd >= 250` unless fully paid by store wallet), 25% rounded-integer deposit (`depositAmountIqd`), and strict allowlisted R2 receipt URL (`https://asiaex-image-api.goosiq10.workers.dev/image/...`) for `zain_cash` / `super_qi` or `<= 10000` for `asiacell`.
  - Customers can edit delivery address fields (`customerName`, `phone`, `governorate`, `district`, `fullAddress`, `notes`) ONLY on their own `pending` orders, and **cannot cancel** an order once submitted with deposit.
  - Only `isAdmin()` can transition orders through `deposit_verified`, `confirmed`, `shipped`, `delivered`, `cancelled`, set `depositConfirmedAt`, set `referralCredited`, or update `adminNotes`.
- **Coupons (`/coupons/{code}`)**: Single-document lookup (`get`) requires `isVerifiedUser()` to block anonymous enumeration; `list` & mutations strictly `isAdmin()`.
- **Products (`/products/{productId}`)**: Public `get` & `list` scoped to `active == true || isAdmin()`; mutations strictly `isAdmin()`.
- **Store Settings (`/settings/store`)**: Public `get`; mutations strictly `isAdmin()`.

## 2. Backend & Client Hardening Controls
- **Upload Authentication & Magic-Byte Validation**: `/api/r2/upload` verifies Firebase ID tokens *before* invoking `multer` memory buffering, validates real binary JPEG/PNG/WebP signatures on `file.buffer`, and restricts `purpose=product` uploads strictly to `isAdmin()`.
- **Supplier Privacy**: Public catalog/product/search endpoints strip external supplier (`shein.com`) URLs; only authenticated Admin endpoints generate supplier purchase/cart links.
- **Anti-Tamper Pricing & Cart Integrity**: Client re-anchors cart prices against the frozen authoritative catalog/Firestore price map and live server catalog checks prior to checkout, rejects `#cart=` self-declared discount percentages in favor of live Firestore validation, and binds `localStorage` cart data with an integrity checksum.
- **Security Headers, Rate Limiting & Domain Lock**: Express enforces per-IP rate limiting, same-origin checks on state-changing routes, blocks direct HTTP access to server/config/rules files, sets `nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `COOP: same-origin-allow-popups`, and the frontend enforces authorized domain binding with copy/drag/source deterrence.
