/**
 * Public surface of `@velozitty/node-sdk`.
 * Exposes the node controller and re-exports the CLI contract so consumers hold a single
 * dependency and never duplicate configuration, routing, or lifecycle definitions.
 *
 * @see docs/README.md
 */

export { Node, resolveBinary } from './node.js'
export { ProcessRunner } from './process.js'
export { toArgs, validateStartOptions } from './options.js'
export { NodeError, ValidationError, ProcessError, AdmissionError } from './errors.js'

export * from '@velozitty/node-cli'
