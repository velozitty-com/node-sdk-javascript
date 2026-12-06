/**
 * Public surface of `@cloudflare-nodes/node-sdk`.
 * Exposes the node controller and re-exports the CLI contract so consumers hold a single
 * dependency and never duplicate configuration, routing, or lifecycle definitions.
 *
 * @see docs/README.md
 */

export { Node, resolveBinary } from './node.js'
export { ProcessRunner } from './process.js'
export { toArgs, validateStartOptions } from './options.js'
export { NodeError, ValidationError, ProcessError, AdmissionError } from './errors.js'

export * from '@cloudflare-nodes/node-cli'
