import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'

export class FakeChild extends EventEmitter {

  constructor(script = []) {
    super()
    this.stdout = new PassThrough()
    this.stderr = new PassThrough()
    this.signals = []
    this.script = script
    this.killed = false
  }

  emitLines() {
    for (const entry of this.script) {
      if (entry.stderr !== undefined) {
        this.stderr.write(entry.stderr)
        continue
      } else if (entry.exit !== undefined) {
        this.emit('exit', entry.exit)
        continue
      }

      this.stdout.write(typeof entry === 'string' ? entry + '\n' : JSON.stringify(entry) + '\n')
    }
  }

  kill(signal) {
    this.signals.push(signal)
    this.killed = true
    this.emit('exit', signal === 'SIGKILL' ? 137 : 0)
    return true
  }

}

export function createFakeSpawn(script) {
  const children = []
  const spawn_impl = (command, args, options) => {
    const child = new FakeChild(script(args))
    children.push({ command, args, options, child })
    setImmediate(() => child.emitLines())
    return child
  }

  return { spawn_impl, children }
}
