# Dedicated Firebase Test Project Provisioning

This checklist is for the authorized Firebase project owner. It does not create or modify any Firebase project and must not be run against production.

## Why a separate project is required

The current `index.htm` contains the production Firebase web-app configuration, production Owner UID, and production App Check site key. The local emulator mode routes Auth and Firestore to localhost, but it is not a cloud/mobile test environment. Do not publish the current HTML unchanged to a test Hosting site and do not point an APK at it.

## Required test-only resources

Create a separate Firebase project whose project ID ends in `-test`, for example `vighnaharta-medical-test` (availability is determined by Firebase).

In that project:

1. Register a separate Web App. Copy its Firebase web configuration from Project settings.
2. Enable only the Auth sign-in providers needed for testing. Create synthetic test Owner and Staff accounts; never reuse production credentials.
3. Create the Firestore database and deploy reviewed test-specific Firestore rules. The test Owner UID must be the synthetic test Owner UID. Do not copy a production Owner UID into test rules.
4. Configure App Check for the test web app and its test Hosting domain. Use the test project's own site key/provider configuration, never the production App Check key.
5. Enable Firebase Hosting and use the exact project Hosting origin: `https://<project-id>.web.app` or `https://<project-id>.firebaseapp.com`.
6. Use synthetic records only. Do not import customer, staff, ledger, stockist, attendance, or backup data from production.

## App configuration that must be separated

Before Hosting or APK build is enabled, prepare a test-only app configuration containing:
- test `apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, and `appId`;
- the synthetic test Owner UID;
- the test App Check provider/site key;
- the test Firestore rules and Auth provider settings.

The production values currently embedded in `index.htm` must remain unchanged for production. Do not replace them with test values in the shared production entry point. A dedicated test entry/configuration must select the test values explicitly and must fail closed if any production project identifier or production Owner UID is detected.

## GitHub Actions inputs and safeguards

The existing manual Android workflow on `role-based-staff-access` expects:
- `test_project_id`: the dedicated Firebase project ID ending in `-test`;
- `test_base_url`: the exact Firebase Hosting URL ending in `/index.htm`.

It verifies the Hosting hostname, fetches the hosted HTML, checks that its Firebase project ID matches the supplied test project, and blocks the known production project before compiling the debug APK.

Keep the GitHub Actions `test` environment protected if approvals are available. Do not put passwords, service-account private keys, or App Check secrets in source files, workflow inputs, commit messages, or chat. Use GitHub Environment secrets only if a later deployment workflow genuinely requires them; the current APK build workflow does not ask for a service-account key.

## Acceptance checks before a phone test

- [ ] Test project ID ends in `-test` and is not the production project.
- [ ] Test Web App config and test App Check key are from that project.
- [ ] Synthetic Owner login succeeds on test Hosting.
- [ ] Staff account is provisioned from the synthetic Owner session.
- [ ] Owner/Staff account switching and cache isolation pass on the hosted test app.
- [ ] BillScan camera and gallery open on the Android device.
- [ ] Multi-page OCR can be reviewed and edited before Save.
- [ ] BillScan Save writes exactly one test bill and its linked test ledger record.
- [ ] No production Firebase project ID, Owner UID, App Check key, or production data is present in the test deployment.

## Current state

Local Auth/Firestore emulator configuration and automated isolation tests exist. A dedicated cloud Test Firebase project, its test Web App/App Check configuration, and its Hosting URL have not yet been supplied. Until those exist, do not deploy Hosting and do not build or distribute an APK.
