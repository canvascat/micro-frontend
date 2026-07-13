# Micro-Frontend Runtime Extraction Design

## Context

The existing runtime lives in `qt-base/src/micro-frontend`. It contains 55 source files and approximately 3,400 lines covering application registration, HTML entry loading, Shadow DOM mounting, sandboxing, shared data, and global events.

The production consumers establish the compatibility target:

- `platform` registers complete child application `index.html` URLs with hash-based activation functions.
- `system` is built as a UMD library named `micro-app` and exposes `mount()` and `unmount()`.
- Shared data is stored on the native window.
- Cross-application notifications use native-window custom events.

The current workspace is a new Vite+ monorepo. Its generated `apps/website` and `packages/utils` projects are disposable starter content and will be removed.

## Scope

The first delivery creates an independently buildable runtime and two basic applications:

```text
micro-frontend/
  apps/
    host-basic/
    subapp-basic/
  packages/
    micro-frontend/
```

This delivery must demonstrate registration, hash-route activation, HTML entry loading, mounting, unmounting, shared data, bidirectional events, loading state, and load failure state.

The `host-platform-like` and `subapp-system-like` applications, production repository migrations, registry publication, and non-micro-frontend `qt-base` capabilities are outside this delivery.

## Selected Approach

Use a compatibility-first extraction. Migrate the existing runtime as a unit instead of rewriting a reduced loader or publishing an adapter around `@qt/base`.

This approach preserves the behavior relied on by `platform` and `system`. The extraction may make narrowly scoped, backward-compatible reliability changes, but it will not replace the current protocol, Shadow DOM model, sandbox design, or hash-routing convention.

## Workspace Design

The root private package will be renamed from `micro-frontend` to `micro-frontend-workspace`, preventing a workspace package-name collision.

The generated `apps/website` and `packages/utils` directories will be deleted. Root scripts and Vite+ tasks will cover the new package and applications, including a command that starts both basic applications for local integration testing.

The project continues to use Vite+ commands for installation, formatting, linting, type checking, testing, building, and development.

## Runtime Package

`packages/micro-frontend` declares the unscoped package name `micro-frontend`.

Its direct runtime dependencies are the dependencies already used by the extracted implementation:

- `single-spa`
- `lodash-es`

The existing `EventHandler` import from `qt-base/core` becomes a package-local function type. No other `qt-base` module may be imported by the new package.

The public entry point exports only:

```ts
export { MicroFrontend } from "micro-frontend";
export type { MicroAppConfig } from "micro-frontend";
export { setGlobalData, getGlobalData, publishEvent, subscribeEvent } from "micro-frontend";
```

`MicroApp`, `Sandbox`, loader internals, patchers, membrane implementation, and constants remain internal. Package exports must not expose internal paths.

## Runtime Contract

The host registers a child application's complete HTML entry URL, not a JavaScript entry URL. The runtime fetches that HTML, resolves and fetches its styles and scripts relative to the child deployment URL, and mounts the resulting document inside an open Shadow DOM.

The child bundle exposes a UMD global named `micro-app` with these lifecycle methods:

```ts
interface MicroAppLifecycle {
  mount(): void | Promise<void>;
  unmount(): void | Promise<void>;
}
```

The runtime accepts both synchronous and asynchronous lifecycle implementations. It waits for lifecycle and sandbox transitions before resolving the corresponding single-spa lifecycle.

`MicroAppConfig` preserves its existing fields and adds one optional, backward-compatible error callback:

```ts
interface MicroAppConfig {
  name: string;
  route: string | ((location: Location) => boolean);
  url: string;
  loading?: (show: boolean) => void;
  error?: (error: unknown) => void;
}
```

The runtime calls `error()` when loading fails and then rethrows the same failure to single-spa.

Shared data remains keyed state on the native window. Events remain `CustomEvent` instances dispatched on the native window. `subscribeEvent()` returns an unsubscribe function.

## Compatibility-Safe Reliability Changes

The extraction includes the following targeted corrections:

- The optional loading callback receives `false` after either successful or failed loading.
- HTML, stylesheet, and script requests reject non-successful HTTP responses with the resource URL in the error.
- Single-spa lifecycle functions wait for sandbox and child lifecycle promises.
- Missing `mount()` or `unmount()` keeps the existing no-op fallback so one invalid child does not block other applications, while logging a precise error.
- Unmount waits for lifecycle completion, removes the Shadow DOM host, and releases sandbox-managed listeners, timers, and document patches.

No new retry policy, prefetching, caching API, application props protocol, or history-routing mode is introduced.

## Basic Host Application

`apps/host-basic` is a framework-free TypeScript application. It imports the workspace `micro-frontend` package and registers `subapp-basic` under a hash route such as `#/app/basic`.

The host interface is a restrained operational surface containing:

- Navigation between the host home route and child route.
- Child loading, mounted, unmounted, and failed status.
- A shared-data editor that writes a small typed example object.
- A command that publishes a host-to-child event.
- A chronological event log for child-to-host messages.
- A stable child application mount region.

The child HTML URL is configurable through a Vite environment variable and has a local-development default.

## Basic Child Application

`apps/subapp-basic` is a framework-free TypeScript application. Its build produces a complete `index.html` and a classic single-file UMD/IIFE-compatible script that assigns the `micro-app` lifecycle global expected by the existing runtime.

On mount, the child renders its view into the body supplied by its own HTML entry, reads current shared data, and subscribes to host events. It shows its mount state and received payload, includes a small local counter, and can publish a child-to-host event.

On unmount, it removes event subscriptions and application-owned listeners and clears rendered state. Remounting must not duplicate subscriptions or UI.

Both applications use Lucide icons for familiar actions and maintain fixed control dimensions so loading and dynamic content do not shift the layout.

## Data And Event Flow

1. The host initializes shared data and event subscriptions.
2. The host registers the child HTML URL and starts `MicroFrontend`.
3. A hash change activates the registered single-spa application.
4. The runtime fetches HTML and referenced resources, creates the Shadow DOM document, creates the sandbox, and evaluates scripts.
5. The runtime resolves `micro-app` from sandbox global state and invokes `mount()`.
6. Host and child exchange keyed data through the native-window data store and notifications through native-window custom events.
7. Leaving the route invokes `unmount()`, releases side effects, and removes the child Shadow DOM host.

## Error Handling

Loading failures are surfaced to single-spa and displayed by the host as a compact failure state. Error messages identify whether the HTML entry, stylesheet, script, container, document structure, or lifecycle contract failed.

The host remains usable after a child failure. Returning to the child route may attempt loading again according to single-spa's application status behavior; this delivery does not add an independent retry state machine.

Communication handlers are responsible for their own domain errors. Publishing an event with no subscribers remains a valid no-op.

## Testing Strategy

Implementation follows test-driven development for runtime behavior.

Unit and DOM tests cover:

- Setting, replacing, and reading shared data.
- Publishing, subscribing, payload delivery, and unsubscribe behavior.
- HTML parsing, relative resource resolution, inline resources, and failed HTTP responses.
- Duplicate application registration, start idempotence, and missing host containers.
- Synchronous and asynchronous mount and unmount behavior.
- Loading callback reset on success and failure.
- Side-effect cleanup and safe remount behavior.

Workspace verification runs:

```text
vp check
vp test
vp run -r build
```

Browser acceptance starts both applications and verifies:

- The child is absent on the host home route.
- Navigating to the child route fetches and mounts the child.
- Host-to-child shared data and events are visible.
- Child-to-host events appear once in the host log.
- Navigating away unmounts the child and returning mounts it without duplicate handlers.
- An invalid child URL exits loading state and presents a failure state.

## Acceptance Criteria

The first delivery is complete when:

1. `micro-frontend` builds without importing `qt-base`.
2. The public package surface matches this design and does not export `Sandbox`.
3. `host-basic` loads `subapp-basic` from its HTML entry on the configured hash route.
4. Mount and unmount work repeatedly without duplicated side effects.
5. Shared data and events work in both directions.
6. Relative child assets resolve from the child deployment URL.
7. Loading and failure states settle correctly.
8. Vite+ checks, tests, and recursive builds pass.
9. Browser acceptance passes on desktop and mobile-sized viewports without overlapping controls or content.

## Deferred Work

The next design cycle may add `host-platform-like` and `subapp-system-like`, compare the extracted package against production integrations, document production migration changes, and prepare private registry publication. Those activities do not expand this delivery.
