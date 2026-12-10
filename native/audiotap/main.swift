// Ember call audio helper.
// Taps one output device with a Core Audio process tap and streams what plays on it.
//   meeting-notes-audiotap list
//     -> stdout JSON [{"uid","name"}] of every device with output channels, exit 0.
//   meeting-notes-audiotap tap --device-name <name>
//     -> stderr {"ready":true,"sampleRate":N}, then raw mono float32 LE PCM on stdout.
// Errors -> stderr {"error":"not-found"|"permission"|"failed","message":"..."}, exit 2.
// Stops on SIGTERM or when stdin closes, destroying the aggregate device and the tap.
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
        return OutputDevice(uid: uid, name: stringProperty(id, kAudioObjectPropertyName) ?? uid)
    }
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

func cleanup() {
    cleanupLock.lock()
    defer { cleanupLock.unlock() }
    if cleanedUp { return }
    cleanedUp = true
    if started, aggregateID != kAudioObjectUnknown, let ioProcID { AudioDeviceStop(aggregateID, ioProcID) }
    if let ioProcID, aggregateID != kAudioObjectUnknown { AudioDeviceDestroyIOProcID(aggregateID, ioProcID) }
    if aggregateID != kAudioObjectUnknown { AudioHardwareDestroyAggregateDevice(aggregateID) }
    if tapID != kAudioObjectUnknown { AudioHardwareDestroyProcessTap(tapID) }
}

func stopAndExit(_ code: Int32 = 0) -> Never {
    cleanup()
    exit(code)
}

func isPermissionError(_ status: OSStatus) -> Bool {
    // 'nope' is what the HAL returns when TCC refuses audio capture.
    status == kAudioHardwareIllegalOperationError || status == kAudioDevicePermissionsError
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
        while !FileHandle.standardInput.availableData.isEmpty {}
        queue.async { stopAndExit(0) }
    }.start()
}

func runTap(deviceName: String) -> Never {
    let wanted = normalizeLabel(deviceName)
    guard let device = outputDevices().first(where: { normalizeLabel($0.name) == wanted }) else {
        fail("not-found", "No output device named \"\(deviceName)\"")
    }

    signal(SIGPIPE, SIG_IGN)
    installStopHandlers()

    // Every process playing to this device (none excluded), on its first output stream.
    let description = CATapDescription(__excludingProcesses: [], andDeviceUID: device.uid, withStream: 0)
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

    let aggregateUID = "\(ownAggregatePrefix).\(getpid())"
    let aggregateDescription: [String: Any] = [
        kAudioAggregateDeviceNameKey: "Ember call audio",
        kAudioAggregateDeviceUIDKey: aggregateUID,
        kAudioAggregateDeviceIsPrivateKey: true,
        kAudioAggregateDeviceTapAutoStartKey: true,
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

    // The block runs on this serial queue rather than the real-time thread, so blocking on
    // stdout is safe.
    let ioQueue = DispatchQueue(label: "com.ember.audiotap.io")
    let stdout = FileHandle.standardOutput
    var mono = [Float]()
    status = AudioDeviceCreateIOProcIDWithBlock(&ioProcID, aggregateID, ioQueue) { _, inInputData, _, _, _ in
        let buffers = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: inInputData))
        // Count frames and channels across buffers (interleaved or not).
        var frames = 0
        var totalChannels = 0
        for buffer in buffers where buffer.mData != nil && buffer.mNumberChannels > 0 {
            let channels = Int(buffer.mNumberChannels)
            frames = max(frames, Int(buffer.mDataByteSize) / (MemoryLayout<Float>.size * channels))
            totalChannels += channels
        }
        guard frames > 0, totalChannels > 0 else { return }
        if mono.count != frames { mono = [Float](repeating: 0, count: frames) }
        for i in 0..<frames { mono[i] = 0 }
        for buffer in buffers where buffer.mData != nil && buffer.mNumberChannels > 0 {
            let channels = Int(buffer.mNumberChannels)
            let samples = buffer.mData!.assumingMemoryBound(to: Float.self)
            let count = min(frames, Int(buffer.mDataByteSize) / (MemoryLayout<Float>.size * channels))
            for frame in 0..<count {
                var sum: Float = 0
                for channel in 0..<channels { sum += samples[frame * channels + channel] }
                mono[frame] += sum
            }
        }
        let scale = 1 / Float(totalChannels)
        for i in 0..<frames { mono[i] *= scale }
        let data = mono.withUnsafeBufferPointer { Data(buffer: $0) }  // arm64: little-endian
        do {
            try stdout.write(contentsOf: data)
        } catch {
            // EPIPE: the reader went away. Stop off this queue so AudioDeviceStop can't wait on us.
            DispatchQueue.global().async { stopAndExit(0) }
        }
    }
    guard status == noErr, ioProcID != nil else {
        ioProcID = nil
        cleanup()
        fail("failed", "Couldn't install the IOProc: \(describe(status))")
    }

    writeStderrLine(["ready": true, "sampleRate": Int(format.mSampleRate.rounded())])

    status = AudioDeviceStart(aggregateID, ioProcID)
    guard status == noErr else {
        cleanup()
        fail(isPermissionError(status) ? "permission" : "failed", "Couldn't start the tap: \(describe(status))")
    }
    started = true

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
