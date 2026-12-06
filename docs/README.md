# Node SDK

This documentation suite specifies `@cloudflare-nodes/node-sdk`, the programmatic control surface for the compute node sidecar. The SDK drives the `cloudflare-node` binary, streams its lifecycle events, and exposes the administrative operations as awaited promises.

---

## 1. Documentation Suite

| Chapter | Title | Scope |
| :--- | :--- | :--- |
| **[00](00-organization.md)** | **Organization & Contracts** | Layer position, package boundaries, binary discovery, and the shared schema contract. |
| **[01](01-architecture-and-node-controller.md)** | **Architecture & Node Controller** | Controller ownership, factories, lifecycle events, and error taxonomy. |
| **[02](02-sdk-api.md)** | **SDK API** | Options, methods, receipts, and the re-exported CLI surface. |
| **[03](03-execution-and-streaming.md)** | **Execution & Streaming** | Process supervision, NDJSON parsing, timeouts, and shutdown semantics. |

---

## 2. Canonical Cross-References


Implementations: [CLI Documentation](../../cli/docs/README.md), [Worker Documentation](../../../worker/docs/README.md).

---

## 3. Schema Contracts

| Schema | File |
| :--- | :--- |
| **RouteEndpoint** | [route_endpoint.schema.json](../schema/route_endpoint.schema.json) |
| **ClusterNode** | [node.schema.json](../schema/node.schema.json) |
| **NodeGrant** | [node_grant.schema.json](../schema/node_grant.schema.json) |
| **SessionTokenRecord** | [session_token.schema.json](../schema/session_token.schema.json) |
| **AuditEvent** | [audit_event.schema.json](../schema/audit_event.schema.json) |

The copies are vendored from `cloudflare-worker/schema` and verified by the contract test.

---

## 4. Operations

Installation, binary provisioning, and verification are specified in [DEPLOYMENT.md](../DEPLOYMENT.md).
