import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import { toArgs, validateStartOptions } from '../src/options.js'
import { AdmissionError, ProcessError, ValidationError } from '../src/errors.js'

const OPTIONS = {
  edge_url: 'https://edge.example.com',
  module: 'checkout',
  upstream: 'http://127.0.0.1:3000',
  routes: [{ path: '/api/ping', methods: ['GET'], type: 'api', access: { public: true } }]
}

describe('Argument serialization', () => {
  it('serializes flags, arrays, and the route manifest', () => {
    const args = toArgs('init', Object.assign({}, OPTIONS, {
      listen_port: 8080,
      egress_port: 9091,
      aliases: ['a.example.com', 'b.example.com'],
      provider: { type: 'hetzner', id: 'server-1' }
    }))

    assert.equal(args[0], 'init')
    assert.equal(args[1], '--json')
    assert.equal(args[args.indexOf('--edge-url') + 1], 'https://edge.example.com')
    assert.equal(args[args.indexOf('--listen-port') + 1], '8080')
    assert.equal(args[args.indexOf('--aliases') + 1], 'a.example.com,b.example.com')
    assert.deepEqual(JSON.parse(args[args.indexOf('--routes') + 1]), OPTIONS.routes)
    assert.deepEqual(JSON.parse(args[args.indexOf('--provider') + 1]), { type: 'hetzner', id: 'server-1' })
  })

  it('omits absent options', () => {
    const args = toArgs('status')
    assert.deepEqual(args, ['status', '--json'])
  })
})

describe('Start option validation', () => {
  it('accepts a complete option set', () => {
    assert.doesNotThrow(() => validateStartOptions(OPTIONS))
    assert.doesNotThrow(() => validateStartOptions(Object.assign({}, OPTIONS, { domain: undefined })))
  })

  it('rejects incomplete option sets', () => {
    assert.throws(() => validateStartOptions(null), ValidationError)
    assert.throws(() => validateStartOptions(Object.assign({}, OPTIONS, { edge_url: undefined })), /edge_url or domain/)
    assert.throws(() => validateStartOptions(Object.assign({}, OPTIONS, { module: '' })), /module is required/)
    assert.throws(() => validateStartOptions(Object.assign({}, OPTIONS, { upstream: 'tcp://host' })), /upstream is required/)
    assert.throws(() => validateStartOptions(Object.assign({}, OPTIONS, { routes: [] })), /routes must be a non-empty array/)
    assert.throws(() => validateStartOptions(Object.assign({}, OPTIONS, { listen_port: 80, egress_port: 80 })), /must differ/)
  })
})

describe('Error taxonomy', () => {
  it('carries stable codes and serializes', () => {
    assert.equal(new ValidationError('bad').code, 'VALIDATION_ERROR')
    assert.equal(new AdmissionError('refused').code, 'ADMISSION_REJECTED')

    const failure = new ProcessError('stop failed', { exit_code: 2, stderr: 'conflict' })
    assert.equal(failure.code, 'PROCESS_ERROR')
    assert.equal(failure.exit_code, 2)
    assert.deepEqual(failure.toJSON(), { name: 'ProcessError', code: 'PROCESS_ERROR', message: 'stop failed' })
  })
})
