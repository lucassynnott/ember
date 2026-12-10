# Coaching switch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Coaching & suggestions" default in Settings, plus a switch on the call that turns the coach and tip cards off (or on) for that call only.

**Architecture:** A new `coaching` setting sets `recording.coachingOn` when a recording starts. One helper, `callCoachingOn(settings, recording)`, gates every coach and tip entry point in `src/main.js`. `setCallCoaching(on)` in main stops or restarts the coach mid-call and broadcasts `coaching:state` to the main window and the coach chip.

**Tech Stack:** Electron 37 (main: CommonJS, `node --test`), React + TypeScript renderer (bun).

**Spec:** `docs/superpowers/specs/2026-12-10-coaching-switch-design.md`

## Global Constraints
- The setting key is `coaching`, default `true`. The per-call field is `recording.coachingOn`. `recording.coaching` already holds the coach summary, so it must not be reused.
- When coaching is off: no coach object running, no coach tick, no tip AI call and no tip shown. The coach chip and any open tip card are closed, and the live coach panel is cleared.
- Live notes, live help, prep cards and everything after the call are unchanged.
- Settings can't be saved while recording (`settings:save` throws), so the switch on the call is the only way to change this mid-call.

## Review Focus
- A tip already asked of the AI when coaching goes off: it must not show when the answer comes back. Gate this after the await in `maybeNudge`.
- A knowledge-base card fired from `coachSegment`: no coach means no card. Covered because `stopCallCoach` drops `recording.coach`.
- Turning coaching back on with the detailed coach settings all off: `startCallCoach` returns without a coach, and the switch still shows "on" (tips may still run).
- A call that starts with the default off: `startCallCoach` and `maybeNudge` do nothing until the switch is turned on.
- The chip's "Hide this call" still only hides the chip; it doesn't turn coaching off.

---

### Task 1: The `coaching` setting and the per-call helper

**Files:**
- Modify: `src/config.js` (next to `liveNudges`), `src/settings-store.js` (publicState ~134, runtime ~227, save ~318), `renderer/src/types/bridge.d.ts` (Settings, ~201)
- Create: `src/coaching-switch.js`
- Test: `test/settings-runtime.test.js`, `test/coaching-switch.test.js`

**Interfaces:**
- Produces: `settings.coaching: boolean`; `callCoachingOn(settings, recording) -> boolean` in `src/coaching-switch.js`, which returns `recording.coachingOn` when it's a boolean and otherwise `settings.coaching !== false`; `startingCoaching(settings) -> boolean`, which returns `settings.coaching !== false`.

- [ ] Test: in `settings-runtime.test.js`, save `{ coaching: false }` and assert that `getSettings(store.runtime()).coaching === false`; a fresh store gives `true`.
- [ ] Test `coaching-switch.test.js`: `callCoachingOn({coaching:false}, {coachingOn:true}) === true`; `callCoachingOn({coaching:false}, {}) === false`; `callCoachingOn({}, null) === true`; `startingCoaching({}) === true`, `startingCoaching({coaching:false}) === false`.
- [ ] Run `node --test test/settings-runtime.test.js test/coaching-switch.test.js` and expect FAIL.
- [ ] Implement the setting in all three places and the helper module.
- [ ] Run again and expect PASS. Commit.

### Task 2: Main process: gating, mid-call switch, IPC

**Files:** Modify `src/main.js` (recording setup ~1161, `maybeNudge` ~2301, `publishCoach` ~2398, `startCallCoach` ~2411, `stopCallCoach` ~2448, `coachChipAction` ~2457, coach IPC ~2475), `src/preload.js`, `src/coach-chip-preload.js`.

**Interfaces:**
- Consumes: `callCoachingOn` and `startingCoaching` from Task 1.
- Produces: IPC `coaching:get` → `{ active: boolean, on: boolean }` (active = recording now), `coaching:set` (boolean) → the same shape, broadcast `coaching:state` with the same shape to `recorderWindow`; chip action `"coaching-off"`; `coach:state` may now be sent as `null`. Preload adds `coachingGet()`, `coachingSet(on)` and `onCoachingState(handler)` to `window.meetingRecorder`.

- [ ] In the recording object: `coachingOn: startingCoaching(settings)`.
- [ ] `startCallCoach`: return early when `!callCoachingOn(settings, recording)`.
- [ ] `maybeNudge`: return early when it's off, both before the AI call and again after the `await` (with the existing post-await checks).
- [ ] `setCallCoaching(on)`: no-op without `currentRecording`. Set `recording.coachingOn`. When off: `stopCallCoach(recording)`, `recording.coach = null`, `clearTimeout(nudgeHideTimer)`, hide the ask card if it's showing a nudge, send `coach:state` null. When on: `startCallCoach(recording)`, which publishes. Then broadcast `coaching:state`.
- [ ] IPC handlers and the chip action `"coaching-off"` → `setCallCoaching(false)`.
- [ ] Verify: `npm test` passes, then run the app and check the switch by hand (Task 3).
- [ ] Commit.

### Task 3: Renderer controls

**Files:** Modify `renderer/src/main-window/App.tsx` (title bar ~140-164), `renderer/src/main-window/call-coach.tsx` (`useCoachState` accepts null), `renderer/src/coach-chip/App.tsx` (footer ~118-126), `renderer/src/settings/App.tsx` (`CoachingSection` ~2500; tips switch ~2415), `renderer/src/types/bridge.d.ts`.

- [ ] Title bar, only while recording: a small switch labelled "Coaching" before Stop, with a tooltip "Coach and tips for this call". It reads `coachingGet()`, follows `onCoachingState`, and changes via `coachingSet`.
- [ ] Chip footer: a "Coaching off" button next to "Hide this call" → `action("coaching-off")`.
- [ ] Settings: a "Coaching & suggestions" switch at the top of the Coaching section, with the description "On by default for every call. Turn it off or on for one call from the switch next to Stop." When it's off, the rest of the section and the "Tips during calls" switch are disabled, with values kept.
- [ ] Verify: `npm test` (includes the renderer bun tests and the type check if present), `npm start`, start a recording and flip the switch. Check that the chip and panel disappear and that the log shows no coach or tip activity. Commit.
