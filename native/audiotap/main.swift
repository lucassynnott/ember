// Ember call audio helper.
// Captures one output device (via a Core Audio process tap) or one input device (via Core Audio
// HAL input), optionally selecting a specific channel pair, and streams mono float32 LE PCM.
//
//   meeting-notes-audiotap list
//     -> stdout JSON [{"uid","name","kind","manufacturer","channels","channelNames","defaultChannels"}]
//   meeting-notes-audiotap tap [--kind output|input] [--device-uid <uid>] [--device-name <name>] [--channels <1,2>]
//     -> stderr {"ready":true,"sampleRate":N}, then raw mono float32 LE PCM on stdout.
//
// Errors -> stderr {"error":"not-found"|"permission"|"failed","message":"..."}, exit 2.
// Stops on SIGTERM or when stdin closes, releasing the IOProc, aggregate device and tap.
// EMBER_AUDIOTAP_DEBUG=1 also writes {"debug":...} lines describing the capture layout.
import AudioToolbox
import CoreAudio
import Foundation

let ownAggregatePrefix = "com.ember.audiotap"

// MARK: - Output

func writeStderrLine(_ object: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: object),
        var line = String(data: data, encoding: .utf8)
    else { return }
    line += "\n"
    FileHandle.standardError.write(line.data(using: .utf8)!)
}

let debugEnabled = ProcessInfo.processInfo.environment["EMBER_AUDIOTAP_DEBUG"] == "1"

func debugLine(_ object: [String: Any]) {
    if debugEnabled { writeStderrLine(["debug": object]) }
}

func fail(_ code: String, _ message: String) -> Never {
    writeStderrLine(["error": code, "message": message])
    exit(2)
}

func describe(_ status: OSStatus) -> String {
    let n = UInt32(bitPattern: status)
    let bytes = [UInt8((n >> 24) & 0xFF), UInt8((n >> 16) & 0xFF), UInt8((n >> 8) & 0xFF), UInt8(n & 0xFF)]
    if bytes.allSatisfy({ $0 >= 0x20 && $0 < 0x7F }) {
        return "OSStatus \(status) ('\(String(bytes: bytes, encoding: .ascii) ?? "")')"
    }
    return "OSStatus \(status)"
}

// MARK: - Device queries

func address(
    _ selector: AudioObjectPropertySelector,
    _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal,
    _ element: AudioObjectPropertyElement = kAudioObjectPropertyElementMain
) -> AudioObjectPropertyAddress {
    AudioObjectPropertyAddress(mSelector: selector, mScope: scope, mElement: element)
}

func stringProperty(
    _ object: AudioObjectID,
    _ selector: AudioObjectPropertySelector,
    _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal,
    _ element: AudioObjectPropertyElement = kAudioObjectPropertyElementMain
) -> String? {
    var addr = address(selector, scope, element)
    var value: Unmanaged<CFString>?
    var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
    let status = AudioObjectGetPropertyData(object, &addr, 0, nil, &size, &value)
    guard status == noErr, let value else { return nil }
    return value.takeRetainedValue() as String
}

func bufferChannels(_ device: AudioObjectID, _ scope: AudioObjectPropertyScope) -> [Int] {
    var addr = address(kAudioDevicePropertyStreamConfiguration, scope)
    var size: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(device, &addr, 0, nil, &size) == noErr, size > 0 else { return [] }
    let raw = UnsafeMutableRawPointer.allocate(byteCount: Int(size), alignment: MemoryLayout<AudioBufferList>.alignment)
    defer { raw.deallocate() }
    guard AudioObjectGetPropertyData(device, &addr, 0, nil, &size, raw) == noErr else { return [] }
    return UnsafeMutableAudioBufferListPointer(raw.assumingMemoryBound(to: AudioBufferList.self)).map {
        Int($0.mNumberChannels)
    }
}

func channelCount(_ device: AudioObjectID, _ scope: AudioObjectPropertyScope) -> Int {
    bufferChannels(device, scope).reduce(0, +)
}

// Raw 1-based preferred stereo channels, including [0, 0] when an aggregate marks a scope unused.
func rawPreferredStereo(_ device: AudioObjectID, _ scope: AudioObjectPropertyScope) -> [UInt32]? {
    var addr = address(kAudioDevicePropertyPreferredChannelsForStereo, scope)
    var pair: [UInt32] = [0, 0]
    var size = UInt32(MemoryLayout<UInt32>.size * 2)
    guard AudioObjectGetPropertyData(device, &addr, 0, nil, &size, &pair) == noErr else { return nil }
    return pair
}

// 0-based indexes of the device's preferred stereo pair on a scope, if valid.
func preferredStereoChannels(_ device: AudioObjectID, _ scope: AudioObjectPropertyScope, maxChannels: Int) -> [Int]? {
    guard let pair = rawPreferredStereo(device, scope),
        pair.allSatisfy({ $0 >= 1 && Int($0) <= maxChannels })
    else { return nil }
    let zeroBased = pair.map { Int($0) - 1 }
    return zeroBased[0] == zeroBased[1] ? [zeroBased[0]] : zeroBased
}

func channelNames(_ device: AudioObjectID, _ scope: AudioObjectPropertyScope, count: Int) -> [String] {
    guard count > 0 else { return [] }
    let names = (1...count).map { index -> String in
        (stringProperty(device, kAudioObjectPropertyElementName, scope, UInt32(index)) ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }
    // Skip purely numeric placeholder labels (e.g. "1", "2" on built-in speakers).
    let meaningful = names.enumerated().contains { idx, name in
        !name.isEmpty && name != String(idx + 1)
    }
    return meaningful ? names : []
}

func nominalSampleRate(_ device: AudioObjectID) -> Double {
    var addr = address(kAudioDevicePropertyNominalSampleRate)
    var rate: Float64 = 0
    var size = UInt32(MemoryLayout<Float64>.size)
    guard AudioObjectGetPropertyData(device, &addr, 0, nil, &size, &rate) == noErr else { return 0 }
    return rate
}

func firstStreamFormat(_ device: AudioObjectID, _ scope: AudioObjectPropertyScope) -> AudioStreamBasicDescription? {
    var addr = address(kAudioDevicePropertyStreams, scope)
    var size: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(device, &addr, 0, nil, &size) == noErr, size > 0 else { return nil }
    var streams = [AudioStreamID](repeating: 0, count: Int(size) / MemoryLayout<AudioStreamID>.size)
    guard AudioObjectGetPropertyData(device, &addr, 0, nil, &size, &streams) == noErr, let first = streams.first else {
        return nil
    }
    var fmtAddr = address(kAudioStreamPropertyVirtualFormat)
    var format = AudioStreamBasicDescription()
    var fmtSize = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
    guard AudioObjectGetPropertyData(first, &fmtAddr, 0, nil, &fmtSize, &format) == noErr else { return nil }
    return format
}

func allHardwareDeviceIDs() -> [AudioObjectID] {
    var addr = address(kAudioHardwarePropertyDevices)
    var size: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size) == noErr else {
        return []
    }
    var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
    guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &ids) == noErr else {
        return []
    }
    return ids
}

enum DeviceKind: String {
    case output
    case input

    var scope: AudioObjectPropertyScope {
        self == .output ? kAudioDevicePropertyScopeOutput : kAudioDevicePropertyScopeInput
    }
}

struct AudioDeviceEntry {
    let id: AudioObjectID
    let uid: String
    let name: String
    let kind: DeviceKind
    let manufacturer: String
    let channels: Int
    let channelNames: [String]
    let defaultChannels: [Int]  // 1-based
}

func devices(for kind: DeviceKind, filterAliases: Bool) -> [AudioDeviceEntry] {
    let otherScope: AudioObjectPropertyScope =
        kind == .output ? kAudioDevicePropertyScopeInput : kAudioDevicePropertyScopeOutput
    return allHardwareDeviceIDs().compactMap { id in
        guard let uid = stringProperty(id, kAudioDevicePropertyDeviceUID),
            !uid.hasPrefix(ownAggregatePrefix)
        else { return nil }
        let ch = channelCount(id, kind.scope)
        guard ch > 0 else { return nil }
        if filterAliases {
            // GoXLR-style aggregate aliases wrap the same full-width device on both scopes but set
            // preferred stereo channels to [0, 0] on the unused scope (e.g. Chat Mic on output,
            // Chat on input). Hide the unused side from the list while keeping both on real I/O.
            let raw = rawPreferredStereo(id, kind.scope)
            if raw == [0, 0], channelCount(id, otherScope) > 0 {
                return nil
            }
        }
        let name = stringProperty(id, kAudioObjectPropertyName) ?? uid
        let manufacturer = stringProperty(id, kAudioObjectPropertyManufacturer) ?? ""
        let names = channelNames(id, kind.scope, count: ch)
        let pref = preferredStereoChannels(id, kind.scope, maxChannels: ch)
        let defaults: [Int]
        if let pref {
            defaults = pref.map { $0 + 1 }
        } else if ch == 1 {
            defaults = [1]
        } else {
            defaults = [1, 2]
        }
        return AudioDeviceEntry(
            id: id,
            uid: uid,
            name: name,
            kind: kind,
            manufacturer: manufacturer,
            channels: ch,
            channelNames: names,
            defaultChannels: defaults
        )
    }
}

// Same as normalizeLabel in src/capture-config.js: drop a trailing " (…)", trim, lowercase.
func normalizeLabel(_ label: String) -> String {
    let stripped = label.replacingOccurrences(of: #"\s+\([^)]*\)\s*$"#, with: "", options: .regularExpression)
    return stripped.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
}

// MARK: - list

func runList() -> Never {
    let all = devices(for: .output, filterAliases: true) + devices(for: .input, filterAliases: true)
    let json: [[String: Any]] = all.map { d in
        [
            "uid": d.uid,
            "name": d.name,
            "kind": d.kind.rawValue,
            "manufacturer": d.manufacturer,
            "channels": d.channels,
            "channelNames": d.channelNames,
            "defaultChannels": d.defaultChannels,
        ]
    }
    let data = (try? JSONSerialization.data(withJSONObject: json)) ?? Data("[]".utf8)
    FileHandle.standardOutput.write(data)
    FileHandle.standardOutput.write(Data("\n".utf8))
    exit(0)
}

// MARK: - Ring & IOProc

var tapID = AudioObjectID(kAudioObjectUnknown)
var aggregateID = AudioObjectID(kAudioObjectUnknown)
var activeDeviceID = AudioObjectID(kAudioObjectUnknown)
var ioProcID: AudioDeviceIOProcID?
var started = false
let cleanupLock = NSLock()
var cleanedUp = false
var stopSources: [DispatchSourceSignal] = []
var activeRing: Ring?

func cleanup() {
    cleanupLock.lock()
    defer { cleanupLock.unlock() }
    if cleanedUp { return }
    cleanedUp = true
    if started, activeDeviceID != kAudioObjectUnknown, let ioProcID { AudioDeviceStop(activeDeviceID, ioProcID) }
    if let ioProcID, activeDeviceID != kAudioObjectUnknown { AudioDeviceDestroyIOProcID(activeDeviceID, ioProcID) }
    if aggregateID != kAudioObjectUnknown { AudioHardwareDestroyAggregateDevice(aggregateID) }
    if tapID != kAudioObjectUnknown { AudioHardwareDestroyProcessTap(tapID) }
    if let ring = activeRing, ring.droppedFrames.pointee > 0 { writeStderrLine(["dropped": ring.droppedFrames.pointee]) }
}

func stopAndExit(_ code: Int32 = 0) -> Never {
    cleanup()
    exit(code)
}

func isPermissionError(_ status: OSStatus) -> Bool {
    // 'nope' is what the HAL returns when TCC refuses audio capture.
    status == kAudioHardwareIllegalOperationError
}

func installStopHandlers() {
    // A background queue, so a stop still works while the main thread waits on coreaudiod
    // (for example behind the audio capture permission prompt).
    let queue = DispatchQueue(label: "com.ember.audiotap.stop")
    for sig in [SIGTERM, SIGINT] {
        signal(sig, SIG_IGN)
        let source = DispatchSource.makeSignalSource(signal: sig, queue: queue)
        source.setEventHandler { stopAndExit(0) }
        source.resume()
        stopSources.append(source)
    }
    Thread {
        var byte: UInt8 = 0
        while true {
            let n = read(STDIN_FILENO, &byte, 1)
            if n > 0 || (n < 0 && errno == EINTR) { continue }
            break  // EOF or a read error
        }
        queue.async { stopAndExit(0) }
    }.start()
}

// Single-producer single-consumer ring of mono samples. The IO thread (producer) never
// allocates, locks or blocks: when the ring is full it drops the cycle and counts it. A writer
// thread (consumer) drains it to stdout. Counters only grow; each side writes only its own.
// OSMemoryBarrier orders the sample memory against the counters (Atomic needs macOS 15).
final class Ring {
    let capacity: Int
    let samples: UnsafeMutablePointer<Float>
    let writeCount = UnsafeMutablePointer<Int>.allocate(capacity: 1)  // producer-owned
    let readCount = UnsafeMutablePointer<Int>.allocate(capacity: 1)  // consumer-owned
    let droppedFrames = UnsafeMutablePointer<Int>.allocate(capacity: 1)  // producer-owned
    let dataReady = DispatchSemaphore(value: 0)
    let fromEnd: Bool  // true for aggregate taps (tap buffers sit last), false for direct inputs
    let expectedChannels: Int
    let mixChannels: [Int]  // 0-based channel indexes within the target stream(s)

    init(capacity: Int, fromEnd: Bool, expectedChannels: Int, mixChannels: [Int]) {
        self.capacity = capacity
        self.fromEnd = fromEnd
        self.expectedChannels = expectedChannels
        self.mixChannels = mixChannels
        samples = .allocate(capacity: capacity)
        samples.initialize(repeating: 0, count: capacity)
        writeCount.initialize(to: 0)
        readCount.initialize(to: 0)
        droppedFrames.initialize(to: 0)
    }
}

// IO thread: extract and average the chosen 0-based channels to mono, supporting both interleaved
// (1 buffer with N channels) and non-interleaved / multi-stream layouts (multiple buffers).
func produce(_ ring: Ring, _ input: UnsafePointer<AudioBufferList>) {
    let buffers = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: input))
    let totalBuffers = buffers.count
    guard totalBuffers > 0 else { return }

    // Locate the contiguous slice of AudioBuffers belonging to our source:
    // - Direct input: all buffers [0..<totalBuffers].
    // - Aggregate tap: the clock sub-device's own input buffers come first and the tap's stream(s)
    //   come last, so walk backward from the end until expectedChannels are covered.
    var startIdx = 0
    let endIdx = totalBuffers
    var matched = false
    if ring.fromEnd {
        var sumCh = 0
        var idx = totalBuffers - 1
        while idx >= 0 {
            let ch = Int(buffers[idx].mNumberChannels)
            if ch > 0 {
                sumCh += ch
                if sumCh == ring.expectedChannels {
                    startIdx = idx
                    matched = true
                    break
                }
                if sumCh > ring.expectedChannels {
                    break
                }
            }
            idx -= 1
        }
    } else {
        matched = true
    }

    var frames = 0
    if matched {
        for i in startIdx..<endIdx {
            let b = buffers[i]
            let ch = Int(b.mNumberChannels)
            if b.mData != nil, ch > 0 {
                frames = Int(b.mDataByteSize) / (MemoryLayout<Float>.size * ch)
                break
            }
        }
    }
    if frames == 0 {
        for i in 0..<totalBuffers {
            let b = buffers[i]
            let ch = Int(b.mNumberChannels)
            if b.mData != nil, ch > 0 {
                frames = Int(b.mDataByteSize) / (MemoryLayout<Float>.size * ch)
                break
            }
        }
    }
    guard frames > 0 else { return }

    let written = ring.writeCount.pointee
    let read = ring.readCount.pointee
    OSMemoryBarrier()  // don't overwrite samples the writer may still be reading
    guard ring.capacity - (written - read) >= frames else {
        ring.droppedFrames.pointee += frames
        return
    }

    let mixCount = ring.mixChannels.count
    let scale = mixCount > 0 ? (1 / Float(mixCount)) : 0
    var slot = written % ring.capacity

    if !matched || mixCount == 0 {
        for _ in 0..<frames {
            ring.samples[slot] = 0
            slot += 1
            if slot == ring.capacity { slot = 0 }
        }
    } else if endIdx - startIdx == 1 {
        // Fast path: single interleaved buffer (the common case for GoXLR, Loopback and taps).
        let buf = buffers[startIdx]
        let stride = Int(buf.mNumberChannels)
        let samples = buf.mData?.assumingMemoryBound(to: Float.self)
        for frame in 0..<frames {
            var sum: Float = 0
            if let samples {
                let base = frame * stride
                for channel in ring.mixChannels where channel < stride {
                    sum += samples[base + channel]
                }
            }
            ring.samples[slot] = sum * scale
            slot += 1
            if slot == ring.capacity { slot = 0 }
        }
    } else {
        // Multi-buffer path: non-interleaved (planar) or multi-stream devices.
        for frame in 0..<frames {
            var sum: Float = 0
            for targetChannel in ring.mixChannels {
                var offset = 0
                for i in startIdx..<endIdx {
                    let buf = buffers[i]
                    let stride = Int(buf.mNumberChannels)
                    if targetChannel < offset + stride {
                        if let data = buf.mData?.assumingMemoryBound(to: Float.self) {
                            sum += data[frame * stride + (targetChannel - offset)]
                        }
                        break
                    }
                    offset += stride
                }
            }
            ring.samples[slot] = sum * scale
            slot += 1
            if slot == ring.capacity { slot = 0 }
        }
    }

    OSMemoryBarrier()  // publish the samples before the count
    ring.writeCount.pointee = written + frames
    ring.dataReady.signal()
}

// Writer thread: drain the ring to stdout as raw float32 (arm64 is little-endian).
func drain(_ ring: Ring) -> Never {
    while true {
        ring.dataReady.wait()
        let written = ring.writeCount.pointee
        OSMemoryBarrier()  // see the samples behind that count
        var read = ring.readCount.pointee
        while read < written {
            let start = read % ring.capacity
            let count = min(written - read, ring.capacity - start)
            var bytes = UnsafeRawPointer(ring.samples + start)
            var left = count * MemoryLayout<Float>.size
            while left > 0 {
                let n = write(STDOUT_FILENO, bytes, left)
                if n < 0 {
                    if errno == EINTR { continue }
                    // EPIPE (the reader went away) or another write error: stop cleanly.
                    stopAndExit(0)
                }
                bytes += n
                left -= n
            }
            read += count
            OSMemoryBarrier()  // finish reading those samples before handing the space back
            ring.readCount.pointee = read
        }
    }
}

// MARK: - Device resolution & channel parsing

func parseChannels(_ raw: String?, maxChannels: Int) -> [Int]? {
    guard let raw, !raw.isEmpty else { return nil }
    if raw.lowercased() == "all" {
        return Array(0..<maxChannels)
    }
    var result: [Int] = []
    for part in raw.split(separator: ",") {
        if let n = Int(part.trimmingCharacters(in: .whitespaces)), n >= 1, n <= maxChannels {
            let zero = n - 1
            if !result.contains(zero) { result.append(zero) }
        }
    }
    return result.isEmpty ? nil : result
}

func resolveDevice(kind: DeviceKind, uid: String?, name: String?) -> AudioDeviceEntry {
    let candidates = devices(for: kind, filterAliases: false)
    if let uid, !uid.isEmpty, let match = candidates.first(where: { $0.uid == uid }) {
        return match
    }
    if let name, !name.isEmpty {
        let wanted = normalizeLabel(name)
        if let match = candidates.first(where: { normalizeLabel($0.name) == wanted }) {
            return match
        }
    }
    let label = (name?.isEmpty == false ? name! : uid) ?? "unknown device"
    fail("not-found", "No \(kind.rawValue) device named \"\(label)\"")
}

// MARK: - Output tap

func runOutputTap(device: AudioDeviceEntry, requestedChannelsArg: String?) -> Never {
    signal(SIGPIPE, SIG_IGN)
    installStopHandlers()

    let outCh = device.channels
    let requestedChannels: [Int]
    if let parsed = parseChannels(requestedChannelsArg, maxChannels: outCh) {
        requestedChannels = parsed
    } else if outCh > 2, let pair = preferredStereoChannels(device.id, kAudioDevicePropertyScopeOutput, maxChannels: outCh) {
        requestedChannels = pair
    } else {
        requestedChannels = Array(0..<min(outCh, 2))
    }

    // Only let the HAL mix down to mono when capturing the entire device (e.g. normal 2ch speakers
    // or explicit "all"). When selecting a channel subset (e.g. ch 5-6 Chat on a 10ch GoXLR),
    // keep the full stream width so Music/System on other channels are never folded into mono.
    let wantMixdown = requestedChannels.count >= outCh

    let description = CATapDescription(__excludingProcesses: [], andDeviceUID: device.uid, withStream: 0)
    description.isMixdown = wantMixdown
    description.isMono = wantMixdown
    description.muteBehavior = .unmuted
    description.isPrivate = true
    description.name = "Ember call audio"

    var status = AudioHardwareCreateProcessTap(description, &tapID)
    guard status == noErr, tapID != kAudioObjectUnknown else {
        tapID = AudioObjectID(kAudioObjectUnknown)
        fail(isPermissionError(status) ? "permission" : "failed", "Couldn't create the audio tap: \(describe(status))")
    }

    var formatAddr = address(kAudioTapPropertyFormat)
    var format = AudioStreamBasicDescription()
    var formatSize = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
    status = AudioObjectGetPropertyData(tapID, &formatAddr, 0, nil, &formatSize, &format)
    guard status == noErr, format.mSampleRate > 0 else {
        cleanup()
        fail("failed", "Couldn't read the tap format: \(describe(status))")
    }
    guard format.mFormatID == kAudioFormatLinearPCM,
        format.mFormatFlags & kAudioFormatFlagIsFloat != 0,
        format.mBitsPerChannel == 32
    else {
        cleanup()
        fail("failed", "Unexpected tap format (id \(format.mFormatID), \(format.mBitsPerChannel) bits)")
    }
    let tapChannels = Int(format.mChannelsPerFrame)
    guard tapChannels > 0 else {
        cleanup()
        fail("failed", "Unexpected tap channel count (\(tapChannels))")
    }

    let mixChannels: [Int]
    if tapChannels == 1 {
        mixChannels = [0]
    } else {
        let filtered = requestedChannels.filter { $0 < tapChannels }
        mixChannels = filtered.isEmpty ? Array(0..<min(tapChannels, 2)) : filtered
    }
    debugLine([
        "kind": "output",
        "uid": device.uid,
        "outChannels": outCh,
        "wantMixdown": wantMixdown,
        "tapChannels": tapChannels,
        "sampleRate": format.mSampleRate,
        "mixChannels": mixChannels,
        "nonInterleaved": (format.mFormatFlags & kAudioFormatFlagIsNonInterleaved) != 0,
    ])

    let aggregateUID = "\(ownAggregatePrefix).\(getpid())"
    let aggregateDescription: [String: Any] = [
        kAudioAggregateDeviceNameKey: "Ember call audio",
        kAudioAggregateDeviceUIDKey: aggregateUID,
        kAudioAggregateDeviceIsPrivateKey: true,
        kAudioAggregateDeviceTapAutoStartKey: true,
        // The tapped device is the clock, so IO runs (and silence still arrives) while nothing plays.
        kAudioAggregateDeviceMainSubDeviceKey: device.uid,
        kAudioAggregateDeviceSubDeviceListKey: [[kAudioSubDeviceUIDKey: device.uid]],
        kAudioAggregateDeviceTapListKey: [
            [
                kAudioSubTapUIDKey: description.uuid.uuidString,
                kAudioSubTapDriftCompensationKey: true,
            ]
        ],
    ]
    status = AudioHardwareCreateAggregateDevice(aggregateDescription as CFDictionary, &aggregateID)
    guard status == noErr, aggregateID != kAudioObjectUnknown else {
        aggregateID = AudioObjectID(kAudioObjectUnknown)
        cleanup()
        fail(isPermissionError(status) ? "permission" : "failed", "Couldn't create the aggregate device: \(describe(status))")
    }
    activeDeviceID = aggregateID

    debugLine(["aggregateInputBuffers": bufferChannels(aggregateID, kAudioDevicePropertyScopeInput)])
    let ring = Ring(
        capacity: Int((format.mSampleRate * 2).rounded()),
        fromEnd: true,
        expectedChannels: tapChannels,
        mixChannels: mixChannels
    )
    activeRing = ring
    status = AudioDeviceCreateIOProcIDWithBlock(&ioProcID, aggregateID, nil) { _, inInputData, _, _, _ in
        produce(ring, inInputData)
    }
    guard status == noErr, ioProcID != nil else {
        ioProcID = nil
        cleanup()
        fail("failed", "Couldn't install the IOProc: \(describe(status))")
    }

    started = true
    status = AudioDeviceStart(aggregateID, ioProcID)
    guard status == noErr else {
        cleanup()
        fail(isPermissionError(status) ? "permission" : "failed", "Couldn't start the tap: \(describe(status))")
    }
    debugLine(["startedInputBuffers": bufferChannels(aggregateID, kAudioDevicePropertyScopeInput)])

    writeStderrLine(["ready": true, "sampleRate": Int(format.mSampleRate.rounded())])

    let writer = Thread { drain(ring) }
    writer.qualityOfService = .userInitiated
    writer.start()

    dispatchMain()
}

// MARK: - Input capture

func runInputCapture(device: AudioDeviceEntry, requestedChannelsArg: String?) -> Never {
    signal(SIGPIPE, SIG_IGN)
    installStopHandlers()

    let inCh = device.channels
    let mixChannels: [Int]
    if let parsed = parseChannels(requestedChannelsArg, maxChannels: inCh) {
        mixChannels = parsed
    } else if inCh > 2, let pair = preferredStereoChannels(device.id, kAudioDevicePropertyScopeInput, maxChannels: inCh) {
        mixChannels = pair
    } else {
        mixChannels = Array(0..<min(inCh, 2))
    }

    let streamFmt = firstStreamFormat(device.id, kAudioDevicePropertyScopeInput)
    let rate = streamFmt?.mSampleRate ?? nominalSampleRate(device.id)
    guard rate > 0 else {
        fail("failed", "Couldn't read the input sample rate")
    }
    if let fmt = streamFmt {
        guard fmt.mFormatID == kAudioFormatLinearPCM,
            fmt.mFormatFlags & kAudioFormatFlagIsFloat != 0,
            fmt.mBitsPerChannel == 32
        else {
            fail("failed", "Unexpected input format (id \(fmt.mFormatID), \(fmt.mBitsPerChannel) bits)")
        }
    }

    debugLine([
        "kind": "input",
        "uid": device.uid,
        "inChannels": inCh,
        "inputBuffers": bufferChannels(device.id, kAudioDevicePropertyScopeInput),
        "sampleRate": rate,
        "mixChannels": mixChannels,
    ])

    activeDeviceID = device.id
    let ring = Ring(
        capacity: Int((rate * 2).rounded()),
        fromEnd: false,
        expectedChannels: inCh,
        mixChannels: mixChannels
    )
    activeRing = ring

    var status = AudioDeviceCreateIOProcIDWithBlock(&ioProcID, device.id, nil) { _, inInputData, _, _, _ in
        produce(ring, inInputData)
    }
    guard status == noErr, ioProcID != nil else {
        ioProcID = nil
        cleanup()
        fail(isPermissionError(status) ? "permission" : "failed", "Couldn't open the input device: \(describe(status))")
    }

    started = true
    status = AudioDeviceStart(device.id, ioProcID)
    guard status == noErr else {
        cleanup()
        fail(isPermissionError(status) ? "permission" : "failed", "Couldn't start input capture: \(describe(status))")
    }

    writeStderrLine(["ready": true, "sampleRate": Int(rate.rounded())])

    let writer = Thread { drain(ring) }
    writer.qualityOfService = .userInitiated
    writer.start()

    dispatchMain()
}

// MARK: - main

let args = Array(CommandLine.arguments.dropFirst())
switch args.first {
case "list":
    runList()
case "tap":
    var kind: DeviceKind = .output
    var deviceUID: String?
    var deviceName: String?
    var channelsArg: String?
    var i = 1
    while i < args.count {
        let arg = args[i]
        switch arg {
        case "--kind":
            guard i + 1 < args.count, let parsed = DeviceKind(rawValue: args[i + 1]) else {
                fail("failed", "Invalid --kind (expected output or input)")
            }
            kind = parsed
            i += 2
        case "--device-uid":
            guard i + 1 < args.count else { fail("failed", "Missing value for --device-uid") }
            deviceUID = args[i + 1]
            i += 2
        case "--device-name":
            guard i + 1 < args.count else { fail("failed", "Missing value for --device-name") }
            deviceName = args[i + 1]
            i += 2
        case "--channels":
            guard i + 1 < args.count else { fail("failed", "Missing value for --channels") }
            channelsArg = args[i + 1]
            i += 2
        default:
            fail("failed", "Unknown argument: \(arg)")
        }
    }
    guard (deviceUID != nil && !deviceUID!.isEmpty) || (deviceName != nil && !deviceName!.isEmpty) else {
        fail("failed", "Usage: meeting-notes-audiotap tap [--kind output|input] [--device-uid <uid>] [--device-name <name>] [--channels <1,2>]")
    }
    let device = resolveDevice(kind: kind, uid: deviceUID, name: deviceName)
    switch kind {
    case .output:
        runOutputTap(device: device, requestedChannelsArg: channelsArg)
    case .input:
        runInputCapture(device: device, requestedChannelsArg: channelsArg)
    }
default:
    fail("failed", "Usage: meeting-notes-audiotap list | tap [--kind output|input] [--device-uid <uid>] [--device-name <name>] [--channels <1,2>]")
}
