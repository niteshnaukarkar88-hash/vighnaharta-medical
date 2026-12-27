# Dual-Auth integration map for the existing dashboard

Branch: `role-based-staff-access`

This is a read-only integration plan based on the current `index.htm` and the tested role-auth modules. It deliberately does not modify the production page or Firebase data.

## Current page bootstrap

The existing page still creates one default Firebase app and one Auth/Firestore pair:
- App Check is initialized on the default app.
- `const auth = getAuth(app)` creates the single global Auth handle.
- `db` is initialized on that same default app with persistent local cache.
- The page has one `onAuthStateChanged(auth, ...)` observer.

## Auth entry points that must be routed together

The following page actions still directly use the global Owner/default Auth:
- Login button: `signInWithEmailAndPassword(auth, attendanceLoginEmail(...), password)`
- Password reset: `sendPasswordResetEmail(auth, email)`
- Logout button: `signOut(auth)`
- Main observer: `onAuthStateChanged(auth, async u => ...)`

Changing only the Login button would be unsafe: reset, logout and restored-session observation would continue to use the wrong Auth instance.

## Existing observer responsibilities

The current observer is not merely an Auth callback. It:
1. Calls `resetDashboardForAuthChange()` before processing the new user.
2. Determines Owner vs Staff by UID and server-checks `authorizedStaff/{uid}`.
3. Applies staff status/role and attendance-only-link restrictions.
4. Activates `sessionManager` with the app/auth/db tuple.
5. Attaches staff status listener and the dashboard's many data listeners.
6. Exposes/hides dashboard UI and starts page-specific work.
7. On errors, signs out and resets state.

The new host adapter covers role validation and server-verification, but the page-specific startup/cleanup callbacks still need a carefully audited extraction.

## Double-cleanup hazard

`resetDashboardForAuthChange()` currently deactivates `sessionToken` itself, then clears subscriptions and resets dashboard state. The new host adapter also deactivates the session token during observer transitions. Before wiring, split the page reset into:
- an idempotent UI/data-listener cleanup callback that does not deactivate the session; and
- session-token deactivation owned by exactly one layer.

Do not allow both layers to deactivate the same token or let old asynchronous startup continue after a role switch.

## Global database dependency

The page has many operations that use session-scoped `token.db`, but bootstrap and some helper defaults still refer to the global `db`. Any Staff integration must ensure all active Staff reads, writes, listeners, document references and transactions use the captured Staff bundle DB. Do not temporarily overwrite global `db` during account switching: delayed callbacks could then write to the other role's database.

## Important Staff initialization availability issue

`createRoleAuthRuntime()` currently eagerly calls `router.getBundleForRole("staff")` during construction so it can observe both Auth instances at startup. The Staff bundle factory initializes a separate named app and App Check. If Staff App Check/configuration fails, runtime construction can fail before the Owner dashboard can start.

Before page integration, decide and test a deliberate availability contract: Owner login must remain available when Staff-only initialization fails, while Staff login must fail closed with a visible diagnostic. Do not solve this by silently bypassing Staff App Check or reusing Owner Firestore/Auth.

## Safe integration sequence

1. Add a page-level adapter behind a test-only feature flag; keep the existing default Owner app/cache identity unchanged.
2. Extract dashboard cleanup/start callbacks without changing their behavior; test idempotence and stale-start cancellation.
3. Route login, reset, logout and restored-session observation through one runtime.
4. Use the active bundle's captured `app/auth/db` in every dashboard callback and listener.
5. Add a deliberate Owner-only startup fallback when Staff initialization fails; Staff must remain unavailable, not downgraded.
6. Verify Staff authorization from the Staff DB with a server read before exposing any dashboard UI.
7. Test real browser account switching, offline pending writes, persistent cache behavior, App Check and reload restoration on a non-production Firebase test project.
8. Only after all tests pass, request explicit approval before any production rollout.

## Scope and evidence

The existing modular unit/browser harnesses validate their isolated contracts. They do not establish that the live `index.htm` has been migrated or that real Firebase/App Check/cache behavior has passed. No production data, backup, default Firebase app, or `main` branch was changed while preparing this map.
