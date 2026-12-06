# Node SDK (`@cloudflare-nodes/node-sdk`)

Programmatic control of the compute node: spawn a daemon, stream lifecycle events, query status, drain, stop, and enroll. The SDK drives the `cloudflare-node` binary and re-exports the CLI contract so consumers hold a single dependency.

---

## 1. Documentation

* [**Documentation Suite**](docs/README.md)
* [00 — Organization & Contracts](docs/00-organization.md)
* [01 — Architecture & Node Controller](docs/01-architecture-and-node-controller.md)
* [02 — SDK API](docs/02-sdk-api.md)
* [03 — Execution & Streaming](docs/03-execution-and-streaming.md)

---

## 2. Modules

### `src/node.js`
`Node` controller with the `spawn`, `attach`, and `enroll` factories, event streaming, and the administrative operations.

### `src/process.js`
`ProcessRunner`: process supervision, NDJSON parsing, exit accounting, and failure construction.

### `src/options.js`
Option validation and serialization into the exact CLI flag grammar.

### `src/errors.js`
`NodeError`, `ValidationError`, `ProcessError`, and `AdmissionError` with stable codes.

### `src/index.js`
Public surface, including the wholesale re-export of `@cloudflare-nodes/node-cli`.

### `index.d.ts`
Type declarations for every exported symbol.

---

## 3. Usage

```js
import { Node } from '@cloudflare-nodes/node-sdk'

const node = await Node.spawn({
  domain: 'example.com',
  module: 'checkout',
  upstream: 'http://127.0.0.1:3000',
  routes: [{ path: '/api/ping', methods: ['GET'], type: 'api', access: { public: true } }]
})

node.onEvent(event => console.log(event.name))

const status = await node.status()
await node.drain({ timeout: 60000 })
await node.stop()
```

Installation, binary provisioning, and verification are documented in [DEPLOYMENT.md](DEPLOYMENT.md).
