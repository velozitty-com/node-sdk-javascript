/**
 * CLI process runner.
 * Spawns the `node-cli` binary, parses its NDJSON stream, and exposes exit status.
 * The implementation is injectable so the SDK is verifiable without a live cluster.
 *
 * @see docs/03-execution-and-streaming.md
 */

import { spawn as nodeSpawn } from 'node:child_process'

import { ProcessError } from './errors.js'

// Object

export class ProcessRunner {

  // Object

  /**
   * Creates a runner.
   *
   * @param {Object} options - Runner options
   * @param {string} options.command - Executable path or name
   * @param {string[]} options.args - Argument vector
   * @param {Object} [options.env=process.env] - Environment
   * @param {Function} [options.spawn_impl] - Spawn implementation override
   */
  constructor({ command, args, env = process.env, spawn_impl = nodeSpawn } = {}) {
    // Verifications
    if (typeof command !== 'string' || command.length === 0) {
      throw new TypeError('command must be a non-empty string')
    } else if (!Array.isArray(args)) {
      throw new TypeError('args must be an array of strings')
    } else if (typeof spawn_impl !== 'function') {
      throw new TypeError('spawn_impl must be a function')
    }

    this.command = command
    this.args = args
    this.env = env
    this.spawn_impl = spawn_impl
    this.child = null
    this.exit_code = null
    this.stderr = ''
    this.buffer = ''
    this.listeners = new Set()
  }

  // Public Methods

  /**
   * Starts the process and wires stream parsing.
   *
   * @returns {ProcessRunner} This runner
   */
  start() {
    this.child = this.spawn_impl(this.command, this.args, {
      env: this.env,
      stdio: ['ignore', 'pipe', 'pipe']
    })

    this.child.stdout.setEncoding('utf8')
    this.child.stderr.setEncoding('utf8')

    this.child.stdout.on('data', chunk => this.consume(chunk))
    this.child.stderr.on('data', chunk => {
      this.stderr += chunk
    })
    this.child.on('exit', code => {
      this.flush()
      this.exit_code = code
      this.emit({ type: 'exit', code })
    })
    this.child.on('error', err => {
      this.emit({ type: 'failure', error: err })

      if (this.exit_code === null) {
        this.exit_code = null
        this.emit({ type: 'exit', code: null })
      }
    })

    return this
  }

  /**
   * Registers a line listener.
   *
   * @param {Function} listener - Receives parsed records
   * @returns {Function} Unsubscribe function
   */
  onRecord(listener) {
    // Verifications
    if (typeof listener !== 'function') {
      throw new TypeError('listener must be a function')
    }

    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /**
   * Sends a signal to the child process.
   *
   * @param {string} signal - POSIX signal name
   * @returns {boolean} True when a live child accepted the signal
   */
  signal(signal) {
    if (this.child === null || this.exit_code !== null) {
      return false
    }

    return this.child.kill(signal)
  }

  /**
   * Resolves once the process exits.
   *
   * @returns {Promise<{code: number|null, stderr: string}>} Exit receipt
   */
  async wait() {
    if (this.exit_code !== null) {
      return { code: this.exit_code, stderr: this.stderr }
    }

    return new Promise(resolve => {
      const unsubscribe = this.onRecord(record => {
        if (record.type === 'exit') {
          unsubscribe()
          resolve({ code: record.code, stderr: this.stderr })
        }
      })
    })
  }

  /**
   * Builds the classified failure for a non-zero exit.
   *
   * @param {string} context - Operation description
   * @returns {ProcessError} Classified failure
   */
  failure(context) {
    const detail = this.stderr.trim().length > 0 ? ': ' + this.stderr.trim() : ''
    return new ProcessError(context + detail, { exit_code: this.exit_code, stderr: this.stderr })
  }

  // Private Methods

  consume(chunk) {
    this.buffer += chunk
    let boundary = this.buffer.indexOf('\n')

    while (boundary !== -1) {
      const line = this.buffer.slice(0, boundary).trim()
      this.buffer = this.buffer.slice(boundary + 1)

      if (line.length > 0) {
        this.parse(line)
      }

      boundary = this.buffer.indexOf('\n')
    }
  }

  flush() {
    const line = this.buffer.trim()
    this.buffer = ''

    if (line.length > 0) {
      this.parse(line)
    }
  }

  parse(line) {
    let payload
    try {
      payload = JSON.parse(line)
    } catch (err) {
      this.emit({ type: 'noise', line })
      return
    }

    if (payload.success === false) {
      this.emit({ type: 'failure', error: new ProcessError(payload.error || 'cli reported a failure', { stderr: this.stderr }) })
      return
    }

    const data = payload.data === undefined ? {} : payload.data
    if (typeof data.event === 'string') {
      this.emit({ type: 'event', name: data.event, data })
      return
    }

    this.emit({ type: 'record', data })
  }

  emit(record) {
    for (const listener of this.listeners) {
      listener(record)
    }
  }

}
