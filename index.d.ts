/**
 * Type declarations for `@velozitty/node-sdk`.
 *
 * @see docs/02-sdk-api.md
 */

export type LifecycleState = 'ENROLL' | 'BOOT' | 'HELLO' | 'STARTING' | 'ONLINE' | 'DRAINING' | 'OFFLINE'

export interface EndpointAccess {
  public: boolean
  modules?: string[]
  auth?: {
    required?: boolean
    scopes?: string[]
    every?: boolean
  }
}

export interface RouteEndpoint {
  path: string
  methods: string[]
  type?: 'api' | 'ui'
  access: EndpointAccess
}

export interface StartOptions {
  edge_url?: string
  domain?: string
  module: string
  upstream: string
  routes: RouteEndpoint[]
  name?: string
  subdomain?: string
  listen_port?: number
  listen_host?: string
  egress_port?: number
  egress_bind_host?: string
  drain_timeout?: number
  grant?: string
  root?: string
  runtime_root?: string
  config?: string
  aliases?: string[]
  addresses?: string[]
  allowed_hosts?: string[]
  provider?: { type: string; id: string; metadata?: Record<string, unknown> }
  drain_on_start?: boolean
}

export interface NodeRecord {
  running: boolean
  pid: number | null
  node_id?: string
  state?: LifecycleState
  started_at?: number
  listen_port?: number
  egress_port?: number
  granted?: boolean
}

export interface DrainReceipt {
  drained: boolean
  pid?: number
  status: string
}

export interface StopReceipt {
  running: boolean
  stopped: boolean
  pid?: number
  forced?: boolean
}

export interface EnrollmentReceipt {
  node_id: string
  grant_path: string
}

export interface NodeEvent {
  name: string
  data: Record<string, unknown>
}

export interface ExecutionOverrides {
  binary?: string
  ready_timeout?: number
  timeout?: number
  spawn_impl?: unknown
}

export interface NodeErrorLike {
  name: string
  code: string
  message: string
}

export class Node {
  static spawn(options: StartOptions, overrides?: ExecutionOverrides): Promise<Node>
  static attach(options?: { binary?: string }): Promise<Node>
  static enroll(options: StartOptions, overrides?: ExecutionOverrides): Promise<EnrollmentReceipt>

  readonly binary: string
  onEvent(listener: (event: NodeEvent) => void): () => void
  events(): AsyncGenerator<NodeEvent>
  waitForEvent(name: string, timeout?: number): Promise<Record<string, unknown>>
  status(): Promise<NodeRecord>
  drain(options?: { timeout?: number }): Promise<DrainReceipt>
  notify(): Promise<Record<string, unknown>>
  stop(options?: { timeout?: number }): Promise<StopReceipt>
  waitForExit(): Promise<{ code: number | null; stderr: string }>
  toJSON(): { binary: string; record: NodeRecord | null; exit: { code: number | null; stderr: string } | null }
}

export class ProcessRunner {
  constructor(options: { command: string; args: string[]; env?: NodeJS.ProcessEnv; spawn_impl?: unknown })
  start(): ProcessRunner
  onRecord(listener: (record: Record<string, unknown>) => void): () => void
  signal(signal: string): boolean
  wait(): Promise<{ code: number | null; stderr: string }>
  failure(context: string): ProcessError
}

export class NodeError extends Error implements NodeErrorLike {
  readonly name: string
  readonly code: string
  toJSON(): NodeErrorLike
}

export class ValidationError extends NodeError {}
export class ProcessError extends NodeError {
  readonly exit_code: number | null
  readonly stderr: string
}
export class AdmissionError extends NodeError {}

export function resolveBinary(env?: NodeJS.ProcessEnv): string
export function toArgs(command: string, options?: Record<string, unknown>): string[]
export function validateStartOptions(options: StartOptions): void

export * from '@velozitty/node-cli'
