# Choose the device Ember listens to for the other side of a call

## Why
Lucas listens to music during calls. His GoXLR is the Mac's default output and carries every channel, so Ember's current "record the whole Mac's sound" picks up the music along with the call. The GoXLR also exposes a **Chat** output device that only Zoom plays to. He needs to tell Ember to listen to that device, and only that device, for the other people on the call.

## What exists today
- **Your side:** Settings → General → Microphone picks any input device (`settings.microphoneLabel`, matched by label in `renderer/src/main-window/recorder-engine.ts` `openPreferredMicrophone`). Unchanged.
- **Their side:** `startRecording` in `recorder-engine.ts` calls `getDisplayMedia({ audio: true, video: true })`. Main answers it with `audio: "loopback"` (`src/main.js` `setDisplayMediaRequestHandler`, ~1733), which is everything the Mac plays. The resulting `systemSource` (a `MediaStreamAudioSourceNode`) feeds three things: the mix recorded to file by `MediaRecorder`, and live PCM capture for transcription as source `"system"` (`createLivePcmCapture`). Speaker separation, Zoom voice learning, the coach's "you vs them" and so on all key off that `"system"` source.
- `settings.mappedSystemOutputLabel` ("System Audio") is only a label in messages; it's not user-settable and selects nothing.
- On this Mac the GoXLR appears as several Core Audio devices (GoXLR, Chat, Music, Game, System, Sample, Chat Mic, Broadcast Mic), each reporting 23 inputs / 10 outputs. Zoom plays to the **Chat** output.
- The app's minimum macOS is 14.4 (`package.json` `build.mac.minimumSystemVersion`). `NSAudioCaptureUsageDescription` is already in `extendInfo`.

## Goals
- A **"Call audio"** choice in Settings → General under Microphone: **Whole Mac** (today's behaviour, the default) or any output device by name (e.g. **Chat**).
- With a device chosen, the other side of every call is recorded from **only what's sent to that output device**: in the saved recording, in the live transcript, and in everything downstream that uses the `"system"` source.
- It applies to every recording path that uses `recorder-engine.ts` `startRecording`: manual recording, Zoom auto-recording, the record hotkey.

## Non-goals
- No channel picking inside a device (the GoXLR already gives each route its own device).
- No change to the microphone side, dictation, or the screen recorder (`src/screen-recorder.js`, `native/record`).
- No per-app capture (approach C below).
- No choice during a call; it's a Settings choice and Settings are locked while recording (`settings:save` throws).

## Anti-goals
- **A chosen device that silently records nothing.** If the device is missing when a call starts, or the tap fails, the call must still record. Fall back to Whole Mac and say so in the status line ("Chat isn't connected; recording the whole Mac instead"), not fail and not record silence.
- **Changing what the user hears.** Tapping must not mute or reroute the device's audio (taps are created unmuted).
- **Breaking Whole Mac.** The default path stays exactly as it is today.

## Approaches
- **A. Tap a chosen output device (picked).** A Core Audio tap (`CATapDescription` with `deviceUID` set to the chosen output, macOS 14.2+) records exactly what's sent to that device. It matches how Lucas thinks about his router and works with Loopback, BlackHole and similar tools. The cost is a native helper and one permission prompt.
- B. Choose an input device for the other side. It's cheap, but the GoXLR doesn't send chat audio back in on an input, and every named GoXLR device shares the same 23-channel input. Rejected.
- C. Capture only the call app's process. No setting is needed, but browser calls would include browser music, and it depends on detecting the call app. Rejected.

## Design

### Native helper `meeting-notes-audiotap` (Swift, `native/audiotap/main.swift`)
- `meeting-notes-audiotap list` prints JSON `[{ "uid": string, "name": string }]` with every device that has output channels, excluding Ember's own aggregate devices. It exits 0.
- `meeting-notes-audiotap tap --device-name <name>` resolves the name to a UID, which must be an exact match with the same normalisation as the existing `normalizeLabel`: trim, drop a trailing " (…)", lowercase. It creates an unmuted tap on that device with `CATapDescription` (stereo mixdown, `deviceUID` = the resolved UID, `muteBehavior = .unmuted`) and a private aggregate device holding the tap. It runs an IOProc and writes **mono float32 little-endian PCM at the tap's native sample rate** to stdout. Before any audio it writes one JSON line to stderr: `{"ready":true,"sampleRate":48000}`.
- Errors go to stderr as one JSON line `{"error":"<code>","message":"…"}` with exit code 2. The codes are `not-found` (no such device), `permission` (tap creation refused) and `failed` (anything else).
- It stops cleanly on SIGTERM or when stdin closes, destroying the aggregate device and the tap.
- It's built like the other helpers: a `build:audiotap` script with `swiftc -O -target arm64-apple-macos14.4 -framework CoreAudio -framework AudioToolbox -framework Foundation`, added to `dist`/`dist:dir` and to `extraResources` as `bin/meeting-notes-audiotap`. The release script's minimum-OS check covers it automatically.

### Main process
- A new module `src/call-audio.js` owns the helper: `listOutputDevices() -> Promise<{uid,name}[]>` and `class CallAudioTap extends EventEmitter` with `start(name) -> Promise<{ sampleRate }>` (rejects with the helper's error code), `stop()`, and `"data"` events carrying `Float32Array` chunks.
- When a recording starts and `settings.callAudioDevice` is non-empty, main starts the tap **before** telling the renderer to start, and passes `callAudio: { device, sampleRate }` in the `start` recorder command. If the tap fails, main sends `callAudio: null` plus `callAudioFallback: "<message>"`, and the renderer records Whole Mac.
- While recording, main forwards tap chunks to the recorder window as `call-audio:pcm` (an ArrayBuffer of float32). It stops the tap when recording stops or fails.
- IPC: `call-audio:devices` returns `listOutputDevices()` for the Settings picker.

### Renderer (`recorder-engine.ts`)
- When `callAudio` is set, skip `getDisplayMedia`. Instead, create the system source from a `ScriptProcessorNode` (0 inputs, 1 output; the file already uses ScriptProcessor) that plays queued PCM from `call-audio:pcm`, resampled from `callAudio.sampleRate` to the `AudioContext` rate with linear interpolation, and outputs silence on underrun. The queue is capped at about 2 s, dropping the oldest audio. This node takes `systemSource`'s place, so the mix, `MediaRecorder` and `createLivePcmCapture(..., "system", ...)` are unchanged.
- The status line names the source: `Recording <mic> + Chat` or `Recording <mic> + Whole Mac`.
- `systemStream` becomes optional in `Session`, and stop tears down whichever source was used.

### If the device drops mid-call (Lucas's choice)
- Keep recording; never switch to Whole Mac mid-call, so music can't sneak in.
- If the helper exits, or no PCM arrives for 3 s, main sends one notification, "Lost Chat; the other side isn't being recorded. Ember will pick it up again when it's back.", and retries `start(name)` every 3 s until recording stops. The renderer keeps outputting silence meanwhile.
- When a retry succeeds, main sends the new `sampleRate` with the PCM (`call-audio:format`), the renderer's resampler follows it, and a "Chat is back" notification is sent once. A recording that drops several times notifies at most once a minute.

### Settings
- A new setting `callAudioDevice: string`, default `""` (Whole Mac). It goes through config.js, settings-store (publicState, runtime, save; non-empty strings trimmed to 200 characters, `""` allowed) and `bridge.d.ts`, like other settings.
- In General, under Microphone, a **Call audio** select with options **Whole Mac** plus the names from `call-audio:devices`. A saved device that isn't connected shows as "<name> (not connected)", like the microphone picker. The description reads: "What Ember records for everyone else on a call. Choose the output your call app plays to (for example a GoXLR's Chat) to leave out music and other sounds."

### Permission and checking it works (builder's-check call)
- A tap that macOS has refused may still be created and simply deliver silence, so a `permission` error can't be relied on. Instead:
  - **Choosing a device in Settings starts a short test tap.** That brings up the macOS prompt there, not at the start of a call, and drives a **level meter** under the picker (like the microphone test), so you can see audio arriving while Zoom or anything else plays to that device. If nothing arrives, the meter says so and points to System Settings → Privacy & Security → Screen & System Audio Recording.
  - The test runs through a new IPC pair: `call-audio:test-start(name)` → `{ sampleRate } | { error }`, then `call-audio:level` events with RMS values from 0 to 1 about every 100 ms, and `call-audio:test-stop`.
- A `permission` or `not-found` error at call start still falls back to Whole Mac.

### Where messages show (builder's-check call)
- The renderer's `onStatus` text isn't shown anywhere, so the source and any fallback are reported by main:
  - The recording status becomes `Recording with <model> · Call audio: Chat`, or `· Call audio: Whole Mac`.
  - A fallback at call start also sends a notification: "Chat isn't connected, so Ember is recording the whole Mac for this call."

## Left to the builder
- How exactly the IOProc mixes the tap's stereo down to mono, and the buffer sizes.
- Whether `list` uses `kAudioHardwarePropertyDevices` plus stream configuration, or another Core Audio route.
- The tests: unit tests for `src/call-audio.js` against a fake helper script (list parsing, the ready line, error codes, fallback), and settings round-trip. The Swift helper itself is checked by hand on the build Mac: tap "Chat" while music plays on "Music" and confirm only Zoom audio arrives.
