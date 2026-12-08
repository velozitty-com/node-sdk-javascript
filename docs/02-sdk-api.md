# 02: SDK API

This chapter specifies every option, method, receipt, and re-exported symbol available to consumers.

---

## 2.1 Import

```js
import { Node, NodeState, loadConfig, validateEndpointManifest } from '@velozitty/node-sdk'
```

The package re-exports the CLI surface, so a single dependency provides both the controller and the contract helpers.

---

## 2.2 Start Options

| Option | Type | Constraint / Enum | Description |
| :--- | :--- | :--- | :--- |
| `edge_url` | `String` | `http` or `https` URL | Cluster base URL. Required when `domain` is absent. |
| `domain` | `String` | Apex domain | Derives `https://<domain>`. |
| `module` | `String` | Non-empty | Functional module. Mandatory. |
| `upstream` | `String` | `http` URL | Application upstream. Mandatory. |
| `routes` | `Array<RouteEndpoint>` | Non-empty | Advertised manifest. Mandatory. |
| `name` | `String` | 1 to 64 characters | Node moniker. |
| `subdomain` | `String` | DNS-safe slug | Subdomain override. |
| `listen_port` | `Integer` | `1` to `65535` | Ingress port. |
| `listen_host` | `String` | IP literal | Ingress bind address. |
| `egress_port` | `Integer` | `1` to `65535` | Egress port; must differ from `listen_port`. |
| `egress_bind_host` | `String` | IP literal | Egress bind address. |
| `drain_timeout` | `Integer` | Milliseconds | Drain grace period. |
| `grant` | `String` | Absolute path | Grant path override. |
| `root` | `String` | Absolute path | Configuration root. |
| `runtime_root` | `String` | Absolute path | Runtime root. |
| `config` | `String` | Path | JSON configuration file. |
| `aliases` | `Array<String>` | Domains | Additional egress destinations. |
| `addresses` | `Array<String>` | IP strings | Addresses declared at enrollment. |
| `allowed_hosts` | `Array<String>` | Hostnames | Additional egress destinations. |
| `provider` | `Object` | `{ type, id, metadata? }` | Infrastructure descriptor. |
| `drain_on_start` | `Boolean` | `true`, `false` | Registers a drain waiter at startup. |

Every option maps to exactly one CLI flag. Unknown options are rejected by the CLI, not silently ignored, because the SDK serializes only the documented table.

```js
const node = await Node.spawn({
  domain: 'example.com',
  module: 'checkout',
  upstream: 'http://127.0.0.1:3000',
  listen_port: 8080,
  routes: [
    { path: '/api/checkout/pay', methods: ['POST'], type: 'api', access: { public: true, auth: { required: true, scopes: ['checkout.pay'] } } }
  ]
})
```

---

## 2.3 Methods

### 2.3.1 `Node.spawn(options, overrides?)`

| Override | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `binary` | `String` | `resolveBinary()` | Executable path. |
| `ready_timeout` | `Integer` | `60000` | Readiness deadline in milliseconds. |
| `spawn_impl` | `Function` | `child_process.spawn` | Injection point for tests. |

Resolves with a `Node` whose record reports `ONLINE`. Rejects with `ValidationError` for malformed options, `ProcessError` for an early exit or timeout, and `AdmissionError` for a refused handshake.

### 2.3.2 `Node.attach(options?)`

Observes the daemon recorded on disk. The returned controller carries the status record and never terminates the daemon.

### 2.3.3 `Node.enroll(options, overrides?)`

Submits enrollment, waits for the operator decision, and resolves with `{ node_id, grant_path }`. A rejection surfaces as `AdmissionError`.

### 2.3.4 Receipts

```json
{ "drained": true, "pid": 4812, "status": "offline" }
```

```json
{ "running": false, "stopped": true, "pid": 4812, "forced": false }
```

```json
{ "running": true, "pid": 4812, "node_id": "nod.3FCOFEpWeAqPXHyts4KjfXKQidV", "state": "ONLINE", "granted": true }
```

A drain that exceeds its timeout resolves with `{ "drained": false, "status": "draining" }`; the request was accepted and shutdown continues in the daemon.

---

## 2.4 Event Consumption

```js
node.onEvent(event => {
  if (event.name === 'node.recovered') {
    console.log('session restored', event.data.node_id)
  }
})

for await (const event of node.events()) {
  console.log(event.name, event.data)
}
```

`waitForEvent` resolves with the payload, including the `event` field, and rejects with `ProcessError` on timeout.

---

## 2.5 Re-Exported Surface

| Symbol | Origin | Purpose |
| :--- | :--- | :--- |
| `loadConfig` | CLI | Resolve configuration without starting a daemon |
| `parse_argv` | CLI | Reuse the flag grammar |
| `validateInitConfig` | CLI | Validate a configuration before spawning |
| `Route` | CLI | Inspect matching for a manifest |
| `buildRoutes` | CLI | Build a dispatch table |
| `validateEndpointManifest` | CLI | Validate a manifest in the application |
| `Machine` | CLI | Inspect lifecycle transitions |
| `NodeState` | CLI | Compare against canonical state names |
| `ExitCode` | CLI | Branch on documented exit codes |
| `Reporter` | CLI | Emit the same envelopes in embedding runtimes |
| `constantTimeEqual` | CLI | Reuse the proof comparison |
| `digestToken` | CLI | Reuse the perimeter digest |

---

## 2.6 Error Matrix

| Code | Method | Cause | Recovery |
| :--- | :--- | :--- | :--- |
| `VALIDATION_ERROR` | `spawn`, `enroll`, `stop`, `drain` | Missing option, closed controller | Correct the options and retry |
| `PROCESS_ERROR` | `spawn` | Binary missing, readiness timeout, early exit | Inspect `stderr` and the exit code |
| `PROCESS_ERROR` | `status`, `notify` | No running daemon | Start a daemon or attach first |
| `ADMISSION_REJECTED` | `spawn`, `enroll` | Grant unknown, revoked, or rejected | Re-run `enroll` after approval |
