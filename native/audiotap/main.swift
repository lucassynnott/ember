// Ember call audio helper.
// Taps one output device with a Core Audio process tap and streams what plays on it.
//   meeting-notes-audiotap list
//     -> stdout JSON [{"uid","name"}] of every device with output channels, exit 0.
//   meeting-notes-audiotap tap --device-name <name>
//     -> stderr {"ready":true,"sampleRate":N}, then raw mono float32 LE PCM on stdout.
// Errors -> stderr {"error":"not-found"|"permission"|"failed","message":"..."}, exit 2.
// Stops on SIGTERM or when stdin closes, destroying the aggregate device and the tap; if the ring
// overflowed it writes {"dropped":N} (frames) to stderr first.
// EMBER_AUDIOTAP_DEBUG=1 also writes {"debug":...} lines describing the tap and aggregate layout.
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

func address(_ selector: AudioObjectPropertySelector, _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal)
    -> AudioObjectPropertyAddress
{
    AudioObjectPropertyAddress(mSelector: selector, mScope: scope, mElement: kAudioObjectPropertyElementMain)
}

func stringProperty(_ object: AudioObjectID, _ selector: AudioObjectPropertySelector) -> String? {
    var addr = address(selector)
    var value: Unmanaged<CFString>?
    var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
    let status = AudioObjectGetPropertyData(object, &addr, 0, nil, &size, &value)
    guard status == noErr, let value else { return nil }
    return value.takeRetainedValue() as String
}

func outputChannelCount(_ device: AudioObjectID) -> Int {
    var addr = address(kAudioDevicePropertyStreamConfiguration, kAudioObjectPropertyScopeOutput)
    var size: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(device, &addr, 0, nil, &size) == noErr, size > 0 else { return 0 }
    let raw = UnsafeMutableRawPointer.allocate(byteCount: Int(size), alignment: MemoryLayout<AudioBufferList>.alignment)
    defer { raw.deallocate() }
    guard AudioObjectGetPropertyData(device, &addr, 0, nil, &size, raw) == noErr else { return 0 }
    let list = UnsafeMutableAudioBufferListPointer(raw.assumingMemoryBound(to: AudioBufferList.self))
    return list.reduce(0) { $0 + Int($1.mNumberChannels) }
}

struct OutputDevice {
    let id: AudioObjectID
    let uid: String
    let name: String
}

func outputDevices() -> [OutputDevice] {
    var addr = address(kAudioHardwarePropertyDevices)
    var size: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size) == noErr else {
        return []
    }
    var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
    guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &ids) == noErr else {
        return []
    }
    return ids.compactMap { id in
        guard outputChannelCount(id) > 0,
            let uid = stringProperty(id, kAudioDevicePropertyDeviceUID),
            !uid.hasPrefix(ownAggregatePrefix)
        else { return nil }
        return OutputDevice(id: id, uid: uid, name: stringProperty(id, kAudioObjectPropertyName) ?? uid)
    }
}

// 0-based indexes of the device's preferred stereo output pair, if it reports one.
func preferredStereoChannels(_ device: AudioObjectID) -> [Int]? {
    var addr = address(kAudioDevicePropertyPreferredChannelsForStereo, kAudioObjectPropertyScopeOutput)
    var pair: [UInt32] = [0, 0]
    var size = UInt32(MemoryLayout<UInt32>.size * 2)
    guard AudioObjectGetPropertyData(device, &addr, 0, nil, &size, &pair) == noErr, pair.allSatisfy({ $0 >= 1 }) else {
        return nil
    }
    return pair.map { Int($0) - 1 }
}

// Channel count of each input buffer the device delivers, in IOProc order.
func inputBufferChannels(_ device: AudioObjectID) -> [Int] {
    var addr = address(kAudioDevicePropertyStreamConfiguration, kAudioObjectPropertyScopeInput)
    var size: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(device, &addr, 0, nil, &size) == noErr, size > 0 else { return [] }
    let raw = UnsafeMutableRawPointer.allocate(byteCount: Int(size), alignment: MemoryLayout<AudioBufferList>.alignment)
    defer { raw.deallocate() }
    guard AudioObjectGetPropertyData(device, &addr, 0, nil, &size, raw) == noErr else { return [] }
    return UnsafeMutableAudioBufferListPointer(raw.assumingMemoryBound(to: AudioBufferList.self)).map { Int($0.mNumberChannels) }
}

// Same as normalizeLabel in src/capture-config.js: drop a trailing " (…)", trim, lowercase.
func normalizeLabel(_ label: String) -> String {
    let stripped = label.replacingOccurrences(of: #"\s+\([^)]*\)\s*$"#, with: "", options: .regularExpression)
    return stripped.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
}

// MARK: - list

func runList() -> Never {
    let json = outputDevices().map { ["uid": $0.uid, "name": $0.name] }
    let data = (try? JSONSerialization.data(withJSONObject: json)) ?? Data("[]".utf8)
    FileHandle.standardOutput.write(data)
    FileHandle.standardOutput.write(Data("\n".utf8))
    exit(0)
}

// MARK: - tap

var tapID = AudioObjectID(kAudioObjectUnknown)
var aggregateID = AudioObjectID(kAudioObjectUnknown)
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
    if started, aggregateID != kAudioObjectUnknown, let ioProcID { AudioDeviceStop(aggregateID, ioProcID) }
    if let ioProcID, aggregateID != kAudioObjectUnknown { AudioDeviceDestroyIOProcID(aggregateID, ioProcID) }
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
    let tapChannels: Int  // channels in the tap's own input buffer
    let mixChannels: [Int]  // which of them to average to mono

    init(capacity: Int, tapChannels: Int, mixChannels: [Int]) {
        self.capacity = capacity
        self.tapChannels = tapChannels
        self.mixChannels = mixChannels
        samples = .allocate(capacity: capacity)
        samples.initialize(repeating: 0, count: capacity)
        writeCount.initialize(to: 0)
        readCount.initialize(to: 0)
        droppedFrames.initialize(to: 0)
    }
}

// IO thread: average the tap's chosen channels to mono, into the ring.
// The aggregate's input holds the clock sub-device's own input streams first (on a GoXLR that's a
// 23-channel input carrying its mic and line inputs) and the tap's stream last, so only the last
// buffer with the tap's channel count is read. If it's missing this cycle, zeros keep PCM flowing.
func produce(_ ring: Ring, _ input: UnsafePointer<AudioBufferList>) {
    let buffers = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: input))
    var tap: AudioBuffer?
    var frames = 0
    for buffer in buffers.reversed() where buffer.mData != nil && buffer.mNumberChannels > 0 {
        let channels = Int(buffer.mNumberChannels)
        if channels == ring.tapChannels {
            tap = buffer
            frames = Int(buffer.mDataByteSize) / (MemoryLayout<Float>.size * channels)
            break
        }
        if frames == 0 { frames = Int(buffer.mDataByteSize) / (MemoryLayout<Float>.size * channels) }
    }
    guard frames > 0 else { return }

    let written = ring.writeCount.pointee
    let read = ring.readCount.pointee
    OSMemoryBarrier()  // don't overwrite samples the writer may still be reading
    guard ring.capacity - (written - read) >= frames else {
        ring.droppedFrames.pointee += frames
        return
    }
    let samples = tap?.mData?.assumingMemoryBound(to: Float.self)
    let channels = ring.tapChannels
    let scale = 1 / Float(ring.mixChannels.count)
    var slot = written % ring.capacity
    for frame in 0..<frames {
        var sum: Float = 0
        if let samples {
            let base = frame * channels
            for channel in ring.mixChannels { sum += samples[base + channel] }
        }
        ring.samples[slot] = sum * scale
        slot += 1
        if slot == ring.capacity { slot = 0 }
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

func runTap(deviceName: String) -> Never {
    let wanted = normalizeLabel(deviceName)
    guard let device = outputDevices().first(where: { normalizeLabel($0.name) == wanted }) else {
        fail("not-found", "No output device named \"\(deviceName)\"")
    }

    signal(SIGPIPE, SIG_IGN)
    installStopHandlers()

    // Every process playing to this device (none excluded), on its first output stream, mixed
    // down to mono by the HAL. Without the mixdown the tap has the stream's full width (10 channels
    // on a GoXLR's Chat, with a call's stereo on just two of them).
    let description = CATapDescription(__excludingProcesses: [], andDeviceUID: device.uid, withStream: 0)
    description.isMixdown = true
    description.isMono = true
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
    guard format.mFormatID == kAudioFormatLinearPCM, format.mFormatFlags & kAudioFormatFlagIsFloat != 0,
        format.mBitsPerChannel == 32
    else {
        cleanup()
        fail("failed", "Unexpected tap format (id \(format.mFormatID), \(format.mBitsPerChannel) bits)")
    }
    let tapChannels = Int(format.mChannelsPerFrame)
    guard tapChannels > 0, format.mFormatFlags & kAudioFormatFlagIsNonInterleaved == 0 || tapChannels == 1 else {
        cleanup()
        fail("failed", "Unexpected tap layout (\(tapChannels) channels, flags \(format.mFormatFlags))")
    }
    // A mono or stereo tap is averaged whole. If the HAL ignored the mixdown, average only the
    // device's stereo pair, which is where a call app's stereo lands.
    var mixChannels = Array(0..<min(tapChannels, 2))
    if tapChannels > 2, let pair = preferredStereoChannels(device.id), pair.allSatisfy({ $0 < tapChannels }) {
        mixChannels = pair
    }
    debugLine(["tapChannels": tapChannels, "sampleRate": format.mSampleRate, "mixChannels": mixChannels])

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

    // About 2 s of audio. The IOProc runs on the HAL's IO thread (nil queue), so it only mixes
    // into the ring; the writer thread does the blocking stdout writes.
    debugLine(["aggregateInputBuffers": inputBufferChannels(aggregateID)])
    let ring = Ring(capacity: Int((format.mSampleRate * 2).rounded()), tapChannels: tapChannels, mixChannels: mixChannels)
    activeRing = ring
    status = AudioDeviceCreateIOProcIDWithBlock(&ioProcID, aggregateID, nil) { _, inInputData, _, _, _ in
        produce(ring, inInputData)
    }
    guard status == noErr, ioProcID != nil else {
        ioProcID = nil
        cleanup()
        fail("failed", "Couldn't install the IOProc: \(describe(status))")
    }

    started = true  // so cleanup stops the device even if a stop lands mid-start
    status = AudioDeviceStart(aggregateID, ioProcID)
    guard status == noErr else {
        cleanup()
        fail(isPermissionError(status) ? "permission" : "failed", "Couldn't start the tap: \(describe(status))")
    }
    debugLine(["startedInputBuffers": inputBufferChannels(aggregateID)])

    // Ready only once IO has started; the writer starts after it so no PCM comes before ready.
    writeStderrLine(["ready": true, "sampleRate": Int(format.mSampleRate.rounded())])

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
    guard args.count >= 3, args[1] == "--device-name" else {
        fail("failed", "Usage: meeting-notes-audiotap tap --device-name <name>")
    }
    runTap(deviceName: args[2])
default:
    fail("failed", "Usage: meeting-notes-audiotap list | tap --device-name <name>")
}
