/**
 * Serializes the existing dashboard's UI teardown and activation callbacks.
 * A failed teardown/activation poisons the lifecycle: later activations fail
 * closed rather than risking a new role inheriting stale UI state.
 */
export function createDashboardHostLifecycle({ clearSessionUi, startSessionUi } = {}) {
  if (typeof clearSessionUi !== "function" || typeof startSessionUi !== "function") {
    throw new TypeError("clearSessionUi and startSessionUi callbacks are required");
  }

  let tail = Promise.resolve();
  let failure = null;
  let generation = 0;
  let pending = 0;

  function enqueue(operation, { cleanup = false } = {}) {
    pending += 1;
    const task = tail.then(async () => {
      if (failure && !cleanup) throw new Error("DASHBOARD_HOST_LIFECYCLE_FAILED", { cause: failure });
      return operation();
    });
    tail = task.then(
      () => { pending -= 1; },
      error => { pending -= 1; failure ??= error; }
    );
    return task;
  }

  return Object.freeze({
    onSessionEnd(context) {
      generation += 1;
      // Cleanup must remain available after a failed startup so partially exposed
      // UI can be cleared. The failure still blocks every later activation.
      return enqueue(() => clearSessionUi({ ...context, generation }), { cleanup: true });
    },

    onSessionStart(context) {
      return enqueue(async () => {
        const currentGeneration = ++generation;
        await startSessionUi({ ...context, generation: currentGeneration });
        return currentGeneration === generation;
      });
    },

    getSnapshot() {
      return Object.freeze({
        generation,
        pending,
        failed: !!failure
      });
    }
  });
}
