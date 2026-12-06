/**
 * Option validation and argument serialization.
 * Translates SDK option objects into the exact flag grammar of the CLI with fail-fast validation.
 *
 * @see docs/02-sdk-api.md
 */

import { ValidationError } from './errors.js'

// Static

const OPTION_FLAGS = Object.freeze({
  edgeUrl: '--edge-url',
  domain: '--domain',
  module: '--module',
  upstream: '--upstream',
  name: '--name',
  subdomain: '--subdomain',
  listenPort: '--listen-port',
  listenHost: '--listen-host',
  egressPort: '--egress-port',
  egressBindHost: '--egress-bind-host',
  drainTimeout: '--drain-timeout',
  grant: '--grant',
  root: '--root',
  runtimeRoot: '--runtime-root',
  config: '--config',
  timeout: '--timeout',
  iterations: '--iterations',
  allowedHosts: '--allowed-hosts',
  addresses: '--addresses',
  aliases: '--aliases'
})

/**
 * Validates options for a daemon start.
 *
 * @param {Object} options - Start options
 * @returns {void}
 * @throws {ValidationError} When a mandatory option is absent or malformed
 */
export function validateStartOptions(options) {
  // Verifications
  if (!options || typeof options !== 'object') {
    throw new ValidationError('options must be an object')
  } else if (!isUrl(options.edgeUrl) && !isDomain(options.domain)) {
    throw new ValidationError('edgeUrl or domain is required')
  } else if (typeof options.module !== 'string' || options.module.trim().length === 0) {
    throw new ValidationError('module is required')
  } else if (!isUrl(options.upstream)) {
    throw new ValidationError('upstream is required and must be a valid http url')
  } else if (!Array.isArray(options.routes) || options.routes.length === 0) {
    throw new ValidationError('routes must be a non-empty array')
  } else if (options.listenPort !== undefined && !isPort(options.listenPort)) {
    throw new ValidationError('listenPort must be an integer between 1 and 65535')
  } else if (options.egressPort !== undefined && !isPort(options.egressPort)) {
    throw new ValidationError('egressPort must be an integer between 1 and 65535')
  } else if (options.listenPort !== undefined && options.listenPort === options.egressPort) {
    throw new ValidationError('listenPort and egressPort must differ')
  }
}

/**
 * Serializes SDK options into a CLI argument vector.
 *
 * @param {string} command - CLI command
 * @param {Object} [options={}] - SDK options
 * @returns {string[]} Argument vector with `--json` appended
 */
export function toArgs(command, options = {}) {
  // Verifications
  if (typeof command !== 'string' || command.length === 0) {
    throw new ValidationError('command must be a non-empty string')
  }

  const args = [command, '--json']

  for (const [key, flag] of Object.entries(OPTION_FLAGS)) {
    const value = options[key]
    if (value === undefined || value === null) {
      continue
    }

    if (Array.isArray(value)) {
      args.push(flag, value.join(','))
    } else {
      args.push(flag, String(value))
    }
  }

  if (options.provider !== undefined && options.provider !== null) {
    args.push('--provider', JSON.stringify(options.provider))
  }

  if (options.routes !== undefined) {
    args.push('--routes', JSON.stringify(options.routes))
  }

  if (options.drainOnStart === true) {
    args.push('--drain-on-start')
  }

  return args
}

// Utilities

function isUrl(value) {
  return typeof value === 'string' && /^https?:\/\/[^\s]+$/.test(value)
}

function isDomain(value) {
  return typeof value === 'string' && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(value)
}

function isPort(value) {
  return Number.isInteger(value) && value >= 1 && value <= 65535
}
