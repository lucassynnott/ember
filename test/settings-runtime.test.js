const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { SettingsStore } = require("../src/settings-store");
const { getSettings } = require("../src/config");

// The app runs on getSettings(store.runtime()); a field missing from config.js is silently dropped.
test("every setting the store keeps reaches the running app", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "settings-"));
  const safeStorage = { isEncryptionAvailable: () => false };
  const store = await new SettingsStore({ filePath: path.join(dir, "settings.json"), safeStorage, defaults: {} }).load();
  await store.save({ liveNudges: false, liveNudgeFrequency: "rarely", aiProvider: "local", localAiModelId: "gemma-4-e4b", dictationWhisper: true });
  const runtime = store.runtime();
  const settings = getSettings(runtime);
  const ignored = new Set(["whatsNewSeen", "onboardingCompleted"]);
  const missing = Object.keys(runtime).filter((key) => !ignored.has(key) && !(key in settings));
  assert.deepEqual(missing, []);
  assert.equal(settings.liveNudges, false);
  assert.equal(settings.liveNudgeFrequency, "rarely");
  assert.equal(settings.aiProvider, "local");
  assert.equal(settings.localAiModelId, "gemma-4-e4b");
  await fs.rm(dir, { recursive: true, force: true });
});

test("coaching is on by default and the switch in Settings reaches the running app", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "settings-"));
  const safeStorage = { isEncryptionAvailable: () => false };
  const store = await new SettingsStore({ filePath: path.join(dir, "settings.json"), safeStorage, defaults: {} }).load();
  assert.equal(getSettings(store.runtime()).coaching, true);
  assert.equal(store.publicState().coaching, true);
  await store.save({ coaching: false });
  assert.equal(getSettings(store.runtime()).coaching, false);
  assert.equal(store.publicState().coaching, false);
  await fs.rm(dir, { recursive: true, force: true });
});

test("the call audio device defaults to Whole Mac, round-trips, and resets with an empty string", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "settings-"));
  const safeStorage = { isEncryptionAvailable: () => false };
  const store = await new SettingsStore({ filePath: path.join(dir, "settings.json"), safeStorage, defaults: {} }).load();
  assert.equal(getSettings(store.runtime()).callAudioDevice, "");
  assert.equal(store.publicState().callAudioDevice, "");
  await store.save({ callAudioDevice: "  Chat  " });
  assert.equal(getSettings(store.runtime()).callAudioDevice, "Chat");
  assert.equal(store.publicState().callAudioDevice, "Chat");
  await store.save({ callAudioDevice: "x".repeat(300) });
  assert.equal(store.publicState().callAudioDevice.length, 200);
  await store.save({ callAudioDevice: "" });
  assert.equal(getSettings(store.runtime()).callAudioDevice, "");
  assert.equal(store.publicState().callAudioDevice, "");

  // Input/output kind, UID, and channel pairs round-trip and reset when returning to Whole Mac.
  await store.save({
    callAudioDevice: "GoXLR",
    callAudioDeviceUid: "com.rogueamoeba.Loopback::051D",
    callAudioDeviceKind: "input",
    callAudioChannels: [5, 6, 5, 0, 99],
  });
  assert.equal(getSettings(store.runtime()).callAudioDevice, "GoXLR");
  assert.equal(getSettings(store.runtime()).callAudioDeviceUid, "com.rogueamoeba.Loopback::051D");
  assert.equal(getSettings(store.runtime()).callAudioDeviceKind, "input");
  assert.deepEqual(getSettings(store.runtime()).callAudioChannels, [5, 6]);
  assert.equal(store.publicState().callAudioDeviceKind, "input");
  assert.deepEqual(store.publicState().callAudioChannels, [5, 6]);

  await store.save({ callAudioDevice: "" });
  assert.equal(getSettings(store.runtime()).callAudioDeviceUid, "");
  assert.equal(getSettings(store.runtime()).callAudioDeviceKind, "output");
  assert.deepEqual(getSettings(store.runtime()).callAudioChannels, []);
  await fs.rm(dir, { recursive: true, force: true });
});
