# 03: Execution & Streaming

This chapter specifies how the SDK executes the binary, parses its stream, enforces timeouts, and shuts processes down without orphaned daemons.

---

## 3.1 Execution Model

```mermaid
flowchart LR
    Call["Node method"] --> Args["toArgs"]
    Args --> Runner["ProcessRunner"]
    Runner -->|"spawn"| Binary["cloudflare-node --json"]
    Binary -->|"stdout lines"| Parser["NDJSON parser"]
    Parser -->|"event"| Queue["Event queue and subscribers"]
    Parser -->|"record"| Ready["Readiness resolution"]
    Parser -->|"failure"| Taxonomy["Error classification"]
    Binary -->|"exit"| Exit["Exit receipt"]
```

| Concern | Implementation |
| :--- | :--- |
| Transport | Standard input ignored; standard output parsed line by line; standard error captured verbatim |
| Encoding | UTF-8 with newline framing |
| Partial lines | Buffered until a newline arrives; the remaining buffer is flushed on exit |
| Non-JSON lines | Emitted as `noise` records and never treated as data |
| Failure envelopes | Converted into `failure` records carrying a `ProcessError` |

---

## 3.2 Record Classification

| Record | Detection | Effect |
| :--- | :--- | :--- |
| `event` | `data.event` is a string | Pushed to the queue and delivered to subscribers |
| `record` | Envelope without `event` | Stored as the controller record and resolves readiness |
| `failure` | `success: false` | Classified into `AdmissionError` or `ProcessError` |
| `exit` | Process termination | Records the exit code and closes the controller |
| `noise` | Unparsable line | Preserved for diagnostics |

The readiness record is always the terminal envelope: `{ "success": true, "data": { "node_id": "...", "status": "ONLINE" } }`. Events never satisfy readiness, so a node that registers but fails to open its listeners is not reported as ready.

---

## 3.3 Timeouts

| Scope | Constant | Value | Behaviour on expiry |
| :--- | :--- | :--- | :--- |
| Readiness | `DEFAULT_READY_TIMEOUT` | `60000` ms | Terminate the child with `SIGTERM` and reject |
| Enrollment | `DEFAULT_OPERATION_TIMEOUT` | `300000` ms | Reject with `ProcessError` |
| Event wait | `DEFAULT_READY_TIMEOUT` | `60000` ms | Reject with `ProcessError` |
| `stop` grace | CLI `--timeout` | `10000` ms | CLI escalates to `SIGKILL` |
| `drain` grace | CLI `--timeout` | `120000` ms | CLI reports `draining` |

Timers are unref'd, so a pending deadline never keeps the host process alive after the application finishes.

---

## 3.4 Shutdown Semantics

| Situation | Action |
| :--- | :--- |
| `stop()` | Runs `stop --json`, marks the controller closed, releases iterators |
| Spawn failure | Sends `SIGTERM` to the child before rejecting |
| Process exit | Records `{ code, stderr }`, closes the controller, resolves `waitForExit` |
| Application exit | The owned child receives the supervisor's signal; the CLI drains and exits |

The SDK never sends `SIGKILL` directly. Escalation belongs to the CLI so the timeout contract stays in one place.

---

## 3.5 Determinism and Testability

The runner accepts a `spawnImpl` override, so the full controller is verifiable with a synthetic child.

```js
const { spawnImpl } = createFakeSpawn(() => [
  { success: true, data: { event: 'node.registered', node_id: 'nod.1' } },
  { success: true, data: { node_id: 'nod.1', status: 'ONLINE' } }
])

const node = await Node.spawn(options, { spawnImpl })
```

| Property | Guarantee |
| :--- | :--- |
| No network access | The SDK never opens sockets; only the CLI talks to the cluster |
| No filesystem writes | Grants, PIDs, and records belong to the CLI |
| No global state | Each controller owns exactly one process and one queue |
| Reproducible ordering | Buffered events are delivered before live events |

---

## 3.6 Operational Limits

| Limit | Value | Rationale |
| :--- | :--- | :--- |
| Controllers per process | Unbounded | One daemon per host is enforced by the CLI PID file |
| Concurrent operations | Independent | Each operation spawns its own short-lived invocation |
| Retained events | Unbounded until consumed | Consumers that never drain the iterator grow the queue |
| Captured stderr | Unbounded | Bounded by the CLI output volume per invocation |

Applications that start a daemon and never consume `events()` should use `onEvent` with a filtered listener instead of an iterator.
