/**
 * Vighnaharta Medical — optional PostHog error monitoring.
 * The project token is injected at deploy time; never commit a real token.
 * Missing configuration is a safe no-op.
 */
(async function () {
  const tokenMeta = document.querySelector('meta[name="posthog-project-token"]');
  const hostMeta = document.querySelector('meta[name="posthog-api-host"]');
  const token = tokenMeta?.content?.trim();
  const apiHost = hostMeta?.content?.trim() || 'https://eu.i.posthog.com';

  if (!token || token === '__POSTHOG_PROJECT_TOKEN__' || token.includes('$')) {
    if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
      console.info('[PostHog] Monitoring disabled: project token not configured.');
    }
    return;
  }

  try {
    const { default: posthog } = await import('https://cdn.jsdelivr.net/npm/posthog-js@1/+esm');
    posthog.init(token, {
      api_host: apiHost,
      defaults: '2026-08-30',
      autocapture: false,
      capture_exceptions: true,
      disable_session_recording: true,
      person_profiles: 'identified_only',
      respect_dnt: true,
      loaded: function (client) {
        if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
          client.opt_out_capturing();
          console.info('[PostHog] Local/test environment: capture disabled.');
        }
      }
    });
  } catch (error) {
    // Monitoring must never prevent the pharmacy app from loading.
    console.warn('[PostHog] Initialization failed; app continues without monitoring.', error);
  }
})();
