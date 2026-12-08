/**
 * Node lifecycle controller.
 * Owns a CLI daemon started by this process, streams its NDJSON events, and exposes the
 * administrative operations as awaited promises. The SDK never proxies traffic itself.
 *
 * @see docs/01-architecture-and-node-controller.md
 */

import process from 'node:process'

import { ProcessRunner } from './process.js'
import { validateStartOptions, toArgs } from './options.js'
import { AdmissionError, ProcessError, ValidationError } from './errors.js'

// Constants for lifecycle system

const DEFAULT_READY_TIMEOUT = 60000
const DEFAULT_OPERATION_TIMEOUT = 300000

// Object

export class Node {

  // Static

  /**
   * Starts a daemon and resolves once it reports `ONLINE`.
   *
   * @param {Object} options - Start options
   * @param {Object} [overrides={}] - Execution overrides
   * @param {string} [overrides.binary] - Executable path
   * @param {number} [overrides.ready_timeout] - Readiness deadline in milliseconds
   * @param {Function} [overrides.spawn_impl] - Spawn implementation
   * @returns {Promise<Node>} Controller for the running daemon
   */
  static async spawn(options, { binary = resolveBinary(), ready_timeout = DEFAULT_READY_TIMEOUT, spawn_impl } = {}) {
    validateStartOptions(options)

    const runner = new ProcessRunner({ command: binary, args: toArgs('init', options), spawn_impl }).start()
    const node = new Node(runner, { binary, spawn_impl })

    try {
      node.record = await node.awaitRecord(ready_timeout)
    } catch (err) {
      runner.signal('SIGTERM')
      throw err
    }

    return node
  }

  /**
   * Attaches to a daemon started elsewhere without taking ownership.
   *
   * @param {Object} [options={}] - Attachment options
   * @param {string} [options.binary] - Executable path
   * @returns {Promise<Node>} Controller with the observed record
   */
  static async attach({ binary = resolveBinary() } = {}) {
    const runner = new ProcessRunner({ command: binary, args: toArgs('status') }).start()
    const node = new Node(runner, { binary })
    node.record = await node.awaitRecord(DEFAULT_READY_TIMEOUT)

    return node
  }

  /**
   * Submits enrollment and persists the approved grant.
   *
   * @param {Object} options - Enrollment options
   * @param {Object} [overrides={}] - Execution overrides
   * @returns {Promise<{node_id: string, grant_path: string}>} Approved admission
   */
  static async enroll(options, { binary = resolveBinary(), timeout = DEFAULT_OPERATION_TIMEOUT, spawn_impl } = {}) {
    validateStartOptions(options)

    const runner = new ProcessRunner({ command: binary, args: toArgs('enroll', options), spawn_impl }).start()
    const agent = new Node(runner, { binary, spawn_impl })
    const record = await agent.awaitRecord(timeout)
    const result = agent.exit

    if (result !== null && result.code !== 0) {
      throw runner.failure('enrollment failed')
    }

    return { node_id: record.node_id, grant_path: record.grant_path }
  }

  // Object

  /**
   * Creates a controller bound to a process runner.
   *
   * @param {ProcessRunner} runner - Running CLI process
   * @param {Object} options - Controller options
   * @param {string} options.binary - Executable path
   * @param {Object} [options.env=process.env] - Environment inherited by operations
   * @param {Function} [options.spawn_impl] - Spawn implementation for administrative operations
   */
  constructor(runner, { binary, env = process.env, spawn_impl } = {}) {
    // Verifications
    if (!(runner instanceof ProcessRunner)) {
      throw new TypeError('runner must be a ProcessRunner')
    } else if (typeof binary !== 'string' || binary.length === 0) {
      throw new TypeError('binary must be a non-empty string')
    }

    this.runner = runner
    this.binary = binary
    this.env = env
    this.spawn_impl = spawn_impl
    this.record = null
    this.exit = null
    this.queue = []
    this.waiters = []
    this.recordWaiters = []
    this.subscribers = new Set()
    this.closed = false

    this.runner.onRecord(record => this.consume(record))
  }

  // Public Methods

  /**
   * Subscribes to lifecycle events.
   *
   * @param {Function} listener - Receives `{ name, data }`
   * @returns {Function} Unsubscribe function
   */
  onEvent(listener) {
    // Verifications
    if (typeof listener !== 'function') {
      throw new TypeError('listener must be a function')
    }

    this.subscribers.add(listener)
    return () => this.subscribers.delete(listener)
  }

  /**
   * Iterates buffered and future events until the daemon closes.
   *
   * @returns {AsyncGenerator<{name: string, data: Object}>} Event stream
   */
  async *events() {
    while (true) {
      while (this.queue.length > 0) {
        yield this.queue.shift()
      }

      if (this.closed) {
        return
      }

      yield await new Promise(resolve => this.waiters.push(resolve))
    }
  }

  /**
   * Waits until a named event arrives.
   *
   * @param {string} name - Event name
   * @param {number} [timeout=DEFAULT_READY_TIMEOUT] - Deadline in milliseconds
   * @returns {Promise<Object>} Event payload
   */
  async waitForEvent(name, timeout = DEFAULT_READY_TIMEOUT) {
    // Verifications
    if (typeof name !== 'string' || name.length === 0) {
      throw new ValidationError('event name must be a non-empty string')
    }

    const existing = this.queue.find(entry => entry.name === name)
    if (existing !== undefined) {
      this.queue = this.queue.filter(entry => entry !== existing)
      return existing.data
    }

    return withTimeout(new Promise(resolve => {
      const unsubscribe = this.onEvent(event => {
        if (event.name === name) {
          unsubscribe()
          resolve(event.data)
        }
      })
    }), timeout, 'timed out waiting for event ' + name)
  }

  /**
   * Reports the daemon information record.
   *
   * @returns {Promise<Object>} Status payload
   */
  async status() {
    return this.execute('status')
  }

  /**
   * Requests graceful draining.
   *
   * @param {Object} [options={}] - Drain options
   * @param {number} [options.timeout] - Maximum wait in milliseconds
   * @returns {Promise<Object>} Drain receipt
   */
  async drain({ timeout } = {}) {
    return this.execute('drain', { timeout })
  }

  /**
   * Signals an immediate liveness report.
   *
   * @returns {Promise<Object>} Notification receipt
   */
  async notify() {
    return this.execute('notify')
  }

  /**
   * Stops the daemon, escalating according to the CLI contract.
   *
   * @param {Object} [options={}] - Stop options
   * @param {number} [options.timeout] - Grace period in milliseconds
   * @returns {Promise<Object>} Stop receipt
   */
  async stop({ timeout } = {}) {
    const result = await this.execute('stop', { timeout })
    this.closed = true
    this.release()
    return result
  }

  /**
   * Resolves once the daemon process exits.
   *
   * @returns {Promise<{code: number|null, stderr: string}>} Exit receipt
   */
  async waitForExit() {
    return this.runner.wait()
  }

  /**
   * Serializes the controller state.
   *
   * @returns {{binary: string, record: Object|null, exit: Object|null}} Snapshot
   */
  toJSON() {
    return { binary: this.binary, record: this.record, exit: this.exit }
  }

  // Private Methods

  consume(record) {
    if (record.type === 'event') {
      this.queue.push({ name: record.name, data: record.data })
      for (const subscriber of this.subscribers) {
        subscriber({ name: record.name, data: record.data })
      }
      this.wake()
      return
    }

    if (record.type === 'record') {
      this.record = record.data
      const waiters = this.recordWaiters
      this.recordWaiters = []
      for (const waiter of waiters) {
        waiter.resolve(this.record)
      }
      this.wake()
      return
    }

    if (record.type === 'failure') {
      this.lastFailure = record.error
      const waiters = this.recordWaiters
      this.recordWaiters = []
      for (const waiter of waiters) {
        waiter.reject(this.classify(this.lastFailure))
      }
      this.wake()
      return
    }

    if (record.type === 'exit') {
      this.exit = { code: record.code, stderr: this.runner.stderr }
      this.closed = true
      if (this.record === null && this.lastFailure === undefined) {
        const waiters = this.recordWaiters
        this.recordWaiters = []
        for (const waiter of waiters) {
          waiter.reject(this.runner.failure('the cli exited before reporting a record'))
        }
      }
      this.release()
    }
  }

  wake() {
    const waiters = this.waiters
    this.waiters = []

    for (const resolve of waiters) {
      resolve({ name: 'record', data: this.record })
    }
  }

  release() {
    const waiters = this.waiters
    this.waiters = []

    for (const resolve of waiters) {
      resolve({ name: 'exit', data: this.exit })
    }
  }

  awaitRecord(timeout) {
    if (this.lastFailure !== undefined) {
      return Promise.reject(this.classify(this.lastFailure))
    }

    if (this.record !== null) {
      return Promise.resolve(this.record)
    }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const index = this.recordWaiters.indexOf(entry)
        if (index !== -1) {
          this.recordWaiters.splice(index, 1)
        }
        reject(new ProcessError('the cli did not report within ' + timeout + ' milliseconds'))
      }, timeout)

      const entry = {
        resolve: (value) => {
          clearTimeout(timer)
          resolve(value)
        },
        reject: (err) => {
          clearTimeout(timer)
          reject(err)
        }
      }

      this.recordWaiters.push(entry)
    })
  }

  classify(error) {
    const message = error instanceof Error ? error.message : String(error)
    if (/rejected|invalid or unknown node grant|forbidden/.test(message)) {
      return new AdmissionError(message)
    }

    return error instanceof Error ? error : new ProcessError(message)
  }

  async execute(command, options = {}) {
    // Verifications
    if (this.closed) {
      throw new ValidationError('the daemon process is closed; attach to a running instance')
    }

    const runner = new ProcessRunner({
      command: this.binary,
      args: toArgs(command, options),
      env: this.env,
      spawn_impl: this.spawn_impl
    }).start()
    const records = []

    runner.onRecord(record => {
      if (record.type === 'record') {
        records.push(record.data)
      }
    })

    const result = await runner.wait()

    if (result.code !== 0) {
      throw runner.failure(command + ' failed')
    }

    return records.length > 0 ? records[records.length - 1] : null
  }

}

// Utilities

export function resolveBinary(env = process.env) {
  return env.NODE_CLI_BIN || 'node-cli'
}

function withTimeout(promise, timeout, message) {
  return Promise.race([
    promise,
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new ProcessError(message)), timeout)
      timer.unref?.()
    })
  ])
}
