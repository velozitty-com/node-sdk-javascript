import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import { ProcessRunner } from '../src/process.js'
import { Node } from '../src/node.js'
import { AdmissionError } from '../src/errors.js'
import { createFakeSpawn } from './helpers/fake-child.js'

const OPTIONS = {
  edgeUrl: 'https://edge.example.com',
  module: 'checkout',
  upstream: 'http://127.0.0.1:3000',
  routes: [{ path: '/api/ping', methods: ['GET'], access: { public: true } }]
}

const READY = [
  { success: true, data: { event: 'node.registered', node_id: 'nod.1' } },
  { success: true, data: { event: 'node.listening', listen_port: 8080 } },
  { success: true, data: { node_id: 'nod.1', status: 'ONLINE' } }
]

describe('Process runner', () => {
  it('parses events, records, and failures from the NDJSON stream', async () => {
    const { spawnImpl, children } = createFakeSpawn(() => [
      { success: true, data: { event: 'node.registered', node_id: 'nod.1' } },
      { success: true, data: { node_id: 'nod.1' } },
      { success: false, error: 'registration rejected' },
      { exit: 5 }
    ])

    const runner = new ProcessRunner({ command: 'cloudflare-node', args: ['init', '--json'], spawnImpl }).start()
    const seen = []
    runner.onRecord(record => seen.push(record.type))

    const result = await runner.wait()

    assert.equal(children[0].args[0], 'init')
    assert.deepEqual(seen, ['event', 'record', 'failure', 'exit'])
    assert.equal(result.code, 5)
    assert.match(runner.failure('init failed').message, /init failed/)
  })
})

describe('Node controller', () => {
  it('spawns a daemon and resolves on the terminal record', async () => {
    const { spawnImpl } = createFakeSpawn(() => READY)
    const node = await Node.spawn(OPTIONS, { binary: 'cloudflare-node', spawnImpl })

    assert.equal(node.record.status, 'ONLINE')
    assert.deepEqual(await node.waitForEvent('node.listening'), { event: 'node.listening', listen_port: 8080 })
  })

  it('classifies admission rejections', async () => {
    const { spawnImpl } = createFakeSpawn(() => [
      { success: false, error: 'registration rejected: invalid or unknown node grant' },
      { exit: 5 }
    ])

    await assert.rejects(() => Node.spawn(OPTIONS, { spawnImpl, readyTimeout: 2000 }), AdmissionError)
  })

  it('rejects malformed options before spawning', async () => {
    await assert.rejects(() => Node.spawn(Object.assign({}, OPTIONS, { module: '' })), /module is required/)
  })

  it('executes administrative commands against the same binary', async () => {
    const { spawnImpl, children } = createFakeSpawn(args => args[0] === 'init'
      ? READY
      : [{ success: true, data: { drained: true, status: 'offline' } }, { exit: 0 }])

    const node = await Node.spawn(OPTIONS, { binary: 'cloudflare-node', spawnImpl })
    const receipt = await node.drain({ timeout: 1000 })

    assert.deepEqual(receipt, { drained: true, status: 'offline' })
    assert.equal(children[1].args[0], 'drain')
    assert.equal(children[1].args[children[1].args.indexOf('--timeout') + 1], '1000')
  })

  it('streams events through an async iterator', async () => {
    const { spawnImpl } = createFakeSpawn(() => READY)
    const node = await Node.spawn(OPTIONS, { spawnImpl })
    const names = []

    for await (const event of node.events()) {
      names.push(event.name)
      if (names.length === 2) {
        break
      }
    }

    assert.deepEqual(names, ['node.registered', 'node.listening'])
  })
})
