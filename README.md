# Monet Uniform Stock — independent Cloudflare deployment

The independent Cloudflare Worker integration is now implemented. The server verifies Cloudflare Access JWTs with `jose`, rejects spoofed identity headers, and maps only the configured proprietor/staff accounts to server-enforced roles. The browser opens the verified account dashboard and signs out through Cloudflare; it no longer depends on ChatGPT sign-in when built for this deployment.

**Deployment is not yet complete:** configure the Access Application Audience and Worker secrets, deploy to the existing protected Worker, and finish live acceptance checks. The existing Sites app and school data remain separate. Existing Sites backups need a controlled cross-origin migration; copying files alone does not transfer records.

Follow [the Cloudflare deployment guide](docs/CLOUDFLARE_DEPLOYMENT.md) for the exact binding, configuration, commands and remaining steps.

## Local verification

Use Node.js 24:

```sh
npm ci
npm test
npm run build
npx wrangler deploy --dry-run
```

Source provenance: exported from Sites commit `18864c779627367e05a0fcc45461db942ed311f3`, followed by the independent Cloudflare changes tracked in this repository. Runtime secrets, school records and generated outputs are excluded.

## Application and historical implementation notes

# Monet Uniform Stock — simplified register

The current published interface is a simple stock-and-student-collection register. Staff see Dashboard and Collections and can record uniforms actually handed to a student. The proprietor also has Add Stock and Settings, can add uniform items and set low-stock alerts. There are no sales, payment, school-section or approval menus in this interface. Matching items share one quantity card. Uniform sets are excluded from current selections; garments use pieces, while shoes and sportswear use pairs. Girls’ short-sleeve shirts are labelled Blouses and long-sleeve shirts share one total. No uniform sizes are introduced.

`app/stock-app.js`, `app/stock-style.css` and `app/stock-core.js` power the simplified UI and rules. The shared Worker calls `api(...,{simple:true})`, so prior transaction commands are blocked at the API as well as omitted from navigation. Historical modules below remain in the source for data compatibility and backup validation; their old public UI is not the current app.

Existing catalogue IDs, stock balances, original sales, decisions, audit rows and ledger history are preserved. Cards combine matching items as a view, not by rewriting historical records. New collections create `uniformIssues`, and proprietor receipts create `uniformReceipts`; both are audited and committed atomically with their ledger movements. Earlier handovers remain visible as read-only collection history. Existing uncollected reservations remain protected and are excluded from available totals. Only the proprietor sees archived-record counts and can download the full signed school backup. New items use the internal General category without exposing section menus. Backups validate the new records and refuse recovery that would erase them.

# Monet Uniform Sales & Stock

Navy and white school inventory application. Main app records are stored centrally in Cloudflare D1. `/demo/` retains the separate browser-only prototype.

## Original Sites account integration (historical)

In the original Sites deployment, Sites owns individual ChatGPT sign-in and account recovery. The hosting access policy restricts visitors; the application independently authorises each API request. `PROPRIETOR_EMAIL` and `STAFF_EMAIL` are configured as secret runtime settings. On first verified proprietor sign-in, server initialises two fixed account slots and 35 zero-stock catalogue records. Their verified site-specific identity IDs are bound on first login. There is no public registration or browser role switch in the shared app. The proprietor can disable staff API access immediately. Granting staff hosting access is separate and may send an invitation email.

## Storage and consistency

Schema is in db/schema.ts, generated migrations in drizzle/. Core operational state uses a versioned workspace document; members, command deduplication, append-only audit and stock movements are separate tables. All mutations are semantic server commands. D1 batch transactions atomically compare revision, update state, append audit and ledger, and record idempotency keys. Stale competing writes receive HTTP 409 and require review. Transaction documents may later be normalised into dedicated SQL tables as report volume grows.

No browser operational records or sample opening balances are imported automatically. Main catalogue starts with zero stock and unset prices. Badge remains a device-local preference for this stage.

## Build and test

`npm ci` (choose a writable npm cache if needed), `npm run db:generate` after schema changes, `npm test`, `npm run build`. Deployable Worker: dist/server/index.js. Hosting manifest: .openai/hosting.json. Migrations are schema-only, generated with Drizzle, and packaged under dist/drizzle. Runtime must not alter schemas.

## Verification and remaining work

Automated SQLite-backed API tests cover identity, proprietor/staff permissions, revocation, idempotency, optimistic concurrency, transaction rollback, full payment and stock reservations, collection limits and ledger reconciliation. Automated UI flow checks use DOM stubs and do not replace real browser QA. Hosted sign-in and two-device user acceptance remain to verify.

Not school-pilot ready: receipt editing/resubmission and multi-line delivery documents, complete filters and printed collection records, independent deployed penetration test. Managed identity uses ChatGPT accounts, not separate app passwords.

Girls catalogue update: Nursery and Basic pinafores are sold as pairs. Secondary has a separate skirt-and-long-sleeve uniform pair, plus skirts and girls’ long-sleeve shirts in pieces. A bounded, audited, revision-checked data upgrade appends only missing items to existing workspaces; it preserves all existing records and quantities. New additions have zero stock and unset prices.

The root app opens on the school sign-in page with separate Proprietor and Staff options. Each uses dispatch-owned top-level ChatGPT sign-in and a fixed role return path. The selected role never grants permissions; server membership remains authoritative. The private hosting gate may require sign-in before this page. A signed-in account with the wrong role receives account-switch guidance.

Returns: both the shared and sample apps link returns to original collected order lines. Pending claims reserve return eligibility. Proprietor approval increases usable stock for resalable returns only; damaged returns are listed separately. Historical collections and original prices remain unchanged. Returns are audited, CSV-exportable, and do not automatically record refunds or replacements.

Request feedback: My Requests filters submissions by their stored submitter identity, with a legacy email fallback. Approved/rejected decisions remain highlighted until shown to the submitter on My Requests or opened individually. A server command records read state per account so it follows the account across devices; acknowledgements are audited without creating stock movements or noisy activity entries. Staff can correct their own rejected returns into a new linked request; the original decision is immutable and eligibility checks still apply. The sample workspace follows the same flow using its role previews.

Feedback acknowledgements support atomic batches. Opening My Requests acknowledges the feedback visible under its current status filter; Mark all feedback as read includes hidden statuses. Client commands are serialised to avoid competing read acknowledgements and preserve idempotency keys across network retries. Failed read updates remain visible and can be retried.

Exchanges: requests link collected original items to priced replacements and share return eligibility with ordinary returns. Approval requires proprietor access and rechecks replacement stock. Resalable returns enter usable stock on approval; damaged returns stay separate. Equal/lower-priced replacements create a fully funded replacement order using original-price credit. Higher-priced exchanges require explicit confirmation of the exact additional payment, with stock rechecked before reserving. Replacement collection uses the normal partial/complete collection workflow. Exchange credit is not counted as new cash received. A lower-price surplus is recorded as refund due, not falsely marked refunded; refund requests separately track approval and actual payout. All existing records remain intact.

Approval notices: proprietor pages show a persistent pending-request banner with an explicit exchange count. The notification button prioritises pending approvals over the proprietor’s own feedback. Shared records refresh on window focus, visibility changes and every five seconds while visible, with duplicate refreshes coalesced. Refreshes skip open forms and discard stale responses. Approvals includes a manual refresh button. Sample tabs in the same browser profile synchronise stored records while keeping role previews per-tab; saving an outdated sample form is blocked.

Exchange stock feedback now shows the replacement item code, on-hand, reserved, available and requested quantities, plus the uncollected orders holding reservations. Insufficient-stock errors use the same server calculation and report each balance. A regression case with three Nursery hats verifies that one available unit can be exchanged, while already-reserved units stay protected.

Proprietor direct stock entry: new deliveries and opening balances entered by the authenticated proprietor are recorded and authorised atomically on Save. They create an Approved record flagged directEntry, update stock and the ledger once, and retain identical recording/authorisation identities and timestamps. Staff entries remain pending and cannot bypass approval through client flags. Opening stock remains a one-time setup operation. My Requests and own-feedback badges are staff-only in the interface; proprietor navigation retains Approvals for staff submissions. Existing historical entries are preserved.

Visual refresh: navy navigation, a live operational dashboard hero, real collection/review counts, quick delivery/opening-stock actions, section stock cards, consistent inline icons, refreshed sign-in and responsive high-contrast forms and tables. Business rules and stored records are unchanged.

Sales and collection dates: Sales & Payments shows Date sold first, with date and time. Each order receipt shows its sale date and item-level handover history. Collections has a separate dated history and CSV export. Each collection now snapshots item references with quantities; older dated quantity arrays remain supported. Undated historical sample handovers are explicitly labelled rather than assigned invented dates. CSVs retain ISO timestamps and include readable local dates/times.

Transaction layout: Sales & Payments keeps Date sold as its only date column. Student, class and uniform quantities share one summary cell; payment references wrap. The summary table has no minimum horizontal width and becomes fully labelled cards on narrower screens. Collection dates remain in the separate collection history and handover export.

Refunds: approved returns, lower-price exchanges and sale cancellations provide a capped refundable balance. Pending and approved refund claims reserve that balance; rejected claims release it. Only the proprietor can approve refunds and record an actual payout, with payee, method and reference. Payouts are audited, idempotent, printable and CSV-exportable; staff receive updated feedback. Refunds do not move stock or transfer money.

Sale cancellations: only uncollected quantities can be cancelled, including the remaining balance of a partially collected order. Proprietor entries take effect directly; staff requests require approval. Pending requests hold reservations and pause collection until approval or rejection. Approval releases reservations without changing physical stock, original quantities, prices, payments or handover history. Cancelled quantities cannot be collected, sold stock remains returnable, and the original-price cancelled value becomes a separate capped refund source. Dates, reasons and decisions are retained in sales details, request feedback, activity and CSV exports. No existing records are rewritten during deployment.

New sales use class-based catalogue selection: Creche through KG 2 maps to Nursery; Basic 1–6 to Basic; JSS 1–SS 3 to Secondary. OTHERS requires a custom class name and an explicit school section. Every sale line is restricted to that section in the shared and sample apps; switching sections clears incompatible selections. The server rechecks the mapping and every line before saving. Existing sales and their recorded classes remain intact.

Secondary shirts and complete uniforms are split by stage: JSS 1–3 uses short sleeves, SS 1–3 uses long sleeves, for boys and girls. Existing long-sleeve product IDs, stock, prices and historical sales remain intact. New JSS short-sleeve shirts and trouser pairs start with zero stock and unset prices. Secondary accessories and separate trousers remain shared; skirts are shared and lab coats are SS only. New sales filter and validate stage as well as section; a custom Secondary class must specify JSS or SS. The append-only catalogue backfill uses revision guards and is audited, without physical stock movements.

JSS girls can select loose skirts, short-sleeve shirts and skirt-with-short-sleeve uniform pairs. JSS excludes lab coats; SS retains lab coats and its long-sleeve skirt pairs. A one-time audited correction restores the previously disabled JSS skirt pair, preserving balances, paid reservations and sales. Class/stage validation enforces these restrictions in shared and sample sales.

Backup and recovery: proprietor-only Settings controls download format-2, dated, SHA-256-checked files containing state, audit, stock ledger and idempotency history. Sample and shared files are separated by environment and origin. A server-stored review expires after 15 minutes and is invalidated by any workspace write. Restore requires the reviewed file, RESTORE confirmation and a reason. It saves a pre-restore safety copy and archives the uploaded source atomically with state, audit, imported missing history, reconciliation ledger entries and command idempotency. Existing audit/history rows are never overwritten; conflicting IDs are rejected. A fresh database can recover from a complete same-origin school backup, while existing sales, handovers and reviewed requests cannot be erased or rolled back to an older snapshot. Current staff access and sign-in configuration are never restored from files; the browser badge remains separate. Older format-1 exports are read-only archives, not restore inputs. Restore file uploads are limited to 1 MB; downloads remain available independently. Automatic safety copies are stored in D1 and can be downloaded; they do not protect against total loss of that database, so keep downloaded copies outside the app. Sample safety copies (last five) stay in browser storage. Automated tests cover owner/staff access, integrity/linked-record validation, concurrent updates, expiry, SQL rollback, history import, payment protection, idempotency and the shared/sample forms. Browser-driven acceptance remains a separate user check.

Recovery form feedback: restore submissions always run explicit reason, confirmation-word and checkbox checks, with errors shown at the top and bottom of the review and in a toast. The button displays Restoring backup while saving and prevents repeat submissions. The sample restore commits the workspace once, preserves state on a failed write, and prunes older sample safety copies when quota requires it; if even the new safety copy cannot fit, recovery stops with a clear storage message.

Security hardening: see SECURITY_REVIEW.md for scope, findings, checks and remaining actions. Shared backups are now server-signed using the protected BACKUP_SIGNING_KEY runtime secret; older unsigned shared exports cannot be restored. A restrictive script policy uses declarative event dispatch, request limits and streaming JSON validation protect APIs, CSV formulas and restored identifiers are validated, and lost access clears displayed records. Native hosting identity remains the authentication trust boundary. Account MFA and encrypted/offsite backup operations still require school administration.

Simplification verification: matching totals, distinct garment labels, zero/low-stock boundaries, owner-only stock entry/alerts, restricted production API projection, blocked legacy commands, duplicate-submit handling, concurrent collection protection, atomic rollback, signed backups and the staff collection form are covered by targeted tests. The full regression suite also covers historical records and security controls. Browser layout acceptance should be checked on the user’s computer because browser-control tools are unavailable in this execution session.

Multi-item checklist update: Record Collection and Record New Stock now show the entire current catalogue as checkboxes with per-item quantities, a select-all option and selection count. Only selected items are submitted in one atomic API command. Staff stock limits and owner replenishment permissions remain server-enforced; unselected/disabled quantities are ignored, empty selections and invalid quantities show errors, and no school records are migrated. The sample workspace uses the same forms.
