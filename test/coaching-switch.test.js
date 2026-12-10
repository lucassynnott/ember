const test = require("node:test");
const assert = require("node:assert/strict");
const { callCoachingOn, startingCoaching } = require("../src/coaching-switch");

test("a call's own switch wins over the Settings default", () => {
  assert.equal(callCoachingOn({ coaching: false }, { coachingOn: true }), true);
  assert.equal(callCoachingOn({ coaching: true }, { coachingOn: false }), false);
});

test("without a per-call choice, the Settings default applies", () => {
  assert.equal(callCoachingOn({ coaching: false }, {}), false);
  assert.equal(callCoachingOn({}, null), true);
});

test("a new call starts from the Settings default", () => {
  assert.equal(startingCoaching({}), true);
  assert.equal(startingCoaching({ coaching: false }), false);
});
