/**
 * Error taxonomy for the node SDK.
 * Every failure carries a stable code so callers branch on classification rather than prose.
 *
 * @see docs/02-sdk-api.md
 */

// Object

export class NodeError extends Error {

  // Object

  /**
   * Creates a classified SDK error.
   *
   * @param {string} message - Lowercase technical description
   * @param {Object} [options={}] - Error options
   * @param {string} [options.code='NODE_ERROR'] - Stable classification
   * @param {Error} [options.cause] - Underlying failure
   */
  constructor(message, { code = 'NODE_ERROR', cause } = {}) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = 'NodeError'
    this.code = code
  }

  // Public Methods

  /**
   * Serializes the error for diagnostics.
   *
   * @returns {{name: string, code: string, message: string}} Plain record
   */
  toJSON() {
    return { name: this.name, code: this.code, message: this.message }
  }

}

export class ValidationError extends NodeError {

  // Object

  /**
   * Creates a validation error.
   *
   * @param {string} message - Lowercase technical description
   */
  constructor(message) {
    super(message, { code: 'VALIDATION_ERROR' })
    this.name = 'ValidationError'
  }

}

export class ProcessError extends NodeError {

  // Object

  /**
   * Creates a process failure.
   *
   * @param {string} message - Lowercase technical description
   * @param {Object} [options={}] - Error options
   * @param {number|null} [options.exit_code] - Observed exit code
   * @param {string} [options.stderr] - Captured error output
   */
  constructor(message, { exit_code = null, stderr = '' } = {}) {
    super(message, { code: 'PROCESS_ERROR' })
    this.name = 'ProcessError'
    this.exit_code = exit_code
    this.stderr = stderr
  }

}

export class AdmissionError extends NodeError {

  // Object

  /**
   * Creates an admission rejection.
   *
   * @param {string} message - Lowercase technical description
   */
  constructor(message) {
    super(message, { code: 'ADMISSION_REJECTED' })
    this.name = 'AdmissionError'
  }

}
