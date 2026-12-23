# Independent Cloudflare deployment

This is a separate deployment from the existing Sites school app. The existing school app and records are not changed by these source updates. Do not import school records until the new deployment passes access and transaction tests.

## Account resources already prepared

- Worker: `monet-uniform-stock`
- D1 database: `monet-uniform-stock-db`, bound as `DB`
- Database ID: `01883150-9ace-4d8d-b7c4-ca9296036cf3`
- Database schema: all seven tables from `drizzle/0000_*.sql` through `0002_*.sql` have been created and verified in the dashboard. Those commands do not import stock.
- Access team domain: `bold-resonance-a33a.cloudflareaccess.com`
- App address: `https://monet-uniform-stock.alhassanediye2017.workers.dev`
- Access application: Monet Uniform Stock, protected Worker production/preview destinations, Google login, exact proprietor/staff email Allow policy.

Domain, database identifiers and application audience are configuration, not passwords. The Google OAuth client secret belongs only in the Cloudflare identity-provider configuration; this Worker never needs it.

## 1. Get the Access application audience

In Zero Trust, open Access controls > Applications > Monet Uniform Stock. Find the Application Audience (AUD) tag in the application information. Use that application's value, not the Cloudflare Account ID, application ID, Google Client ID or D1 database ID. It is normally a 64-character hexadecimal value. The Worker will not serve application data until it is configured.

## 2. Configure Worker secrets privately

In Workers & Pages > monet-uniform-stock > Settings > Variables and secrets, add:

| Name | Type | Value |
| --- | --- | --- |
| `CF_ACCESS_AUD` | Secret | The Monet Access application's exact audience tag |
| `PROPRIETOR_EMAIL` | Secret | The exact Google email approved for the proprietor |
| `STAFF_EMAIL` | Secret | The exact Google email approved for uniform-room staff |
| `BACKUP_SIGNING_KEY` | Secret | A new random value of at least 32 bytes, stored securely |

Use a password manager's random generator for the backup key (for example 64 random alphanumeric characters). Keep a secure recovery copy. Do not paste secrets into chat, GitHub, source code or build variables. Never reuse the Google Client secret as this key. Existing Sites backups were signed with a different key and are bound to the old origin; they require a separate controlled migration, not a blind restore.

The root `wrangler.json` defines non-secret `APP_ORIGIN` and `CF_ACCESS_TEAM_DOMAIN` and the `DB` binding. Keep these aligned with dashboard settings. `keep_vars` preserves other dashboard variables; Wrangler preserves secrets. No school data is embedded in this repository.

## 3. Build and validate the source

Use Node.js 24:

```sh
npm ci
npm test
npm run build
npx wrangler deploy --dry-run
```

The build creates the server bundle at `dist/server/index.js`. `work/` and `dist/` are ignored by Git. The build injects the Cloudflare authentication marker in the main HTML only. The `/demo/` workspace remains browser-local sample data, protected by Access but separate from the database.

## 4. Deploy to the existing Worker

With an authorised Cloudflare login on a computer:

```sh
npx wrangler login
npm run deploy
```

Alternatively connect the existing Worker to this GitHub repository in Cloudflare Workers Builds. Use the repository root, branch `main`, build command `npm run build`, and deploy command `npx wrangler deploy`. Select Node.js 24 if the build configuration offers a Node version. Use an existing-Worker Git connection rather than creating a second Worker. Setup screens vary; verify the destination name before deploying.

The root configuration targets the existing `monet-uniform-stock` Worker and the new database only. It disables preview URLs. Requests to a different origin also fail closed, so an accidentally enabled preview cannot write into the school's database. Never disable Access to troubleshoot a deployment.

If using a new database later, apply all SQL migrations before first login. Do not clear, recreate or migrate backwards on the configured database; the seven verified tables already exist. The manual schema setup did not create a Wrangler migration-history table. Do not blindly rerun `wrangler d1 migrations apply` against it: use a reviewed migration/baseline process.

## 5. Acceptance checks before school use

1. A fresh private browser must require Google login at the official Worker address.
2. A Google account outside the two-address Allow policy must be denied. The server also rejects unapproved emails even with an otherwise valid Access token.
3. Sign in as proprietor first. The first API request binds that verified identity and initialises a zero-stock catalogue; no old data is automatically imported.
4. Confirm the owner sees Add Stock and Settings, adds a small test delivery, and downloads a signed backup.
5. Sign in as staff on PC and Android. Confirm the staff sees Dashboard/Collections, records a multi-item collection and sees updated balances. The server must reject owner-only operations by staff.
6. Disable staff access using the owner account; verify that the staff page clears on recheck. Re-enable for further tests if appropriate.
7. Verify backup download, secure retention and restore in an isolated environment. Downloaded backups are signed, not encrypted.
8. Reconcile test stock and plan a controlled data migration before school operations switch. Do not delete production transactions as a shortcut for clearing tests.

Sign-out uses `/cdn-cgi/access/logout`. Authentication is verified server-side with `jose`, the configured Cloudflare team keys, RS256, exact issuer/audience, token validity, browser identity and allowed emails. Client-supplied identity/role headers are ignored. Existing server-side roles, enabled membership, request limits, idempotency, ledger and audit transactions remain enforced. School records require an internet connection. An icon or browser shortcut does not add offline recording.

## Remaining work outside this source update

- Configure the actual audience and secrets and deploy in the school account.
- Complete live allowed/denied-account and PC/Android testing.
- Choose backup automation, offsite retention, monitoring and recovery ownership.
- Plan and verify old-origin record migration, key handling and stock reconciliation.
- Optional custom domain after purchase; update both Access protection and `APP_ORIGIN` and recheck authentication before switching URLs.

The source update does not perform a live Cloudflare deployment, create real stock entries, copy school data, or establish automatic backups/monitoring. Google/Cloudflare account MFA settings are administered separately by account owners.
