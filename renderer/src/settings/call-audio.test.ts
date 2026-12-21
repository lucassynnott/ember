import { describe, expect, test } from "bun:test"
import type { CallAudioDevice } from "@/types/bridge"
import {
  buildCallAudioTestTarget,
  channelOptionValue,
  channelPairOptions,
  effectiveChannels,
  formatCallAudioOption,
  matchSavedCallAudioDevice,
} from "./call-audio"

const goxlrOut: CallAudioDevice = {
  uid: "AppleUSBAudioEngine:TC-Helicon:GoXLR:8334400:1,2",
  name: "GoXLR",
  kind: "output",
  manufacturer: "TC-Helicon",
  channels: 10,
  channelNames: [
    "System L",
    "System R",
    "Game L",
    "Game R",
    "Chat L",
    "Chat R",
    "Music L",
    "Music R",
    "Sample Source Mix L",
    "Sample Source Mix R",
  ],
  defaultChannels: [1, 2],
}

const goxlrIn: CallAudioDevice = {
  uid: "AppleUSBAudioEngine:TC-Helicon:GoXLR:8334400:1,2",
  name: "GoXLR",
  kind: "input",
  manufacturer: "TC-Helicon",
  channels: 23,
  channelNames: [
    "Broadcast Stream Mix L",
    "Broadcast Stream Mix R",
    "Chat Mic Mix L",
    "Chat Mic Mix R",
    "Sample Source Mix L",
    "Sample Source Mix R",
    "GoXLR-Mic L (processed)",
    "GoXLR-Mic R (processed)",
    "GoXLR-System L",
    "GoXLR-System R",
    "GoXLR-Game L",
    "GoXLR-Game R",
    "GoXLR-Chat L",
    "GoXLR-Chat R",
    "GoXLR-Music L",
    "GoXLR-Music R",
    "GoXLR-Sample Playback L",
    "GoXLR-Sample Playback R",
    "GoXLR-Line In L",
    "GoXLR-Line In R",
    "GoXLR-Console (SPDIF) L",
    "GoXLR-Console (SPDIF) R",
    "GoXLR-Dry Mic (unprocessed)",
  ],
  defaultChannels: [1, 2],
}

const loopbackGoxlr: CallAudioDevice = {
  uid: "com.rogueamoeba.Loopback::051D782B-38DB-4D93-8D4A-4AA0B1F327E8",
  name: "GoXLR",
  kind: "input",
  manufacturer: "Rogue Amoeba Software, Inc.",
  channels: 6,
  channelNames: [],
  defaultChannels: [1, 2],
}

const chatOut: CallAudioDevice = {
  uid: "com.adecorp.goxlr.audio-device.chat:S190700574CQK",
  name: "Chat",
  kind: "output",
  manufacturer: "Apple Inc.",
  channels: 10,
  channelNames: goxlrOut.channelNames,
  defaultChannels: [5, 6],
}

const speakers: CallAudioDevice = {
  uid: "BuiltInSpeakerDevice",
  name: "Mac Studio Speakers",
  kind: "output",
  manufacturer: "Apple Inc.",
  channels: 2,
  channelNames: [],
  defaultChannels: [1, 2],
}

describe("call-audio UI helpers", () => {
  const all = [goxlrOut, chatOut, speakers, goxlrIn, loopbackGoxlr]

  test("disambiguates duplicate device names and shows channel counts", () => {
    expect(formatCallAudioOption(loopbackGoxlr, all)).toBe("GoXLR (Loopback · 6 ch)")
    expect(formatCallAudioOption(goxlrIn, all)).toBe("GoXLR (TC-Helicon · 23 ch)")
    expect(formatCallAudioOption(goxlrOut, all)).toBe("GoXLR (TC-Helicon · 10 ch)")
    expect(formatCallAudioOption(chatOut, all)).toBe("Chat (10 ch)")
    expect(formatCallAudioOption(speakers, all)).toBe("Mac Studio Speakers")
  })

  test("matches saved device by exact UID + kind, with legacy name fallback", () => {
    expect(
      matchSavedCallAudioDevice(all, {
        callAudioDevice: "GoXLR",
        callAudioDeviceUid: loopbackGoxlr.uid,
        callAudioDeviceKind: "input",
      }),
    ).toBe(loopbackGoxlr)

    expect(
      matchSavedCallAudioDevice(all, {
        callAudioDevice: "GoXLR",
        callAudioDeviceUid: goxlrOut.uid,
        callAudioDeviceKind: "output",
      }),
    ).toBe(goxlrOut)

    // Legacy setting with only name saved (no UID).
    expect(
      matchSavedCallAudioDevice(all, {
        callAudioDevice: "Chat",
        callAudioDeviceUid: "",
        callAudioDeviceKind: "output",
      }),
    ).toBe(chatOut)
  })

  test("builds channel pair options for named outputs, odd-count inputs, and unnamed Loopback devices", () => {
    expect(channelPairOptions(speakers)).toEqual([])

    const outPairs = channelPairOptions(goxlrOut)
    expect(outPairs.map((o) => o.label)).toEqual([
      "Ch 1–2 · System",
      "Ch 3–4 · Game",
      "Ch 5–6 · Chat",
      "Ch 7–8 · Music",
      "Ch 9–10 · Sample Source Mix",
      "All channels (1–10)",
    ])

    const inPairs = channelPairOptions(goxlrIn)
    expect(inPairs.find((o) => o.value === "7,8")?.label).toBe("Ch 7–8 · GoXLR-Mic (processed)")
    expect(inPairs.find((o) => o.value === "13,14")?.label).toBe("Ch 13–14 · GoXLR-Chat")
    expect(inPairs.find((o) => o.value === "23")?.label).toBe("Ch 23 · GoXLR-Dry Mic (unprocessed)")

    const lbPairs = channelPairOptions(loopbackGoxlr)
    expect(lbPairs.map((o) => o.label)).toEqual([
      "Ch 1–2",
      "Ch 3–4",
      "Ch 5–6",
      "All channels (1–6)",
    ])
  })

  test("computes effective channels, option value, and test targets", () => {
    expect(effectiveChannels(chatOut, [])).toEqual([5, 6])
    expect(effectiveChannels(loopbackGoxlr, [5, 6])).toEqual([5, 6])
    expect(channelOptionValue(loopbackGoxlr, [5, 6])).toBe("5,6")
    expect(channelOptionValue(loopbackGoxlr, [1, 2, 3, 4, 5, 6])).toBe("all")

    expect(
      buildCallAudioTestTarget(loopbackGoxlr, {
        callAudioDevice: "GoXLR",
        callAudioDeviceUid: loopbackGoxlr.uid,
        callAudioDeviceKind: "input",
        callAudioChannels: [5, 6],
      }),
    ).toEqual({
      name: "GoXLR",
      uid: loopbackGoxlr.uid,
      kind: "input",
      channels: [5, 6],
    })
  })
})
