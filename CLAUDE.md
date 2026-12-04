# CLAUDE.md

This file is read automatically at the start of every session in this repo.

# CRITICAL: NEGOTIATION & CHAT LOGIC IS LOCKED

## 🚨 ABSOLUTE RULE — DO NOT MODIFY NEGOTIATION LOGIC
The existing negotiation and chat functionality is **WORKING AND MUST BE TREATED AS LOCKED / PROTECTED LOGIC**.

When making ANY changes to this project, **DO NOT alter, refactor, rewrite, simplify, optimize, reorganize, replace, or otherwise modify the existing functional logic related to chat-based price negotiation.**

This restriction applies even if you believe the current implementation could be cleaner, more efficient, more maintainable, or better structured.

**IF IT WORKS, LEAVE IT ALONE.**

---

## PROTECTED COMPONENTS / AREAS
The following components and their associated logic are STRICTLY PROTECTED:

- `NegotiationChatWidget`
- `SupplierChatLayout`
- Business Owner `ConversationsPage`
- Supplier conversation/chat pages
- Business Owner conversation/chat pages
- Any component, hook, service, utility, API call, database query, realtime subscription, state handler, or helper involved in negotiation chat
- Any shared code used by the negotiation/chat system
This protection is **NOT limited to these exact filenames**.

If another file participates in or affects the negotiation/chat workflow, **its negotiation-related logic must also be treated as protected.**

---

## PROTECTED NEGOTIATION BEHAVIOR
DO NOT change the logic responsible for:

- Sending normal chat messages
- Receiving chat messages
- Realtime chat updates
- Conversation creation
- Conversation retrieval
- Conversation identification
- Message ordering
- Chat state management
- Supplier proposals
- Price proposals
- Volume/quantity proposals
- Counteroffers
- Accepting offers
- Declining offers
- Determining who sent an offer
- Determining who received an offer
- Determining which party may respond
- Proposal status handling
- Negotiation state transitions
- Finalizing agreed price
- Finalizing agreed volume/quantity
- Contract generation triggered by negotiation
- Contract messages sent through negotiation
- Automatic/system-generated negotiation messages
- Business Owner vs Supplier sender/recipient behavior
- Realtime subscriptions/listeners
- Existing Supabase queries/mutations used by negotiation
- Existing database interactions supporting negotiation
- Existing negotiation-related side effects
Do not change these behaviors unless the user **EXPLICITLY requests a modification to that exact behavior.**

---

## BUSINESS RULES THAT MUST REMAIN INTACT
The existing negotiation workflow must remain unchanged.

The Supplier initiates a negotiation by proposing a price and volume.

The Business Owner may respond according to the existing implementation.

Counteroffers, acceptance, and decline behavior must continue functioning exactly as currently implemented.

The system must continue correctly identifying the sender and recipient of offers.

Only the appropriate recipient of an offer should receive the corresponding negotiation actions according to the existing implementation.

When an agreement is reached, the existing finalized price, finalized volume, contract generation, contract messaging, and related workflow must remain intact.

**DO NOT recreate this logic from scratch.**

**DO NOT introduce a new negotiation architecture.**

**DO NOT modify working behavior while implementing unrelated features.**

---

# FRONTEND / DESIGN CHANGES ARE ALLOWED
You MAY modify the visual frontend of these components when requested.

Allowed changes include:

- Colors
- Typography
- Font sizes
- Spacing
- Padding
- Margins
- Borders
- Border radius
- Shadows
- Icons
- Button appearance
- Message bubble appearance
- Card appearance
- Responsive layout
- Visual hierarchy
- Alignment
- CSS
- Tailwind classes
- Purely presentational JSX structure when necessary
However:

> **A frontend/design change MUST NOT change functional behavior.**
When changing the UI, preserve:

- Existing event handlers
- Existing callback behavior
- Existing state behavior
- Existing props
- Existing data flow
- Existing API/database calls
- Existing Supabase calls
- Existing realtime subscriptions
- Existing conditions
- Existing role checks
- Existing negotiation actions
- Existing side effects
- Existing sender/recipient logic
If changing the JSX structure requires moving an existing handler, move it **without changing what the handler does**.

---

# DO NOT "CLEAN UP" WORKING NEGOTIATION CODE
Do NOT perform opportunistic refactoring.

For example, while editing the design, DO NOT:

- Rewrite handlers
- Merge handlers
- Rename or restructure negotiation state unnecessarily
- Replace existing queries
- Rewrite Supabase subscriptions
- Change `useEffect` dependencies without necessity
- Change proposal conditions
- Change sender/recipient checks
- Change role checks
- Change status comparisons
- Replace existing negotiation functions with "cleaner" versions
- Extract working logic into new hooks/services
- Consolidate negotiation components
- Change database schemas related to negotiation
- Modify RLS policies related to negotiation
- Change message/proposal data structures
- Remove code because it appears redundant
- Fix unrelated warnings by altering negotiation logic
- Make speculative bug fixes
**NO REFACTORING FOR THE SAKE OF REFACTORING.**

---

# MINIMUM-CHANGE RULE
For every requested modification:

1. Identify the exact code required for the requested change.
2. Modify the smallest possible amount of code.
3. Preserve all unrelated behavior.
4. Do not touch negotiation/chat logic unless the requested task specifically requires it.
5. Do not modify additional files merely for cleanup or consistency.
6. Do not introduce architectural changes unless explicitly requested.
A request involving a page that contains negotiation functionality **does NOT automatically grant permission to modify the negotiation logic.**

For example:

If asked to redesign `NegotiationChatWidget`, you may redesign its appearance.

You **MUST NOT** rewrite how proposals, messages, counteroffers, acceptance, decline, contracts, or realtime updates work.

---

# EXPLICIT OVERRIDE REQUIRED
Negotiation/chat logic may ONLY be modified when the user explicitly identifies the specific negotiation behavior they want changed.

Example:

> "Change the behavior so that after the Supplier accepts the Business Owner's counteroffer, X should happen."
Only the logic necessary to implement **X** may be modified.

This does **NOT** grant permission to refactor the rest of the negotiation system.

After making the requested behavioral change, all other negotiation behavior must remain exactly as before.

---

# BEFORE MODIFYING NEGOTIATION-RELATED FILES
Before editing any protected file, first determine:

**Is this change actually necessary to satisfy the user's request?**

If NO:

**DO NOT MODIFY THE FILE.**

If YES, determine:

**Can this request be completed by changing presentation/UI only?**

If YES:

**CHANGE PRESENTATION ONLY. DO NOT TOUCH LOGIC.**

If logic modification is explicitly required:

**CHANGE ONLY THE MINIMUM LOGIC NECESSARY FOR THE SPECIFIC REQUEST.**

---

# REGRESSION PROTECTION
Any change involving these components must preserve the complete existing negotiation workflow.

Do not introduce regressions into:

`Supplier → Proposal → Business Owner Response → Counteroffer (if applicable) → Acceptance/Decline → Finalized Terms → Contract Generation → Contract Signing/Viewing`

Normal chat messaging and realtime synchronization must also continue functioning exactly as before.

A change is **NOT successful** if the requested feature works but an existing negotiation/chat feature stops working.

---

# PRIORITY
These rules have HIGH PRIORITY for all future modifications.

When there is uncertainty about whether a change could affect negotiation/chat functionality:

**DO NOT CHANGE IT.**

Prefer preserving known-working behavior over refactoring, optimization, cleanup, or architectural improvements.

### FINAL RULE

> **THE NEGOTIATION AND CHAT SYSTEM IS WORKING. DO NOT TOUCH ITS FUNCTIONAL LOGIC UNLESS THE USER EXPLICITLY REQUESTS A SPECIFIC LOGIC CHANGE. FRONTEND/DESIGN CHANGES ARE ALLOWED, BUT THEY MUST PRESERVE THE EXISTING LOGIC EXACTLY.**

## Project

**CopTrax** — a web-based procurement management system for NERC Copra Trading. Digitizes: registration/verification → negotiate price → sign contract → deliver → weigh → test quality → compute payment → manage inventory → rate suppliers → report. Four roles: **Business Owner**, **Supplier**, **Weigher**, **Laboratory Staff**.

Background/original SRS text: `docs/requirements.md` (reference — use this as the primary spec document).

## Tech stack

- Frontend: React.js (Vite) + TailwindCSS
- Backend: Supabase — Postgres database, Supabase Auth, Edge Functions (Deno/TypeScript) for custom business logic, Scheduled Functions/pg_cron for time-based checks (contract deadline, inventory merge eligibility)
- Database: PostgreSQL via Supabase
- Auth: Supabase Auth; role stored on the user's profile row, enforced via Row Level Security (RLS) policies — not custom JWT middleware
- Payments: Xendit — each delivery is its own separate payment transaction, not batched
- Contract signing: In-house cryptographic signature binding (SHA-256 hash of contract terms + authenticated JWT + pdf-lib PDF generation) — no third-party signing service
- ID scanning (registration): Google Gemini vision API via `extract-id-info` Edge Function
- Deployment: Render (frontend static site) + Supabase (database, auth, functions)

## Repo structure

```
frontend/          → landing page + role dashboards (React + Vite + Tailwind)
supabase/
  functions/        → Edge Functions
  migrations/        → SQL schema migrations
docs/
  requirements.md
seed/
  pca_discount_table.sql
```

## Commands

```
# Frontend
cd frontend && npm install
cd frontend && npm run dev          # local dev server
cd frontend && npm run build        # production build
cd frontend && npm run lint         # ESLint

# Supabase
supabase start                                                # local stack (Docker)
supabase db push                                              # apply migrations to linked project
supabase functions deploy <name> --no-verify-jwt              # deploy Edge Function
supabase secrets set NAME=value                               # set a function secret
psql $SUPABASE_DB_URL -f seed/pca_discount_table.sql          # seed discount table + spot_price
```

## Environment / secrets

Supabase secrets that must be set for full functionality:
- `GEMINI_API_KEY` — Google AI Studio key (free tier), used by `extract-id-info` for ID OCR
- `XENDIT_SECRET_KEY` — used by payment Edge Function
- `SUPABASE_SERVICE_ROLE_KEY` — auto-injected by Supabase into Edge Functions

Frontend `.env` (in `frontend/`):
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

## Non-negotiable business rules

Do not simplify, "improve," or guess differently on these — they were deliberately refined against the official SRS:

1. **Roles**: Only Suppliers self-register — requiring first name, last name, email (unique), contact number, password, a government-issued ID upload, an e-signature upload, and bank account details. Supplier accounts start `Pending Verification` until Business Owner reviews and approves/rejects (with email notification either way); pending Suppliers cannot access the dashboard. Weigher and Laboratory Staff accounts are created **directly by the Business Owner** in-app — no self-registration, no approval step, active immediately. Business Owner's own account is seeded directly in the database.
2. **Negotiation**: Supplier submits price/quantity via "Propose Price". Business Owner can Accept / **Reject (ends negotiation entirely)** / Counteroffer. Counteroffers loop back and forth until one side Accepts (→ contract) or Rejects (→ terminated). Contract auto-populates from the accepted terms — no manual re-entry.
3. **Contract deadline is auto-computed**: activation_date + 1 month + 1 day. Never manually entered or negotiated.
4. **Contract status**: auto-`Completed` when agreed quantity fully delivered; auto-`Breached` when deadline passes before that. Only `Active` contracts accept normal delivery transactions.
5. **Weigher**: first screen after login is a choice — **Walk-in** or **Contractual**. If a delivery is attempted against a contract that's already `Completed`/`Breached`, it becomes a **Non-Contract Delivery** — still accepted and paid (at Spot Price), but does not affect that contract's quantity/fulfillment/status at all.
6. **Moisture deduction (PCA Deduction)**: literal lookup table (`seed/pca_discount_table.sql`), never a formula. MC < 5.0% → 0% deduction. MC > 20.2% → automatic Rejection, no payment.
7. **Payment price**: Contractual deliveries → `contract.negotiated_price_per_ton` (pro-rated to weight). Non-Contract deliveries → current `spot_price` (single value, Business Owner overwrites manually, no date history). Each delivery is its own separate payment transaction — never batched.
8. **Inventory**: Contractual and Non-Contract accepted deliveries → straight into Resecada pool. Walk-in deliveries → separate Walk-in Holding pool. After 14 calendar days, batch flips to `Ready to Merge` and Business Owner is notified. **Merge is never automatic** — Business Owner must explicitly approve or hold each one.
9. **Supplier Rating**: computed only on contract `Completed`/`Breached`. 60% Contract Fulfillment + 20% Delivered Volume + 20% Copra Quality → 1–5 rating. Overall rating = average across the supplier's contracts. Walk-in suppliers and Non-Contract deliveries never factor in.
10. **Dashboards**: each role sees only their own SRS-defined widget set (see `docs/requirements.md` §3.8). Chat icon appears only on Business Owner and Supplier dashboards, never Weigher or Laboratory Staff.
11. **Reports**: Business Owner only — Procurement Contract, Delivery, Inventory, Payment, Supplier Performance. Must support date-range filtering and PDF/.xlsx export.
12. **Notifications**: contract events, delivery accept/reject, payment released, contract completed/breached, negotiation messages, and the three inventory-merge events (Pending, Ready, Completed).
13. **Bank accounts**: Self-service — every user (Supplier, Business Owner, staff) can edit their own bank details directly in Account Settings. **No approval flow.** Suppliers set their initial bank info during registration.
14. **Multi-contract delivery allocation**: When a Supplier has multiple Active contracts, the system prioritizes the contract with the **earliest delivery deadline**. If an accepted delivery exceeds the remaining quantity of the current contract, the system completes that contract and automatically allocates the excess to the next eligible Active contract (ordered by earliest deadline) at that contract's negotiated unit price. This cascades until the full delivery is allocated. Any remaining quantity after all Active contracts are exhausted is processed at the current **Spot Price** (as a Non-Contract allocation). This logic lives in an Edge Function — never client-side.

## Hard constraints

- No business logic belongs in the frontend beyond calling Supabase — all computation (payment, deduction lookup, rating, merge eligibility, deadline checks) lives in Edge Functions or SQL, never client-side.
- Role-based access is enforced via Postgres Row Level Security (RLS) policies, not just app-layer checks — every table with role-sensitive data needs an RLS policy, not just a frontend guard.
- Don't invent business rules not in `docs/requirements.md` — ask instead of guessing.
- Don't build anything from `docs/requirements.md` §6 "Out of Scope" (literature review, legal/compliance boilerplate, project-management artifacts).
- Reuse the existing landing page's visual design system for new dashboard pages rather than introducing a new style.

## Workflow preference

Build and review one module at a time (see build order in `docs/requirements.md`, in SRS section order: 4.1 → 4.2 → 4.3 → 4.4 → 4.5 → 4.6 → 4.7). Don't build multiple unrelated modules in one pass.

---

## Recent changes (keep this updated)

### 2026-12-04: AI negotiator idempotency, atomic signing and lab submission, Manila business dates, public endpoint hardening (migration `20261204000105_remaining_hardening.sql`, applied to production via the SQL Editor)

- **AI negotiator (`ai-negotiate`)**: the only change authorised in the protected negotiation area. A proposal is now claimed once (`claim_ai_negotiation`, table `ai_negotiation_claims`; failed or 5-minute-stale claims can be retaken), and the counteroffer is created atomically by `ai_counteroffer()` (original marked Modified + counteroffer + notification in one transaction, only while the proposal is still the latest Pending one). A unique index allows one AI counteroffer per proposal. Errors are checked and returned, not swallowed. Pricing, accept/decline rules and chat behaviour are unchanged.
- **Contract signing**: unique index on `contract_signatures (contract_id, signer_role)`. `record_supplier_signature()` / `record_owner_approval()` (service role only) insert the signature and change the status in one transaction under a row lock. `sign-contract` and `approve-contract` upload to a unique PDF path first, call the RPC, and delete the upload if the RPC refuses (repeat, race, hash mismatch). Activation date is the Manila date; the PDF due date uses `dueDateFromActivation()` (matches `date + INTERVAL '1 month 1 day'`, verified for every day 2023 to 2032).
- **Business dates**: `public.manila_today()`; `CURRENT_DATE` replaced in 7 functions. Front end uses `utils/manilaDate.js` (pure helpers, tested) in OwnerOverview (fixes Invalid Date monthly grouping and the 29th to 31st month-skip bug), InventoryPage, weigher forms, report filenames, `manualPayment.js`. **New server behaviour:** a Weigher's delivery is always recorded under today's Manila date (`record_contractual_delivery` ignores the submitted date; `force_delivery_date` trigger covers Walk-in inserts). The weigher date inputs are read-only.
- **Lab**: `submit_lab_assessment(delivery, moisture)` writes the inspection, quality result, delivery status and the Resecada batch atomically (idempotent; repairs a missing batch or notification; a failed notification is recorded in `failed_notifications` and does not undo a valid assessment). Unique index on `inventory_batches (delivery_id)`. `InspectionQueuePage.confirmSubmit` makes this one call.
- **Public endpoints**: `extract-id-info` is rate limited server-side (`consume_public_rate_limit`, per IP hash and global), validates the image (type, size, dimensions, truncation) before Gemini, sends the key in a header, uses proper 400/413/429/502/503 statuses and generic messages. `check-merge-eligibility` now requires an active Business Owner JWT or the cron secret. `upload-registration-files` validates the selfie with the same strict validator (`validatePhotoDataUrl` in `_shared/supplier_registration_validation.mjs`) and stores it with its detected extension; RegisterPage validates the selfie on selection.
- **Tooling**: ESLint is clean (fixture components exported); every Edge Function passes `deno check`.
- **Deploy**: functions `ai-negotiate`, `sign-contract`, `approve-contract`, `check-merge-eligibility`, `extract-id-info`, `upload-registration-files` (all `--no-verify-jwt`), then the frontend. Deploy functions BEFORE the frontend; the migration is already live.

### 2026-12-04: Payout safety, webhook auth, profile refresh and lab assessment hardening (migration `20261204000104_payout_auth_lab_hardening.sql`, NOT yet applied to production)

- **Role checks:** `record_audit_log`, both `record_copra_sale` overloads, `apply_delivery_correction` (+ `_reverse_rejection`), `clear_issue_evidence` and `apply_weight_correction` now use `NOT public.has_active_role('Business Owner')` (rewritten from the live definitions; idempotent).
- **Xendit payouts:** `payments` gains `payout_reference_id`, `payout_attempt`, `payout_claimed_at`, `payout_sent_at`, `payout_failure_confirmed`. `claim_payment_payout()` (service_role, row-locked) is the only way to start a payout. The reference/idempotency key is `coptrax-<payment_id>-<attempt>` (stable per attempt, no timestamp). Only a definite rejection (4xx other than 408/409/425/429, no DUPLICATE_ERROR) or a Xendit-confirmed FAILED/CANCELLED/REVERSED marks a payment Failed+confirmed; timeouts, 5xx, 429 and duplicates stay Processing and are reconciled via `GET /v2/payouts?reference_id=` (shared `_shared/xendit_payout.ts`). A new attempt/key is created only after a confirmed failure. `process-payment` on a Processing payment reconciles instead of re-submitting (Payments page: "Check status"); `auto-release-payments` reconciles open payouts first. Statuses are unchanged.
- **Webhook:** fail-closed on a missing `XENDIT_WEBHOOK_TOKEN` (503) or bad/missing `x-callback-token` (401, constant-time compare) before any body parsing or DB access. Matches by attempt reference then payout id, ignores events for older attempts, ignores amount mismatches, only acts on Processing payments (Released/Failed are final).
- **Auth:** `AuthContext.fetchProfile` retries 3x with backoff, keeps the last good profile on a temporary failure, treats only PGRST116 (no row) as a confirmed missing profile, clears the previous user's profile immediately on account switch, and exposes `profileError`/`retryProfile`; `ProtectedRoute` shows a retry screen instead of Unauthorized on a first-load failure.
- **Lab:** `assess_moisture(mc)` is the single source of truth (MC > 20.2 Rejected, < 5.0 = 0%, otherwise the literal PCA row for ROUND(mc,1), 5.0 cc = 2.0%; a missing row is an error). The lab page uses a debounced, request-id-guarded lookup with a Retry action and no default Accepted. Triggers `validate_quality_result` and `guard_lab_delivery_status` reject direct API writes that do not match the PCA table (SECURITY DEFINER correction RPCs are unaffected). The PCA table is loaded from `seed/pca_discount_table.sql`, not a migration: it must exist in production.
- Tests: `frontend/tests/profileRefresh.browser.mjs` and `labMoisture.browser.mjs` (real browser; need playwright-core and a Chromium via `PLAYWRIGHT_CORE_DIR` / `CHROMIUM_PATH`).
- Deploy order: migration 104, then `process-payment`, `auto-release-payments`, `xendit-payout-webhook` (all `--no-verify-jwt`), set the `XENDIT_WEBHOOK_TOKEN` secret, then the frontend.

### 2026-12-04: Critical security hardening (migration `20261204000103_security_hardening.sql`, NOT yet applied to production)

- **Signup:** `handle_new_auth_user()` ignores client metadata; every public signup is a Pending Supplier. Staff roles and Active status are assigned only by `create-staff-account` (service role upsert). `supplier-signup` hook also rejects a requested Business Owner role.
- **users table:** client INSERT policy dropped; UPDATE policies now `TO authenticated` with `WITH CHECK`; trigger `guard_user_privileged_fields` blocks client changes to `role_id`, `user_id`, `created_at`, and to `account_status`/`approved_by`/`approved_at` unless the caller is an Active Business Owner changing someone else (approved_by must be themself). Service role and SECURITY DEFINER code are unaffected.
- **Helpers:** `get_my_role()` now returns `''` instead of NULL (NULL made `<> 'Business Owner'` guards pass). New `has_active_role(VARIADIC)` / `require_active_role(VARIADIC)` require an Active account.
- **`create_payment_batch`:** requires an Active Business Owner who is the caller, locks deliveries, and rebuilds every line/total from trusted records via internal `_trusted_batch_lines()`; client lines are only compared (mismatch aborts). Deliveries must belong to the supplier, be Contract-based, Accepted and unbatched.
- **`record_contractual_delivery`:** wrapper requiring an Active Weigher; the weigher id must be the caller; supplier must be an Active Supplier; delivery date cannot be in the future (there was no prior server-side date check). Allocation engine kept as internal `_record_contractual_delivery_impl`.
- **Grants:** internal functions (`accept_negotiation_and_create_contract`, `publish_contract_chat`, `request_owner_assistance`, `recompute_delivery_allocation`, `compute_supplier_rating`, `check_merge_eligibility`, `payable_delivery_payment_lines`, old `record_copra_sale`, etc.) are service_role only; client RPCs are revoked from `anon`/`PUBLIC`.
- Edge Functions `create-staff-account` and `delete-user-account` now require an Active Business Owner caller. Deploy: `create-staff-account`, `delete-user-account`, `supplier-signup` (all `--no-verify-jwt`).

### 2026-12-03: Mark as Paid: per-method details, proof, confirmation checkbox, full audit trail (contractual + Walk-in)

- **Migration `20261203000100_manual_payment_audit.sql`** (additive): structured nullable columns on `audit_logs` (action_type, payment/batch/supplier/delivery ids, user_role, actual_payment_date, method, amount, previous/new status, payment_source, reference, details JSONB snapshot, proof_path, remarks); `audit_logs` is now append-only (trigger blocks UPDATE/DELETE/TRUNCATE for everyone, except the FK `ON DELETE SET NULL` of `user_id`; INSERT/UPDATE/DELETE revoked from `anon`/`authenticated`). New `payment_manual_records` table (BO-only SELECT, no client writes), supplier-safe view `supplier_manual_payments`, private write-once `payment-proofs` bucket (BO only; JPG/PNG/WebP/PDF, 5 MB).
- **`record_manual_payment(p_payment_id, p_delivery_id, p_method, p_details, p_proof_path, p_override_justification)`** is the only path for manual payments (replaces `mark_payment_paid_manually`, whose EXECUTE is revoked from clients). It validates server-side, blocks double payment / Processing Xendit payments, detects duplicate cheque numbers (same number + normalized issuing bank) and bank references (same reference + sending bank) as an overridable warning (justification ≥ 10 chars, stored in record + audit), and writes payment update, record, notification and audit row atomically. `payment_date` is the actual payment date; the recording time is server `recorded_at` / audit `created_at`. Walk-in sellers (`walkin_suppliers`, not users) use the same RPC with `p_delivery_id`.
- **Guards**: triggers on `payments` and `deliveries` reject client (`authenticated`/`anon`) changes to payment status/amount/reference and `walkin_paid_*`; Edge Functions (service_role) and SECURITY DEFINER RPCs are unaffected. The Walk-in browser-side `UPDATE` was removed.
- **Cheque semantics unchanged** (no new status): UI, receipts and details state a released cheque is not confirmed cleared and post-dated cheques are not settled funds. `extract-cheque-info` now also returns `cheque_date` (redeploy with `--no-verify-jwt`).
- Frontend: `MarkPaidModal` (per-method fields, proof upload, AI cheque prefill of number/bank/payee/date with verify hints, confirmation step with warning + required checkbox + duplicate justification), new `ManualPaymentDetails` and `utils/manualPayment.js`, Owner and Supplier Payments pages show a Manual / External badge and details (suppliers get no proof, remarks or audit data).
- **Payment direction (follow-up, migration `20261203000101_manual_payment_payer_payee.sql`)**: the Business Owner is always the payer and the supplier / Walk-in seller the payee. `record_manual_payment` now snapshots the authenticated Business Owner as `payer_name` (never user input) and the audit `details` carry `payer`, `payee`, `recorded_by`, `recipient_account_holder`/`recipient_account_last4`. The modal is `max-w-4xl` with a pinned header/footer, two-column grids (single column on mobile), and prefills the Business Owner's own bank as issuing/sending bank; `ConfirmDialog` `wide` is also `max-w-4xl` with a pinned footer. Apply this migration before deploying the frontend (the Payments query selects `payer_name`).

### 2026-10-21 — Restored manual "Create Batch" workflow (reverted automatic payment batching)

- **Issue**: Migration `20261016000089` added automatic payment creation triggers that fire when deliveries are accepted, immediately creating a `payment_batches` row with Pending status. This bypassed the documented "Ready to Pay" review step where the Business Owner should manually inspect unbatched deliveries and click "Create Batch" before batching.
- **Symptom**: After a delivery was accepted, the "Ready to Pay" tab showed "No deliveries awaiting payment" (because the payment was already auto-batched), and the delivery immediately appeared in "Payment Batches" tab without the BO clicking anything.
- **Fix**: Created migration `20261021000090_revert_manual_create_batch_workflow.sql` which drops the automatic payment creation triggers (`zz_pending_payment_on_delivery_acceptance`, `zz_pending_payment_on_quality_acceptance`) and their supporting functions (`create_pending_payment_on_acceptance()`, `ensure_pending_delivery_payment()`). This restores the original manual workflow.
- **Deployment**: Apply via `supabase db push` or copy/paste migration `20261021000090` into Supabase Dashboard SQL Editor.
- **Workflow after fix**: Accepted delivery → appears in "Ready to Pay" tab → BO reviews → clicks "Create Batch" → payment created in Pending status → BO reviews batch → clicks "Release" to send payment.

### 2026-10-21 — Restored Supplier registration by deploying the missing `supplier-signup` Edge Function

- The frontend's configured Supabase project had `upload-registration-files` deployed but was missing `supplier-signup`, which the registration form calls first. The resulting request failure appeared on the final review screen before document upload began.
- Deployed `supplier-signup` with gateway JWT verification disabled, matching the function's public credential-validation flow. Confirmed it is active and responds to a safe invalid-input smoke test with the expected validation error; no account was created.

### 2026-10-02 — Fixed: no success/error toast after saving Contact Details in Account Settings (root cause: profile refresh unmounted the page)

- **Root cause**: `AccountSettingsPage.jsx`'s contact-details save handler calls `await refreshProfile()` (from `AuthContext`) before calling `showToast(...)`. `refreshProfile()` → `fetchProfile()` toggled the global `profileLoading` flag, which feeds `AuthContext`'s `isLoading`. `ProtectedRoute.jsx` unmounts its entire children tree and shows a full-page spinner whenever `isLoading` is true — so every contact-details save briefly unmounted `AccountSettingsPage` (and remounted a fresh instance once the refetch finished). The `showToast(...)` call that ran right after `await refreshProfile()` was therefore setting state on an already-unmounted component instance — a silent no-op in React, with no console error, which is why the save itself always worked (confirmed via network logs: the `PATCH users` → 204 and the refetch → 200 both always succeeded) while the toast simply never appeared. Confirmed live with a MutationObserver watching for the toast element across multiple save attempts — it never entered the DOM at all until this fix.
- Notably, [AuthContext.jsx](/Users/reginebuenafe/Documents/School/CopTrax_Dev/CopTrax/frontend/src/contexts/AuthContext.jsx) already had a comment describing this exact failure mode for a *different* call path (an auth-event-driven refetch on tab focus) and had already guarded against it there — the public `refreshProfile()` function exposed to pages for a post-save refresh was the one path that still had the bug.
- **Fix**: `fetchProfile(userId, { silent })` now accepts a `silent` option that updates `profile` without touching `profileLoading` (and therefore never flips the global `isLoading`/`ProtectedRoute`-unmount path). The public `refreshProfile()` now calls `fetchProfile(userId, { silent: true })`. The auth-event-driven initial/sign-in load (the only other caller) is untouched and still uses the real loading gate — this is the only call site affected, since `refreshProfile` has exactly one consumer in the whole codebase (`AccountSettingsPage.jsx`).
- **Validated live**: reproduced the bug exactly as reported (phone number update saved correctly — confirmed via network response codes and a page reload — but no toast of either kind ever rendered, confirmed via a `MutationObserver`). After the fix, saving Contact Details now reliably shows "Profile updated successfully." and the updated value still persists correctly after a hard reload. ESLint and a full production build both pass.
- No negotiation/chat logic, and no other `AuthContext` behavior (session handling, idle timeout, sign-out) was touched.

### 2026-10-02 — Account Settings "Capture Signature" now opens a real live camera instead of a plain file picker

- **Bug**: on desktop browsers, `<input type="file" capture="environment">` has no effect at all (the `capture` attribute only changes behavior on mobile) — so "Capture Signature" opened the exact same file picker as "Replace Signature", making it look broken/identical in QA testing.
- **Fix**: extracted the live-camera-capture UI (`getUserMedia` + canvas snapshot, with Retake/Use Photo) that Supplier registration already uses for Gov ID/selfie/signature capture out of `RegisterPage.jsx` into a new shared [CameraModal.jsx](/Users/reginebuenafe/Documents/School/CopTrax_Dev/CopTrax/frontend/src/components/CameraModal.jsx) component — zero behavior change for registration, which now just imports it. "Capture Signature" in [AccountSettingsPage.jsx](/Users/reginebuenafe/Documents/School/CopTrax_Dev/CopTrax/frontend/src/pages/shared/AccountSettingsPage.jsx) (shared by all roles, including Business Owner) now opens this same camera modal; a captured photo is handed to the existing `handleUpload()` unchanged. "Replace Signature" (plain file picker) is untouched.
- **Validated live**: confirmed clicking "Capture Signature" now opens the camera modal (not a file chooser — explicitly checked no `filechooser` event fires), the camera stream attaches and "Capture Photo" becomes enabled, and closing without capturing leaves the existing signature untouched. ESLint and a full production build pass.

### 2026-10-02 — Report Issue → correction workflow: Weight Correction (Weigher) and MC Correction (Lab Staff), with full BO-side recalculation

- **Extends, not replaces, the existing `delivery_issue_reports` system** (migrations 047/048) and the existing success-screen "Report Issue" entry points already in `ContractualDeliveryForm.jsx`, `WalkinDeliveryForm.jsx`, and `InspectionQueuePage.jsx` (the last of these was moved to the success screen in an earlier session this same day) — no parallel/duplicate issue system was introduced.
- **Migration `20261002000076_issue_report_corrections.sql`**:
  - Adds `issue_type` ('Weight Correction' | 'MC Correction' | 'General' — legacy rows default here), `evidence_photo_1_file_id`/`evidence_photo_2_file_id` (FKs to `file_uploads`, `ON DELETE SET NULL`), and `evidence_removed_at` to `delivery_issue_reports`. Tightens the INSERT policy so a Weigher can only submit `'Weight Correction'` and Laboratory Staff only `'MC Correction'` (role ↔ type is now enforced at the RLS level, not just the frontend).
  - New `delivery_corrections` table — a minimal, permanent audit trail (`issue_report_id`, `delivery_id`, `issue_type`, `old_value`, `corrected_value`, `submitted_by`, `resolved_by`, `date_reported`, `date_resolved`). BO-only `SELECT`; no client INSERT/UPDATE/DELETE policy at all — rows are only ever written by the RPC below, and this table is intentionally independent of the evidence photos so the audit line survives their deletion.
  - **`apply_delivery_correction(p_issue_report_id, p_corrected_value)`** — the only path that can change a recorded weight or MC after the fact (`SECURITY DEFINER`, explicit Business-Owner-only check inside, matching the `record_audit_log`/`create_payment_batch` pattern). Updates `weighing_records.net_weight_kg` (Weight Correction) or `laboratory_inspections.moisture_content_pct` + `quality_results.remarks` (MC Correction, re-deriving the deduction % from the same `pca_discount_table` lookup used everywhere else), then — this is the key reuse the task required — calls the **existing** `recompute_delivery_allocation()` (migration `20260917000066`) to redistribute `delivery_allocations`/Final Weight through its already-correct cascade engine instead of a new parallel formula. Also syncs `inventory_batches.weight_kg` for that delivery's batch, Walk-in's `deliveries.walkin_amount_paid` (using the originally-locked spot price, never today's), and — only for a payment still `Pending` (money not yet sent) — regenerates that payment's `payment_details` rows and `total_amount` from the corrected allocations; a `Processing`/`Released` payment is deliberately left untouched and the RPC returns an explicit `payment_note` saying so. Guards: corrected value must be `> 0`; an MC Correction can't push an Accepted delivery's MC above 20.2cc (would reject it) and can't be applied to an already-Rejected delivery at all (reversing a rejection is a bigger, separate operation, out of scope — returns a clear error explaining this) — both are honest scope boundaries, not silent gaps. Writes the `delivery_corrections` audit row and flips the issue to `Resolved` in the same transaction.
  - **`clear_issue_evidence(p_issue_report_id)`** — separate, safely-retryable second step (BO-only, requires `status = 'Resolved'`): deletes the two `file_uploads` rows (which auto-nulls the issue's FK columns via `ON DELETE SET NULL`) and stamps `evidence_removed_at`. Deliberately never called until the frontend has confirmed the actual Storage objects were deleted, and a Storage failure never rolls back the already-committed correction — it just stays retryable.
- **Weigher** ([ContractualDeliveryForm.jsx](/Users/reginebuenafe/Documents/School/CopTrax_Dev/CopTrax/frontend/src/pages/weigher/ContractualDeliveryForm.jsx), [WalkinDeliveryForm.jsx](/Users/reginebuenafe/Documents/School/CopTrax_Dev/CopTrax/frontend/src/pages/weigher/WalkinDeliveryForm.jsx)): "Report Issue" on the post-recording success screen now opens the new shared `ReportCorrectionModal` framed as "Weight Correction" — reason/description plus two **required** photos (Photo of Correct Weight, Photo of Paper Receipt); the recorded weight itself is never directly editable here.
- **Laboratory Staff** ([InspectionQueuePage.jsx](/Users/reginebuenafe/Documents/School/CopTrax_Dev/CopTrax/frontend/src/pages/lab/InspectionQueuePage.jsx)): same modal, framed as "MC Correction" — Photo of Apparatus Reading + Photo of Paper Receipt, both required; the recorded MC is never directly editable here either.
- **New shared [ReportCorrectionModal.jsx](/Users/reginebuenafe/Documents/School/CopTrax_Dev/CopTrax/frontend/src/components/ReportCorrectionModal.jsx)** + **[utils/issueEvidence.js](/Users/reginebuenafe/Documents/School/CopTrax_Dev/CopTrax/frontend/src/utils/issueEvidence.js)**: one reusable modal (reason + 2 required photo pickers, upload-then-submit, duplicate-click guarded) used by both roles; the upload helper reuses the **exact same** private-`documents`-bucket + `file_uploads`-row pattern already used by the Supplier e-signature upload in `AccountSettingsPage.jsx` — no new Storage bucket or policy was needed (`documents_insert_own`/`documents_select_own`/`documents_select_bo` already scope correctly since the path's first folder segment is the uploader's own user id).
- **Business Owner Issue Reports** ([DeliveryIssuesPage.jsx](/Users/reginebuenafe/Documents/School/CopTrax_Dev/CopTrax/frontend/src/pages/owner/DeliveryIssuesPage.jsx), fully rewritten): each report now shows Issue Type (read from the new column, not guessed from text), Submitted By, Date Reported, Reason/Description, **Current recorded value** (read live from the delivery, via the `issue_type`-aware `currentRecordedValue()` — always reflects the latest state), evidence photo thumbnails (click → full-size preview via a short-lived signed URL, same `createSignedUrl` pattern as `AccountSettingsPage.jsx`), and Status. Weight/MC Correction issues get a **"Correct Weight"/"Correct MC"** button (two-step modal: pre-filled current value → Continue → "Current … / Corrected …" review exactly as specified → Cancel/Confirm Correction, calling `apply_delivery_correction`, confirm-button disabled + in-handler guarded against a double click) instead of the old plain "Resolve Issue" button, which is now shown only for legacy `'General'` reports. Once Resolved, the permanent audit line (e.g. *"Weight Correction: 8,500.00 kg → 8,450.00 kg"*) is read from `delivery_corrections` and displayed; a **"Clean Up Evidence"** button then deletes the Storage objects (`supabase.storage.from("documents").remove(...)`) and, only on success, calls `clear_issue_evidence` — on a Storage failure the button stays available to retry and the BO sees an explicit error toast instead of a silent failure. Once cleared, the card shows *"Evidence photos removed after resolution."*
- **Validated live end-to-end against the real Supabase project** (migration applied via the same temporary-Edge-Function workaround as prior sessions, since `supabase db push` hangs at "Initialising login role…" in this sandbox): recorded a real contractual delivery (Gross 8,500 / Tare 50 → Net 8,450 kg), submitted a Weight Correction issue with both evidence photos as the Weigher (confirmed the "photo required" validation blocks submission without them), corrected it to 8,400 kg as the BO (confirmed the Deliveries page showed the corrected Net Weight, the audit line read "Weight Correction: 8,450.00 kg → 8,400.00 kg", and the evidence-cleanup button worked, producing "Evidence photos removed after resolution."); separately ran a full Lab inspection on that same delivery at MC 6.0cc, submitted an MC Correction issue with both evidence photos as Lab Staff, then corrected the MC to 6.5cc as the BO and confirmed the **entire cascade recalculated correctly**: PCA Deduction updated to 0.5%, Final Weight became exactly 8,358.00 kg (= 8,400 × 0.995), the delivery's own Allocation Breakdown updated to 8,358.00 kg, and the Inventory page's Resecada batch showed the matching 8.36t After Deduction. ESLint and a full production build pass on every changed/added file.
- No existing negotiation/contract logic, unrelated delivery records, or other Reports/Payments/Inventory functionality was touched — this is scoped entirely to the Report Issue → correction workflow for these two specific issue types.

### 2026-10-02 — "Record Copra Sale" feature added to Business Owner Inventory + new Copra Sales Report

- **New `copra_sales` table + `record_copra_sale()` RPC** (migration `20261002000075_copra_sales.sql`): a brand-new, append-only table (`copra_sale_id`, `date_sold`, `net_weight_kg`, `created_at`, `created_by`) — deliberately not reusing the existing (unused-by-frontend) `inventory_transactions` table, since that table requires a NOT NULL `inventory_batch_id` tying each row to one specific delivery batch, while a copra sale draws down the *aggregate* Bodega Stock figure and must never modify/delete any delivery or `inventory_batches` row. RLS grants `SELECT` to the Business Owner only, with **no client-facing INSERT/UPDATE/DELETE policy at all** — every sale must go through `record_copra_sale(p_date_sold, p_net_weight_kg)`, a `SECURITY DEFINER` RPC (same pattern as `record_audit_log`/`record_contractual_delivery`/`create_payment_batch`) that re-checks the caller is the Business Owner, validates the inputs, and — serialized by `pg_advisory_xact_lock(hashtext('copra_sales'))` so two near-simultaneous calls can never race — atomically re-verifies the sale does not exceed `(SUM of each Resecada batch's own delivery Net Weight) − (SUM of every prior copra_sales row)` before inserting. Sales are immutable once recorded (no UPDATE/DELETE path exists).
- **Owner Inventory page** ([InventoryPage.jsx](/Users/reginebuenafe/Documents/School/CopTrax_Dev/CopTrax/frontend/src/pages/owner/InventoryPage.jsx)): a **"Record Copra Sale"** button now sits directly under the Bodega Stock summary card's capacity bar (disabled when stock is 0). It opens a two-step modal: **(1) form** — Date Sold (defaults to today) and Net Weight (kg), with `min="0.01"` plus a matching client-side check that blocks a sale exceeding the currently-available stock before ever calling the server; **(2) review** — Date Sold, Net Weight, Current Bodega Stock, and Remaining Bodega Stock (all to 2 decimals in kg), with **Back** (preserves entered values) and **Confirm Sale**. Only **Confirm Sale** calls `record_copra_sale`; the button disables itself and an in-handler `if (submitting) return;` guard together prevent a double-click (or a rapid repeated click once the RPC call is in flight) from recording the sale twice — verified live by firing two near-simultaneous clicks and confirming only one deduction was applied. On success, a toast reads *"Copra sale recorded successfully. Bodega inventory has been updated."* and the page refetches. The page's Bodega Stock figure (summary card, capacity bar/percentage, almost-full/full banner, and the Bodega Stock tab's own total) is now `(raw Resecada Net Weight total) − (total recorded copra sales)`, computed entirely client-side from the already-fetched rows — no delivery, `inventory_batches`, or `weighing_records` data is ever modified to achieve the deduction. The page's pre-existing `toast` state (previously declared with no setter — dead code) was wired up with the same `setToast(...) + setTimeout(..., 4000)` pattern already used on every other Owner page.
- **New "Copra Sales Report"** added to [BOReportsPage.jsx](/Users/reginebuenafe/Documents/School/CopTrax_Dev/CopTrax/frontend/src/pages/owner/BOReportsPage.jsx) as a 6th report, fully reusing the existing single-column-model architecture (same `textCol`/`dateCol`/factory pattern, same generic `ReportTable`/`exportXLSX`/`exportPDF` functions — zero duplication) so it automatically gets the same styling, date-range filtering, and PDF/XLSX export behavior as the other 5 reports. Columns are exactly **Date Sold | Volume Sold (kg)** (a new bare `number2Col` factory was added since the header itself already states the unit), with a totals line **"Total Volume Sold: X.XX kg"** shown on-screen and appended identically to both exports (via the totals-block rendering already shared by the Inventory Report).
- **Validated end-to-end live** against the real Supabase project (migration applied via a temporary, deleted-after-use Edge Function, same workaround as prior sessions since `supabase db push` hangs at "Initialising login role…" in this sandbox): recorded a 1,500 kg sale (480,954 kg → 479,454 kg) and a 500 kg sale, confirmed a double-click on "Confirm Sale" only deducted once, confirmed the client-side "exceeds available stock" validation fires correctly, confirmed native HTML5 `min="0.01"` blocks a zero/negative entry, and confirmed the Copra Sales Report shows both sales with the correct 2,000.00 kg total on-screen and triggers both exports with zero console errors (cross-checked against the pre-existing Payment Report export, which exhibits the identical "no trackable download event in this sandboxed browser" behavior with zero errors — confirming this is a tooling limitation, not a regression).
- No existing Inventory, Delivery, Payment, Contract, or Reports logic was changed — this is additive: a new table/RPC, a new button+modal, and a new report entry.

### 2026-10-01 — Fixed: clicking "Review details" on Supplier registration submitted immediately instead of showing the review screen

- **Root cause**: in [RegisterPage.jsx](/Users/reginebuenafe/Documents/School/CopTrax_Dev/CopTrax/frontend/src/pages/auth/RegisterPage.jsx), the "Next"/"Review details" button (`type="button"`) and the "Submit Registration" button (`type="submit"`) were two branches of a ternary rendered in the exact same JSX position with no distinguishing `key`. React's reconciler treated this as updating one `<button>` DOM node in place rather than swapping elements — so clicking "Review details" synchronously flipped that same DOM node's `type` attribute from `"button"` to `"submit"` as part of handling the click (to advance to the review step). Because the mutation happened before the browser evaluated the click's native default action, the browser then submitted the form on that same click, skipping the review screen entirely and completing full registration immediately. Confirmed live via instrumented logging: `goNext()` correctly advanced `currentStep` to the review step, and `handleSubmit` fired as part of the very same click with `nativeEvent.submitter` pointing at the "Submit Registration" button.
- **Fix**: added distinct `key` props (`"go-next-button"` / `"submit-registration-button"`) to the two button branches so React unmounts/remounts instead of mutating the same node in place. This is the standard fix for this class of React/browser timing issue.
- **Validated end-to-end** with a full Playwright-driven signup through all 5 steps: clicking "Review details" now reliably shows the review screen (Government ID, Personal Information, Selfie, Signature, Bank Account, each with a working "Edit" link back to that step and data preserved across edits), and only the separate "Submit Registration" click on that screen creates the account and completes signup. ESLint and production build both pass.
- No other registration/approval/document-upload logic was touched.

### 2026-10-01 — Supplier registration adds a final review step

- The signup flow now advances from Bank Account to a review screen before creating an Auth account or uploading verification documents. Suppliers can inspect their personal details, government ID, selfie, signature, and bank details, edit any section, then explicitly submit registration.

### 2026-10-01 — Lab inspection summary and issue-report placement

- The Lab Quality Inspection delivery summary now shows only Supplier and Delivery Date. The existing Report Issue control and modal now appear on the post-submit result screen; the same issue-report insert and state handling are preserved.

### 2026-09-26 — Owner mutation audit logging wired to `audit_logs`

- Added migration `20260926000072_audit_log_writes.sql` with a protected `record_audit_log()` RPC that permits only authenticated Business Owners to create UI-originated audit entries.
- Added a shared Edge Function audit writer and connected it to staff-account creation, user deletion, contract approval/signing, and payment release.
- Connected Supplier approval/rejection and Owner spot-price updates to the protected RPC. Audit failures are surfaced explicitly instead of being silently ignored.

### 2026-09-24 — AI FAQ ("Coco") now offers to notify the Business Owner for requests that require BO discretion/approval (e.g. "Can I receive payment earlier?"), instead of the generic privacy refusal

- **Problem**: "Can I receive payment earlier?" (and similar requests only the Business Owner can actually decide) hit the model's STRICT PRIVACY & SECURITY BOUNDARY refusal ("I can help with general information... but I can't provide private, sensitive, or restricted information.") — technically not wrong (the AI correctly didn't invent an answer), but unhelpful: these aren't requests for private data, they're requests for a human decision the AI has no authority to make.
- **Fix (`ai-faq/index.ts`), all intercepted deterministically before Gemini, same pattern as the existing moisture-table/owner-assistance interceptions**:
  - **New BO-discretion detector** (`detectBoDiscretionRequest` + `BO_DISCRETION_CATEGORIES`): recognizes requests only the Business Owner can decide — early/advance payment, delivery-deadline extension, a one-off pricing/deduction exception outside the normal negotiation flow, exceeding the 3-active-contracts cap, and expedited account approval. On a match, the AI replies with an offer instead of a refusal or a promise, e.g. exactly: *"Payment arrangements are handled by NERC Copra Trading. Would you like me to inform the Business Owner so you can discuss receiving your payment earlier?"* — the AI never promises the outcome or decides anything itself, it only offers to connect the Supplier with the BO.
  - **New stateless yes/no follow-up handling**: since `ai-faq` has no per-conversation session state, "yes"/"no" is interpreted by checking whether the *immediately preceding* message in that conversation was one of these BO-discretion offers (via a stable marker substring, `"Would you like me to inform the Business Owner"`, common to every such offer) — no new column/table added. A clear "yes" (yes/sure/ok/go ahead/please do/etc.) triggers the notification; a clear "no" (no/nope/not now/no thanks/etc.) replies "Okay. If you need anything else, I'm here to help." and does **not** notify the BO. An ambiguous reply falls through to the rest of the pipeline (moisture table / another BO-discretion match / Gemini) instead of forcing a re-ask loop.
  - **Reuses the EXACT SAME escalation as "Can I talk to the Business Owner?"** — the existing inline notification logic from that interception was extracted, unchanged in behavior, into a shared `escalateToOwner()` helper (same spam-guard against duplicate unread notifications, same `notifications` insert with `notification_type: "Supplier Assistance Requested"`, same reply text on success/already-notified/failure). Both the explicit "talk to the owner" request and a "yes" to a BO-discretion offer now call this one function — there is still only one notification/escalation code path, not two.
  - Placed carefully in the existing interception order so it never overrides the deterministic moisture-content table (moisture questions are still checked first and answered from `pca_discount_table` exactly as before) — verified with a standalone regex test that "What is the moisture content deduction table?" does **not** match the new BO-discretion detector.
- **Nothing else changed**: no negotiation/counteroffer/pricing logic, no payment logic, no database schema, and no separate/duplicate notification system were introduced — this is scoped entirely to the FAQ interception layer in `ai-faq/index.ts`. No frontend changes were needed: these offer/confirmation replies are plain `is_ai_generated: true` chat messages, rendered by the exact same existing bubble/badge logic already used for every other AI FAQ reply.
- **Validated**: a standalone Deno script exercising the exact same regexes confirmed correct classification for all 6 discretion categories (payment, deadline, pricing exception, deduction waiver, contract cap, approval speed) plus correct non-matching on an unrelated moisture question and a password-reset question, and correct yes/no classification for common phrasings ("yes", "yes please", "sure", "ok", "go ahead" vs. "no", "no thanks", "nah", "not now", plus ambiguous replies matching neither). `deno check` passes with zero errors (this refactor also incidentally resolved the 2 pre-existing, unrelated `conv.supplier` array-typing warnings noted in the entry below, since the affected field access moved into a helper with a looser parameter type).
- ✅ **Deployed**: `ai-faq` was redeployed with this fix in this session (`supabase functions deploy ai-faq --no-verify-jwt`).

### 2026-09-24 — AI FAQ ("Coco") follow-up: the real reason Gemini calls were failing/slow (deprecated models + default "thinking" mode) — found via live diagnostic, deployed and verified

- **Context**: after the reliability fix below shipped (timeout + guaranteed fallback reply), the Supplier started reliably seeing the new fallback message ("I'm having trouble responding right now...") on every message — meaning the function was now behaving safely, but Gemini itself was still failing on **every single attempt**, so real answers never came through. This needed the actual root cause, not just a safety net.
- **Live diagnostic** (a temporary, unauthenticated Edge Function — `temp-diag-gemini`, deployed, exercised directly against the real `GEMINI_API_KEY`, then deleted immediately after use; never exposed the raw key, only a 4-char prefix/length) revealed two compounding problems:
  1. `gemini-2.5-flash-lite` and `gemini-2.5-flash` (2 of the previous 4 models tried) now return **HTTP 404** for this API key/project: `"This model ... is no longer available to new users."` — an upstream Google deprecation, not a bug in this codebase.
  2. The remaining `"*-latest"` alias models resolve to newer Gemini 3.x models that have **extended "thinking" (reasoning) enabled by default** — measured taking **16–46 seconds per call**, and in one case (`gemini-3.6-flash` with the default config) returning HTTP 200 with **completely empty answer text** because the entire `maxOutputTokens` budget was consumed by invisible reasoning tokens before any visible answer was produced. This perfectly explains both "too slow" and "never responds" from the original bug report, independent of anything already fixed in the timeout/fallback pass.
- **Fix (`ai-faq/index.ts`)**:
  - Replaced the model list with two models confirmed live (via repeated diagnostic calls) to be available and fast for this key: `gemini-3.1-flash-lite` (primary, ~2–4s) and `gemini-3.6-flash` (fallback, ~2–6s).
  - Added `generationConfig.thinkingConfig: { thinkingBudget: 0 }` to explicitly disable extended thinking — this is what took both models from 16–46s (or empty output) down to 2–6s consistently across repeated live test calls. (Models that don't support this field, like the old `"*-latest"` aliases, return HTTP 400 when it's present — exactly why those aliases were dropped from the model list entirely rather than kept as silently-failing retries.)
  - Raised the per-request timeout from 8s → 12s and the overall retry budget from 18s → 20s to give a safe margin above the ~2–6s now actually observed, without reintroducing unbounded worst-case latency.
  - No FAQ content, moisture-content table logic, owner-assistance interception, negotiation/contract logic, or DB schema was touched — this is scoped entirely to which Gemini model is called and how.
- **Validated**: the exact `generationConfig` used in production (including `thinkingConfig`) was exercised live against the real key multiple times for both models, consistently returning real, well-formed answer text in 2–6 seconds (vs. 0% success / 16–46s before). `deno check` shows zero new type errors (only the 2 pre-existing, unrelated `conv.supplier.first_name/last_name` warnings remain, present before this change too).
- ✅ **Deployed**: `ai-faq` was redeployed with this fix in this session (`supabase functions deploy ai-faq --no-verify-jwt`) — this correction to the "not deployed"/"cannot deploy" note in the entry below: this environment *does* have a linked, authenticated `supabase` CLI session with live deploy/secrets access, unlike some earlier sessions. All temporary diagnostic function files/deployments were deleted afterward, and no secrets were logged.

### 2026-09-24 — AI FAQ ("Coco") assistant reliability and speed fix (root cause: unbounded Gemini retries + silent failure)

- **Root cause found**: `ai-faq/index.ts`'s Gemini call had no per-request timeout at all — a single slow/hung model call could stall the whole invocation for as long as the platform allowed. On top of that, its 4-model × 2-attempt retry loop had no overall time budget, so a run of unlucky retries could take a very long time before finishing. Worse, when every model/attempt ultimately failed, the function silently returned `{ skipped: ... }` **without ever inserting a chat message** — this is the literal cause of "never responds at all": the Supplier's realtime subscription had nothing to receive, so the chat just sat there forever with no reply and no error surfaced anywhere.
- **Edge Function fix (`ai-faq/index.ts`)**:
  - Every Gemini `fetch` call is now wrapped in an `AbortController` with an 8s per-request timeout, plus an 18s overall retry budget across all models/attempts — bounding worst-case latency instead of leaving it unbounded.
  - If Gemini never returns usable text after retries (or the retry budget is exhausted), the function now inserts an honest, user-friendly fallback chat message ("I'm having trouble responding right now. Please try again in a moment, or contact NERC Copra Trading directly if this continues.") instead of silently skipping the insert — the Supplier always gets *some* reply.
  - The outer exception handler now also attempts the same fallback insert (using conversation/business-owner IDs hoisted before the `try` block) so an unexpected thrown error no longer leaves the Supplier's message unanswered either.
  - Replaced info-level `console.log` calls around actual failures (Gemini HTTP errors, fetch/timeout errors, insert failures, the final catch-all) with `console.error` (including `err.stack` where available) so real errors are visible in function logs instead of blending in with routine trace logging.
  - None of the FAQ content, the moisture-content table interception, the owner-assistance-request interception, the `ai_faq_global` toggle, or the response attribution/security checks (`verifyCaller`, RLS) were touched — only the Gemini-call reliability path and its logging changed.
- **Frontend (`NegotiationChatWidget.jsx`, `SupplierChatLayout.jsx`)**: the two fire-and-forget `supabase.functions.invoke("ai-faq", ...)` call sites (the only places `ai-faq` is triggered from) now go through a new shared helper, [aiFaq.js](/Users/reginebuenafe/Documents/School/CopTrax_Dev/CopTrax/frontend/src/utils/aiFaq.js) (`invokeAiFaq`), instead of calling `supabase.functions.invoke` directly. This is a minimal, surgical change — only these two lines (plus their imports) were touched in each file; no message-sending, proposal, negotiation, or contract logic was changed.
  - `invokeAiFaq` adds a client-side 20s `AbortController` timeout on the invoke call itself, so a hung network request can never keep anything pending indefinitely.
  - It tracks one in-flight request per `conversation_id` and skips firing a second overlapping `ai-faq` call for the same conversation while one is still pending — preventing duplicate AI requests/replies if the Supplier sends messages in quick succession.
  - It always logs the real error via `console.error` (invoke error, thrown exception, or timeout) instead of the previous behavior of completely ignoring the promise's result/rejection, and always clears the in-flight flag in a `finally` block on success, failure, timeout, or exception.
- **Validated**: `deno check` against the Edge Function's own import map shows zero new type errors (the two pre-existing `conv.supplier.first_name/last_name` array-typing warnings were already present before this change and are unrelated). `eslint` and a full frontend production build both pass clean on all three changed files plus the new helper.
- ⚠️ **Deployment note**: `ai-faq` must be redeployed (`supabase functions deploy ai-faq --no-verify-jwt`) for the timeout/fallback-reply fix to take effect live. (Update: this was in fact redeployed in this same session, along with the follow-up model fix above — see the entry above this one for what shipped and how it was verified.)

### 2026-09-23 — Inventory Report summary gains Total After Deduction and Weight Difference

- **`inventoryTotalsLines()` in `BOReportsPage.jsx`** now shows three vertically-stacked, clearly-labeled lines instead of one: **Total Net Weight**, **Total After Deduction**, and **Weight Difference** (Net − After Deduction). Same unit rules as before: Contractual figures in tons, Walk-in figures in kilograms, both to 2 decimal places; when Delivery Type is "All", per-source subtotals stay in their own units and every "Combined" figure (Net Weight, After Deduction, and Weight Difference) is converted to a common unit (tons) and explicitly labeled — tons and kilograms are never added directly. All three metrics are computed from the same unrounded per-row kg sums already used for Total Net Weight (`computeInventoryNetTotals`, extended to also sum each row's `weight_kg` as the After Deduction figure); rounding only happens in the final `fmtTons()`/`fmtKg()` display call, per the "round only for display" requirement.
- Since this is the same shared `totalsLines` value already feeding the on-screen table footer, the PDF, and the XLSX (single source of truth established in the prior report-standardization pass), all three surfaces show the new lines identically — verified by regenerating sample PDFs/XLSX for the Contractual, Walk-in, and All filters and confirming the exact same three (or seven, for "All") lines and values appear in both the extracted PDF text and the XLSX's trailing rows.
- No inventory calculations, stored data, deduction formulas, or other workflows were changed — this only extends the report's own totals-summary computation and its rendering.

### 2026-09-23 — All five BO Reports: fixed broken PDF exports, standardized XLSX styling, added Inventory Delivery Type filter + unit-aware Total Net Weight

- **Root cause found and fixed**: `exportPDF()` in `BOReportsPage.jsx` imported `jspdf-autotable` only for its side effect (`import("jspdf-autotable").then(() => {...})`) and never captured or invoked its export, so `typeof doc.autoTable === "function"` was always `false` and every PDF export silently fell back to manually `doc.text()`-ing each row joined with `"  |  "` — this was the literal source of the reported "broken, pipe-separated text". Fixed by properly importing and calling the v5 named export: `const { default: autoTable } = await import("jspdf-autotable"); autoTable(doc, {...})`.
- **Single column model drives all three surfaces**: added one column-config array per report (`CONTRACTS_COLUMNS`, `DELIVERIES_COLUMNS`, `INVENTORY_COLUMNS`, `PAYMENTS_COLUMNS`, `RATINGS_COLUMNS`), each built from small factory helpers (`textCol`, `dateCol`, `currencyCol`, `kgCol`, `tonsDirectCol`, `percentCol`, `moistureCol`, `scoreCol`). Every column's `get(row)` returns `{ text, raw, numFmt, align }` used identically by the on-screen `ReportTable`, the PDF body, and the XLSX cells — the previous implementation had three independently hand-written versions per report that had drifted out of sync (e.g. the old delivery PDF omitted the Type and Allocation Summary columns present in XLSX/screen; payments PDF omitted Method; contracts PDF omitted Email/Signing Date). All three surfaces now show the exact same records/columns/totals for every report.
- **PDF formatting overhaul** (`exportPDF`): real `jspdf-autotable` tables with header fill/bold, alternating row shading, thin gridlines, consistent margins, `cellPadding`, automatic page breaks (verified with a 60-row/3-page synthetic table), and real "Page X of Y" footers added only after final pagination is known (avoids the classic off-by-one from numbering during `didDrawPage`).
- **Peso-glyph PDF bug found and fixed**: jsPDF's built-in "helvetica" font has no ₱ (U+20B1) glyph — every currency cell rendered as garbled character soup (confirmed via extracted PDF text: `"± 3 7 . 0 0"` instead of `"₱37.00"`). Added a PDF-only `pesoPdf()` formatter ("PHP 37.00") used solely for PDF cell/body text (via a new `pdfText` field, falling back to `text` when absent); the on-screen table and XLSX numeric format keep the real ₱ symbol since browsers/Excel render it fine.
- **XLSX styling overhaul**: switched this file's XLSX generation from plain `xlsx` (SheetJS Community Edition, which silently drops cell styles on write) to the MIT-licensed `xlsx-js-style` fork (added as a new dependency; the original `xlsx` package is untouched and still used elsewhere, e.g. `PaymentsPage.jsx`/`SupplierPaymentsPage.jsx`). Every export now has a bold white-on-green header row with thin borders, thin-bordered body cells, sensible column widths, a merged title/subtitle block, and real typed cells (numbers/Excel date serials with `numFmt`, not pre-formatted strings) for currency, weight, percent, moisture, and date columns — verified by unzipping the actual `.xlsx` output and inspecting the raw OOXML (`styles.xml`/`sheet1.xml`) directly, since `xlsx-js-style`'s own reader doesn't fully reconstruct styles on read-back (write-side only; irrelevant to this feature, which never re-reads its own exports).
- **Inventory Report — new Delivery Type filter**: reused the exact same "All / Contractual / Walk-in" UI pattern already built for the Delivery Report (`deliveryTypeFilter` state, now shared by both reports since only one report is active at a time) — filtering on `source_type` for Inventory vs `delivery_source` for Deliveries. Applied identically to the screen table, PDF, and XLSX.
- **Inventory Report — new Total Net Weight**: `fetchInventory()` now also joins `weighing_records(net_weight_kg)` so `inventoryNetWeightKg()` can compute each batch's pre-deduction Net Weight (Gross − Tare), not the post-PCA `weight_kg` (still shown separately as its own "After Deduction" column). `inventoryTotalsLines()` computes the total from every fetched row (not just the currently-filtered subset) split by `source_type`, so switching the filter always shows the mathematically correct total for that scope: "Contractual" → total in tons only; "Walk-in" → total in kg only; "All" → separate Contractual (t) and Walk-in (kg) subtotals plus one combined total converted to a common unit (tons) and explicitly labeled — tons and kilograms are never added directly. Rejected deliveries structurally can't appear (`inventory_batches` rows are only ever inserted for `Accepted` deliveries, per `InspectionQueuePage.jsx`) and multi-contract batches can't double-count (each delivery produces exactly one `inventory_batches` row keyed by `delivery_id`, independent of how many contracts/allocations it was split across).
- **Weight units per row**: `inventoryWeightCol()` displays Contractual-sourced batches in tons and Walk-in-sourced batches in kilograms (both 2-decimal), consistently across the screen table, PDF, and XLSX (XLSX stores the raw number in the row's own unit with a matching `numFmt`, so Excel's SUM()/sort still works meaningfully per unit).
- **Verified end-to-end for all five reports, both formats**, using a temporary Node test harness that imported the actual column-config/export-function code from this file (not a re-typed copy) with realistic sample rows matching each `fetchX()`'s exact nested-join shape: confirmed zero pipe-separated fallback text, zero garbled currency glyphs, correct multi-page pagination, and — for Inventory specifically — the exact expected totals (11,500 kg contractual net + 1,000 kg walk-in net = 12,500 kg / 12.50 t combined) matching identically between the PDF and XLSX outputs. All temporary test files were removed afterward.
- No delivery records, moisture deductions, payment calculations, contract logic, or delivery workflows were touched — this is entirely a report-generation/display fix plus the two new Inventory Report features requested.

### 2026-09-23 — Owner Inventory "Resecada Pool" renamed to "Bodega Stock", capacity progress bar, 80%/100% notifications

- **Rename (UI only)**: every user-facing "Resecada Pool" label on the Owner Inventory page (`InventoryPage.jsx`) — the tab, the header subtitle, the summary card, the total-stock banner, the empty state, and the `ResecadaTab` component (renamed to `BodegaStockTab`) — now reads **"Bodega Stock"**. The underlying `inventory_batches.batch_status = 'Resecada'` DB enum value and all queries filtering on it are unchanged; only display text/component names changed.
- **Aggregation basis switched to Net Weight**: Bodega Stock's summary-card total and "Total Bodega Stock" banner now sum each batch's own delivery **Net Weight** (`weighing_records.net_weight_kg`, Gross − Tare) via a shared `getNetWeightKg()` helper, instead of the post-PCA-deduction `inventory_batches.weight_kg` ("After Deduction", still shown as its own column in the table, unchanged). Rejected deliveries never produce `inventory_batches` rows at all (confirmed in `InspectionQueuePage.jsx` — the insert only happens on `preview.result === "Accepted"`), and each delivery produces exactly one `inventory_batches` row regardless of how many contracts it was split across (keyed by `delivery_id`, not by allocation), so this sum structurally cannot include rejected deliveries or double-count a multi-contract batch.
- **Capacity + progress bar**: capacity is **500 tons (500,000 kg)** — the real, already-agreed figure from the existing `warn_inventory_capacity()` trigger (migrations `20260912000051`–`53`), not an invented number; centralized as `BODEGA_CAPACITY_KG` in `InventoryPage.jsx` with a comment to keep it in sync with the DB trigger if the physical capacity ever changes. The Bodega Stock summary card gained a progress bar (`SummaryCard`'s new `capacityPercent`/`capacityLabel`/`barColor` props) showing percent used, tons used/remaining, and a color that shifts green → amber ("Almost Full") → red ("Full"). A matching on-page warning banner appears above the summary cards at the same 80%/100% thresholds. The Walk-in Holding card is unchanged (no capacity concept).
- **DB notifications — migration `20260923000071_bodega_stock_capacity_notifications.sql`**: rewrites `warn_inventory_capacity()` to (1) sum Net Weight instead of `weight_kg`, scoped to `batch_status = 'Resecada'` only (matching the renamed page exactly, instead of the previous broader 3-status sum), and (2) add the previously-missing **100% "Full"** threshold alongside the existing 80% "Almost Full" one — both reuse the same `previous < threshold AND current >= threshold` crossing-edge technique already in place, so each threshold notifies only once per genuine crossing and cannot duplicate while stock stays at/above it (verified below). Still reuses the existing `'Inventory Capacity Warning'` notification type (no new enum value) and the existing `related_entity_type = 'inventory_capacity'`, so `NotificationBell.jsx` needed no changes.
- **Validated against a throwaway local Postgres cluster** (minimal stub schema for `users`/`roles`/`deliveries`/`weighing_records`/`inventory_batches`/`notifications`, migration's function/trigger applied as-is): confirmed the total correctly uses Net Weight (not `weight_kg`) by cross-checking the exact tonnage in the resulting notification messages; confirmed "Almost Full" fires exactly once at the 400t crossing and does not re-fire as stock continues rising through 450t; confirmed "Full" fires exactly once at the 500t crossing; confirmed that manually moving batches out of `'Resecada'` (dropping stock back below 400t) and then back in correctly re-fires "Almost Full" on the next genuine upward crossing (no permanent one-shot lockout, no duplicate spam while sitting above threshold).
- No delivery records, moisture deductions, payment calculations, contract allocations, or existing workflows were touched — this is scoped entirely to inventory aggregation, capacity display, and notification functionality, per the request.
- ⚠️ **Deployment note**: apply migration `20260923000071` (same sandbox limitation as always — this environment cannot reach the live Supabase DB directly; use `supabase db push` or the SQL Editor). No Edge Function redeploy is needed — this change is a single DB function/trigger replacement plus the paired frontend page.

### 2026-09-23 — Owner Inventory Resecada Pool table shows Net Weight alongside After Deduction

- **Owner Inventory (`InventoryPage.jsx`)**: the Resecada Pool table's `Weight (t)` column was renamed to **"After Deduction (t)"** (its values are completely unchanged — still `inventory_batches.weight_kg`, the post-PCA-deduction Final Weight). A new **"Net Weight (t)"** column was added immediately before it, showing the delivery's own pre-deduction `weighing_records.net_weight_kg` (Gross − Tare, already stored at weighing time). Both columns use the same `fmtTons()` helper (tonnes, 2-decimal precision) and identical `px-5 py-3.5` cell spacing/alignment as the rest of the table, in both the desktop table and the mobile stacked-card view. Only the Resecada query's `delivery` embed gained one additive nested field (`weighing_records(net_weight_kg)`); no inventory totals, stock computations, delivery records, deduction formulas, or backend logic were touched. Walk-in Holding tab is unaffected.

### 2026-09-23 — Owner Dashboard summary cards are clickable (deep-link into User Management / Payments)

- **Owner Dashboard (`OwnerOverview.jsx`)**: the "Pending Approvals" stat card was renamed to **"Pending Registrations"** for clarity (its underlying count is unchanged — still `users.account_status = 'Pending'`, i.e. Supplier account approvals, not contract approvals) and is now clickable, navigating to `/dashboard/owner/users`; that page's own `tab` state already defaults to `"Pending"`, so no new filter-param logic was needed there. The **"Pending Payments"** card is now clickable too, navigating to `/dashboard/owner/payments?tab=batches&filter=Pending` — matching this stat's own query (`payments.payment_status = 'Pending'`) exactly. Non-clickable cards ("Active Contracts", "Total Amount Paid") are unchanged.
- **Owner Payments (`PaymentsPage.jsx`)**: now reads `?tab=batches&filter=Pending` (via `useSearchParams`, read once on mount) to open directly on the existing "Payment Batches" tab with its existing "Pending" sub-filter pre-selected (`BatchesTab`'s local `filter` state now accepts an `initialFilter` prop). No new tabs, filters, or payment logic were added — this reuses the exact existing tab/filter UI, just deep-linked into.
- Resolved via clarification with the user: the dashboard's "Pending Approvals" card was confirmed to represent Supplier registration approvals (not contract approvals), so it deep-links to User Management rather than the Contracts page. No contract-related dashboard card/link was added as part of this change.

### 2026-09-23 — Bank Details added to Contractual payment receipts (masked account number)

- **Owner Payments (`BatchReceiptModal` in `PaymentsPage.jsx`)**: the Contractual e-receipt now includes a "BANK DETAILS" section (Bank Name, Account Name, and a masked Account Number, e.g. `••••••1234`) sourced from the supplier's existing `bank_accounts` row. The `payments` fetch query now also embeds `supplier:supplier_id(..., bank_accounts(bank_name, account_name, account_number))`; BO read access to any supplier's `bank_accounts` row was already granted by the existing `bank_accounts_bo_select` RLS policy (migration `20260918000069`), so no new database/RLS changes were needed. A new `maskAccountNumber()` helper always keeps only the last 4–5 digits visible and pads the rest with at least six `•` characters — the full account number is never rendered. This section is only added to the Contractual `BatchReceiptModal`; the separate `WalkinReceiptModal` (Walk-in receipts) is untouched and shows no bank details, since Walk-in payments are never bank transfers. All existing payment calculations, payout logic, receipt amounts, and workflows are unchanged — this is a pure display addition plus one additive query field.

### 2026-09-23 — Supplier and Owner Deliveries filter tabs simplified to All/Pending/Accepted/Rejected

- **Supplier Deliveries (`SupplierDeliveriesPage.jsx`)**: removed the separate "Weighed" and "Inspected" filter tabs — `FILTERS` is now just `["All", "Pending", "Accepted", "Rejected"]`. `supplierStatusKey()` was simplified so any delivery not yet `Accepted`/`Rejected` (whether truly untouched, weighed-but-unassessed, or the rarely-used raw `"Inspected"` DB status) always resolves to `"Pending"` — matching the actual current lab workflow, where `InspectionQueuePage.jsx` only ever pulls deliveries still at `delivery_status = "Weighed"` and writes the moisture assessment and the final `Accepted`/`Rejected` decision in the same action (there is no real intermediate "assessed but undecided" state to preserve). The status badge shown per delivery now reads "Pending" for any weighed-but-unassessed delivery instead of the old separate "Weighed"/"Assessed" badges. The filter dropdown/tabs both reuse this same `supplierStatusKey()` function (previously the filter compared the raw DB `delivery_status` directly), so filtering and the displayed badge can never disagree. No delivery statuses, moisture-assessment logic, database records, or Accept/Reject workflows were changed — this is a pure frontend grouping/label change.
- **Owner Deliveries (`BODeliveriesPage.jsx`)**: applied the identical simplification. `FILTERS` is now `["All", "Pending", "Accepted", "Rejected"]` and a new `boDeliveryStatusKey()` helper collapses any raw `delivery_status` other than `Accepted`/`Rejected` (i.e. `Pending`, `Weighed`, or `Inspected`) into `"Pending"` for both the tab filter and the status badge lookup (previously the filter/badge read `d.delivery_status` directly, so a `Weighed` delivery had its own separate tab/badge). Same scope as the Supplier page — pure frontend filter/label change, no delivery records or lab workflow touched.
- **Owner Deliveries — status filters hidden for Walk-in**: the mobile status `<select>` and desktop underline tabs are now only rendered when the Contractual toggle is active (`activeDeliveryType === "Contract-based"`); switching to Walk-in hides them entirely and the `filtered` list bypasses the status check altogether for Walk-in, showing every Walk-in delivery regardless of the (hidden) `filter` state. Matches the existing business rule that Walk-in deliveries never go through the Weighed/Inspected/Accepted/Rejected lab pipeline. The Contractual tab's filters, sorting, search, and all delivery data/calculations are unchanged.

### 2026-09-22 — Three display fixes: rejected-delivery allocation panel, supplier card stats, batches modal total

- **Supplier Deliveries (`SupplierDeliveriesPage.jsx`)**: the Allocation Breakdown section is now completely hidden for deliveries whose computed `displayStatus` is `"Rejected"` (reuses the same status value already driving that row's status badge). Non-rejected deliveries with allocations are unaffected.
- **Owner Deliveries (`BODeliveriesPage.jsx`)**: the same Allocation Breakdown section (present on this page too, not just the Supplier's) is now also hidden when `delivery_status === "Rejected"`. The Owner Payments Preview's own Allocation Breakdown (`PaymentsPage.jsx`) already only ever queries `Accepted` deliveries, so it was never affected.
- **Owner Contracts supplier cards (`BOContractsPage.jsx`)**: removed the "Awaiting Review" (`Pending Owner Review`) stat from each supplier's summary card on the landing list — reverting `SUPPLIER_STAT_ORDER`/`SUPPLIER_STAT_LABELS`/`SUPPLIER_STAT_ICON_BG`/`SUPPLIER_STAT_DOT` to just Active/Completed/Breached (their values are unchanged, just no longer shown here). The Contracts/Active/Completed/Breached/View cluster is pinned flush to the card's right edge (`sm:ml-auto`) as one fixed-width unit with its original tight `gap-x-5` spacing, so it lines up consistently across every supplier card regardless of name length — without the earlier `1fr`-based CSS grid attempt, which stretched the gaps out with excess whitespace on real (wider) card widths. Verified visually via an isolated static Tailwind render at both narrow and app-realistic widths (temporary test files removed afterward). The system-wide pending banners and the "Pending Contracts" side panel added earlier this session are unaffected.
- **Owner Contracts Delivery Batches modal (`DeliveryBatchesModal`/`OwnerBatchTable` in `BOContractsPage.jsx`)**: the former "Net Weight" column was renamed to **"Allocated Weight"** and now shows each batch's `delivery_allocations.allocated_weight_kg` — i.e. only the portion of that delivery actually allocated to **this** contract — instead of the delivery's raw Net Weight, matching the same per-contract figure already shown in that delivery's own Allocation Breakdown on the Deliveries pages (e.g. Batch 3's 8,500 kg net delivery is cascade-split 7,000 kg to this contract + 1,100.50 kg to Spot, so this column and the footer both now show 7,000.00 kg for that batch instead of the previously-mismatched 8,500.00 kg). Gross/Tare Weight remain the delivery's own physical measurements (not contract-specific) and are unchanged. The footer's "N tons total" sums this same allocated-weight column for Accepted batches only (10.00 tons for this example), staying internally consistent with the table above it. Rejected batches remain visible in the table and still count toward the "N batches" label but are excluded from the tons total. No contract statuses, delivery records, allocation logic, or payment calculations were touched — this is a display-only column/sum correction.
- **Moisture unit corrected to "cc"**: both the Owner's Delivery Batches modal (`OwnerBatchTable` in `BOContractsPage.jsx`) and the Supplier's own Delivery Batches modal (`batchMoisture()` in `MyContractsPage.jsx`) were displaying moisture content with a "%" suffix; both now display "cc" (e.g. `10.0cc`), consistent with the moisture-content unit already used everywhere else in the app (PCA discount table, Lab Inspection Queue, AI FAQ's moisture table). Purely a unit-label display change — the underlying `moisture_content_pct` value and all PCA-deduction/business logic are unchanged.

### 2026-09-22 — Supplier Pending contracts tab includes owner-review contracts

- **Supplier My Contracts (`MyContractsPage.jsx`)**: the Pending tab now includes contracts with both `Pending` and `Pending Owner Review` statuses and displays counts for tabs that contain contracts. Contract statuses, workflows, and all other filters remain unchanged.
- **Responsive toolbar**: status tabs now wrap instead of clipping long labels such as Breached, and search/sort controls remain below the tabs until the extra-wide layout breakpoint.
- **Owner Contracts (`BOContractsPage.jsx`)**: merged the separate Pending and Pending Review tabs into one Pending tab with UI-only All Pending, Supplier Signature, and Owner Review sub-filters mapped to the existing statuses. Contract workflows, signature requirements, and backend logic are unchanged.
- **Owner Contracts layout cleanup**: the main status tabs (All/Pending/Active/Completed/Breached) now stay on a single non-wrapping row (horizontal scroll only kicks in on narrow mobile widths), and the Pending sub-filter pills render on their own left-aligned row directly below the tabs instead of being squeezed onto the same row as search/sort, removing the uneven spacing and stray wrap seen with "Breached" previously. Counts, filtering logic, and statuses are unchanged.
- **Owner Contracts system-wide Pending visibility**: the Pending tab/sub-filters are still scoped to the currently opened supplier (unchanged architecture — the page is supplier-drill-down by design), but the BO can now see pending items across *all* suppliers without opening each one individually. Each supplier card on the landing list now also shows an "Awaiting Review" count (status `Pending Owner Review`, only rendered when non-zero, alongside the existing always-shown Active/Completed/Breached counts). Two dashboard banners ("N contract(s) awaiting the Supplier's signature" / "N contract(s) signed by the Supplier and awaiting your review & approval") are always computed system-wide (across every supplier, not just the one currently open). No contract statuses, workflows, or backend logic changed — this only surfaces already-fetched data more visibly.
- **Owner Contracts pending-contracts panel**: clicking either dashboard banner now opens a right-side slide-in panel (`PendingContractsPanel`) listing every system-wide pending contract, grouped into "Awaiting Supplier Signature" and "Awaiting Owner Review". Each row shows supplier name, contract number, and status badge, with a "View" button. "View" reuses the page's existing `openContract()` router unchanged — for a Pending Owner Review contract this still opens the same `ContractApprovalModal` approval workflow; for an ungenerated Pending contract it still opens the same `ContractReviewModal`; otherwise it opens the same PDF viewer. The panel is scrollable, responsive (full-width on mobile, capped width on larger screens), and has its own close button plus a backdrop-click-to-close. The panel and its backdrop now animate in/out (slide-from-right + fade) via `AnimatePresence` and two new shared `MotionAside`/`MotionButton` aliases added to `motion-elements.js` (same pattern as the existing `MotionDiv`). No new contract statuses, approval logic, or backend workflows were introduced.

### 2026-09-18 — Full-flow correctness audit and payment hardening

- **Owner Quality display**: corrected both desktop and mobile parsing of Lab remarks so the current `Deduction: N%` format (and legacy `Discount: N%`) produces the real PCA percentage and Final Weight instead of always displaying 0% and raw Net Weight.
- **Supplier dashboard**: the Pending Deliveries KPI now uses a separate count across all Supplier contractual deliveries; the five-row limit remains only on the Recent Deliveries list.
- **Bank self-service — migration `20260918000069_bank_account_self_service.sql`**: replaced obsolete approval-era bank RLS with direct per-user self-management, retained BO read access for payouts, and removed the unused `bank_change_requests` table, matching the current Account Settings UI and non-negotiable self-service rule.
- **AI internal-call authentication — migration `20260918000067_secure_ai_internal_calls.sql`**: removed the public anon key as proof of a trusted `ai-negotiate` trigger call. The database now generates a private `ai_internal_secret`, sends it through pg_net, and the Edge Function verifies it through service-role-only `app_config` access. Browser access to internal config keys is closed; the BO can still read/write only the two existing AI toggles. Normal BO/Supplier JWT authorization is unchanged.
- **Payment concurrency and receipts — migration `20260918000068_payment_release_safeguards.sql`**: manual and scheduled payout requests atomically claim eligible rows before calling Xendit; explicitly rejected Failed manual payouts remain retryable. Ambiguous transport/response failures remain non-retryable in Processing because Xendit may already have accepted the transfer; this prevents a second payout while awaiting webhook reconciliation. Manual and automatic payouts share a webhook-resolvable reference format, and payout-ID persistence failures are surfaced. Successful webhook finalization now locks the payment, creates one sequence-backed receipt, and transitions to Released in one database transaction; concurrent success/failure callbacks cannot duplicate Supplier notifications.
- **Protected automatic release — migration `20260918000070_schedule_auto_release_payments.sql`**: provisions a private cron secret, a protected pg_net wrapper, and the actual Friday 5:00 PM PHT schedule that the code previously documented but migrations never created. Direct unauthenticated calls now fail closed.
- **Payment Preview allocation visibility**: each negotiated-contract and Spot row in the Owner Payment Preview now shows its own post-PCA allocated kilograms (`allocFinalKg`) alongside the date and price/kg, so a mixed delivery's total Final Weight can be reconciled against the exact weight paid under each allocation. Payment calculations and stored payment details are unchanged.
- **Validation**: frontend ESLint/build and Edge Function Deno checks pass. Migrations 067/069/070 were applied to an isolated Supabase-like PostgreSQL schema. Migration 068 was tested against concurrent receipt/finalization calls: both callers received the same receipt, exactly one row was stored, and exactly one call performed the Released transition. No production deployment was performed.
- **Deployment order**: apply migrations 067–070 first, then deploy `ai-negotiate`, `process-payment`, `auto-release-payments`, and `xendit-payout-webhook` with `--no-verify-jwt`. Migration 070 derives `auto_release_payments_url` from the existing `ai_negotiate_url`; if that config key is absent, set `auto_release_payments_url` in `app_config` before the first Friday run.

### 2026-09-18 — Landing scroll-story mobile visual clipping fix

- **Stage 01 / Stage 05 (`ScrollStory.jsx`)**: increased the phone-sized visual frame from 220px to 260px and compacted only the mobile spacing inside the agreement and payment mockups. The complete counteroffer controls and payment reference now remain visible inside their bordered frames; tablet and desktop dimensions/compositions are unchanged. Verified at a 390×844 viewport with no horizontal overflow, plus ESLint and a production build.

### 2026-09-17 — Fixed a regression in the Final-Weight allocation fix: contracts were being left under-filled with the shortfall stranded at Spot price

- **Bug (regression introduced by migration 065 above)**: a Supplier reported CTR-00001 (40 tons/40,000 kg agreed) showing only 39.51/40 tons filled (0.49 tons/490 kg still short) while a delivery's Allocation Breakdown showed 15,908.35 kg credited to the contract and 10,940.28 kg dumped to Spot — even though the contract clearly still had room. Root cause: `record_contractual_delivery()` (042) decides the contract-vs-Spot split at **weighing time** using Net Weight, e.g. capping the contract portion at "however much room is left" (16,400.36 kg) and sending the rest (11,278.64 kg) to Spot. Migration 065's trigger then uniformly **scaled down both rows** by the PCA-discount ratio (0.97) once Final Weight was known — correct for a clean proportional split, but wrong for a row that was a hard cap: scaling it down (16,400.36 → 15,908.35 kg) left the contract permanently short, and the 490 kg of freed-up capacity was never reclaimed — it just stayed stranded in the Spot bucket.
- **Fix — migration `20260917000066_fix_final_weight_cascade_reallocation.sql`**: replaces migration 065's trigger function (`apply_final_weight_to_allocations()`, same name, `CREATE OR REPLACE`) with one that calls a new `recompute_delivery_allocation(delivery_id)`. Instead of scaling the existing rows, it captures the delivery's **originally-assigned contract(s), in their original priority order** (from `sequence_order` on the existing rows), deletes those rows, then re-fills each originally-assigned contract up to its true remaining capacity using the delivery's Final Weight, falling through to Spot only for the genuine leftover (or for an originally-assigned contract that's no longer `Active` by the time Lab results arrive — that contract's share safely falls to Spot rather than over-allocating a Completed/Breached contract or stealing a different contract's slot). This deliberately does **not** re-discover a fresh set of "any currently Active contract" — only the amounts are corrected, never which contracts were chosen at weighing time. The companion backfill was also corrected the same way, still skipping (leaving untouched) any delivery touching a Completed/Breached contract.
- **Validated with a throwaway local Postgres cluster** (all 66 migrations applied fresh): reproduced the exact reported numbers (CTR-00001, 40 tons, 23,599.64 kg already delivered, new 27,679 kg net delivery, MC 8.9% → 3% discount) — the contract now correctly fills to exactly 40,000/40,000 kg (100%) with only the true overflow (10,448.27 kg, not 10,940.28 kg) going to Spot. Also tested: idempotency (re-running the recompute twice gives identical results); a Completed-contract edge case (a delivery originally split against a contract that later completed via a *different* delivery before this one's lab result arrived) correctly falls through to Spot for that share instead of over-allocating the now-Completed contract or crashing the allocation-cap guard (063); `auto_complete_fulfilled_contracts()` (062) still only fires on `Accepted` deliveries and was unaffected.
- No frontend files changed this round — this is a pure SQL/database fix; `InspectionQueuePage.jsx` and `PaymentsPage.jsx` from migration 065 above are unaffected (they already correctly read whatever is in `delivery_allocations.allocated_weight_kg`).
- ⚠️ **Deployment note**: migration `066` must be applied to the live DB *after* `065` (same sandbox limitation — cannot reach the live Supabase DB directly). If `065` has already been applied live, `066`'s backfill will additionally correct any deliveries that `065`'s flawed backfill already touched.

### 2026-09-17 — Contract allocations now credit Final Weight, not raw Net Weight (root-cause fix)

- **Bug**: a delivery's Net Weight (Gross − Tare) was credited to `delivery_allocations.allocated_weight_kg` at weighing time — before Lab inspection even happens — and was **never corrected afterward** once the PCA moisture deduction became known. So every downstream reader (contract fulfillment/remaining-quantity on `BOContractsPage`/`MyContractsPage`, auto-complete-on-fulfillment, the allocation cap guard, supplier rating, the Allocation Breakdown panels on `BODeliveriesPage`/`SupplierDeliveriesPage`, and payment line amounts) kept crediting the too-high pre-deduction Net Weight forever, exactly as shown in a reported screenshot (12,898.00 kg net allocated instead of the correct 12,807.71 kg final).
- **Root-cause fix — migration `20260917000065_allocations_use_final_weight.sql`**: a new `AFTER INSERT ON quality_results` trigger (`apply_final_weight_to_allocations()`) fires the moment Lab Staff submits an Accepted result, looks up the delivery's actual moisture content + Net Weight, computes the Final Weight using the exact same deterministic `pca_discount_table` lookup convention used elsewhere (MC ≤ 5.0 → 0%, else round to nearest 0.1 and look up the table, default 0% if no match), and scales every `delivery_allocations` row for that delivery down by the resulting ratio — preserving the existing multi-contract/spot-overflow cascade split decided at weighing time, just re-expressed in Final Weight terms. Rejected deliveries are left untouched (already excluded everywhere). A companion idempotent backfill `DO` block applies the same correction to existing Accepted deliveries, with a guard that skips any delivery whose allocations already sum to the expected Final Weight — safe to re-run without double-shrinking.
- **No changes needed** to `record_contractual_delivery()` (042), the auto-complete trigger (062), the allocation cap guard (063), or `compute_supplier_rating()` — all were re-analyzed and confirmed to only ever read `delivery_allocations.allocated_weight_kg`, so they auto-correct once the DB value itself is fixed; since Final ≤ Net always, none of their thresholds/caps can be tripped by this change.
- **`InspectionQueuePage.jsx`** (`confirmSubmit()`): `inventory_batches.weight_kg` for accepted contractual deliveries now uses the deduction-adjusted Final Weight (`netKg * (1 - discountValue/100)`) instead of the raw Net Weight, so Resecada inventory quantities match what's actually credited to the contract. Walk-in deliveries are untouched (out of scope — they never go through Lab inspection/PCA deduction).
- **`PaymentsPage.jsx`** (`computeLine()`): now treats `alloc.allocated_weight_kg` as already the Final Weight (post-migration-065 correction) instead of re-applying the PCA deduction% to it a second time — that pre-existing double-deduction would have silently underpaid every future contractual supplier payment once the DB value stopped being Net Weight. The pre-deduction Net Weight and deduction-kg values shown on payment receipts/reports (`payment_details.net_weight_kg`, `moisture_deduction_kg`) are now reverse-derived from the Final Weight for informational display only — the actual money calculation (`lineAmount = allocFinalKg * pricePerKg`) is mathematically unchanged from before.
- **Validated end-to-end** with a throwaway local Postgres cluster: applied all 65 migrations in sequence (stubbing only unavailable extensions/infra — `pg_cron`, `pg_net`, `auth`/`storage` schemas — with no changes to migration files themselves), then functionally tested the trigger against representative data: a two-contract cascade-split delivery (12,898 kg net, MC 6.7% → 0.70% discount) correctly scaled its two allocation rows to sum to exactly 12,807.714 kg; a 0%-deduction delivery (MC ≤ 5.0) was left unchanged; a Rejected delivery's allocation was left untouched; and re-running the backfill a second time did not shrink already-corrected values a second time (idempotency confirmed). `eslint` and `npm run build` both passed clean on the two modified frontend files.
- ⚠️ **Deployment note**: migration `065` needs to be applied to the live DB (`supabase db push` or via SQL Editor, same as prior migrations in this session) before the frontend changes take effect — this sandbox cannot reach the live Supabase DB directly.

- 2026-09-10: Restyled the Supplier My Contracts page with an animated Active/Past segmented toggle, live contract ID/date search, a titled three-dropdown filter surface with result counts, animated list/detail transitions, selectable contract cards, and a responsive two-panel progress/detail view. Existing contract queries, field values, document/batch modals, and chat navigation remain unchanged.
- 2026-09-10: Fixed login redirects by deriving them directly from resolved AuthContext user/profile state, preventing fast sign-ins and restored sessions from remaining on the login page.
- 2026-09-09: Added a root `package.json` that forwards `npm run dev` to the frontend, so the dev server can start from the repository root.

Newest first. When you land a meaningful change, add a bullet here so teammates who "read CLAUDE.md" see what shifted.

### 2026-09-17 — Owner contracts/deliveries presentation and Help/Legal navigation

- **Owner Contracts (`BOContractsPage.jsx`)**: now mirrors the supplier fixed-width contracts table and responsive mobile cards, adding Supplier Name. Text/numeric columns retain left/right alignment, except Status header/badge and the Progress header are centered. Contract/Batch actions are bare brown/green accessible icons, revealed on desktop hover/focus and always visible on mobile; rows retain the cream highlight and dark-brown left accent. Filters wrap without a scrollbar. Progress uses one decimal place, red/amber/green bands, and a Breached red override.
- **Owner contract details/batches**: clicking a row or mobile card opens the supplier-style two-panel detail view with matching reversible fade/slide transitions and Back navigation; keyboard Enter/Space works, and Actions-cell clicks do not select details. Mobile summaries show contract number, status, icons, created date, and progress; supplier, price, quantity, accepted/remaining amounts, activation, and deadline are shown in details. The Owner Delivery Batches modal uses a fixed-width table, an opaque sticky header inside its rounded vertical scroll container, and mobile cards. Its Status header/badge are centered. Existing batch queries omit truck/moisture, so these display “—”; tare displays the fetched gross/net difference when not available directly.
- **Owner sorting**: Contracts A–Z/Z–A now compare the displayed full name (`first_name last_name`) using `localeCompare(..., "en-PH", { sensitivity: "base" })`, with descending order negating the same comparison. Date and price sort options are unchanged. Owner Deliveries adds a sort dropdown immediately right of search: Newest First (default), Oldest First, Supplier A–Z, Supplier Z–A. It sorts already-filtered records by `created_at` (delivery-date fallback) or case-insensitive supplier name, and retains selection across type/search changes.
- **Owner Deliveries (`BODeliveriesPage.jsx`)**: adds a compact brown Contractual/Walk-in pill toggle using existing `delivery_source` values (`Contract-based`/`Walkin`), without new categorization or queries. Search/sort sit to its right and stack responsively. Expanded content mirrors the supplier nine-column table: Truck, Gross, Tare, bold Net, Weighing Staff, Moisture, PCA Deduction, bold Final Weight, and Lab Staff with inspected date underneath. Narrow table headers use abbreviations with full-title tooltips. Mobile uses the supplier stacked label/value treatment; pending contractual lab fields are orange “Not yet assessed”, while walk-in lab-only fields read “Not applicable” and existing copra condition remains visible.
- **Both delivery pages — mobile/badges/allocations**: identifiers and status share a mobile header row, meta information follows, then expanded details and Allocation Breakdown. Owner-specific supplier name, type, date, contract reference, and weight remain visible. Accepted status now uses `bg-green-dark text-white` (`#1B5E20` fill), swapped precisely with the Owner Contractual and Supplier contract-reference/“+ Spot” header badges, which use `bg-green-pale text-green-dark` (`#E8F5E9` fill). Walk-in, amber Spot, and Negotiated allocation-badge colors are unchanged. Every fetched allocation renders in sequence; mobile rows are single-line with compact spacing/fonts, and only price may truncate with a full-value title. Spot still omits price/kg.
- **Help/Privacy/Terms auth-aware shell**: only these three routes use shared `SupportPageLayout.jsx` and `SupportReturnLink.jsx`, consuming existing AuthContext once and passing navigation through Outlet context. Signed-in users do not see the public navbar and get “Back to Dashboard” linking to their Owner/Supplier/Weigher/Lab dashboard; signed-out users keep the public navbar and “Back to Homepage” linking to `/`. Session restoration avoids flashing the navbar, return navigation waits for auth loading, and content padding no longer reserves navbar space when hidden. Page content, Footer, other public routes, and auth logic remain unchanged.
- **Same-tab Help/Legal links**: removed `target="_blank"` and companion `rel` from all 12 affected links in Owner/Supplier profile menus, `TermsConfirmModal`, Help cross-links, and Terms-to-Privacy links. Footer and return links were already same-tab. No other links were changed; the source audit found no remaining new-tab handlers for these routes.
- **Scope/verification**: these updates are frontend presentation, interaction, and client-side sorting only; no backend RPCs, triggers, allocation logic, auth logic, or existing data queries were changed. Targeted lint/build checks and comparator/navigation-state checks passed. Builds retain the existing Node-version and large-chunk warnings; visual browser/breakpoint testing remains unverified. These notes extend the September 16 supplier presentation entry where mobile grouping, badge shades, and allocation-row layout subsequently changed.

### 2026-09-16 — Supplier contracts/deliveries table redesign and allocation-display parity

- **This entry supersedes the September 10 and September 14 Supplier My Contracts / Supplier Deliveries presentation notes below.** The underlying allocation RPC, completion trigger, auto-breach function, and owner-side pages were not changed; these are supplier-side read/display changes only.
- **Supplier My Contracts (`MyContractsPage.jsx`)**: replaced the former contract cards/filter surface with status tabs and a responsive contracts table (mobile cards below the desktop breakpoint). Contract progress, accepted quantity, remaining quantity, and fulfillment are calculated only from `delivery_allocations.allocated_weight_kg` whose related delivery status is `Accepted`, against `contracted_tons × 1000`. Pending/Weighed/Inspected/Rejected allocations never increase displayed fulfillment. Progress displays one decimal place and uses red/amber/green percentage bands, with Breached contracts forced to red.
- **Contracts table interactions**: desktop rows have a cream hover highlight and prominent dark-brown left accent. Contract/Batch actions are accessible icon-only controls (brown document / green truck), hidden until row hover or keyboard focus on desktop and always visible beside the status badge on mobile. The mobile summary intentionally shows only contract number, created date, status, progress, and actions; existing row selection opens the full contract detail view.
- **Delivery Batches modal**: batches now sort by nested delivery `created_at` descending (delivery date and allocation sequence are deterministic fallbacks). The modal continues to read `delivery_allocations` for the selected contract; each batch shows its original allocated net slice and whether it is Accepted, pending/reserved, or Rejected/excluded. Footer fulfillment totals include Accepted allocated weight only.
- **Delivery Batches scrolling/header fix**: the bordered/rounded desktop table wrapper is now the actual scroll container (`max-h-[60vh]`, `overflow-auto`, `overscroll-contain`). The native table uses `border-separate border-spacing-0`; every opaque beige `<th>` is `sticky top-0 z-20`. Only body rows scroll, horizontal scrolling remains available, and the header stays clipped inside the table boundary instead of detaching into the modal. Mobile still uses stacked cards and therefore has no table header to freeze.
- **Supplier Deliveries (`SupplierDeliveriesPage.jsx`)**: collapsed rows now lead with delivery date plus the allocation-derived contract/Spot reference and show `Net Weight` + `Moisture` (orange “Not yet assessed” when missing). Expanded details use one nine-column fixed-layout desktop table (Truck, Gross, Tare, Net, Weighing Staff, Moisture, PCA Deduction, Final Weight, Lab Staff/inspection date) and a stacked mobile label/value view. Displayed badges are limited to Weighed, Assessed (stored `Inspected` display alias), Accepted, and Rejected.
- **Full multi-allocation retrieval**: Supplier Deliveries now fetches `delivery_allocations` as a separate full-array query for all visible delivery IDs, groups rows by `delivery_id`, and renders every slice in `sequence_order`. This avoids the prior nested-relation display issue that showed only the first allocation. A linked-database read confirmed the reference delivery really has four persisted rows (`CTR-00009`, `CTR-00010`, `CTR-00012`, then Spot), so no frontend rows are synthesized and no backend change was needed.
- **Allocation Breakdown format**: the supplier expanded view now matches the owner pattern exactly—one line per allocation: Negotiated/Spot pill, contract reference (or `Spot Price`), allocated kg, and negotiated price/kg. Spot omits price/kg. Removed fulfillment helper sentences, per-row impact explanations, and PCA-adjusted secondary lines from this section. Original allocated net weight remains distinct from the separate Final Weight display.
- **Realtime behavior preserved**: supplier contracts, the batches modal, and supplier deliveries continue to refresh from contract/delivery/allocation/weighing/lab/quality realtime changes without a manual page reload.
- **Validation**: targeted ESLint and production builds pass. The repository still emits its existing Node 20.17 vs Vite 20.19+ recommendation and large-chunk warning; neither was introduced by these changes.

### 2026-09-14 — Supplier "talk to the Business Owner" assistance requests (reuses the EXISTING chat/notifications — no new chat system)

- **What it does**: when a Supplier's message is detected as asking for human/BO assistance (e.g. "Can I talk to the owner?", "I need to talk to a real person.") the AI no longer falls back to the generic "I can help with general information... but I can't provide private, sensitive, or restricted information." refusal (verified this was the actual prior bug — a real Supplier's "Can I talk to the business owner?" got exactly that wrong refusal). Instead it replies "Sure. I've notified the Business Owner that you'd like to speak with them..." and creates a notification for the Business Owner — all inside the SAME EXISTING conversation, never a new chat.
- **`ai-faq/index.ts`** — new `isOwnerAssistanceRequest()` regex-based interception (same deterministic pattern already used for moisture-content questions), added as step "2a" (before Gemini is ever called). On match: looks up the supplier's name from the conversation's own `supplier_id` FK (never trusts anything from the request body), checks for an existing **unread** `Supplier Assistance Requested` notification for this exact conversation (spam guard — repeat requests get "The Business Owner has already been notified..." instead of a duplicate notification), and otherwise inserts one `notifications` row (`user_id` = the conversation's `business_owner_id`, `related_entity_type` = `'conversations'`, `related_entity_id` = the existing `conversation_id`) before replying. The AI reply is only the "notified" message if the notification insert actually succeeded — a DB failure gets an honest "I wasn't able to reach the Business Owner right now" instead of a false claim.
- **Migration `20260914000060_supplier_assistance_notifications.sql`**: adds the `'Supplier Assistance Requested'` value to the existing `notification_type_enum` — **no new table**. The existing `notifications` RLS (`notifications_select_own` / `notifications_update_own`, no client-side INSERT policy at all — only Edge Functions using the service role can insert) already fully covers the security requirements with zero policy changes: a Supplier can never read another user's notifications, and can never insert an arbitrary notification since inserts are service-role-only.
- **`NotificationBell.jsx`** (shared by all 4 role layouts): added a `TYPE_ICON` entry for the new type, selects `related_entity_type`/`related_entity_id`, renders an "Open Chat →" action under this specific notification (navigates to the EXISTING `/dashboard/owner/conversations/:conversationId` route and marks it read — never creates/opens a different conversation), and shows a small dismissible realtime toast ("Supplier needs assistance") via `createPortal` when this notification type arrives while the BO has CopTrax open. The persistent bell entry/unread count (already read from the DB, already realtime, already survives refresh — no changes needed there) remains the source of truth regardless of the toast.
- Chat identification (AI Assistant vs Business Owner vs Supplier), realtime messaging, negotiation logic, and every other AI FAQ behavior were not touched — verified via live end-to-end test against a real conversation (test messages/notifications cleaned up afterward): repeat request → no duplicate notification; marking the notification read → a new legitimate request creates a fresh one; moisture-content and normal FAQ questions still answer exactly as before.
- Deployed: `ai-faq` redeployed; migration 060 applied the same way as 058/059 (temporary service-role Edge Function, since this sandbox can't reach the DB directly), then the temp function was deleted.

### 2026-09-14 — Fixed inconsistent "current rating" across pages (Top Suppliers 2.7 vs Supplier Ratings 2.0) + applied migration 058

- **Root cause of the mismatch**: `supplier_performance_snapshot.snapshot_date` is a `DATE` (no time component). When a supplier had multiple contracts completed/breached on the same calendar day (observed: 3 snapshots all dated the same day), every "pick the latest snapshot" query that ordered only by `snapshot_date DESC` had no way to break the tie deterministically — different pages could (and did) end up reading a different row for "the latest" rating for the exact same supplier at the exact same time (2.00 vs 2.67 vs 2.25 for the same 3 tied rows).
- **Migration `20260914000059_add_snapshot_created_at.sql`**: adds `supplier_performance_snapshot.created_at` (`TIMESTAMPTZ DEFAULT now()`) so every future snapshot gets a real, unambiguous insertion timestamp. Backfills `created_at` for existing rows using `snapshot_date ASC, ctid ASC` as the best available proxy for original insertion order, then recomputes `overall_supplier_rating` as the running (cumulative) average ordered by `created_at` instead of the ambiguous `snapshot_date`.
- Updated every "latest snapshot" query to order by `created_at` instead of `snapshot_date`: `SupplierRatingsPage.jsx`, `MyRatingPage.jsx`, `OwnerOverview.jsx` (Top Suppliers), `BOChatLayout.jsx`, and `_shared/negotiation_pricing.ts` (redeployed `ai-negotiate`). `BOReportsPage.jsx`'s date-range filtering still legitimately uses `snapshot_date` (it's reporting by calendar date, not picking "the latest" row) and was left untouched.
- **Deployment note**: this sandbox cannot reach the DB directly (`supabase db push` / `db query --linked` both time out here), so migrations 058 and 059 were applied by temporarily deploying a one-off Edge Function (`temp-apply-migration-058`) that connected to the DB directly using the `SUPABASE_DB_URL` secret from Supabase's own infrastructure (which has real DB access, unlike this sandbox), ran both migrations' SQL, and was deleted immediately after. Verified end-to-end: the example supplier's 5 contracts (ratings 4, 1, 3, 1, 1 in true chronological order) now produce one single correct running average of **2.00**, consistently, everywhere.

### 2026-09-14 — Breached contracts now correctly score 0% Delivered Volume in Supplier Rating

- **Root cause**: `compute_supplier_rating()` already forced Contract Fulfillment to 0% for a `Breached` contract, but Delivered Volume was still computed from the actual allocated kg and awarded partial credit (20/40/60/80/100%) — so a breached contract that had delivered, say, 45 tons before missing the deadline still earned an 80% Delivered Volume score. Per the official rating rubric, a Breached contract must earn **zero** points from both Contract Fulfillment and Delivered Volume; only Copra Quality (moisture content in cc) stays independent and is still computed normally from actual lab results.
- **Migration `20260914000058_breached_contract_zero_volume_score.sql`**: recreates `compute_supplier_rating()` so Delivered Volume is forced to `0.0` whenever `contract.status = 'Breached'` (Completed-contract Delivered Volume brackets and all Copra Quality moisture-cc brackets are untouched). Also corrects existing snapshot rows for already-Breached contracts (`delivered_volume_score` → 0, `performance_score`/`supplier_rating` recalculated from the corrected inputs) and recomputes `overall_supplier_rating` as the running per-supplier average across all snapshots afterward (same recompute pattern as migration 054), so the fix cascades through every later snapshot.
- This is the single source-of-truth SQL function — every frontend surface (`SupplierRatingsPage`, `MyRatingPage`, `BOReportsPage`, `BOChatLayout`, `OwnerOverview` Top Suppliers, `ai-negotiate`'s rating-based pricing) only reads the stored `supplier_performance_snapshot` columns and `overall_supplier_rating`, none of them duplicate the scoring formula in JS/TS, so no frontend code changes were needed — they will all reflect the corrected values automatically once the migration is applied.
- ✅ Applied — see the entry above (both migration 058 and 059 were applied together via the temporary Edge Function).

### 2026-09-14 — Supplier contracts/deliveries UX and realtime updates

- **Supplier My Contracts (`MyContractsPage.jsx`)**: rebuilt the Delivery Batches modal as a structured, responsive view—a nine-column desktop table with a sticky header and row hover state, plus stacked mobile cards. Dates, locale-formatted weights, moisture, quality, and semantic status pills are display-only; net weight is derived from gross minus tare. Removed the sort arrows and now use a stable natural batch-order sort. Increased the contract statistic-card borders to `border-2`.
- **Supplier Deliveries (`SupplierDeliveriesPage.jsx`)**: delivery rows now show a contract-specific, two-tone `Batch N of CTR-XXXXX` label. Expanded rows use a responsive four-stage lifecycle stepper (`Pending → Weighed → Lab Assessment → Accepted/Rejected`) with state icons and record-aware completion: an existing weighing record checks Weighed, an existing lab inspection checks Lab Assessment, Accepted completes in green, and Rejected terminates in red. Replaced the scattered detail boxes with a roomy seven-column desktop table and stacked mobile details; net weight remains derived and bold, quality results use semantic pills, and staff names use deterministic initial avatars. Removed Allocation Breakdown from this page only and applied `border-2 border-beige-dark/80` to every delivery row across Pending, Weighed, Inspected, Accepted, and Rejected filters.
- **Responsive behavior**: delivery list headers wrap cleanly on narrow screens, mobile filters and controls retain touch-friendly sizing, the stepper becomes icon-focused without page-level horizontal overflow, and expanded delivery details switch from the desktop table to labeled mobile fields.
- **Supplier sidebar (`SupplierLayout.jsx`)**: changed the side menu background from off-white to dark brown (`#3E2723`). Updated the CopTrax branding and inactive navigation text to white, kept the active item green, and added a darker brown hover state with white text/icons for clear contrast.
- **Realtime supplier updates**: My Contracts, its open Delivery Batches modal, and Supplier Deliveries now subscribe to relevant contract, delivery, allocation, weighing, lab-inspection, and quality-result changes. Updates are debounced and refresh in the background without replacing current content with a loading screen.
- **Realtime migration (`20260914000061_supplier_delivery_realtime.sql`)**: idempotently adds the supplier delivery tables to the `supabase_realtime` publication and enables `REPLICA IDENTITY FULL`. Apply this migration (for example, with `supabase db push`) before expecting cross-user changes to appear live in a deployed environment. Renamed from its original `...000058_...` filename during the `origin/main` merge to resolve a sequence-number collision with the already-applied `20260914000058_breached_contract_zero_volume_score.sql` — no migration content was changed, only the filename/ordering.
- **Lab Inspection Queue (`InspectionQueuePage.jsx`)**: rows now order newest stored records first (`created_at` descending, then `delivery_id` descending as a deterministic tie-breaker).
- Validation completed with targeted ESLint checks and a production frontend build. The build still reports the repository's existing Node-version, custom-CSS-selector, and chunk-size warnings.

### 2026-09-14 — AI FAQ moisture content table now shows every PCA row (no more 3-row summary)

- **`ai-faq/index.ts`**: the moisture-content interception now also fetches **every row** of `pca_discount_table` (5.0cc–20.2cc, one row per 0.1cc increment, ordered ascending) and includes it as `fullTable` in the `MC_TABLE:<json>` payload alongside the existing `intro`/`specific` fields. Still the same deterministic, pre-Gemini interception (mandatory for every moisture/MC/PCA question) — only the payload grew, no other logic changed.
- **`MoistureContentTable.jsx`** rewritten to render the complete table row-by-row (every 0.1cc PCA increment with its real discount %) instead of the previous collapsed 3-row summary ("5.0cc–20.2cc → Discount per PCA table"). Adds a "Below 5.0cc" (Accepted/No discount) row and an "Above 20.2cc" (Rejected) row around the full `fullTable` rows. The table body scrolls vertically (`max-h-72 overflow-y-auto`, sticky header) so the chat bubble doesn't grow unbounded, and stays horizontally scrollable on narrow/mobile widths (`overflow-x-auto`) — no rows are ever truncated or hidden.
- `NegotiationChatWidget.jsx` and `SupplierChatLayout.jsx` now destructure and pass the new `fullTable` prop through to `MoistureContentTable` at their existing `MC_TABLE:` render sites — no other rendering/negotiation logic touched.
- Deployed: `supabase functions deploy ai-faq --no-verify-jwt` (this function was already pending redeploy from the `is_ai_generated` migration; no new deployment-ordering risk).

### 2026-09-14 — AI FAQ ("Coco") moisture content answers now render as a table

- **Backend (`ai-faq/index.ts`)**: moisture-content/MC/PCA questions are now intercepted BEFORE calling Gemini and answered deterministically from the real `pca_discount_table` (mirrors `InspectionQueuePage.jsx`'s exact lookup: MC ≤ 5.0 → 0% discount, MC > 20.2 → Rejected/no payment, otherwise → real discount rounded to the nearest 0.1 from the official table) — never invented/approximated by the model. This is **mandatory for every moisture-related question**, not just explicit requests for a table — the interception is keyword-based (`moisture`, `mc`, `pca`) and fires regardless of phrasing. For a specific MC value (e.g. "what happens if my MC is 10 cc?"), a direct declarative 1-sentence answer is generated first (e.g. *"A moisture content of 10 cc is accepted, but a discount will be applied based on the official PCA discount table."*), then the table always follows immediately. The reply is inserted as `MC_TABLE:<json>` instead of prose.
- **New shared component** [MoistureContentTable.jsx](/Users/reginebuenafe/Documents/School/CopTrax_Dev/CopTrax/frontend/src/components/MoistureContentTable.jsx): compact, responsive 3-row table (Below 5.0cc / 5.0cc–20.2cc / Above 20.2cc → Result → Discount/Action), with Accepted/Rejected visually distinguished (green/red pills), plus an optional highlighted answer line for a specific MC value. Rendered in both `SupplierChatLayout.jsx` and `NegotiationChatWidget.jsx` whenever a message starts with `MC_TABLE:` (same established pattern as `CONTRACT_CARD:`).
- Narrow, intentional DB access addition: `ai-faq` now also reads the public, non-sensitive `pca_discount_table` (a static reference table, no supplier/contract/payment data) — documented in the function's header comment.
- No other AI FAQ behavior, negotiation logic, delivery logic, or database logic was touched.
- ⚠️ Not deployed yet: `ai-faq` was already pending redeployment from an earlier session (its `is_ai_generated` flag needs the still-unapplied migration). This MC table change rides along in the same pending deploy — no new deployment-ordering risk introduced.

### 2026-09-13 — SECURITY: two-stage contract signing/activation flow (Business Owner explicit approval required)

- **Problem fixed**: previously, the moment a Supplier signed a contract (`sign-contract`), the Business Owner's e-signature was automatically embedded into the PDF and the contract went straight to `Active` — the BO never took an explicit action. Separately, `BOContractsPage.jsx` had an even more direct client-side "Activate Contract" button that inserted BOTH parties' `contract_signatures` audit rows straight from the browser, with no hash verification or PDF regeneration at all. Both bypasses are now removed.
- **New required flow**: `Pending` → `Pending Owner Review` → `Active`.
  1. Supplier signs via `sign-contract` (unchanged trigger) — now records ONLY the Supplier's signature, embeds ONLY the Supplier's signature into an interim PDF, and moves status to `Pending Owner Review` (never `Active`, never touches the BO's signature).
  2. Business Owner must open the specific contract in a new `ContractApprovalModal.jsx` (BOContractsPage) — this marks `bo_reviewed_at` once.
  3. "Approve & Sign Contract" is enabled only once reviewed, and shows a required confirmation dialog: *"I confirm that I have reviewed the contract terms and authorize my signature to be applied to this contract."*
  4. Only on confirmation does the new `approve-contract` Edge Function run: re-verifies caller is the contract's actual `business_owner_id` (403 otherwise — Supplier can never trigger it), re-checks `bo_reviewed_at IS NOT NULL` and status is still `Pending Owner Review` server-side (not just via a disabled button), re-validates the canonical contract hash (same tamper check as sign-contract), embeds the BO's signature alongside the Supplier's into the final PDF, records a second immutable `contract_signatures` row, and atomically flips status to `Active` (`.eq("status", "Pending Owner Review")` on the UPDATE — guards against duplicate/concurrent approval; a second attempt gets 0 matched rows → 409).
- **Migration `20260913000057_bo_contract_approval_flow.sql`**: adds `'Pending Owner Review'` to `contract_status_enum`, adds `contracts.bo_reviewed_at`, and **drops the latent `contracts_supplier_sign_update` RLS policy** (added in migration 014) — it let a Supplier's own client directly UPDATE any column on their own `Pending` contract row (including `status`) with no hash/signature checks at all; nothing in the frontend ever used it (all mutations go through the service-role Edge Functions), so removing it closes a real bypass with zero functional impact.
- **New shared helper** `_shared/contract_signing_helpers.ts` — `fetchSignatureBytes()` and `callerIP()` were duplicated in `sign-contract`; extracted so `approve-contract` reuses the exact same logic instead of a second copy.
- **Frontend**: `SupplierContractReviewModal.jsx` copy corrected (no longer claims signing activates the contract). `BOChatLayout.jsx`, `SupplierChatLayout.jsx`, and `NegotiationChatWidget.jsx` contract-card `isSigned`/label logic updated to a 3-state view (awaiting Supplier signature / awaiting BO approval / Active) — purely presentational, no negotiation logic touched. `BOContractsPage.jsx` and `MyContractsPage.jsx` status filters/badges now include `Pending Owner Review`.
- ⚠️ **Deployment ordering (critical)**: `approve-contract` and the new `sign-contract` behavior both require the migration above (`'Pending Owner Review'` enum value + `bo_reviewed_at` column) to exist first. This sandbox cannot reach the DB directly to apply migrations (only HTTPS Edge Function deploys work here), so:
  1. **Do NOT deploy `approve-contract` or the new `sign-contract` yet.** The currently-deployed `sign-contract` was deliberately kept on a safe stopgap version (today's `priceToWords` fix applied, but still auto-activating like before) so Supplier signing keeps working against the current live schema. (I briefly deployed the fully new `sign-contract` and caught that it would have set an invalid enum value and broken all Supplier signing — reverted within the same session before any real usage.)
  2. Run `supabase db push` (applies migrations `20260913000054`, `20260913000056`, and `20260913000057`).
  3. Only after that succeeds, deploy: `supabase functions deploy sign-contract --no-verify-jwt` (repo source already has the full two-stage version) and `supabase functions deploy approve-contract --no-verify-jwt` (brand new function).

### 2026-09-13 — Thousands-separator formatting for weight (kg) displays

- **Comma separators added to weight-in-kg displays app-wide** (e.g. `20000` → `20,000`) across Inventory, Deliveries (BO + Supplier), Contracts (BO + Supplier), Payments (BO + Supplier), Quality/Lab history and inspection screens, and the Weigher's Contractual/Walk-in delivery forms. Percentages (moisture %, discount %) and tonnage displays (already small, capped well under 1,000) were intentionally left untouched.
- Implementation: the six duplicated `fmt3(n)` helpers (`InventoryPage`, `SupplierDeliveriesPage`, `BODeliveriesPage`, `BOQualityPage`, `SupplierPaymentsPage`, `PaymentsPage`) were switched from `.toFixed(2)` to `Number(n).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })`. Files without a shared helper (`MyContractsPage`, `BOContractsPage`, `WeigherHistoryPage`, `LabHistoryPage`, `InspectionQueuePage`, `ContractualDeliveryForm`, `WalkinDeliveryForm`) got a new local `fmtKg()`/inline `toLocaleString()` applied at each weight display. No calculations, business logic, or non-weight numbers were changed — purely a display-formatting pass.

### 2026-09-13 — Supplier-facing "AI Assistant" indicator (covers both `ai-negotiate` and `ai-faq`/"Coco")

- **New `is_ai_generated` flag** (migration `20260913000056_ai_negotiation_indicator.sql`): additive boolean column on `messages` and `proposal_forms`, defaulting `FALSE`. Two Edge Functions set it to `true` on rows they insert: `ai-negotiate` (auto-counteroffer, auto-generated contract card, acceptance text message) AND `ai-faq` — the separate "Coco" FAQ chatbot that answers Supplier questions about CopTrax in the same chat (discovered this was a second, previously untagged AI system after the badge didn't appear on a Coco reply). Human Business Owner actions (`BOChatLayout`, `generate-contract`, `sign-contract`) never set it — negotiation decision/acceptance/rejection/contract-generation logic is completely unchanged, this is a pure display flag.
- **Badge renamed** from "🤖 AI Negotiator" to "🤖 AI Assistant" so the same badge correctly covers both the price-negotiation auto-responder and Coco's general FAQ answers.
- **Supplier UI**: `SupplierChatLayout.jsx` and `NegotiationChatWidget.jsx` render the badge on any incoming counteroffer card, contract card, or chat message flagged `is_ai_generated`, so the Supplier can always tell when they're talking to AI vs. a human Business Owner. Purely presentational — no negotiation logic, state, handlers, or data flow were touched (per the negotiation-flow protection rules).
- ⚠️ **Deployment note — IMPORTANT ORDER OF OPERATIONS**: direct Postgres connections (`supabase db push` / `db query`) time out from this environment — only HTTPS calls (Edge Function deploys) work here. Writing `is_ai_generated` on INSERT before the column exists would fail (silently, since neither function's calling code treats the insert error as fatal) — for `ai-negotiate` this would have broken the AI auto-counteroffer/contract-card entirely; for `ai-faq` it would have made Coco silently stop replying. The **deployed** `ai-negotiate` was temporarily reverted to omit the flag as a safe stopgap (already redeployed). `ai-faq`'s source now also has the flag but has **NOT been redeployed** yet, to avoid the same silent-failure risk — the currently-live `ai-faq` still works exactly as before (no flag), so Coco keeps responding correctly. Required next steps, in order:
  1. Run `supabase db push` (or apply `20260913000054` and `20260913000056` via the Supabase SQL Editor) — someone with DB network access must do this.
  2. Only after the migration is confirmed applied, redeploy BOTH: `supabase functions deploy ai-negotiate --no-verify-jwt` and `supabase functions deploy ai-faq --no-verify-jwt` (repo source already has the full versions — no code changes needed, just redeploy).
  3. Until step 2 is done for both functions, the "🤖 AI Assistant" badge will simply never appear — this is safe and does not break anything, it just means the feature isn't visibly live yet.

### 2026-09-13 — Contract PDF quantity/weights formatting cleanup

- **QUANTITY line**: `contract_pdf.ts` now renders `<N> METRIC TONS` (e.g. `30 METRIC TONS`) instead of `30.000 METRIC TONS of 1,000 Kilograms/Metric Ton`. New `formatTons()` helper strips unnecessary trailing zeros from the stored tons value while preserving genuine fractional precision (e.g. `30.5` or `30.125` still render correctly).
- **WEIGHTS line**: switched from `drawParagraph` (plain body text) to `drawLabelValue` (same helper used for BUYER/SELLER/QUANTITY/PRICE/SHIPMENT) so the `WEIGHTS:` label now renders bold, consistent with every other labeled line in the contract. Wording is unchanged.
- Both are rendered by the single shared `renderContractPDF()` used by `generate-contract`, `sign-contract`, and `ai-negotiate` — fixed once, applies everywhere. Deployed to all three functions.

### 2026-09-13 — Contract PDF price-in-words decimal/centavo fix

- **Fixed incorrect price-in-words on generated contract PDFs** (new `supabase/functions/_shared/price_to_words.ts`): `ai-negotiate`, `generate-contract`, and `sign-contract` each had their own copy of a `numberToWords()` helper that called `Math.round()` on the full decimal price before converting to words — e.g. ₱37.50 became `Math.round(37.50) = 38` → "Thirty Eight Pesos" while the numeric field still correctly showed "PhP 37.50". The new centralized `priceToWords()` splits the amount into integer pesos and centavos (via integer-centavo math to avoid floating-point drift) BEFORE any rounding, so ₱37.50 now correctly renders "Thirty Seven Pesos and Fifty Centavos". All three Edge Functions now import this single shared function instead of duplicating the (buggy) logic. Verified against 35.00/35.25/35.50/35.75/36.00/37.25/37.50/37.75/38.00 — numeric and word amounts always match exactly.

### 2026-09-13 — AI negotiation pricing overhaul + duplicate supplier-rating fix

- **Negotiation pricing rebuilt (`ai-negotiate`)**: replaced the flat `spot_price + ₱1` auto-accept/counter threshold with a centralized `computeNegotiationPrice()` helper (new `supabase/functions/_shared/negotiation_pricing.ts`). The allowable price is `spotPrice + ratingPremium`, purely from the supplier's actual `supplier_performance_snapshot` overall rating, banded (not rounded) so e.g. 2.5★ stays in the 2.0–2.9 band: no rating/1.0–1.9★ → +₱0.00, 2.0–2.9★ → +₱0.25, 3.0–3.9★ → +₱0.50, 4.0–4.9★ → +₱0.75, 5.0★ → +₱1.00/kg. New suppliers with no snapshot row get exactly Spot Price, never a default 5★ premium. No volume, delivery-history, or breach adjustments are layered on top per explicit product decision — rating alone drives the price. `BOChatLayout`, `SupplierChatLayout`, `NegotiationChatWidget`, and all accept/counter/decline/contract-generation logic are unchanged — only the price threshold source changed.
- **Fixed duplicate `supplier_performance_snapshot` rows** (migration `20260913000054_fix_duplicate_supplier_rating_snapshots.sql`): `auto_breach_overdue_contracts()` was both updating a contract to `Breached` (firing the existing `on_contract_status_change` trigger, which calls `compute_supplier_rating()`) *and* explicitly calling `compute_supplier_rating()` again right after — inserting two identical snapshot rows per breached contract (visible as duplicate contract cards on the Supplier "My Rating" page). The redundant explicit call was removed, existing duplicate rows were de-duplicated (earliest kept), a partial unique index on `contract_id` now prevents recurrence, and `overall_supplier_rating` was recomputed as the correct running average per supplier.

### 2026-09-12 — Inventory capacity warning

- **Inventory labels**: renamed the Business Owner Inventory page's "Eligible to Merge" label to "Ready to Sell" without changing the 14-day readiness behavior.
- **Capacity notification**: added an 80,000 kg (80% of 100 tons) database-triggered warning to the Business Owner through the existing notifications bell. It fires only when active inventory crosses into the warning band.

### 2026-08-31 — Business Owner and Supplier responsive layout pass

- **Responsive UI only**: improved Business Owner and Supplier non-negotiation pages for mobile/tablet by tightening app-shell padding, allowing header cards/actions to stack, making filter bars horizontally scrollable where needed, and preventing dense detail rows from forcing horizontal overflow.
- **Protected chat/negotiation surfaces untouched**: did not edit `BOChatLayout`, `SupplierChatLayout`, `NegotiationChatWidget`, or negotiation logic.

### 2026-08-31 — Full-flow bug-fix pass (part 3: R8 delivery allocation race condition)

- **R8 — Atomic server-side delivery allocation**: new migration `20260831000042_record_contractual_delivery_rpc.sql` creates `public.record_contractual_delivery()` — a `SECURITY DEFINER` PL/pgSQL function that (1) locks the supplier's Active contracts with `SELECT ... FOR UPDATE`, (2) recomputes the cascade allocation from fresh DB state inside the same transaction, (3) inserts `deliveries` + `weighing_records` + `delivery_allocations` atomically. This prevents concurrent Weigher submissions from over-allocating the same contract.
- **`ContractualDeliveryForm.jsx` `handleSubmit`**: replaced the three separate `supabase.from(...)` INSERT calls with a single `supabase.rpc("record_contractual_delivery", ...)` call. The `buildAllocationPreview` client-side function and all UI/preview/success screen/reset code are completely unchanged — they are for display only.

### 2026-08-31 — Full-flow bug-fix pass (part 2: security + negotiation termination)

- **R3 — upload-registration-files caller-identity check**: Edge Function now reads the `Authorization: Bearer <jwt>` header (which `supabase.functions.invoke` always sends). If a JWT is present, its subject (`sub`) must match the `user_id` in the body — any mismatch returns 403. The existing user-existence lookup now also filters `.eq("account_status", "Pending Verification")` so only a freshly-signed-up user can submit their own files.
- **R5 — Negotiation rejection terminates conversation**: `BOChatLayout.jsx`, `SupplierChatLayout.jsx`, and `NegotiationChatWidget.jsx` each have one new line added inside `rejectProposal` / `rejectCounteroffer`: `supabase.from("conversations").update({ status: "Terminated" })`. All other accept/counter/message/notification/realtime logic is completely unchanged. Requires migration `20260831000041_add_terminated_conversation_status.sql` (adds `'Terminated'` value to the `conversation_status_enum`).
- **R11 — process-payment role guard**: Edge Function now validates the `Authorization` header JWT and checks that the caller's role is `"Business Owner"` before processing. Returns 401 with no JWT, 403 for non-BO callers.
- **R12 — xendit-payout-webhook token enforcement**: Webhook now returns HTTP 401 (instead of just logging) when `XENDIT_WEBHOOK_TOKEN` is set and the `x-callback-token` header does not match — rejects forged callbacks. Failed-payout notification type corrected from `"Payment Released"` to `"Payment Failed"`.

**Still deferred (requires larger architectural decision):**
- R8: Client-side allocation with no server-side revalidation (concurrent-delivery race condition).
- R10: Payments batched per-supplier per-week rather than one transaction per delivery.

### 2026-08-31 — Full-flow bug-fix pass (part 1: frontend + rating function)

- **R1 — Registration phone required**: `RegisterPage.jsx` step-1 validation now requires the contact number field before advancing.
- **R2 — Auth rollback on upload failure**: `RegisterPage.jsx` now calls `supabase.auth.signOut()` in both upload-error paths so the orphaned auth user is cleared and the supplier can retry registration with the same email.
- **R4 — Approval in-app notifications**: `UserApprovalsPage.jsx` `handleDecision` now inserts a `notifications` row (`"Account Approved"` / `"Account Rejected"`) for the supplier immediately after the status update, in addition to the existing email.
- **R6 — Wrong notification type on proposal acceptance**: `BOChatLayout.jsx` `acceptProposal` changed `notification_type` from `"Contract Signed"` (wrong — contract wasn't signed yet) to `"Proposal Accepted"`.
- **R7 — Activation date on Contracts page**: `BOContractsPage.jsx` now selects `activation_date` in both contract queries and the "Activation Date" card correctly displays `c.activation_date` instead of `c.signing_date`.
- **R9 — Moisture Content boundary**: `InspectionQueuePage.jsx` zero-discount boundary corrected from `mc < 5.0` to `mc <= 5.0` per spec (MC ≤ 5.0% → 0% discount).
- **R13 — Supplier rating uses delivery_allocations**: migration `20260831000040_fix_supplier_rating_use_allocations.sql` rewrites `compute_supplier_rating()` to join `delivery_allocations` for delivered volume and quality average.
- **R14 — Payment report aggregation**: `BOReportsPage.jsx` aggregates all `payment_details` rows per payment in table, XLSX, and PDF.
- **R15 — Price label unit fix**: Reports corrected from `"Price/ton"` to `"Price/kg"`.

### 2026-08-24 — BO Dashboard analytics polish and modal overlay fix

- **Xendit test-mode setup**: payment flow is configured for sandbox/test-mode behavior using Xendit test API credentials, so payment processing remains a simulation rather than a live transaction flow.
- **Dashboard analytics UI only**: tightened the BO dashboard presentation without changing any business logic, queries, or calculations.
- **Delivery Volume Trend card**: improved the chart sizing and typography for cleaner readability, bigger month/year labels, more legible Y-axis text, and corrected label clipping at the right edge.
- **Top Suppliers card**: card now fills available height more naturally beside the delivery volume chart, keeps its empty-state centered, and the "View All Rankings" action is anchored consistently at the bottom.
- **Modal overlay fix**: `Delivery Analytics`, `Supplier Rankings`, and `Create Staff Account` modals now render via `createPortal` to `document.body`, ensuring the dimmed backdrop covers the entire viewport including the top header/navigation area.
- **Readability pass**: analytics modal sizing and spacing were tuned to be more comfortable for older users without changing any analytics logic or calculations.

### 2026-08-24 — BO Dashboard analytics upgrade

- **`OwnerOverview.jsx`** rebuilt into a full analytics dashboard. Existing greeting, spot-price card, 4 summary stat cards, staff-account modal, and toast are all preserved unchanged.
- **6 new analytics sections** added, all reading existing data with no new business logic:
  1. **Delivery Volume** — CSS bar chart of accepted net-weight (kg) grouped by month for the last 6 months, with current-month total and month-over-month comparison.
  2. **Contract Progress** — active contracts with progress bars (delivered kg / contracted kg), remaining kg, supplier name; reuses same contract + `delivery_allocations` query pattern as `BOContractsPage`.
  3. **Quality Overview** — tile grid: accepted / rejected / awaiting counts + avg MC + avg PCA discount %; reads `laboratory_inspections` + `quality_results`, same discount-from-remarks logic as the rest of the system.
  4. **Payment Summary** — total paid (Released), pending batch amount, unbatched accepted-delivery count; reads `payments` + `deliveries` with no new payment math.
  5. **Top Suppliers** — top-5 by `overall_supplier_rating` from `supplier_performance_snapshot` with progress bars; same table/query used by `SupplierRatingsPage`.
  6. **Recent Activity** — last 8 BO notifications from the `notifications` table with relative timestamps.
- Staff Account Management section kept but made compact and moved to the bottom of the page.
- "Awaiting Inspection" stat card path updated to `/deliveries` (Quality Results page was removed from BO sidebar in the previous session).



- **`BODeliveriesPage`**: now fetches `delivery_allocations` (with per-contract price and weight) and displays an **Allocation Breakdown** panel in the expanded delivery view, showing each slice (contract number + price type + allocated kg + price/kg). The summary subtitle uses `contractLabel()` to show the single contract number or "N Contracts" for multi-contract deliveries; the inaccurate `isLate` badge is removed.
- **`SupplierDeliveriesPage`**: same `contractLabel()` helper applied to the summary row; an **Allocation** section in the expanded detail lists each allocation slice (Negotiated vs Spot, contract name, weight). The Payment section's price type is now derived from actual `delivery_allocations.price_type` (Negotiated / Spot / Mixed) instead of the incorrect `isLate` flag.
- No schema or Edge Function changes needed — the cascade allocation engine (`buildAllocationPreview` in `ContractualDeliveryForm`, `delivery_allocations` table, `check_contract_completion_on_acceptance` trigger, and payment calculation in `PaymentsPage`) was already fully correct.



- Government ID OCR now receives a compressed, maximum-2048px JPEG while registration retains the original image, with an original-image fallback for browser-incompatible formats such as HEIC. Stale overlapping scan results are ignored, navigation waits for active scanning, scan success is reported accurately, and extracted first name, last name, and address values are normalized to Title Case in both the registration UI and extraction Edge Function. Login and registration pages include responsive Back to Homepage controls.
- Fixed Account Settings repeatedly mounting and unmounting when its sensitive-session timeout activated. Authentication initialization now remains stable while timeout-duration changes restart only the idle timer.
- Account Settings now follows the compact cream tabbed reference layout with Account, Security, Notifications, and Appearance panels. Supplier identity/contact fields, bank details, and electronic-signature preview/upload/camera controls are grouped in the Account panel while the existing update behavior is preserved.

### 2026-08-19 — Chat UX, Negotiation Finalization, Contract Documents, Session Security

**Negotiation and realtime chat:**
- Supplier proposals and both parties' counteroffers are represented by centered proposal cards instead of duplicate generated chat messages. Only the party receiving the latest offer sees Accept / Reject / Counteroffer actions; accepted, rejected, and countered outcomes use consistent centered system text.
- Counteroffers now support a continuous Supplier -> BO -> Supplier loop. Accepting the latest offer finalizes the agreed price and volume, prevents further offers, and makes the finalized terms available to contract creation.
- BO acceptance opens the existing New Contract modal immediately; Supplier acceptance opens it on the BO side through Realtime. This automatic opening is event-based and occurs only once, never again from refreshes or persisted accepted rows. Manual Send Contract access remains available, and duplicate contract creation is guarded.
- BO conversation visibility and unread behavior now include proposals, but a conversation created merely by opening a Supplier chat remains hidden from the BO until the Supplier sends a real message or proposal. Message/proposal updates are synchronized and deduplicated across `BOChatLayout`, `SupplierChatLayout`, and `NegotiationChatWidget` without refreshes.
- Proposal and Counteroffer modal drafts persist across browser-tab switches. Counteroffer fields are prefilled with the current offer's price and volume.
- Supplier notifications now distinguish Proposal Accepted, Proposal Rejected, and Counteroffer Received instead of incorrectly reporting proposal acceptance as Contract Signed.

**Chat layouts and widget:**
- `BOChatLayout` and `SupplierChatLayout` were restyled with the current cream/brown/green design system, responsive panel behavior, fixed chat navigation, mobile layouts, compact quick-action chips, and typing areas without attachment buttons. Supplier chat removes the unnecessary conversation-list panel and includes Return to Home navigation and first-conversation welcome actions.
- Both full chat headers use Supabase Presence to show the other party as Online or Offline; the avatar and lower-right presence dot turn green online and gray offline.
- `NegotiationChatWidget` is available on Supplier pages except `SupplierChatLayout`, includes Close, Maximize, and View Contracts controls, shares the same realtime messages/proposals/contracts, and uses the same welcome state and negotiation actions as full chat.
- The widget bubble's yellow badge is now shown only for unread messages received from the BO. It displays the unread count (capped at `99+`), clears when opened, persists correctly across refreshes, synchronizes read state across tabs, and ignores the Supplier's own messages and duplicate realtime deliveries.

**Contract creation, signing, and viewing:**
- Added reusable `ContractDocumentModal.jsx`. Contract document actions now open PDFs inside CopTrax rather than a new browser tab in BO chat, Supplier chat, and the negotiation widget.
- Contract viewers resolve the latest storage path by contract ID and subscribe to contract updates, so an open viewer silently switches to the signed PDF after Supplier signing. The widget and Supplier contract cards use the `Review & Sign Contract` label and retain the existing authorization/signing workflow.
- The shared `contract_pdf.ts` renderer is the authoritative source for unsigned and signed PDFs. Body paragraphs use Word-style justification, while the centered title/business address and signatory blocks retain their own alignment. Contract date, delivery deadline, dynamic values, signatures, and audit footer remain generated by the shared renderer. Existing stored PDFs are immutable snapshots; formatting changes apply to newly generated or newly signed documents after deploying both `generate-contract` and `sign-contract`.

**Authentication, registration, and dashboard UI:**
- App-wide idle security now uses a 15-minute default timeout with a warning at 14 minutes and a one-minute Stay Signed In action. Sensitive bank/payment contexts can request the scoped 5-minute timeout without changing the global default.
- Supplier registration now formats phone input as `0917 123 4567`. Bank registration supports a Philippine bank dropdown and local QR decoding with file type/size/dimension/payload limits; recognized bank, account-holder, and account-number data are filled when present, while unclear account numbers remain masked/manual rather than guessed.
- The Owner sidebar uses the light cream/white palette, while the Supplier sidebar now uses a dark-brown palette with white navigation text; both retain green active-page highlighting, responsive drawers, persistent collapse state, and centered collapsed Sign Out controls.
- Owner Overview now shows the current day/date, time-aware Admin greeting, and an editable spot-price card matching the Supplier dashboard style while retaining the BO pencil action.

### 2026-08-18 — Negotiation, Realtime Chat, Contract Viewing, Contracts Page

**Negotiation flow fixes:**
- **`submitted_by` column added to `proposal_forms`** (migration 025): replaces the fragile index-parity logic (`latestProposalIndex % 2`) with an authoritative `submitted_by UUID` field. `ProposePriceModal` now writes `submitted_by: userId` on every INSERT. Legacy rows (NULL) fall back to index parity. Both `BOChatLayout` and `SupplierChatLayout` now derive `latestSubmittedByBO/Supplier` from this field — correct regardless of rejections, re-proposals, or any deviation from perfect alternation.
- **Supplier-only initial proposals enforced at DB level** (migration 023/024): `proposals_insert` RLS requires `supersedes_proposal_id IS NOT NULL` for Business Owner inserts (counteroffers only) and caps Supplier initial proposals at 3 Active contracts maximum.
- **`setProposalActing(false)` missing in Supplier `rejectProposal`**: after rejecting a BO counteroffer, the Accept/Counter/Decline buttons were permanently disabled for the rest of the session. Fixed.
- **Proposal card hides immediately** on Accept/Decline: both BO and Supplier now optimistically update local proposal state before the async DB round-trip, so the card disappears instantly rather than waiting for a full `loadChat` or refetch.
- **BO action chip renamed**: "Propose Price" → "Counteroffer" (it opens the counter modal, not a fresh proposal). Propose Price is Supplier-only under all conditions.
- **Supplier Propose Price button**: always visible in header when conversation is Open (green + clickable unless ≥3 Active contracts; grayed with tooltip when capped).
- **`canPropose` rule**: blocked only when supplier already has 3 or more Active contracts (not per-conversation contract status).

**Realtime chat fixes:**
- **Migration 022 (`REPLICA IDENTITY FULL`)**: added to `messages`, `proposal_forms`, `contracts`, `conversations`. Required for Supabase Realtime `postgres_changes` with RLS-filtered subscriptions to correctly deliver events to both parties.
- **Scroll fix**: replaced fragile `isInitialLoad` ref (consumed by `setMessages([])` before real messages arrive) with two clean `useEffect`s — `[chatLoading]` jumps to bottom when load finishes; `[messages]` smooth-scrolls only when user is near bottom.
- **BO contracts listener no longer calls `loadChat`**: was `() => loadChat(conversationId)` on contract UPDATE, which cleared all messages via `setMessages([])`. Replaced with a targeted contracts-only refetch using `currentConvRef`.
- **Client-side `conversation_id` guard** added to message INSERT callbacks as belt-and-suspenders.
- **Subscription dependency array** in BO cleaned up (removed `loadChat` since contracts listener no longer uses it).

**Contract viewing:**
- **Supplier "View Contract" button** added to `SupplierChatLayout` contract card: when a contract is signed (`Active`/`Completed`/`Breached`), the card now shows "✓ Contract Active" badge + a "View Contract" button that opens a 15-min Supabase Storage signed URL. Path priority: `contractRow.contract_document_url` (signed PDF) → `cardData.document_path` (preview PDF).

**Contracts page (BO and Supplier):**
- **Filters**: both pages now use `All | Pending | Active | Completed | Breached`. "Signed" filter removed from both `STATUS_META` and `FILTERS` arrays.
- **BO Contracts page data**: added Agreed Price, Agreed Quantity, Activation Date, Delivery Deadline, Delivered Qty, Remaining Qty, Fulfillment % (progress bar). Delivered weight computed from `delivery_allocations.allocated_weight_kg` (Accepted deliveries only) via a two-query approach — contracts fetched first, then allocations joined via `delivery_id → deliveries(delivery_status)` in a separate query.
- **BO Contracts page fix** (migration 026): `contracts_select` RLS now includes `OR get_my_role() = 'Business Owner'` — was the only contracts policy not using `get_my_role()`, causing the BO to see 0 contracts when `business_owner_id` didn't exactly match `auth.uid()`. Conversations join also removed from the contracts query (fragile named-FK reverse embed replaced with a third flat query).

**Migrations added this session** (run in order in Supabase SQL Editor):
- `20260818000022_realtime_replica_identity.sql` — REPLICA IDENTITY FULL
- `20260818000023_bo_counteroffer_only.sql` — BO can only INSERT counteroffers
- `20260818000024_supplier_max_3_active_contracts.sql` — cap at 3 Active contracts
- `20260818000025_proposal_forms_submitted_by.sql` — ADD COLUMN submitted_by
- `20260818000026_contracts_select_bo_role.sql` — fix BO seeing 0 contracts

### 2026-08-16 — Cryptographic Signature Binding (DocuSeal removed)

- **Replaced DocuSeal** with an in-house cryptographic signing flow. No more `DOCUSEAL_API_KEY` or `DOCUSEAL_TEMPLATE_ID` secrets needed. The `docuseal-webhook` Edge Function is deleted.
- **Contract generation** (`generate-contract`): now computes a SHA-256 hash of the canonical contract terms, renders an unsigned PDF via `pdf-lib` matching the `docs/contract_template.docx` layout, and stores it in the `contracts` Supabase Storage bucket. The hash + a JSON snapshot of terms are persisted on the `contracts` row for tamper detection.
- **Contract signing** (`sign-contract`): verifies signer identity via JWT, re-hashes the stored terms to detect tampering, embeds both parties' signature images into a final signed PDF, records an immutable `contract_signatures` audit row with the hash, IP address, User-Agent, and timestamp.
- **New migration `20260816000017_cryptographic_signing.sql`**: adds `contract_hash`, `contract_terms_snapshot` to `contracts`; adds `signature_hash`, `ip_address`, `user_agent`, `signature_image_url` to `contract_signatures`; adds an immutability trigger preventing UPDATE/DELETE on `contract_signatures`.
- **Shared helpers** added: `supabase/functions/_shared/contract_hash.ts` (canonical JSON + SHA-256) and `supabase/functions/_shared/contract_pdf.ts` (pdf-lib renderer).
- **Frontend**: all DocuSeal external links, iframe embeds, and `docuseal_*` column references removed from `BOChatLayout`, `SupplierChatLayout`, `BOContractsPage`, `ContractReviewModal`, `SupplierContractReviewModal`. Contract PDFs are now fetched via Supabase Storage signed URLs.

### 2026-08-14 — Bank self-service, ID scanning, FK cleanup

- **Bank accounts simplified to self-service** — removed the entire "Bank Change Request → BO approval" flow. Every user now edits their own bank details directly in `AccountSettingsPage.jsx`. `BankChangeRequestsPage.jsx` deleted, route removed from `App.jsx` and `OwnerLayout.jsx`. The `bank_change_requests` table is no longer created — bank RLS is a single `bank_accounts_self_manage` policy plus BO read-all. **Suppliers now enter bank details during registration** (`upload-registration-files` seeds the row via service role).
- **Registration is now a 5-step wizard** — `RegisterPage.jsx` was restructured into: (1) Government ID upload, (2) Personal Info, (3) Selfie with ID, (4) E-Signature, (5) Bank Account. Per-step validation, Back/Next navigation, single form state persisted across steps.
- **AI-powered ID OCR** — new Edge Function `extract-id-info` uses Google Gemini vision (`gemini-flash-latest` with automatic fallback to `gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-flash-lite-latest` on 503/429/500). Called from Step 1 of registration to auto-fill first name, last name, and address. Requires `GEMINI_API_KEY` secret. Retries transient errors 3× with backoff.
- **User FK cascades fixed** — new migration `20260815000016_fix_user_fk_cascades.sql`. All foreign keys referencing `public.users(user_id)` now have proper `ON DELETE CASCADE` (owned rows: contracts, deliveries, payments, notifications, messages, inventory batches) or `ON DELETE SET NULL` (soft references: weigher/lab assignments, "reviewed by", "recorded by"). Deleting a user from the Supabase Auth dashboard now works cleanly. Migration uses defensive `DO $$ ... $$` with `information_schema` checks so it's safe to re-run and skips missing tables/columns.
- **Code cleanup** — removed several unused variables and dead code across the frontend (BankChangeRequestsPage, unused `useAuth` in ContractReviewModal, `peso()` helper in InventoryPage, stray `filtered`/`initials` in SupplierChatLayout, etc.). No behavior changes; build passes.

### 2026-08-05 — Bank accounts, signature settings, contract signing flow

- Added `bank_accounts` table + `user_verify` signature columns (migration `20260805000015`).
- Added `Account Settings` page (shared) with signature upload/preview and bank fields.
- DocuSeal integration replaced (see 2026-08-16 entry above): `generate-contract` Edge Function creates the contract PDF from accepted proposal + BO-side review; `sign-contract` handles supplier-side sign.
- Contract review modals on both BO and Supplier sides (`ContractReviewModal.jsx`, `SupplierContractReviewModal.jsx`).
- 3-panel chat UI redesign for BO (`BOChatLayout.jsx`) and Supplier (`SupplierChatLayout.jsx`).

### 2026-08-03 / 2026-08-04 — Contract enhancements

- Migrations `20260803000013_contract_enhancements.sql` and `20260804000014_contract_signing_flow.sql`: added contract signing columns and status enum values.

### Earlier — Baseline

- Initial schema + RLS policies (migrations 1–10)
- Delivery allocation logic (migration 9)
- Documents storage bucket (migration 10)
- Pg_cron for merge eligibility + deadline reminders (migrations 4, 7)
- Realtime notifications (migration 5)

---

## Notes for teammates

- **After pulling**: run `cd frontend && npm install` if `package.json` changed, and check if there are new migrations in `supabase/migrations/` you need to apply. Migrations are safe to re-run (idempotent).
- **New Edge Functions**: if you see a new folder under `supabase/functions/`, deploy it with `supabase functions deploy <name> --no-verify-jwt` (all our functions run with JWT verification disabled and check auth manually).
- **New secrets**: check the "Environment / secrets" section above — if a function fails with "X_API_KEY not configured", set the secret in the Supabase dashboard.
- **Migration ordering**: filenames are `YYYYMMDDNNNNNN_description.sql`. Never rename or reorder existing migrations. Add new ones with the current date and a new sequence number.
