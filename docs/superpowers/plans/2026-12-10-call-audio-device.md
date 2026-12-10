# Call audio device Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the user choose an output device (e.g. a GoXLR's "Chat") that Ember records for the other side of calls, instead of the whole Mac's sound.

**Architecture:** A Swift helper taps the chosen output device with a Core Audio tap and streams mono float32 PCM to stdout. `src/call-audio.js` runs it and handles retries; main forwards the PCM to the recorder window. There, a ScriptProcessor source node replaces the `getDisplayMedia` loopback as `systemSource`, so the mix, the file recording and the `"system"` transcription are unchanged.

**Tech Stack:** Swift (CoreAudio, macOS 14.4 target), Electron 37 main (CommonJS, `node --test`), React + TypeScript renderer (bun test, `tsc -b`).

**Spec:** `docs/superpowers/specs/2026-12-10-call-audio-device-design.md`. Read it first; it is authoritative.

## Global Constraints
- Helper path: `native/audiotap/main.swift` → binary `native/audiotap/meeting-notes-audiotap`; packaged at `bin/meeting-notes-audiotap`. Build with `swiftc -O -target arm64-apple-macos14.4 -framework CoreAudio -framework AudioToolbox -framework Foundation`.
- Helper protocol (exact):
  - `list` → stdout JSON `[{"uid","name"}]`, exit 0.
  - `tap --device-name <name>` → stderr line `{"ready":true,"sampleRate":N}`, then raw mono float32 LE PCM on stdout.
  - Errors → stderr `{"error":"not-found"|"permission"|"failed","message":"…"}`, exit 2.
  - Stops on SIGTERM or when stdin closes.
- Name matching: trim, drop a trailing ` (…)`, lowercase (same as `normalizeLabel` in `src/capture-config.js`).
- Setting: `callAudioDevice: string`, default `""` = Whole Mac.
- Mid-call drop: no PCM for 3 s or the helper exits → notify once; retry every 3 s; "back" notification once; at most one notification per minute. Never switch to Whole Mac mid-call.
- Whole Mac (`callAudioDevice === ""`) must behave exactly as today.
- Don't run prettier on whole files (the repo isn't prettier-formatted); keep edits minimal.

## Review Focus
- Device name with a suffix such as "Chat (GoXLR)" vs a saved "Chat": the normalised match must succeed (test in Task 2).
- A sample rate change after reconnect (48 kHz → 44.1 kHz): the renderer resampler must follow `call-audio:format` (test in Task 4).
- A helper that writes PCM split across arbitrary byte boundaries (odd chunk sizes): `CallAudioTap` must re-align to 4-byte floats (test in Task 2).
- The Settings test tap still running when the window closes or a call starts: it must be stopped (Task 3: start of a recording stops any test tap; Settings unmount calls test-stop).
- The recorder queue growing without bound if the renderer stalls: cap at about 2 s, dropping the oldest (test in Task 4).

---

### Task 1: Swift helper `meeting-notes-audiotap`

**Files:** Create `native/audiotap/main.swift`. Modify `package.json` (add `build:audiotap`, add `npm run build:audiotap` to `dist` and `dist:dir` after `build:drive`, add an `extraResources` entry `native/audiotap/meeting-notes-audiotap` → `bin/meeting-notes-audiotap`). Add the binary to `.gitignore` if the other helper binaries are ignored (check with `git check-ignore native/hotkey/meeting-notes-hotkey`).

**Interfaces:** Produces the CLI protocol in Global Constraints.

- [ ] Implement `list`: enumerate `kAudioHardwarePropertyDevices` and keep devices whose output stream configuration has more than 0 channels; skip devices whose UID starts with `com.ember.audiotap`. Print the JSON.
- [ ] Implement `tap`: resolve the name to a UID (normalised match, first exact match wins). Create `CATapDescription(stereoMixdownOfProcesses: [])`, set `deviceUID`, `muteBehavior = .unmuted`, `isPrivate = true`, and create it with `AudioHardwareCreateProcessTap`. Create a private aggregate device (UID `com.ember.audiotap.<pid>`) whose tap list holds the tap's UUID, with `kAudioAggregateDeviceIsPrivateKey: true` and `kAudioAggregateDeviceTapAutoStartKey: true`. Read the tap format (`kAudioTapPropertyFormat`) for the sample rate. Install an IOProc that mixes the channels down to mono and writes float32 to stdout with `FileHandle.standardOutput`; on EPIPE, exit 0. Print the ready line, then `AudioDeviceStart`. A tap that can't be created exits 2 with `permission` if the OSStatus is `kAudioHardwareIllegalOperationError` or a TCC refusal, otherwise `failed`.
- [ ] Handle SIGTERM and stdin EOF (a background thread reading stdin until EOF): stop the IOProc, destroy the aggregate device and the tap, exit 0.
- [ ] Build: `npm run build:audiotap`. Expected: binary created, no warnings that are errors.
- [ ] Verify by hand:
  - `native/audiotap/meeting-notes-audiotap list | python3 -m json.tool` lists "Chat" and "Music".
  - `native/audiotap/meeting-notes-audiotap tap --device-name Nope; echo $?` prints a `not-found` JSON line and `2`.
  - `timeout 3 native/audiotap/meeting-notes-audiotap tap --device-name Chat 2>err.txt | wc -c` shows the ready line in err.txt and a byte count above 0. Silence still produces bytes.
- [ ] Commit.

### Task 2: `src/call-audio.js` — helper runner and drop/retry supervisor

**Files:** Create `src/call-audio.js`, `test/call-audio.test.js` (with a fake helper: a small Node script written to a temp dir that obeys the protocol, driven by env vars).

**Interfaces:**
- Produces:
  - `audiotapPath() -> string`: packaged `process.resourcesPath/bin/meeting-notes-audiotap`, otherwise `native/audiotap/meeting-notes-audiotap` (follow `src/hotkey.js:99`). Take `app` lazily, or accept `{ binaryPath }` in every API so tests don't need Electron.
  - `listOutputDevices({ binaryPath } = {}) -> Promise<{uid: string, name: string}[]>`, which resolves `[]` on any failure.
  - `class CallAudioTap extends EventEmitter`, built with `({ binaryPath })`:
    - `start(name) -> Promise<{ sampleRate: number }>` rejects with an Error whose `.code` is `"not-found" | "permission" | "failed"`;
    - `stop() -> Promise<void>`;
    - events `"data"` (Float32Array, always a whole number of samples) and `"exit"` (code).
  - `class CallAudioSupervisor extends EventEmitter`, built with `({ name, createTap = () => new CallAudioTap(...), retryMs = 3000, silenceMs = 3000, notifyEveryMs = 60000, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout })`:
    - `start() -> Promise<{ sampleRate }>` (the first start; rejects so the caller can fall back);
    - `stop()`;
    - events `"data"` (Float32Array), `"format"` ({ sampleRate }), `"lost"` and `"back"`.
    - `"lost"` and `"back"` are throttled together to at most one per `notifyEveryMs`. A lost that's throttled doesn't suppress the retries.

- [ ] Write the tests:
  - `listOutputDevices` parses the fake's JSON, and returns `[]` when the binary is missing.
  - `start` resolves `{sampleRate:48000}` from the ready line.
  - The fake writes 10 bytes and then 6: the `"data"` totals are exactly 4 floats.
  - The fake exits 2 with `not-found`: `start` rejects with `.code === "not-found"`.
  - The supervisor gets fake timers and a fake tap (an EventEmitter with start and stop):
    - no data for `silenceMs` → `"lost"` once, then a retry `createTap().start()` after `retryMs`; success → `"format"` then `"back"`;
    - a second drop within `notifyEveryMs` → no second `"lost"` event, but it still retries;
    - `stop()` cancels the pending retries.
- [ ] Run `node --test test/call-audio.test.js` and expect FAIL.
- [ ] Implement.
- [ ] Run again and expect PASS. Commit.

### Task 3: Setting, main wiring, IPC, preload

**Files:** Modify `src/config.js`, `src/settings-store.js` (publicState, runtime, save: accept a string; trim; `""` allowed; at most 200 characters), `renderer/src/types/bridge.d.ts`, `src/main.js`, `src/preload.js`; test `test/settings-runtime.test.js`.

**Interfaces:**
- Consumes: Task 2 exports.
- Produces IPC:
  - Recorder `start` payload gains `callAudio: { device: string, sampleRate: number } | null`.
  - Channels `call-audio:pcm` (ArrayBuffer of float32) and `call-audio:format` ({ sampleRate }) go to `recorderWindow`.
  - Handlers: `call-audio:devices` → `{uid,name}[]`; `call-audio:test-start` (name) → `{ sampleRate } | { error, message }`; `call-audio:test-stop`; a `call-audio:level` event (number, RMS from 0 to 1, about every 100 ms) to the sender of test-start.
  - Preload (`window.meetingRecorder`): `callAudioDevices()`, `callAudioTestStart(name)`, `callAudioTestStop()`, `onCallAudioLevel(handler) -> unsubscribe`, `onCallAudioPcm(handler: (pcm: ArrayBuffer) => void) -> unsubscribe`, `onCallAudioFormat(handler) -> unsubscribe`.

- [ ] Test: saving `{ callAudioDevice: "Chat" }` round-trips through `getSettings(store.runtime())` and `publicState()`; `{ callAudioDevice: "" }` resets; the default is `""`.
- [ ] Implement the setting and run the test.
- [ ] In `startRecording` (main.js ~1202), before `sendRecorderCommand("start")`:
  - stop any Settings test tap;
  - if `settings.callAudioDevice`, create a `CallAudioSupervisor` and `await start()`. Forward `"data"`/`"format"` to the renderer while `currentRecording === recording`; `"lost"` → notify "Lost <name>; the other side isn't being recorded. Ember will pick it up again when it's back."; `"back"` → notify "<name> is back.";
  - on a rejected start, set `callAudio = null` and note the fallback text "<name> isn't connected, so Ember is recording the whole Mac for this call.".
  - Pass `callAudio` in the payload. Set the status to `Recording with <model> · Call audio: <name|Whole Mac>`. If there was a fallback, send that notification instead of the usual start one.
  - Keep the supervisor on `recording.callAudio`. Stop it in `stopRecording` and in the start-failure `catch`.
- [ ] Add the IPC handlers and the preload API. Level: compute the RMS of each `"data"` chunk and throttle to 100 ms.
- [ ] Run `npm test` and expect it to pass. Commit.

### Task 4: Recorder engine — PCM source in place of the loopback

**Files:** Create `renderer/src/main-window/pcm-queue.ts` and `renderer/src/main-window/pcm-queue.test.ts`. Modify `renderer/src/main-window/recorder-engine.ts`.

**Interfaces:**
- Consumes the Task 3 preload API and the `callAudio` payload.
- Produces `class PcmQueue`:
  - constructor `({ inputRate: number, outputRate: number, maxSeconds = 2 })`;
  - `push(samples: Float32Array): void`;
  - `setInputRate(rate: number): void`;
  - `read(out: Float32Array): void`, which fills `out` at `outputRate` with linear interpolation and zeros on underrun;
  - `get bufferedSeconds(): number`.

- [ ] Tests (bun):
  - push 4800 samples at 48000 → 48000 and read 4800 → identical;
  - push a ramp at 24000, read at 48000 → length doubled and monotonic;
  - read with nothing queued → all zeros;
  - push 3 s at 48000 with `maxSeconds` 2 → `bufferedSeconds <= 2` and the oldest dropped (the first sample read equals the sample at index 48000);
  - `setInputRate(44100)` mid-stream → the next reads follow the new ratio.
- [ ] Run `cd renderer && bun test src/main-window/pcm-queue.test.ts` and expect FAIL. Implement. Expect PASS.
- [ ] In `startRecording`: when `payload.callAudio` is set, skip `getDisplayMedia`.
  - Create a `PcmQueue` with input rate `callAudio.sampleRate` and output rate `audioContext.sampleRate`, plus a `ScriptProcessorNode(4096, 1, 1)` whose `onaudioprocess` calls `queue.read(outputBuffer.getChannelData(0))`.
  - Feed it through a zero-gain path so it keeps running, the same way `createLivePcmCapture` uses a `silence` node.
  - Subscribe `onCallAudioPcm` → `queue.push(new Float32Array(buf))` and `onCallAudioFormat` → `setInputRate`.
  - Use the node as `systemSource`. `systemStream` becomes optional on `Session`. Store the unsubscribe functions and the node on the session, and tear them down in `stopRecording` and in the start-failure `catch`.
  - The return value's `systemAudioTracks` is `[callAudio.device]`.
- [ ] Run `cd renderer && bun run build`, expecting no type errors, then `npm test`, expecting it to pass. Commit.

### Task 5: Settings picker and level meter

**Files:** Modify `renderer/src/settings/App.tsx` (add `CallAudioField` after `MicrophoneField` where `GeneralSection` renders it).

- [ ] Add `CallAudioField({ settings, save })`:
  - A Select with the value `settings.callAudioDevice || "whole-mac"`. Options: "Whole Mac", then the names from `callAudioDevices()`, plus "<saved> (not connected)" when the saved name isn't listed (compare normalised).
  - Choosing a name saves `{ callAudioDevice: name }`; "whole-mac" saves `""`.
  - The description text is the spec's, verbatim.
- [ ] Add the level meter while a device is selected and the Settings window is open: call `callAudioTestStart(name)` on mount and on change, and `callAudioTestStop()` on unmount or change.
  - Show a bar driven by `onCallAudioLevel`, styled like `MicrophoneTest`.
  - After 5 s with every level below 0.001: "Nothing heard from <name> yet. Play something to it, or check Ember is allowed in System Settings → Privacy & Security → Screen & System Audio Recording."
  - On `{ error: "not-found" }`: "<name> isn't connected."
- [ ] Run `cd renderer && bun run build`, expecting no type errors, and `npm test`, expecting it to pass. Commit.

### Task 6: End-to-end check on the build Mac (controller, not a subagent)
- [ ] `npm run build:audiotap && npm start` (with the installed Ember quit). In Settings, choose Chat; the meter moves while Zoom (or anything sent to Chat) plays and stays flat for music on Music.
- [ ] Record 30 s with music on Music and a test sound on Chat. Check that the transcript and the saved audio contain only the Chat side and the mic.
- [ ] Set it back to Whole Mac and record 10 s: unchanged from before.
