import { describe, expect, test } from "bun:test"
import { PcmQueue } from "./pcm-queue"

describe("PcmQueue", () => {
  test("same rate passes samples through unchanged", () => {
    const queue = new PcmQueue({ inputRate: 48000, outputRate: 48000 })
    const input = new Float32Array(4800).map((_, index) => Math.sin(index / 10))
    queue.push(input)
    const out = new Float32Array(4800)
    queue.read(out)
    expect(Array.from(out)).toEqual(Array.from(input))
  })

  test("upsampling 24000 to 48000 doubles the length and stays monotonic", () => {
    const queue = new PcmQueue({ inputRate: 24000, outputRate: 48000 })
    queue.push(new Float32Array(1000).map((_, index) => index))
    const out = new Float32Array(1800)
    queue.read(out)
    expect(out.length).toBe(1800)
    for (let index = 1; index < out.length; index += 1) expect(out[index]).toBeGreaterThan(out[index - 1])
    expect(out[1]).toBeCloseTo(0.5, 5)
  })

  test("underrun yields zeros", () => {
    const queue = new PcmQueue({ inputRate: 48000, outputRate: 48000 })
    const out = new Float32Array(128).fill(1)
    queue.read(out)
    expect(out.every((value) => value === 0)).toBe(true)
  })

  test("drops the oldest samples beyond maxSeconds", () => {
    const queue = new PcmQueue({ inputRate: 48000, outputRate: 48000, maxSeconds: 2 })
    queue.push(new Float32Array(144000).map((_, index) => index))
    expect(queue.bufferedSeconds).toBeLessThanOrEqual(2)
    const out = new Float32Array(4)
    queue.read(out)
    expect(out[0]).toBe(48000)
  })

  test("setInputRate changes the ratio for subsequent reads", () => {
    const queue = new PcmQueue({ inputRate: 48000, outputRate: 48000 })
    queue.push(new Float32Array(20000).map((_, index) => index))
    const first = new Float32Array(100)
    queue.read(first)
    expect(first[99] - first[98]).toBeCloseTo(1, 5)
    queue.setInputRate(24000)
    const second = new Float32Array(100)
    queue.read(second)
    expect(second[99] - second[98]).toBeCloseTo(0.5, 5)
    queue.setInputRate(44100)
    const third = new Float32Array(100)
    queue.read(third)
    expect(third[99] - third[98]).toBeCloseTo(44100 / 48000, 5)
  })
})
