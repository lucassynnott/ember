// Coaching and suggestions (the call coach and tip cards) can be turned off: as the default for every call in
// Settings, and for one call from the switch next to Stop. The call's own choice wins over the default.

/** Whether a new call starts with coaching on. */
function startingCoaching(settings) {
  return settings?.coaching !== false;
}

/** Whether coaching runs for this call right now. */
function callCoachingOn(settings, recording) {
  if (typeof recording?.coachingOn === "boolean") return recording.coachingOn;
  return startingCoaching(settings);
}

module.exports = { callCoachingOn, startingCoaching };
