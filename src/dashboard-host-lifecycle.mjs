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

  function enqueue(operation) {
    const task = tail.then(async () => {
      if (failure) throw new Error("DASHBOARD_HOST_LIFECYCLE_FAILED", { cause: failure });
      return operation();
    });
    tail = task.catch(error => {
      failure ??= error;
    });
    return task;
  }

  return Object.freeze({
    onSessionEnd(context) {
      generation += 1;
      return enqueue(() => clearSessionUi({ ...context, generation }));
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
        pending: tail !== Promise.resolve(),
        failed: !!failure
      });
    }
  });
}
