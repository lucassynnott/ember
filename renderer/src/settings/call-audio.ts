import type { CallAudioDevice, CallAudioTarget, SettingsState } from "@/types/bridge"

export function normalizeDeviceName(name: string) {
  return name.trim().replace(/\s+\([^)]*\)$/, "").toLocaleLowerCase()
}

export function deviceOptionValue(device: Pick<CallAudioDevice, "kind" | "uid">) {
  return `${device.kind}::${device.uid}`
}

function sourceTag(device: CallAudioDevice) {
  if (device.uid.startsWith("com.rogueamoeba.Loopback")) return "Loopback"
  const mfg = (device.manufacturer || "")
    .replace(/,?\s*(?:Inc\.|LLC|Corp\.|Corporation|Ltd\.)$/i, "")
    .trim()
  if (!mfg || mfg === "Apple") return ""
  return mfg
}

export function formatCallAudioOption(device: CallAudioDevice, allDevices: CallAudioDevice[]) {
  const norm = normalizeDeviceName(device.name)
  const duplicate = allDevices.filter((other) => normalizeDeviceName(other.name) === norm).length > 1
  const isLoopback = device.uid.startsWith("com.rogueamoeba.Loopback")
  const tags: string[] = []
  if (duplicate || isLoopback) {
    const tag = sourceTag(device)
    if (tag) tags.push(tag)
  }
  if (device.channels > 2) tags.push(`${device.channels} ch`)
  return tags.length ? `${device.name} (${tags.join(" · ")})` : device.name
}

export function matchSavedCallAudioDevice(
  devices: CallAudioDevice[],
  settings: Pick<SettingsState, "callAudioDevice" | "callAudioDeviceUid" | "callAudioDeviceKind">,
): CallAudioDevice | null {
  const uid = (settings.callAudioDeviceUid || "").trim()
  const name = (settings.callAudioDevice || "").trim()
  if (!uid && !name) return null
  const kind = settings.callAudioDeviceKind === "input" ? "input" : "output"
  if (uid) {
    const byUid = devices.find((d) => d.uid === uid && d.kind === kind)
    if (byUid) return byUid
  }
  if (name) {
    const wanted = normalizeDeviceName(name)
    const byKindName = devices.find((d) => d.kind === kind && normalizeDeviceName(d.name) === wanted)
    if (byKindName) return byKindName
    const byAnyName = devices.find((d) => normalizeDeviceName(d.name) === wanted)
    if (byAnyName) return byAnyName
  }
  return null
}

function stripChannelSide(name: string, side: "L" | "R") {
  const word = side === "L" ? "Left" : "Right"
  return name
    .replace(new RegExp(`\\s+${side}(?=\\s*\\(|$)`, "i"), "")
    .replace(new RegExp(`\\s+${word}(?=\\s*\\(|$)`, "i"), "")
    .replace(/\s+/g, " ")
    .trim()
}

export interface ChannelOption {
  value: string
  channels: number[]
  label: string
}

export function channelPairOptions(device: Pick<CallAudioDevice, "channels" | "channelNames">): ChannelOption[] {
  if (device.channels <= 2) return []
  const options: ChannelOption[] = []
  for (let ch = 1; ch <= device.channels; ch += 2) {
    if (ch + 1 <= device.channels) {
      const leftName = (device.channelNames[ch - 1] || "").trim()
      const rightName = (device.channelNames[ch] || "").trim()
      let suffix = ""
      if (leftName && rightName) {
        const cleanL = stripChannelSide(leftName, "L")
        const cleanR = stripChannelSide(rightName, "R")
        suffix = cleanL && cleanL.toLowerCase() === cleanR.toLowerCase() ? cleanL : `${leftName} / ${rightName}`
      } else if (leftName || rightName) {
        suffix = leftName || rightName
      }
      options.push({
        value: `${ch},${ch + 1}`,
        channels: [ch, ch + 1],
        label: suffix ? `Ch ${ch}–${ch + 1} · ${suffix}` : `Ch ${ch}–${ch + 1}`,
      })
    } else {
      const monoName = (device.channelNames[ch - 1] || "").trim()
      options.push({
        value: `${ch}`,
        channels: [ch],
        label: monoName ? `Ch ${ch} · ${monoName}` : `Ch ${ch}`,
      })
    }
  }
  const all = Array.from({ length: device.channels }, (_, i) => i + 1)
  options.push({
    value: "all",
    channels: all,
    label: `All channels (1–${device.channels})`,
  })
  return options
}

export function effectiveChannels(
  device: Pick<CallAudioDevice, "channels" | "defaultChannels">,
  savedChannels?: number[],
): number[] {
  const valid = (savedChannels || []).filter((n) => Number.isInteger(n) && n >= 1 && n <= device.channels)
  if (valid.length) return valid
  const defaults = (device.defaultChannels || []).filter((n) => Number.isInteger(n) && n >= 1 && n <= device.channels)
  if (defaults.length) return defaults
  return device.channels === 1 ? [1] : [1, 2]
}

export function channelOptionValue(device: Pick<CallAudioDevice, "channels" | "defaultChannels">, channels: number[]) {
  if (channels.length >= device.channels) return "all"
  return channels.join(",")
}

export function buildCallAudioTestTarget(
  listed: CallAudioDevice | null,
  settings: Pick<SettingsState, "callAudioDevice" | "callAudioDeviceUid" | "callAudioDeviceKind" | "callAudioChannels">,
): CallAudioTarget | null {
  if (listed) {
    return {
      name: listed.name,
      uid: listed.uid,
      kind: listed.kind,
      channels: listed.channels > 2 ? effectiveChannels(listed, settings.callAudioChannels) : [],
    }
  }
  const name = (settings.callAudioDevice || "").trim()
  const uid = (settings.callAudioDeviceUid || "").trim()
  if (!name && !uid) return null
  return {
    name,
    uid,
    kind: settings.callAudioDeviceKind === "input" ? "input" : "output",
    channels: settings.callAudioChannels || [],
  }
}
