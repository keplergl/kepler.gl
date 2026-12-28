// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

/**
 * Lightweight framework-neutral task runtime for kepler.gl reducers.
 *
 * Tasks are plain descriptors that encode async side effects. They are
 * collected by `withTask()` inside reducer updaters and drained by
 * `taskMiddleware` after each Redux dispatch, keeping reducers pure.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type ResolveFn = (value: any) => any;
type RejectFn = (reason: any) => any;
type ProgressCtx = {onProgress: ResolveFn};

/**
 * The function that actually performs an effect when a task is executed.
 * Called by the middleware with resolve/reject continuations.
 */
type EffectFn = (resolve: ResolveFn, reject: RejectFn, ctx?: ProgressCtx) => any;

type RunnerFn = (
  effect: EffectFn & {payload?: any; label?: string},
  resolve: ResolveFn,
  reject: RejectFn,
  ctx?: ProgressCtx
) => any;

export type TaskDescriptor = {
  /** Human-readable name used in error messages and devtools */
  label: string;
  /** Mirrors the `type` field — kept for backwards compatibility with existing task consumers */
  type: string;
  payload: any;
  run: (runner: RunnerFn, resolve: ResolveFn, reject: RejectFn, ctx?: ProgressCtx) => any;
  /** Transform the success value */
  map: (fn: ResolveFn) => TaskDescriptor;
  /** Transform both success and failure branches */
  bimap: (onResolve: ResolveFn, onReject: RejectFn) => TaskDescriptor;
  /** Chain another task on success */
  chain: (fn: (value: any) => TaskDescriptor) => TaskDescriptor;
};

/** A factory function that creates a TaskDescriptor from an optional argument */
export type TaskFactory = ((arg?: any) => TaskDescriptor) & {label?: string; type?: string};

type InstrumentHook = (
  event: 'start' | 'success' | 'error',
  task: TaskDescriptor,
  value: any
) => void;

// ---------------------------------------------------------------------------
// Instrumentation (test hook)
// ---------------------------------------------------------------------------

let instrumentHook: InstrumentHook = (_event, _task, _value) => undefined;

/**
 * Override the instrumentation hook — used in tests to observe task
 * lifecycle events without running the middleware.
 */
export function reportTasksForTesting(hook: InstrumentHook): void {
  instrumentHook = hook;
}

// ---------------------------------------------------------------------------
// Core task construction
// ---------------------------------------------------------------------------

function buildTask(payload: any, runFn: TaskDescriptor['run'], label: string): TaskDescriptor {
  const descriptor: TaskDescriptor = {
    label,
    type: label,
    payload,
    run: runFn,
    map(transform) {
      return buildTask(
        payload,
        (runner, resolve, reject, ctx) =>
          runFn(runner, value => resolve(transform(value)), reject, ctx),
        label
      );
    },
    bimap(onResolve, onReject) {
      return buildTask(
        payload,
        (runner, resolve, reject, ctx) =>
          runFn(
            runner,
            value => resolve(onResolve(value)),
            reason => reject(onReject(reason)),
            ctx
          ),
        label
      );
    },
    chain(next) {
      return buildTask(
        payload,
        (runner, resolve, reject, ctx) =>
          runFn(runner, value => next(value).run(runner, resolve, reject, ctx), reject, ctx),
        `Chain(${label})`
      );
    }
  };
  return descriptor;
}

/**
 * Wrap an EffectFn so calls are routed through the instrumentation hook.
 */
function wrapWithInstrumentation(effect: EffectFn, payload: any, label: string): TaskDescriptor {
  // `self` is const; the closures below only run after buildTask() returns,
  // so the binding is fully initialised before any closure body executes.
  const self: TaskDescriptor = buildTask(
    payload,
    (runner, resolve, reject, ctx) => {
      instrumentHook('start', self, payload);
      return runner(
        effect,
        value => {
          instrumentHook('success', self, value);
          return resolve(value);
        },
        reason => {
          instrumentHook('error', self, reason);
          return reject(reason);
        },
        ctx
      );
    },
    label
  );
  return self;
}

// ---------------------------------------------------------------------------
// Public task factory helpers
// ---------------------------------------------------------------------------

/**
 * Create a task factory from a function that returns a Promise.
 *
 * @example
 * const FETCH_DATA = fromPromise(url => fetch(url).then(r => r.json()), 'FETCH_DATA');
 * // in a reducer:
 * return withTask(newState, FETCH_DATA(url).bimap(onSuccess, onError));
 */
export function fromPromise(fn: (arg?: any) => Promise<any>, label: string): TaskFactory {
  return Object.assign(
    (arg?: any) =>
      wrapWithInstrumentation((resolve, reject) => fn(arg).then(resolve, reject), arg, label),
    {type: label, label}
  );
}

/**
 * Create a task factory for Promise-based effects that report progress.
 *
 * The task argument contains the effect argument and a mapper that turns each
 * progress value into an action. The middleware dispatches those actions.
 */
export function fromPromiseWithProgress(
  fn: (input: {arg: any; onProgress: (progress: any) => void}) => Promise<any>,
  label: string
): TaskFactory {
  return Object.assign(
    (payload?: {arg: any; onProgress?: (progress: any) => any}) =>
      wrapWithInstrumentation(
        (resolve, reject, ctx) => {
          // Without a dispatch context (test runners, simulateTask) progress is
          // dropped and the mapper is never invoked.
          const emitProgress = ctx
            ? (progress: any): void =>
                ctx.onProgress(payload?.onProgress ? payload.onProgress(progress) : progress)
            : (): void => undefined;
          return fn({arg: payload?.arg, onProgress: emitProgress}).then(resolve, reject);
        },
        payload,
        label
      ),
    {type: label, label}
  );
}

/**
 * Create a task factory from a Node-style callback function.
 * The callback receives `(error, result)`.
 */
export function fromCallback(
  fn: (arg: any, done: (err?: any, result?: any) => void) => any,
  label: string
): TaskFactory {
  return Object.assign(
    (arg?: any) =>
      wrapWithInstrumentation(
        (resolve, reject) => fn(arg, (err, result) => (err ? reject(err) : resolve(result))),
        arg,
        label
      ),
    {type: label, label}
  );
}

/**
 * Create a task factory from a function that accepts explicit
 * `(arg, resolve, reject)` parameters.
 */
export function taskCreator(
  fn: (arg: any, resolve: ResolveFn, reject: RejectFn) => any,
  label: string
): TaskFactory {
  return Object.assign(
    (arg?: any) =>
      wrapWithInstrumentation((resolve, reject) => fn(arg, resolve, reject), arg, label),
    {type: label, label}
  );
}

// ---------------------------------------------------------------------------
// Parallel task combinators
// ---------------------------------------------------------------------------

function combineParallel(tasks: TaskDescriptor[], settled: boolean): TaskDescriptor {
  const label = `Task.${settled ? 'allSettled' : 'all'}(${tasks.map(t => t.label).join(', ')})`;
  return buildTask(
    tasks.map(t => t.payload),
    (runner, resolve, reject, ctx) => {
      if (tasks.length === 0) {
        return resolve([]);
      }
      const results = new Array(tasks.length);
      let remaining = tasks.length;
      let aborted = false;

      const onResolved = (idx: number) => (value: any) => {
        if (aborted) return;
        results[idx] = settled ? {status: 'fulfilled', value} : value;
        remaining -= 1;
        if (remaining === 0) resolve(results);
      };

      const onRejected = (idx: number) => (reason: any) => {
        if (aborted) return;
        if (!settled) {
          aborted = true;
          return reject(reason);
        }
        results[idx] = {status: 'rejected', value: reason};
        remaining -= 1;
        if (remaining === 0) resolve(results);
      };

      tasks.forEach((task, i) => task.run(runner, onResolved(i), onRejected(i), ctx));
    },
    label
  );
}

/** Run all tasks in parallel; reject as soon as any one fails */
export const all = (tasks: TaskDescriptor[]): TaskDescriptor => combineParallel(tasks, false);

/** Run all tasks in parallel; always resolve with `{status, value}` records */
export const allSettled = (tasks: TaskDescriptor[]): TaskDescriptor => combineParallel(tasks, true);

// ---------------------------------------------------------------------------
// Global task queue
// ---------------------------------------------------------------------------

// Stored on globalThis so the same queue is shared even when multiple
// bundled copies of this module coexist (e.g. app + library both bundle kepler).
const QUEUE_KEY = '___KEPLER_TASK_QUEUE_3a4f9c1d';
const g = globalThis as typeof globalThis & Record<string, any>;
g[QUEUE_KEY] ??= {pending: [] as TaskDescriptor[], lastOrigin: null as Error | null};

const getQueue = (): TaskDescriptor[] => g[QUEUE_KEY].pending;
const setQueue = (tasks: TaskDescriptor[]) => {
  g[QUEUE_KEY].pending = tasks;
};

// ---------------------------------------------------------------------------
// Stack capture (dev ergonomic — helps locate misplaced withTask() calls)
// ---------------------------------------------------------------------------

let captureEnabled = true;

/**
 * Disable the stack-trace guard that detects `withTask()` calls outside
 * of reducers. Safe to call in production builds for a minor perf gain.
 */
export const disableStackCapturing = (): void => {
  captureEnabled = false;
};

// ---------------------------------------------------------------------------
// withTask — attach tasks to reducer state
// ---------------------------------------------------------------------------

/**
 * Attach one or more tasks to a reducer state snapshot.
 * The tasks are queued and executed by `taskMiddleware` after the dispatch
 * completes, keeping the reducer itself synchronous.
 *
 * @example
 * function myUpdater(state, action) {
 *   const nextState = { ...state, loading: true };
 *   const task = LOAD_DATA(action.payload).bimap(loadSuccess, loadError);
 *   return withTask(nextState, task);
 * }
 */
export function withTask<S>(state: S, tasks: TaskDescriptor | TaskDescriptor[]): S {
  if (captureEnabled && !g[QUEUE_KEY].lastOrigin) {
    g[QUEUE_KEY].lastOrigin = new Error(
      '[kepler.gl] withTask() was called outside of a reducer. ' +
        'Tasks must be attached inside reducer updater functions.'
    );
  }
  const incoming = Array.isArray(tasks) ? tasks : [tasks];
  setQueue(getQueue().concat(incoming));
  return state;
}

/** Alias — accepts an array of tasks directly (same as withTask with an array) */
export const withTasks = withTask;

// ---------------------------------------------------------------------------
// Redux middleware
// ---------------------------------------------------------------------------

const microtask = Promise.resolve();

/**
 * Redux middleware that drains the task queue after every dispatched action.
 * Add this to your store's middleware chain.
 *
 * @example
 * import { taskMiddleware } from '@kepler.gl/tasks';
 * const store = createStore(reducer, applyMiddleware(taskMiddleware));
 */
export const taskMiddleware =
  (store: any) =>
  (next: any) =>
  (action: any): any => {
    if (captureEnabled && getQueue().length) {
      const err = g[QUEUE_KEY].lastOrigin;
      g[QUEUE_KEY].lastOrigin = null;
      throw err;
    }

    next(action);

    const tasks = getQueue();
    if (tasks.length === 0) return microtask;

    setQueue([]);
    g[QUEUE_KEY].lastOrigin = null;

    // Dispatch task results asynchronously to avoid re-entrancy issues.
    const dispatch = (nextAction: any) =>
      microtask.then(() => {
        // Follow-up actions belong to the same forwarded map instance unless
        // the task explicitly chooses another destination. Functions (redux
        // thunks) are not actions, so they reach the store's middleware as is.
        const forwarded = action.meta?._forward_ === '@redux-forward/FORWARD';
        const scopedAction =
          forwarded && nextAction && typeof nextAction !== 'function' && !nextAction.meta?._forward_
            ? {
                type: nextAction.type,
                payload: {
                  ...nextAction,
                  meta: {...nextAction.meta, _id_: action.payload?.meta?._id_}
                },
                meta: {
                  ...nextAction.meta,
                  _forward_: action.meta._forward_,
                  _addr_: action.meta._addr_
                }
              }
            : nextAction;
        return store.dispatch(scopedAction);
      });

    const runEffect: RunnerFn = (effect, resolve, reject, ctx) => effect(resolve, reject, ctx);

    return Promise.all(
      tasks.map(
        task =>
          new Promise((resolve, reject) => {
            // Callback tasks and parallel combinators can return before their
            // effects finish. Completion is signalled by their continuation,
            // including the dispatch of any follow-up tasks it produces.
            const complete = (nextAction: any) => dispatch(nextAction).then(resolve, reject);
            // Still propagate a rejected runner (for example a throwing map
            // callback) when it fails before invoking either continuation.
            Promise.resolve(task.run(runEffect, complete, complete, {onProgress: dispatch})).catch(
              reject
            );
          })
      )
    );
  };

// ---------------------------------------------------------------------------
// Test utilities
// ---------------------------------------------------------------------------

/**
 * @internal
 * Execute a task synchronously using a simulator function.
 * Throws if neither the resolve nor reject branch is called.
 */
function runSync(task: TaskDescriptor, simulator: RunnerFn): any {
  let outcome: any;
  let settled = false;
  task.run(
    simulator,
    value => {
      outcome = value;
      settled = true;
    },
    reason => {
      outcome = reason;
      settled = true;
    }
  );
  if (!settled) {
    throw new Error(
      `[kepler.gl] Task "${task.label}" did not call resolve or reject synchronously. ` +
        'Use drainTasksForTesting() for async tasks.'
    );
  }
  return outcome;
}

/** Simulate a task succeeding with a given value */
export const succeedTaskInTest = (task: TaskDescriptor, value?: any): any =>
  runSync(task, (_effect, resolve) => resolve(value));

/** Simulate a task failing with a given reason */
export const errorTaskInTest = (task: TaskDescriptor, reason?: any): any =>
  runSync(task, (_effect, _resolve, reject) => reject(reason));

/** Simulate a task with a custom runner (for complex scenarios) */
export const simulateTask = (task: TaskDescriptor, runner: RunnerFn): any => runSync(task, runner);

/**
 * Simulate a task that resolves multiple times (e.g. a chained sequence),
 * consuming values from the provided array in order.
 */
export const succeedTaskWithValues = (task: TaskDescriptor, values: any[]): any => {
  let cursor = 0;
  return runSync(task, (_effect, resolve) => {
    if (cursor >= values.length) {
      throw new Error(`[kepler.gl] succeedTaskWithValues: ran out of values at index ${cursor}`);
    }
    return resolve(values[cursor++]);
  });
};

/**
 * Drain the task queue and return all pending tasks.
 * Call this in tests instead of running the full middleware.
 */
export const drainTasksForTesting = (): TaskDescriptor[] => {
  const tasks = getQueue();
  setQueue([]);
  g[QUEUE_KEY].lastOrigin = null;
  return tasks;
};

/**
 * Return the current task queue without clearing it.
 * Used by merger-handler to detect tasks scheduled during a merge step.
 */
export const getGlobalTaskQueue = getQueue;

// ---------------------------------------------------------------------------
// Default export — Task static API surface
// ---------------------------------------------------------------------------

/** Tasks created by the `Task` factories below. */
type Task = TaskDescriptor;
const Task = {all, allSettled, fromCallback, fromPromise, fromPromiseWithProgress};
export {Task};
export default Task;
