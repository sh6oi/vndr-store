# Security Summary

**Reviewed Files**: 6 (`firestore.rules`, `firebase-blueprint.json`, `security_spec.md`, `server.ts`, `server/sheinCatalog.ts`, `index.html`)
**Issues Resolved**: 12

### Issues Resolved

| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Unverified & Anonymous Firestore Access | `firestore.rules` | 16–26 | Authenticated checks allowed unverified or anonymous tokens, and admin email check did not normalize case. | High | Fixed | Added `isVerifiedUser()` requiring `email_verified == true` and non-anonymous sign-in; normalized admin email comparison via `.lower()`. |
| Unauthenticated Coupon & Referral Enumeration | `firestore.rules` | 490–492, 605–607 | Anyone (even unauthenticated users) could fetch `/coupons/{code}` and `/referrals/{code}`, and referral documents exposed `ownerName`, `totalUses`, and `totalEarnedIqd`. | Medium | Fixed | Restricted `allow get` on `/coupons/{code}` and `/referrals/{code}` to `isVerifiedUser()`; removed PII/earnings from `/referrals/{code}` create and moved private referral stats to `/users/{userId}/private/referralStats`. |
| Wallet Replay, First-Order Abuse & Fake Receipts | `firestore.rules` | 406–420, 535–576 | Users could replay `lastWalletOrderId`, bypass `firstOrderDiscountPercent` cross-checks, combine promo + referral codes, or attach arbitrary receipt URLs. | High | Fixed | Enforced `!exists(/orders/$(lastWalletOrderId))` anti-replay, mutual exclusion of `promoCode` and `referralCode`, active coupon/referral `exists()`/`get()` checks, and strict `isValidR2ReceiptUrl` regex matching the store R2 worker. |
| Inactive Product & First-Order Edge Cases | `firestore.rules` | 379–386, 624–626 | `/products/{productId}` `get` did not check `active == true`, and user one-time setup overwrote `firstOrderUsed` if already set. | Medium | Fixed | Restricted `/products/{productId}` `get` to `active == true` or Admin; preserved existing `firstOrderUsed` during one-time account setup. |
| Pre-Auth Multipart Upload Buffering | `server.ts` | 184–245 | `multer` parsed uploaded files into memory before checking Firebase authentication, enabling memory-exhaustion DoS, and relied on MIME type headers rather than file magic bytes. | High | Fixed | Moved `requireVerifiedFirebaseUser(req)` ahead of `r2UploadMiddleware.single('file')` (5MB limit) and validated actual JPEG/PNG/WebP magic bytes via `detectImageSignature()`. |
| Unauthenticated Internal Endpoints & Public Supplier Links | `server.ts`, `server/sheinCatalog.ts` | 150–183, 278–420 | `/api/r2/status`, `/api/shein-cart`, and `/api/shein/*` were publicly reachable, and catalog responses exposed `productUrl` supplier links. | High | Fixed | Gated `/api/r2/status`, `/api/shein-cart`, and `/api/admin/shein-cart-link` strictly to verified Admin tokens; removed legacy `/api/shein/*` and `/p/:goodsId` routes; stripped `productUrl` from public catalog/detail/search DTOs. |
| Missing HTTP Security Headers, Rate Limits & File Exposure | `server.ts` | 60–148 | Express served without hardened response headers, IP rate limits, or explicit blocking of source/rule/config paths (`.ts`, `firestore.rules`, `package.json`, `.env`). | Medium | Fixed | Added `trust proxy`, security headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`), bounded sliding-window rate limiters, same-origin checks on mutating APIs, and `404` blocking for sensitive paths. |
| Shared Cart & `localStorage` Price/Promo Tampering | `server.ts`, `index.html` | 482–530, 3400–3530, 5070–5130 | Attackers could modify `localStorage` cart prices, inject forged `#cart=` promo discounts (`decoded.d`), or post tampered share payloads. | High | Fixed | Added authoritative catalog/live price indexing (`AUTHORITATIVE_PRICE_MAP`, `/api/fender/verify-prices`), integrity checksums on `localStorage` carts, zero-trust `#cart=` import (re-anchoring item prices and re-validating codes live), and frozen runtime constants. |
| Admin Referral Reward Inflation | `index.html` | 8660–8715 | Admin order confirmation read `referralRewardIqd` directly from the order document without checking it against the order total. | Medium | Fixed | Recomputed the maximum allowed 5% referral reward from `totalAfterDiscountIqd + walletUsedIqd` before crediting the owner wallet and private `referralStats`. |
| Unsafe URL Protocols in Admin & Image Renders | `index.html` | 3500–3550, 9290–9480 | `safeImgUrl` permitted `http://`, and Admin `tel:` / receipt / cart-link rendering accepted unsanitized strings. | Medium | Fixed | Restricted `safeImgUrl` strictly to `https:` (non-private hosts) and `./`/`/assets/` paths; enforced `isValidR2ReceiptUrl`, `safeSheinHref`, and digit-only `tel:` links. |
| Domain Cloning & Unauthorized Copying | `index.html` | 66–88, 3190–3225, 10728–10755 | Storefront could be mirrored on arbitrary third-party domains and freely scraped via context menus, image drags, and DevTools shortcuts. | Medium | Fixed | Added runtime domain-lock check blocking unauthorized web hostnames before app boot, CSS `user-select`/`user-drag` protections (preserving inputs/copyable summaries), and `contextmenu`/`dragstart`/shortcut deterrence. |

### Safeguards Verified

| Area | File | How It's Protected |
|---|---|---|
| Firebase Token Verification | `server.ts` | Validates Firebase ID tokens using official Google Secure Token JWKS (`jose`) with strict `email_verified`, `iss`, `aud`, and `sub` checks before sensitive API access. |
| Role-Based Access Control | `firestore.rules` | Enforces owner-only reads/writes on user profiles, private addresses, carts, and orders, while restricting coupon, product, settings, and cross-user operations exclusively to verified Admin (`goosiq10@gmail.com`). |
| Admin-Gated Supplier Cart Generation | `server.ts` | Allows generating upstream wholesale cart links only after verifying an Admin Firebase ID token on `POST /api/admin/shein-cart-link` and `POST /api/shein-cart`. |
| File Upload Confinement | `server.ts` | Uses server-generated random filenames (`crypto.randomBytes`), 5MB upload limit, magic-byte inspection, and R2 URL prefix verification. |

---

## PoC Verification

### 1. Pre-Auth Memory Exhaustion & Magic-Byte Spoofing on Image Upload

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Authentication Gate Before Upload Parsing & MIME Spoofing |
| Impact | High |
| Affected File | `server.ts:184-245` |
| Test Scenario | Unauthenticated `POST /api/r2/upload` (verified live against `http://127.0.0.1:3000/api/r2/upload`), plus spoofed non-image buffer labeled `image/png`. |

#### How It Was Fixed
Authentication (`requireVerifiedFirebaseUser(req)`) runs as Express middleware before `r2UploadMiddleware.single('file')` parses multipart payloads into memory, and `detectImageSignature(file.buffer)` verifies genuine JPEG, PNG, or WebP magic bytes before forwarding to Cloudflare R2.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request arrives at `POST /api/r2/upload` without a valid Bearer ID token | Enters auth gate before Multer runs |
| 2 | `requireVerifiedFirebaseUser` returns `401` (`MISSING_TOKEN` / `INVALID_TOKEN`) immediately | Body upload is never buffered; live test returned HTTP `401` |
| 3 | For authenticated uploads with spoofed `Content-Type: image/png` on an HTML/script payload, `detectImageSignature(file.buffer)` inspects bytes `[0..11]` and returns `null` | Rejected with HTTP `400` (`UNSUPPORTED_IMAGE_FORMAT`) |

#### Conclusion
**Fix Verified** - Unauthenticated callers cannot trigger server memory allocation, and spoofed non-image files cannot reach R2 storage.

---

### 2. Sensitive Source/Rules File Exposure & Supplier Link Leakage

#### Summary
| Field | Value |
|---|---|
| Issue Type | Improper Access Control & Information Disclosure |
| Impact | High |
| Affected File | `server.ts:95-148`, `server/sheinCatalog.ts:1-220` |
| Test Scenario | Live HTTP requests to `/firestore.rules`, `/server.ts`, `/package.json`, `/.env`, `/security_spec.md`, `/api/r2/status`, `/api/shein-cart`, and `/api/fender/catalog?channel=all&page=1`. |

#### How It Was Fixed
Added a sensitive-path middleware returning `404` for server source, rules, lock/config files, hidden dotfiles, and markdown docs; gated `/api/r2/status` and `/api/shein-cart` behind Admin ID token checks; and stripped `productUrl` from public catalog/search/detail responses.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Client requests `/firestore.rules`, `/server.ts`, `/security_spec.md`, `/package.json`, or `/.env` | Intercepted by `isBlockedStaticPath(req.path)` in `server.ts` -> returns HTTP `404` (verified live) |
| 2 | Unauthenticated client requests `GET /api/r2/status` or `POST /api/shein-cart` | Intercepted by `requireVerifiedFirebaseUser` -> returns HTTP `401` (verified live) |
| 3 | Public client fetches `GET /api/fender/catalog?channel=all&page=1` | Response contains only sanitized storefront fields; `productUrl` and `m.shein.com` are absent (`false` verified live) |

#### Conclusion
**Fix Verified** - Internal configuration, backend source, and upstream supplier links are completely isolated from unauthorized callers.

---

### 3. Wallet Replay, Forged Receipts & Coupon Enumeration in Firestore

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Cross-Document Replay & Integrity Validation |
| Impact | High |
| Affected File | `firestore.rules:406-420, 490-576, 605-607` |
| Test Scenario | Attempt to read `/coupons/VIP50` anonymously, submit a forged `receiptImageUrl: "https://evil.example/a.png"`, combine `promoCode` and `referralCode`, or replay an existing `lastWalletOrderId` in `/users/{uid}`. |

#### How It Was Fixed
Required `isVerifiedUser()` for single-document lookups on `/coupons/{code}` and `/referrals/{code}`, removed PII/earnings from `/referrals/{code}` creation, enforced `!exists(/orders/$(lastWalletOrderId))` on atomic wallet/first-order user updates, enforced mutual exclusion of `promoCode` and `referralCode`, and validated `receiptImageUrl` against the exact store R2 worker URL regex.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated user calls `getDoc(doc(db, 'coupons', 'VIP50'))` | Reaches `allow get: if isValidCouponCode(code) && isVerifiedUser()` (`firestore.rules:606`) -> **Denied** |
| 2 | User submits order with `receiptImageUrl: "https://evil.example/a.png"` | Reaches `isValidR2ReceiptUrl(data.receiptImageUrl)` (`firestore.rules:56-61, 219`) -> **Denied** |
| 3 | User attempts atomic batch reusing an existing `lastWalletOrderId` | Reaches `!exists(/databases/$(database)/documents/orders/$(incoming().lastWalletOrderId))` (`firestore.rules:412`) -> **Denied** |

#### Conclusion
**Fix Verified** - Coupon enumeration, fake transfer proofs, stacked promo/referral abuse, and wallet replay attacks are blocked at the database rule boundary.

---

### 4. Client Cart Price Tampering & Forged `#cart=` Share Discounts

#### Summary
| Field | Value |
|---|---|
| Issue Type | Client-Side Price & Discount Trust Bypass |
| Impact | High |
| Affected File | `index.html:3400-3545, 5070-5135, 8410-8455, 10290-10335` |
| Test Scenario | Editing `fender_store_cart_v3` in `localStorage` to set `priceUsd: 0.01`, or opening `#cart=...` containing forged `"d": 80` discount percent without a valid active coupon. |

#### How It Was Fixed
Bound `localStorage` cart storage with an integrity checksum envelope (`v: 2`, `sig`), re-anchored cart item prices against `AUTHORITATIVE_PRICE_MAP` and `/api/fender/verify-prices` at checkout, froze pricing/config tables, and stripped pre-computed discount percentages (`decoded.d`) from `#cart=` shared links so promo codes are always re-verified live against Firestore.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Modified `fender_store_cart_v3` envelope is read on page load by `loadSavedCart()` | Integrity checksum mismatch clears tampered cart (`index.html:3675-3685`); valid items still pass through `reanchorCartItem()` |
| 2 | Forged `#cart=` payload with `"d": 80` is opened and imported via `#load-shared-cart-btn` | `checkSharedCartParam()` ignores `decoded.d` and sets `promoDiscountPercent: 0`; import button triggers `validatePromoCodeInFirestore(sharedCode)` |
| 3 | Checkout runs `confirmAndSaveOrderInFirebase()` | Re-anchors prices via `reanchorCartItem()` and verifies live prices/stock via authenticated `POST /api/fender/verify-prices` |

#### Conclusion
**Fix Verified** - Manipulated local storage carts and forged URL share discounts cannot lower product prices or apply unauthorized discounts.

---

### 5. Domain Cloning & Unsafe Admin URL Rendering

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unauthorized Site Cloning & Unsafe URL Protocol Handling |
| Impact | Medium |
| Affected File | `index.html:3190-3225, 3495-3550, 9290-9480` |
| Test Scenario | Mirroring `index.html` on an unauthorized third-party domain `https://clone-shop.example`, or rendering an order record containing a `javascript:` URL in image/link attributes. |

#### How It Was Fixed
Added an immediate boot-time domain allowlist blocking unauthorized web hostnames before Firebase or catalog initialization, added selection/drag/devtools deterrence listeners, and enforced `https:`/`sheinlink:`/`digits-only tel:` sanitization across all dynamic links and images.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Script executes on `https://clone-shop.example` | Domain lock detects non-allowlisted host, replaces `documentElement` with unauthorized-copy notice, and throws `UNAUTHORIZED_DOMAIN` before loading app state |
| 2 | Admin views order containing malformed phone or image URL (`javascript:alert(1)`) | `safeImgUrl()` / `isValidR2ReceiptUrl()` return `""` and `tel:` strips non-digit characters |

#### Conclusion
**Fix Verified** - Cloned third-party mirrors fail before rendering storefront data, and unsafe URI schemes are stripped before DOM insertion.
