# Coaching switch: default in Settings, flip per call

## Why
Lucas wants to be able to turn off Ember's coaching and suggestions, both as a lasting preference and on the spot during a call. Live notes and everything after the call stay as they are.

## Scope
- **Covered:** the call coach (delivery cues, suggested goal, checklist coverage, knowledge-base cues, the floating coach chip and the in-app coach panel) and tip cards.
- **Not covered:** live notes, live help (only answers when asked), prep cards (before the call), the after-call notes, scorecard, action items, Drive and Notion.
- **Anti-goal:** while coaching is off, nothing coaching-related may keep running in the background: no coach ticks, no tip timers, no AI calls for either. Hiding the UI alone is not enough.

## Approaches
- A. A switch on the call only, reset every call.
- B. One main switch in Settings, global only.
- **C. Both (picked):** the Settings switch sets the default for each new call, and a switch on the call flips it for that call only. It covers both "as an option" and "while on a call".

## Design
- **Setting:** a new `coaching` setting (default `true`), shown as one "Coaching & suggestions" switch at the top of the Coaching section. When it's off, the existing detailed coach and tip settings are greyed out but keep their values.
- **Per call:** `recording.coaching` starts from the setting. Every coach and tip entry point (`startCallCoach`, `coachSegment`, the coach tick, `maybeNudge`, `publishCoach`) checks it on top of the existing detailed settings.
- **Turning it off mid-call:** stop the coach and its tick, cancel any pending tip, close the coach chip and any open tip card, and clear the coach panel. **Turning it on mid-call:** start the coach from the current transcript.
- **Controls:** a "Coaching on/off" switch in the live screen's title bar, next to Stop. The coach chip's menu gets "Turn off coaching for this call", next to the existing hide option. Both send one IPC (`coaching:set`, a boolean), and the main process broadcasts the state so every window stays in sync.
- **Unchanged:** the "Tips are off" button on a tip card still changes the global `liveNudges` setting.

## Left to the builder
- Exact wording and icon of the title-bar switch, following the existing title-bar styles.
- Tests: the per-call switch blocks every coach and tip entry point; turning it off stops the tick and clears pending tips; the setting's default carries into a new recording.
