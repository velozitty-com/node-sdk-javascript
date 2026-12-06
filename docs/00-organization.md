# 00: Organization & Contracts

This chapter defines the position of the SDK in the product, its package boundaries, how the binary is discovered, and which contracts it re-exports rather than redefines.

---

## 0.1 Layer Position

```mermaid
flowchart TD
    Caller["Application or orchestration layer"] --> Sdk["@cloudflare-nodes/node-sdk"]
    Sdk -->|"spawn and signals"| Binary["cloudflare-node"]
    Binary --> Edge["Cluster coordinator"]
    Binary --> Ingress["Ingress 8080"]
    Binary --> Egress["Egress 9091"]
    Sdk -.->|"re-export"| Cli["@cloudflare-nodes/node-cli"]
```

| Layer | Owns | Never does |
| :--- | :--- | :--- |
| SDK | Process supervision, event streaming, promise-based operations, type declarations | Proxying traffic, computing route matches, or writing grants by itself |
| CLI | Configuration resolution, lifecycle machine, proxies, credentials | Choosing how an application embeds control logic |
| Worker | Routing, admission, quotas, audit | Observing a local process |

The SDK is a thin control surface. It does not invent a parallel protocol: every operation maps to one CLI invocation with `--json`.

---

## 0.2 Package Boundaries

| Property | Value |
| :--- | :--- |
| Package | `@cloudflare-nodes/node-sdk` |
| Runtime | Node.js 20 or later |
| Module format | ECMAScript modules |
| Runtime dependencies | `@cloudflare-nodes/node-cli` only, resolved as a local link |
| Types | Hand-written declarations in `index.d.ts` |
| Side effects at import | None |

`src/index.js` re-exports the CLI package wholesale. Consumers therefore receive `loadConfig`, `Route`, `buildRoutes`, `validateEndpointManifest`, `Machine`, `NodeState`, `ExitCode`, and the credential helpers from the same import that provides `Node`.

---

## 0.3 Binary Discovery

| Source | Precedence | Example |
| :--- | :--- | :--- |
| `CLOUDFLARE_NODE_BIN` | Highest | `/opt/cloudflare-nodes/bin/cloudflare-node` |
| Explicit `binary` override | High | `Node.spawn(options, { binary })` |
| `PATH` lookup | Default | `cloudflare-node` |

The binary is mandatory in the environment. The SDK does not bundle the daemon, download it, or fabricate a substitute, so a missing binary surfaces as a process failure at the first operation instead of a silent no-op.

---

## 0.4 Shared Contracts

| Contract | Canonical Source | Availability |
| :--- | :--- | :--- |
| **Route manifest** | `cloudflare-worker/schema/route_endpoint.schema.json` | Re-exported `Route` and `validateEndpointManifest` |
| **Node record** | `cloudflare-worker/schema/node.schema.json` | Consumed as opaque status payloads |
| **NodeGrant** | `cloudflare-worker/schema/node_grant.schema.json` | Persisted by the CLI, never by the SDK |
| **Lifecycle state** | `node-cli/src/constants.js` | Re-exported `NodeState` |
| **CLI envelopes** | `node-cli/docs/02-cli-specification.md` | Parsed from the NDJSON stream |

Schema copies live in `schema/` and are compared against the worker source by the contract test.

---

## 0.5 Identifier Summary

| Entity | Format | Origin |
| :--- | :--- | :--- |
| **Node** | `nod.` + 27 Base62 | Worker, on handshake |
| **Enrollment** | `enr.` + 27 Base62 | Worker, on submission |
| **Grant** | `ngr.` + 64 hex | Worker, on approval; path returned as `grantPath` |
| **Event** | Dotted lowercase | CLI stream, for example `node.registered` |

Event names are the only strings the SDK matches on, and they are documented in [Chapter 01](01-architecture-and-node-controller.md#16-event-catalog).
