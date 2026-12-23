# Monet Uniform Room — security review

Review date: 15 November 2026. Scope: this Sites application, its source history, build dependencies, configured access policy, runtime-secret flags, HTTP/API implementation and local isolated integration tests. This is an engineering security review and hardening pass, not an independent penetration-test certification.

## Outcome

The reviewed access policy is private/custom: one owner, one external staff viewer, no additional editors and no allowed groups. Unauthenticated live requests to `/`, `/api/state`, `/api/export`, `/api/recovery`, `/.env`, `/.git/config` and `/server/api.js` returned 401. Those responses came from the hosting access boundary; they do not prove every internal handler is secure.

All 103 automated tests passed after hardening. The final npm audit reported zero known advisories. SQL integration tests use disposable local databases; no school transactions were created, edited or restored for this review.

## Credentials and API keys

- The pre-change Git scan covered 33 commits and 504 historical objects. No matches were found for the private-key, GitHub-token, OpenAI-key, AWS-access-key and Google-API-key patterns checked. No environment/secret files were tracked, Git remotes contained no embedded credentials and no persistent Git authentication header was configured. Pattern scans cannot rule out every possible secret format or historic exposure outside this repository.
- The runtime configuration initially contained only `PROPRIETOR_EMAIL` and `STAFF_EMAIL`, both marked secret and returned without plaintext values. These identify school accounts; no third-party service API keys were configured or found in the application/browser source.
- A new random `BACKUP_SIGNING_KEY` was generated and stored using the hosting platform's secret configuration. It is read only by server code. The actual value was not written into source, browser assets, downloaded backups, this report or application logs. Existing configured secrets were preserved.
- ChatGPT sign-in and recovery are managed by Sites. The app does not store school users' passwords or implement a separate authentication cookie. Its server trusts the identity headers supplied by that hosting boundary and checks its own fixed proprietor/staff membership on every API call. Do not expose the raw Worker through an alternative endpoint that bypasses this boundary.

## Findings addressed

| Finding | Change and verification |
|---|---|
| Shared backups had a checksum for accidental changes, but no server authentication. A checksum alone can be recalculated by someone editing a file. | Shared backups now include an HMAC-SHA-256 signature verified by the server before review and again before restore. Modified, unsigned and wrong-workspace files are rejected. Signing misconfiguration fails closed. Sample files remain browser-local practice artifacts. |
| Imported identifiers and activity data needed stricter validation before HTML rendering. | Restore validation restricts identifiers and checks activity types/numeric quantities. Tests reject script-bearing values even when a checksum has been recomputed. |
| Inline HTML event handlers prevented a restrictive script policy. | Buttons and input events now use declarative, allowlisted dispatch without `eval` or executable HTML handlers. The Worker sets `script-src 'self'`, `script-src-attr 'none'`, blocks plugins and base-URL changes, restricts data connections, and permits embedding only by the app and approved ChatGPT origins. Inline styles remain allowed for the app's existing layout; executable inline scripts do not. |
| HTTP and request protections were incomplete. | Worker responses receive no-store caching, no-referrer, nosniff, HTTPS strict transport and restrictive device permissions. Write endpoints enforce same-origin JSON requests. Streaming input limits reject oversized/multibyte-overflow bodies, invalid shapes, prototype fields and excessive nesting. Unexpected application errors are logged by error name, without raw request values or secret-bearing exception messages. |
| No application-side request throttling. | Database-backed limits apply per account: reads 240/minute, writes 120/minute, exports 20/minute and recovery previews 10/minute. Excess requests return 429. Replayed committed commands remain idempotent. The private hosting boundary is still responsible for unauthenticated traffic filtering. |
| Spreadsheet exports could allow formulas after leading whitespace. | CSV cells neutralize formula prefixes, including whitespace/tab/newline variants. Quoting remains intact. |
| Browser-saved badge URLs needed stricter checks. | Badge rendering accepts only complete PNG/JPEG base64 data URLs, preventing added HTML attributes. Uploaded images remain browser-local. |
| Old displayed data could remain after access was revoked. | An API authentication/access failure clears in-memory school records and dialog content, closes the dialog and returns to sign-in. Browser back/forward restoration triggers a sign-in check. Tests verify displayed private records are removed. |
| A vulnerable transitive development dependency was present. | The affected esbuild dependency was updated through a narrowly scoped override; the build has an explicit supported esbuild dependency. The final npm audit reports zero known advisories. This was a development-server advisory, not proof of a deployed Worker compromise. |

## Controls rechecked

Server-side proprietor permissions, disabled-account rejection, paid-order stock reservations, prevention of overselling and duplicate collections, limits on returned quantities and refunds, cancellation protection, stale-revision rejection, request idempotency and atomic SQL rollback remain covered. Recovery keeps current permissions, saves a safety copy atomically, refuses rollback of later sales/handovers/reviewed entries or actual refund payments, preserves/imports history without overwriting conflicting IDs, and requires explicit confirmation and a reason.

The signing-key value is never sent to the browser. A signature authenticates a school backup; it does not encrypt the file. The previous checksum-only school exports can still be kept as archives, but this release does not permit restoring unsigned school files. Download a new school backup after deployment. Do not delete or rotate the signing key without a recovery plan: changing it invalidates signatures made with the old key.

## Work still required before wider live use

| Priority | Area | Action |
|---|---|---|
| Before live use | Account protection | Enable and verify multifactor authentication/passkeys for both ChatGPT accounts and their recovery email accounts. Use separate accounts, protect recovery codes and lock shared PCs. MFA status was not available to this review. |
| Before live use | Backup confidentiality and resilience | Keep signed school backups in an encrypted, access-controlled folder/device and a separate secure location. Downloaded JSON files are not encrypted by the app. Automatic safety copies live in the same database and do not protect against losing that whole database. Establish who takes daily/offsite backups and tests recovery. |
| Before live use | School records and financial controls | Review practice entries in the main workspace; reconcile opening stock, prices and payment records. The app records manually verified payments; it does not verify transfers against a bank or payment gateway. |
| Before wider access | Independent testing | Have an independent reviewer test deployed account/session boundaries, authenticated browser behaviour, CSP/embedding compatibility and privilege escalation. Provider identity-header sanitization, infrastructure encryption and native session-cookie settings are outside this source review. Browser automation was not available in this workspace. |
| Ongoing | Monitoring and access | Add operational alerting for unusual activity and failed restores, review staff access when personnel change, and review hosting account sign-ins. The app has an audit trail and request limits, but no automatic security-alert delivery or scheduled offsite backup job is configured. |
| Ongoing | Maintenance | Repeat dependency and secret scans after changes, apply security updates, test new releases and document key-rotation/recovery ownership. A clean audit today does not guarantee that no future vulnerability will be disclosed. |

## Verification limits

Only the exposed site paths listed above were probed without a user identity, using read-only requests. Production school APIs were not impersonated and real school records were not modified. No assurance is made about unrelated services, API keys not configured for this project, compromised computers or hosting-provider internals. The app remains dependent on the hosting authentication boundary and the security of the two authorised accounts.


## Simplified register update

The simplified production Worker explicitly selects simple API mode. In this mode, staff can submit only student collections; stock receipts, item creation and alert settings enforce proprietor permissions server-side. The earlier sale, exchange, refund, catalogue-edit and approval commands are denied for all production clients rather than merely hidden. The API returns a section-free stock/collection projection without prices, sales or requests. Original financial/history data is retained for proprietor-only signed backups. New issue/receipt records are part of backup validation and rollback protection. Persistent request limits, managed sign-in, script policy, idempotency, CAS revisions and ledger/audit atomicity remain in force. Legacy default-mode API tests exercise archived compatibility logic; that mode is not selectable by production request bodies or URLs.

## 18 November 2026 follow-up review

Scope: simplified stock register, latest deployed access/runtime-secret metadata, application source/history, dependencies, read-only live endpoint probes and isolated integration/UI tests. Production stock and member records were not changed. No runtime keys were rotated or revealed.

Findings fixed:

- The simplified screen skipped periodic access checks while a transaction dialog was open. It now rechecks while keeping the form intact, and clears private state and dialog contents when access is denied.
- An HTML sign-in response could fail JSON parsing before the browser handled an expired session. The shared response reader now clears records for 401/403, redirected responses and HTML sign-in responses, including backup downloads.
- A restored browser-history page now clears old records before awaiting the new sign-in check, rather than leaving the old screen visible during the request.
- Student collection responses no longer include recorder email addresses. The display receives only the proprietor/staff role; the original identity and allocations remain in protected audit/backup records.

Verification: private/custom audience remains one owner and one viewer, with no additional editors or groups. All three runtime entries are marked secret and returned without plaintext values. Read-only requests carrying only the platform service credential (no school user identity) returned 401 for `/api/state`, `/api/export` and `/api/recovery`; `.env`, Git configuration, server source and the compiled Worker path returned 404. Security headers and no-store remained present. Secret-pattern scanning checked 343 historical Git blobs and found zero matches for the key/token patterns checked, with no tracked secret files. `npm audit` reported zero known vulnerabilities. These checks are evidence of the reviewed controls, not proof that all possible leakage or infrastructure weaknesses are absent.

Full automated suite: 119 tests passed, plus the final targeted HTML redirect/session tests after the response handling refinement. Browser interactions were tested using DOM simulations; a real authenticated-browser penetration test and account MFA inspection remain outside this review. Existing recommendations for MFA, protected offsite backups, access reviews and independent testing still apply.

## Additional defence-in-depth pass — 18 November 2026

The second pass retains managed Sites authentication and its stable per-site user identity; it does not add a competing password/session system. The access policy was rechecked: custom access, owner plus one viewer, no additional editors or groups. Existing keys and school data are preserved.

Additional changes:

- Every authenticated API request now consumes a persistent per-member request budget (360/minute), including malformed requests and unknown routes. Existing narrower read, write, export and preview limits remain.
- Repeated idempotent write requests now consume the write budget (120/minute). When throttling subsides, retrying the original identifier still returns the original committed result without repeating the stock movement.
- Recovery listing (60/minute) and recovery-file downloads (20/minute) have their own limits. All remain proprietor-only; there is no new recovery UI or data reset.
- Unsupported membership roles and non-enabled membership values fail closed before school-state access.
- Browser collections, deliveries, line items and stock items use explicit field allowlists. Internal allocation data, arbitrary added record fields and platform user IDs are not sent in simplified API snapshots. The original source records remain intact in signed proprietor backups/audits.
- Responses restrict cross-origin resource reuse with `Cross-Origin-Resource-Policy: same-origin` and disable legacy cross-domain policy files. Existing CSP, no-store, no-referrer, HTTPS and device-permission protections remain.

Validation covers throttle bypasses, replay after throttling without duplicate writes, recovery limits, unexpected roles, field minimisation, and rendering malicious student/class/item text as escaped text. The full 125-test suite passes, followed by eight targeted final security/UI checks. All 44 bundled browser assets were checked for runtime-secret names and common private-key/token patterns with no matches. The previous same-day dependency audit had zero known advisories; dependencies have not changed in this pass. No real school transactions were submitted, restored or removed.

Operational requirements still needing the account owner: enable MFA/passkeys on both users' ChatGPT and recovery-email accounts; lock shared PCs; restrict downloaded JSON backups to an encrypted folder and keep a separate secure copy; revoke departing staff promptly. Downloaded backups are authenticated, not encrypted. Hosting-layer identity sanitisation, MFA status, infrastructure resilience and an independent authenticated-browser penetration test cannot be certified from this source review. This is additional hardening, not a guarantee against every threat or a managed ongoing monitoring service.

## Independent Cloudflare source adaptation

The GitHub deployment now verifies Cloudflare Access browser JWTs with the established `jose` library. It pins the configured issuer/audience and RS256, enforces expiry/issued-at/not-before, requires a browser identity and approved email, and obtains keys only from the configured team certificate endpoint. A missing or invalid configuration fails closed. OAI identity headers from public clients do not establish identity in the production Worker. Verified stable subject, email, membership, enabled status and configured proprietor/staff role must agree. API-side roles, rate limits, atomic stock/audit updates, idempotency and signed backups remain in place. The independent app disallows framing, uses Cloudflare logout and rejects noncanonical origins; deployment configuration disables previews.

Tests use generated, ephemeral test keys and in-memory databases, not school secrets or records. They cover missing/forged/expired/wrong-issuer/wrong-audience/wrong-algorithm tokens, missing browser identity, unsupported/service tokens, wrong email/role mappings, unapproved accounts, spoofed identity headers, staff permissions, revocation and signed backups. A standalone Cloudflare UI-entry test checks Google wording, automatic verified-role routing and logout links. The archived default API path still supports the original isolated Sites tests; the independent public Worker always supplies a verified identity before invoking it.

This is a source-level adaptation. The actual audience and secrets must be configured, and live denied/allowed-account, PC/Android, backups, offsite recovery and data migration acceptance must still be completed before school operations switch. No production stock/data was migrated or reset by this code change.
