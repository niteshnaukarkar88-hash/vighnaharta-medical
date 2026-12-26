# Dual-Auth page integration — source preflight

Date: 2026-12-26  
Branch: `role-based-staff-access`  
Scope: read-only source preflight before changing the live dashboard bootstrap.

## CI gate

The startup-recovery changes completed GitHub Actions run `51959488547` successfully. All 29 substantive workflow steps completed successfully, including role observer/runtime tests, dashboard lifecycle tests, Staff App Check factory tests, Firestore Rules, BillScan OCR, and isolated cache probes.

This confirms the tested modules and harnesses, not the actual `index.htm` integration.

## Fresh `index.htm` inventory

- File size: 843,154 characters; 10,570 lines.
- The live page still initializes one default Firebase app, one Auth instance, and one persistent Firestore instance.
- The login button, password-reset button, logout button, and sole Auth observer still reference the global Owner-era `auth`.
- The current observer still performs the Staff authorization read using the default `db`, then activates the session with the same `app`, `auth`, and `db` for either role.
- The role-auth runtime, Staff bundle factory, host adapter, and dashboard integration modules exist on this branch but are not imported by the live page yet.

## Database reference audit

The session-scoped migration already covers the important live Firestore operations: most writes/listeners use a captured `token.db`. The remaining helper defaults were checked at their call sites:

| Helper | Default | Verified call sites |
| --- | --- | --- |
| `attendanceRecordRef` | `sessionDb=db` | Calls pass `token.db` |
| `requestRef` | `sessionDb=db` | Calls pass `token.db` |
| `profitStockCollection` | `sessionDb=db` | Calls pass `token.db` |
| `resetSettingsRef` | `database=db` | Call passes `token.db` |

These defaults are a latent footgun for future call sites, but the currently found call sites explicitly supply the active session DB. They must remain explicit or be changed to require a database argument during integration.

The embedded advanced demo later in the HTML has its own localStorage variable named `db`; it is not the Firebase Firestore instance and must not be confused with the live dashboard database.

## Required integration sequence

1. Preserve the existing default Firebase app/Auth/Firestore objects as the Owner bundle. Do not rename the default app or clear its persistence.
2. Create the stable named Staff bundle using the existing Staff factory; initialize Staff App Check before any Staff Firestore operation.
3. Route login and password reset through the same `attendanceLoginEmail` normalization used by Staff ID login. Route logout through the active runtime.
4. Replace the single Auth observer with the dual-observer runtime and wait for the startup barrier before restoring a dashboard session.
5. Move the current dashboard-start body into a host callback that receives the verified `{ user, staffRole, bundle, token }`. Staff authorization must be read from `bundle.db` and all Staff listeners/writes must use that bundle.
6. Ensure dashboard teardown does not independently deactivate a session already deactivated by the host adapter; preserve serialized teardown-before-start ordering.
7. Keep Staff provisioning's temporary Auth app separate from the permanent Staff runtime app.
8. Add an actual-page browser test that logs in as Owner, signs out/switches to Staff, verifies the Staff cache cannot expose Owner-only cached documents, and returns to Owner without losing Owner pending writes.
9. Run the complete CI suite and manual device checks before any merge. No production/main changes are authorized by this work.

## Safety decision

The live page was **not modified in this preflight**. The next code change must be the coordinated bootstrap/observer/login migration, not a partial replacement of only the login button or only the Auth observer. A partial migration could leave the dashboard attached to the wrong Firestore instance.

No Firebase data, user records, encrypted backups, App Check enforcement, production deployment, or `main` branch was changed.
