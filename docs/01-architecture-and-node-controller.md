# 01: Architecture & Node Controller

This chapter specifies controller ownership, the static factories, the streaming model, the failure taxonomy, and the event catalog.

---

## 1.1 Ownership Model

```mermaid
sequenceDiagram
    autonumber
    participant App as Application
    participant Sdk as Node
    participant Runner as ProcessRunner
    participant Cli as cloudflare-node

    App->>Sdk: Node.spawn(options)
    Sdk->>Runner: start init --json
    Runner->>Cli: spawn
    Cli-->>Runner: NDJSON events
    Runner-->>Sdk: parsed records
    Sdk-->>App: resolve with record ONLINE
    App->>Sdk: drain()
    Sdk->>Runner: spawn drain --json
    Runner-->>Sdk: receipt
    Sdk-->>App: { drained, status }
```

A controller either owns a process or observes one.

| Factory | Ownership | Terminates the daemon |
| :--- | :--- | :--- |
| `Node.spawn` | Owns the `init` process | Yes, through `SIGTERM` on failure and `stop()` |
| `Node.attach` | Observes a daemon started elsewhere | No; operations run as separate invocations |
| `Node.enroll` | Owns a short-lived enroll process | Not applicable |

Operations other than `stop()` do not mutate the owned process: `drain`, `notify`, and `status` each invoke the binary as an independent command so their receipts are authoritative even when the controller's event buffer is empty.

---

## 1.2 Static Factories

| Factory | Signature | Resolves With |
| :--- | :--- | :--- |
| `spawn` | `(options, overrides?)` | `Node` once the terminal record arrives |
| `attach` | `({ binary? })` | `Node` carrying the observed record |
| `enroll` | `(options, overrides?)` | `{ nodeId, grantPath }` |

`spawn` validates options before any process exists. A readiness timeout or an early exit terminates the child and rejects, so no orphan daemon survives a failed start.

---

## 1.3 Instance Surface

| Member | Returns | Contract |
| :--- | :--- | :--- |
| `onEvent(listener)` | Unsubscribe function | Synchronous notification for every streamed event. |
| `events()` | `AsyncGenerator` | Buffered events first, then live events, until the process closes. |
| `waitForEvent(name, timeout?)` | `Promise<Object>` | Resolves with the payload of the named event. |
| `status()` | `Promise<NodeRecord>` | Runs `status --json`. |
| `drain(options?)` | `Promise<DrainReceipt>` | Runs `drain --json`. |
| `notify()` | `Promise<Object>` | Runs `notify --json`. |
| `stop(options?)` | `Promise<StopReceipt>` | Runs `stop --json` and closes the controller. |
| `waitForExit()` | `Promise<{code, stderr}>` | Resolves when the owned process exits. |
| `toJSON()` | `{binary, record, exit}` | Diagnostics snapshot. |

---

## 1.4 Failure Taxonomy

| Class | Code | Trigger |
| :--- | :--- | :--- |
| `ValidationError` | `VALIDATION_ERROR` | Malformed options, missing event name, operation on a closed controller |
| `ProcessError` | `PROCESS_ERROR` | Non-zero exit, unparsable readiness, missing binary, timeout |
| `AdmissionError` | `ADMISSION_REJECTED` | Registration refused or enrollment rejected |

Every error carries `code`, and `ProcessError` additionally carries `exitCode` and the captured `stderr`. Classification inspects the CLI message only for admission patterns; all other failures preserve their type.

---

## 1.5 Readiness and Shutdown

| Constant | Value | Meaning |
| :--- | :--- | :--- |
| `DEFAULT_READY_TIMEOUT` | `60000` ms | Deadline for the terminal record and for `waitForEvent`. |
| `DEFAULT_OPERATION_TIMEOUT` | `300000` ms | Deadline for enrollment. |
| Readiness poll | `25` ms | Interval inspecting the parsed record. |

The terminal record is the first streamed object without an `event` field, which is exactly the envelope emitted after the first accepted heartbeat. Shutdown terminates the child, marks the controller closed, and releases every pending iterator; a closed controller refuses further operations with `ValidationError` instead of spawning against a dead record.

---

## 1.6 Event Catalog

| Event | Emitted When | Notable Fields |
| :--- | :--- | :--- |
| `enroll.submitted` | Enrollment payload accepted | `name`, `module` |
| `enroll.pending` | Ticket created | `id` |
| `enroll.waiting` | Poll iteration without a decision | `id`, `attempt` |
| `enroll.approved` | Grant persisted | `id`, `node_id` |
| `enroll.rejected` | Operator rejected | `id` |
| `node.registered` | Handshake accepted | `node_id`, `status` |
| `node.listening` | Ingress and egress bound | `node_id`, `listen_port`, `egress_port` |
| `node.draining` | Drain started | `reason`, `timeout` |
| `node.offline` | Listeners closed | `node_id` |
| `node.heartbeat_failed` | Transport or protocol failure | `attempt`, `error` |
| `node.recovering` | Re-handshake scheduled | `attempt`, `delay` |
| `node.recovered` | Handshake succeeded again | `node_id` |
| `node.recovery_failed` | Re-handshake failed | `error` |
| `node.reconnect_exhausted` | Recovery budget consumed | `attempts` |
| `node.signal` | Supervised signal received | `signal` |
| `node.drain_notify_failed` | Edge drain dispatch failed | `error` |

Event names are stable within a major version. Consumers may ignore unknown events; they may not assume ordering beyond the lifecycle sequence documented in the CLI chapter.
