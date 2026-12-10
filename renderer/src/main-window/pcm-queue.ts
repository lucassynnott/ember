// A small resampling FIFO: mono float32 PCM arrives at the input rate and is read out at the
// output rate with linear interpolation. Reads past the end of the queued audio produce zeros.
export class PcmQueue {
  private inputRate: number
  private readonly outputRate: number
  private readonly maxSeconds: number
  private readonly primeSeconds: number
  private primed = false
  private data = new Float32Array(0)
  private length = 0
  private position = 0

  constructor({
    inputRate,
    outputRate,
    maxSeconds = 2,
    primeSeconds = 0.2,
  }: {
    inputRate: number
    outputRate: number
    maxSeconds?: number
    primeSeconds?: number
  }) {
    this.inputRate = inputRate
    this.outputRate = outputRate
    this.maxSeconds = maxSeconds
    this.primeSeconds = primeSeconds
  }

  push(samples: Float32Array) {
    if (samples.length === 0) return
    this.compact()
    if (this.length + samples.length > this.data.length) {
      const grown = new Float32Array(Math.max(this.data.length * 2, this.length + samples.length))
      grown.set(this.data.subarray(0, this.length))
      this.data = grown
    }
    this.data.set(samples, this.length)
    this.length += samples.length
    const limit = Math.floor(this.maxSeconds * this.inputRate)
    if (this.length - this.position > limit) this.position = this.length - limit
  }

  setInputRate(rate: number) {
    if (rate > 0) this.inputRate = rate
  }

  // Outputs zeros until primeSeconds of input is buffered (PCM arrives in bursts), then plays
  // continuously. Running dry zero-fills the rest of the read and goes back to priming.
  read(out: Float32Array) {
    if (!this.primed) {
      if (this.bufferedSeconds < this.primeSeconds || this.length - this.position <= 0) {
        out.fill(0)
        return
      }
      this.primed = true
    }
    const step = this.inputRate / this.outputRate
    let position = this.position
    for (let index = 0; index < out.length; index += 1) {
      const base = Math.floor(position)
      const fraction = position - base
      if (fraction === 0 ? base >= this.length : base + 1 >= this.length) {
        out.fill(0, index)
        this.primed = false
        break
      }
      out[index] =
        fraction === 0 ? this.data[base] : this.data[base] + (this.data[base + 1] - this.data[base]) * fraction
      position += step
    }
    if (position <= this.length) this.position = position
    else this.position = this.length
  }

  get bufferedSeconds() {
    return Math.max(0, this.length - this.position) / this.inputRate
  }

  // Discards samples already consumed so the buffer doesn't grow without bound.
  private compact() {
    const consumed = Math.floor(this.position)
    if (consumed === 0) return
    this.data.copyWithin(0, consumed, this.length)
    this.length -= consumed
    this.position -= consumed
  }
}
