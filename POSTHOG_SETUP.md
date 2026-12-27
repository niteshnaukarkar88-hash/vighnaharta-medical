# PostHog error monitoring — Vighnaharta Medical

This integration is optional and safe when unconfigured. It is attached only to the
`role-based-staff-access` test branch.

## Deployment configuration

Inject these values at deploy/build time; do not commit a real project token:

- `POSTHOG_PROJECT_TOKEN`: the project capture token for the approved **Default project**.
- `POSTHOG_API_HOST`: `https://eu.i.posthog.com`.

The static HTML must render these meta tags before the app scripts:

```html
<meta name="posthog-project-token" content="__POSTHOG_PROJECT_TOKEN__">
<meta name="posthog-api-host" content="https://eu.i.posthog.com">
```

Replace the token placeholder from the deployment environment. Never paste the token
into source control, issues, screenshots, or chat. If the placeholder remains, the
monitoring module safely does nothing.

## What is enabled

- PostHog JS 1.x, pinned to the major version and loaded as an ES module.
- Exception capture enabled; general click/autocapture and session replay disabled.
- DNT respected.
- Localhost and 127.0.0.1 capture disabled.
- Initialization failures are non-fatal and do not block app startup.

Enable **Exception Autocapture** in the PostHog project's Error Tracking settings.
Source-map upload is not configured because this app currently ships as a large
standalone HTML file without a source-map build pipeline.

## Verification checklist

1. Confirm the deployed HTML contains the injected token without committing it.
2. Open the app and verify no initialization error appears in the browser console.
3. Trigger a controlled test exception only in a non-production test deployment.
4. Confirm the exception appears in PostHog Error Tracking for project 420247.
5. Verify no events are sent from localhost/test runs and no session recordings are enabled.
