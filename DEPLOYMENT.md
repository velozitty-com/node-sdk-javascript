# Deployment: `@cloudflare-nodes/node-sdk`

Operational procedure for installing the SDK, provisioning the binary, and verifying the control surface.

---

## 1. Prerequisites

| Requirement | Detail |
| :--- | :--- |
| **Runtime** | Node.js 20 or later |
| **Binary** | `cloudflare-node` on `PATH`, or `CLOUDFLARE_NODE_BIN` pointing at the executable |
| **Host** | The same Linux host the daemon supervises |
| **Cluster access** | A grant provisioned through the CLI or the `enroll` factory |

The SDK does not bundle the daemon and has no dependency other than `@cloudflare-nodes/node-cli`.

---

## 2. Installation

```bash
npm install @cloudflare-nodes/node-sdk @cloudflare-nodes/node-cli
```

The latter installs the `cloudflare-node` binary. For a monorepo checkout without registry publication:

```bash
npm install --save file:../cloudflare-nodes/node/sdk-javascript
```

`file:` dependencies create the local link required by the re-export in `src/index.js`.

---

## 3. Binary Provisioning

```bash
command -v cloudflare-node
export CLOUDFLARE_NODE_BIN=/usr/local/bin/cloudflare-node
```

| Resolution | Precedence |
| :--- | :--- |
| `CLOUDFLARE_NODE_BIN` | Highest |
| `Node.spawn(options, { binary })` | High |
| `PATH` lookup | Default |

A missing binary surfaces as `ProcessError` with the spawn failure as its cause. The SDK never fabricates a substitute process.

---

## 4. First Run

```js
import { Node } from '@cloudflare-nodes/node-sdk'

const node = await Node.spawn({
  edgeUrl: 'https://example.com',
  module: 'checkout',
  upstream: 'http://127.0.0.1:3000',
  routes: [{ path: '/api/ping', methods: ['GET'], type: 'api', access: { public: true } }]
})

console.log(await node.status())
await node.stop()
```

1. `spawn` validates the options and starts `init --json`.
2. The controller resolves when the terminal record reports `ONLINE`.
3. `status` and `stop` invoke the binary as independent commands.

---

## 5. Grant Provisioning

```js
import { Node } from '@cloudflare-nodes/node-sdk'

const { nodeId, grantPath } = await Node.enroll({
  domain: 'example.com',
  module: 'checkout',
  upstream: 'http://127.0.0.1:3000',
  routes: [{ path: '/api/ping', methods: ['GET'], type: 'api', access: { public: true } }]
})
```

The operator approves the ticket on the edge, the CLI writes the grant at mode `0600`, and `nodeId` identifies the cluster record.

---

## 6. Verification

```bash
npm test
```

| Suite | Coverage |
| :--- | :--- |
| `options.test.js` | Flag serialization, option validation, error taxonomy |
| `node.test.js` | Streaming parse, readiness, admission classification, administrative dispatch, async iterator |

The barrel import is verified separately:

```bash
node -e "import('./src/index.js').then(m => console.log('Node' in m && 'loadConfig' in m))"
```

---

## 7. Compatibility Matrix

| SDK | CLI | Worker | Notes |
| :--- | :--- | :--- | :--- |
| `1.0.x` | `1.0.x` | `1.0.x` | Event names stable; flat lifecycle envelopes; no versioned endpoints. |
