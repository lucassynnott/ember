const fs = require("node:fs/promises");
const path = require("node:path");
const { hotkeyLabel, normalizeHotkey } = require("./hotkey");
const { normalizeDictionary } = require("./dictionary");
const { PRESETS: STYLE_PRESETS, normalizeStyleRules } = require("./dictation-style");
const { normalizeSnippets } = require("./snippets");
const { normalizeChannels } = require("./call-audio");

const COACH_FRAMEWORKS = ["auto", "discovery", "bant", "meddic", "spin", "custom", "none"];
const COACH_MODES = ["sales", "assistant", "success", "interviewer", "pitch", "general"];
const COACH_FOCUSES = ["auto", "off", "talk-less", "ask-more", "fewer-fillers", "slow-down"];
const DEFAULT_OPENROUTER_MODEL = "openai/gpt-5.6-luna";
const NOTES_DESTINATIONS = ["folder", "notion", "both"];
// Right ⌘ on its own is rarely used, so it's a safe default for asking out loud.
const DEFAULT_ASK_HOTKEY = Object.freeze({ keyCode: null, modifiers: ["rightCommand"] });
// Both right-hand keys together: doesn't clash with dictation (Right ⌥) or Ask (Right ⌘).
const DEFAULT_COMMAND_HOTKEY = Object.freeze({ keyCode: null, modifiers: ["rightOption", "rightCommand"] });
// Right ⌘ + Right ⇧: live help suggestions during a call.
const DEFAULT_LIVE_HELP_HOTKEY = Object.freeze({ keyCode: null, modifiers: ["rightCommand", "rightShift"] });
// ⌘⇧2, like Snatch; ⌃⌘V, since ⌘⇧V is Paste and Match Style in most apps.
const DEFAULT_GRAB_HOTKEY = Object.freeze({ keyCode: 19, modifiers: ["leftCommand", "leftShift"], keyName: "2" });
const DEFAULT_CLIPBOARD_HOTKEY = Object.freeze({ keyCode: 9, modifiers: ["leftCommand", "leftControl"], keyName: "v" });
const CLIPBOARD_KEEP_DAYS = [1, 7, 30, 90, 0];
// ⌃⌘S saves the page in your browser, or a copied link, to Saved.
const DEFAULT_SAVE_HOTKEY = Object.freeze({ keyCode: 1, modifiers: ["leftCommand", "leftControl"], keyName: "s" });
// ⌃⌘R starts and stops a screen recording.
const DEFAULT_RECORD_HOTKEY = Object.freeze({ keyCode: 15, modifiers: ["leftCommand", "leftControl"], keyName: "r" });
const RECORD_MODES = ["screen", "window", "area", "camera"];

class SettingsStore {
  constructor({ filePath, safeStorage, defaults = {} }) {
    this.filePath = filePath;
    this.safeStorage = safeStorage;
    this.defaults = defaults;
    this.data = {};
  }

  async load() {
    try {
      this.data = JSON.parse(await fs.readFile(this.filePath, "utf8"));
      // People who set the app up before the welcome window existed don't need to see it.
      if (this.data.onboardingCompleted === undefined && Object.keys(this.data).length) this.data.onboardingCompleted = true;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      this.data = {};
    }
    return this;
  }

  decryptKey() {
    if (this.data.openRouterKey && this.safeStorage.isEncryptionAvailable()) {
      try {
        return this.safeStorage.decryptString(Buffer.from(this.data.openRouterKey, "base64"));
      } catch {
        return "";
      }
    }
    return this.defaults.openRouterKey || "";
  }

  onboardingCompleted() {
    return this.data.onboardingCompleted === true;
  }

  // Where each call's notes go. Older settings only had a Notion switch: on meant folder and Notion.
  destination() {
    const legacyNotion = this.data.notionSyncEnabled ?? this.defaults.notionSyncEnabled ?? false;
    const notesDestination = NOTES_DESTINATIONS.includes(this.data.notesDestination)
      ? this.data.notesDestination
      : legacyNotion
        ? "both"
        : "folder";
    return { notesDestination, notionSyncEnabled: notesDestination !== "folder" };
  }

  runtime() {
    return {
      notesDir: this.data.notesDir || this.defaults.notesDir,
      speakerName: this.data.speakerName || this.defaults.speakerName || "Me",
      autoRecordZoomMeetings:
        this.data.autoRecordZoomMeetings ??
        this.defaults.autoRecordZoomMeetings ??
        false,
      transcriptionModelId:
        this.data.transcriptionModelId || this.defaults.transcriptionModelId || "",
      ...this.destination(),
      notionDatabaseName: this.data.notionDatabaseName || "",
      notionAuth: this.data.notionAuth === "composio" ? "composio" : "cli",
      notionComposioAccount: this.data.notionComposioAccount || "",
      dictationEnabled: this.data.dictationEnabled ?? false,
      dictationHotkey: normalizeHotkey(this.data.dictationHotkey),
      dictationMode: this.data.dictationMode === "toggle" ? "toggle" : "hold",
      voiceAskEnabled: this.data.voiceAskEnabled ?? true,
      askHotkey: normalizeHotkey(this.data.askHotkey || DEFAULT_ASK_HOTKEY),
      commandModeEnabled: this.data.commandModeEnabled ?? true,
      commandHotkey: normalizeHotkey(this.data.commandHotkey || DEFAULT_COMMAND_HOTKEY),
      liveHelpEnabled: this.data.liveHelpEnabled ?? true,
      liveHelpHotkey: normalizeHotkey(this.data.liveHelpHotkey || DEFAULT_LIVE_HELP_HOTKEY),
      grabTextEnabled: this.data.grabTextEnabled ?? true,
      grabHotkey: normalizeHotkey(this.data.grabHotkey || DEFAULT_GRAB_HOTKEY),
      grabKeepLineBreaks: this.data.grabKeepLineBreaks ?? false,
      clipboardHistoryEnabled: this.data.clipboardHistoryEnabled ?? true,
      clipboardHotkey: normalizeHotkey(this.data.clipboardHotkey || DEFAULT_CLIPBOARD_HOTKEY),
      clipboardKeepDays: CLIPBOARD_KEEP_DAYS.includes(this.data.clipboardKeepDays) ? this.data.clipboardKeepDays : 30,
      clipboardIgnoreApps: Array.isArray(this.data.clipboardIgnoreApps) ? this.data.clipboardIgnoreApps : [],
      savedEnabled: this.data.savedEnabled ?? true,
      saveHotkey: normalizeHotkey(this.data.saveHotkey || DEFAULT_SAVE_HOTKEY),
      savedAi: this.data.savedAi ?? true,
      recordEnabled: this.data.recordEnabled ?? true,
      recordHotkey: normalizeHotkey(this.data.recordHotkey || DEFAULT_RECORD_HOTKEY),
      recordCamera: this.data.recordCamera ?? true,
      recordCameraId: typeof this.data.recordCameraId === "string" ? this.data.recordCameraId : "",
      recordMode: RECORD_MODES.includes(this.data.recordMode) ? this.data.recordMode : "screen",
      recordCountdown: this.data.recordCountdown ?? true,
      recordHideCursor: this.data.recordHideCursor ?? true,
      recordAutoFinish: this.data.recordAutoFinish ?? true,
      driveBackupRecordings: this.data.driveBackupRecordings ?? false,
      driveBackupNotes: this.data.driveBackupNotes ?? false,
      recordSystemAudio: this.data.recordSystemAudio ?? false,
      recordCountdownSeconds: [0, 3, 5, 10].includes(this.data.recordCountdownSeconds) ? this.data.recordCountdownSeconds : this.data.recordCountdown === false ? 0 : 3,
      dictationKeepOnClipboard: this.data.dictationKeepOnClipboard ?? false,
      dictionary: normalizeDictionary(this.data.dictionary),
      dictationStyleRules: normalizeStyleRules(this.data.dictationStyleRules),
      dictationSnippets: normalizeSnippets(this.data.dictationSnippets),
      dictationWhisper: this.data.dictationWhisper ?? false,
      dictationHistory: this.data.dictationHistory ?? true,
      dictationStylePresets: this.data.dictationStylePresets || {},
      calendarEnabled: this.data.calendarEnabled ?? false,
      prepEnabled: this.data.prepEnabled ?? true,
      weeklyDigest: this.data.weeklyDigest ?? true,
      knowledgeFolders: Array.isArray(this.data.knowledgeFolders) ? this.data.knowledgeFolders : [],
      knowledgeEnabled: this.data.knowledgeEnabled ?? true,
      captureSharedScreens: this.data.captureSharedScreens ?? true,
      whatsNewSeen: this.data.whatsNewSeen || "",
      liveNudges: this.data.liveNudges ?? true,
      coaching: this.data.coaching ?? true,
      aiProvider: this.data.aiProvider === "local" ? "local" : "openrouter",
      noteTemplate: this.data.noteTemplate || "auto",
      localAiModelId: this.data.localAiModelId || "gemma-4-e2b-text",
      liveNudgeFrequency: ["often", "normal", "rarely"].includes(this.data.liveNudgeFrequency) ? this.data.liveNudgeFrequency : "normal",
      coachMode: COACH_MODES.includes(this.data.coachMode) ? this.data.coachMode : "sales",
      coachCues: this.data.coachCues ?? true,
      coachChip: this.data.coachChip ?? true,
      callGoals: this.data.callGoals ?? true,
      coachFramework: COACH_FRAMEWORKS.includes(this.data.coachFramework) ? this.data.coachFramework : "auto",
      coachChecklist: this.data.coachChecklist || "",
      coachFocus: COACH_FOCUSES.includes(this.data.coachFocus) ? this.data.coachFocus : "auto",
      knowledgeCues: this.data.knowledgeCues ?? true,
      coachCompetitors: this.data.coachCompetitors || "",
      practiceVoice: this.data.practiceVoice ?? true,
      speakerSeparation: this.data.speakerSeparation ?? true,
      learnZoomVoices: this.data.learnZoomVoices ?? true,
      microphoneLabel: this.data.microphoneLabel || this.defaults.microphoneLabel || "",
      callAudioDevice: typeof this.data.callAudioDevice === "string" ? this.data.callAudioDevice : "",
      callAudioDeviceUid: typeof this.data.callAudioDeviceUid === "string" ? this.data.callAudioDeviceUid : "",
      callAudioDeviceKind: this.data.callAudioDeviceKind === "input" ? "input" : "output",
      callAudioChannels: normalizeChannels(this.data.callAudioChannels),
      dictationCleanup: ["off", "light", "ai"].includes(this.data.dictationCleanup) ? this.data.dictationCleanup : "light",
      notionDataSourceId: this.data.notionDataSourceId || this.defaults.notionDataSourceId || "",
      openRouterKey: this.decryptKey(),
      openRouterModel:
        this.data.openRouterModel || this.defaults.openRouterModel || DEFAULT_OPENROUTER_MODEL,
    };
  }

  publicState() {
    const runtime = this.runtime();
    return {
      notesDir: runtime.notesDir,
      speakerName: runtime.speakerName,
      autoRecordZoomMeetings: runtime.autoRecordZoomMeetings,
      transcriptionModelId: runtime.transcriptionModelId,
      notionSyncEnabled: runtime.notionSyncEnabled,
      notesDestination: runtime.notesDestination,
      notionDatabaseName: runtime.notionDatabaseName,
      notionAuth: runtime.notionAuth,
      onboardingCompleted: this.onboardingCompleted(),
      dictationEnabled: runtime.dictationEnabled,
      dictationHotkey: runtime.dictationHotkey,
      dictationHotkeyLabel: hotkeyLabel(runtime.dictationHotkey),
      dictationMode: runtime.dictationMode,
      voiceAskEnabled: runtime.voiceAskEnabled,
      askHotkey: runtime.askHotkey,
      askHotkeyLabel: hotkeyLabel(runtime.askHotkey),
      commandModeEnabled: runtime.commandModeEnabled,
      commandHotkey: runtime.commandHotkey,
      commandHotkeyLabel: hotkeyLabel(runtime.commandHotkey),
      liveHelpEnabled: runtime.liveHelpEnabled,
      liveHelpHotkey: runtime.liveHelpHotkey,
      liveHelpHotkeyLabel: hotkeyLabel(runtime.liveHelpHotkey),
      grabTextEnabled: runtime.grabTextEnabled,
      grabHotkey: runtime.grabHotkey,
      grabHotkeyLabel: hotkeyLabel(runtime.grabHotkey),
      grabKeepLineBreaks: runtime.grabKeepLineBreaks,
      clipboardHistoryEnabled: runtime.clipboardHistoryEnabled,
      clipboardHotkey: runtime.clipboardHotkey,
      clipboardHotkeyLabel: hotkeyLabel(runtime.clipboardHotkey),
      clipboardKeepDays: runtime.clipboardKeepDays,
      clipboardIgnoreApps: runtime.clipboardIgnoreApps,
      savedEnabled: runtime.savedEnabled,
      saveHotkey: runtime.saveHotkey,
      saveHotkeyLabel: hotkeyLabel(runtime.saveHotkey),
      savedAi: runtime.savedAi,
      recordEnabled: runtime.recordEnabled,
      recordHotkey: runtime.recordHotkey,
      recordHotkeyLabel: hotkeyLabel(runtime.recordHotkey),
      recordCamera: runtime.recordCamera,
      recordCameraId: runtime.recordCameraId,
      recordMode: runtime.recordMode,
      recordCountdown: runtime.recordCountdown,
      recordHideCursor: runtime.recordHideCursor,
      recordAutoFinish: runtime.recordAutoFinish,
      driveBackupRecordings: runtime.driveBackupRecordings,
      driveBackupNotes: runtime.driveBackupNotes,
      recordSystemAudio: runtime.recordSystemAudio,
      recordCountdownSeconds: runtime.recordCountdownSeconds,
      dictationKeepOnClipboard: runtime.dictationKeepOnClipboard,
      dictationCleanup: runtime.dictationCleanup,
      speakerSeparation: runtime.speakerSeparation,
      dictionary: runtime.dictionary,
      dictationStyleRules: runtime.dictationStyleRules,
      dictationSnippets: runtime.dictationSnippets,
      dictationWhisper: runtime.dictationWhisper,
      dictationHistory: runtime.dictationHistory,
      dictationStylePresets: runtime.dictationStylePresets,
      calendarEnabled: runtime.calendarEnabled,
      prepEnabled: runtime.prepEnabled,
      weeklyDigest: runtime.weeklyDigest,
      knowledgeFolders: runtime.knowledgeFolders,
      knowledgeEnabled: runtime.knowledgeEnabled,
      captureSharedScreens: runtime.captureSharedScreens,
      whatsNewSeen: runtime.whatsNewSeen,
      liveNudges: runtime.liveNudges,
      coaching: runtime.coaching,
      aiProvider: runtime.aiProvider,
      noteTemplate: runtime.noteTemplate,
      localAiModelId: runtime.localAiModelId,
      liveNudgeFrequency: runtime.liveNudgeFrequency,
      coachMode: runtime.coachMode,
      coachCues: runtime.coachCues,
      coachChip: runtime.coachChip,
      callGoals: runtime.callGoals,
      coachFramework: runtime.coachFramework,
      coachChecklist: runtime.coachChecklist,
      coachFocus: runtime.coachFocus,
      knowledgeCues: runtime.knowledgeCues,
      coachCompetitors: runtime.coachCompetitors,
      practiceVoice: runtime.practiceVoice,
      callAudioDevice: runtime.callAudioDevice,
      callAudioDeviceUid: runtime.callAudioDeviceUid,
      callAudioDeviceKind: runtime.callAudioDeviceKind,
      callAudioChannels: runtime.callAudioChannels,
      learnZoomVoices: runtime.learnZoomVoices,
      notionDataSourceId: runtime.notionDataSourceId,
      openRouterModel: runtime.openRouterModel,
      hasOpenRouterKey: Boolean(runtime.openRouterKey),
    };
  }

  async save(update) {
    if (update.notesDir) this.data.notesDir = path.resolve(update.notesDir);
    if (update.speakerName?.trim()) this.data.speakerName = update.speakerName.trim();
    if (typeof update.transcriptionModelId === "string") {
      this.data.transcriptionModelId = update.transcriptionModelId;
    }
    if (typeof update.autoRecordZoomMeetings === "boolean") {
      this.data.autoRecordZoomMeetings = update.autoRecordZoomMeetings;
    }
    if (update.openRouterModel) this.data.openRouterModel = update.openRouterModel;
    if (typeof update.notionSyncEnabled === "boolean") {
      this.data.notionSyncEnabled = update.notionSyncEnabled;
    }
    if (NOTES_DESTINATIONS.includes(update.notesDestination)) {
      this.data.notesDestination = update.notesDestination;
      this.data.notionSyncEnabled = update.notesDestination !== "folder";
    }
    if (typeof update.dictationEnabled === "boolean") this.data.dictationEnabled = update.dictationEnabled;
    if (update.dictationHotkey) this.data.dictationHotkey = normalizeHotkey(update.dictationHotkey);
    if (update.askHotkey) this.data.askHotkey = normalizeHotkey(update.askHotkey);
    if (typeof update.voiceAskEnabled === "boolean") this.data.voiceAskEnabled = update.voiceAskEnabled;
    if (update.commandHotkey) this.data.commandHotkey = normalizeHotkey(update.commandHotkey);
    if (typeof update.commandModeEnabled === "boolean") this.data.commandModeEnabled = update.commandModeEnabled;
    if (update.liveHelpHotkey) this.data.liveHelpHotkey = normalizeHotkey(update.liveHelpHotkey);
    if (typeof update.liveHelpEnabled === "boolean") this.data.liveHelpEnabled = update.liveHelpEnabled;
    if (typeof update.grabTextEnabled === "boolean") this.data.grabTextEnabled = update.grabTextEnabled;
    if (update.grabHotkey) this.data.grabHotkey = normalizeHotkey(update.grabHotkey);
    if (typeof update.grabKeepLineBreaks === "boolean") this.data.grabKeepLineBreaks = update.grabKeepLineBreaks;
    if (typeof update.clipboardHistoryEnabled === "boolean") this.data.clipboardHistoryEnabled = update.clipboardHistoryEnabled;
    if (update.clipboardHotkey) this.data.clipboardHotkey = normalizeHotkey(update.clipboardHotkey);
    if (CLIPBOARD_KEEP_DAYS.includes(update.clipboardKeepDays)) this.data.clipboardKeepDays = update.clipboardKeepDays;
    if (typeof update.savedEnabled === "boolean") this.data.savedEnabled = update.savedEnabled;
    if (update.saveHotkey) this.data.saveHotkey = normalizeHotkey(update.saveHotkey);
    if (typeof update.savedAi === "boolean") this.data.savedAi = update.savedAi;
    if (typeof update.recordEnabled === "boolean") this.data.recordEnabled = update.recordEnabled;
    if (update.recordHotkey) this.data.recordHotkey = normalizeHotkey(update.recordHotkey);
    if (typeof update.recordCamera === "boolean") this.data.recordCamera = update.recordCamera;
    if (typeof update.recordCameraId === "string") this.data.recordCameraId = update.recordCameraId.slice(0, 200);
    if (RECORD_MODES.includes(update.recordMode)) this.data.recordMode = update.recordMode;
    if (typeof update.recordCountdown === "boolean") this.data.recordCountdown = update.recordCountdown;
    if (typeof update.recordHideCursor === "boolean") this.data.recordHideCursor = update.recordHideCursor;
    if (typeof update.recordAutoFinish === "boolean") this.data.recordAutoFinish = update.recordAutoFinish;
    if (typeof update.driveBackupRecordings === "boolean") this.data.driveBackupRecordings = update.driveBackupRecordings;
    if (typeof update.driveBackupNotes === "boolean") this.data.driveBackupNotes = update.driveBackupNotes;
    if (typeof update.recordSystemAudio === "boolean") this.data.recordSystemAudio = update.recordSystemAudio;
    if ([0, 3, 5, 10].includes(update.recordCountdownSeconds)) {
      this.data.recordCountdownSeconds = update.recordCountdownSeconds;
      this.data.recordCountdown = update.recordCountdownSeconds > 0;
    }
    if (Array.isArray(update.clipboardIgnoreApps)) {
      this.data.clipboardIgnoreApps = [...new Set(update.clipboardIgnoreApps.map((name) => String(name).trim().slice(0, 80)).filter(Boolean))].slice(0, 50);
    }
    if (update.dictationMode === "hold" || update.dictationMode === "toggle") {
      this.data.dictationMode = update.dictationMode;
    }
    if (typeof update.dictationKeepOnClipboard === "boolean") {
      this.data.dictationKeepOnClipboard = update.dictationKeepOnClipboard;
    }
    if (typeof update.microphoneLabel === "string" && update.microphoneLabel.trim()) {
      this.data.microphoneLabel = update.microphoneLabel.trim().slice(0, 200);
    }
    if (typeof update.callAudioDevice === "string") {
      this.data.callAudioDevice = update.callAudioDevice.trim().slice(0, 200);
      if (!this.data.callAudioDevice) {
        if (update.callAudioDeviceUid === undefined) this.data.callAudioDeviceUid = "";
        if (update.callAudioDeviceKind === undefined) this.data.callAudioDeviceKind = "output";
        if (update.callAudioChannels === undefined) this.data.callAudioChannels = [];
      }
    }
    if (typeof update.callAudioDeviceUid === "string") {
      this.data.callAudioDeviceUid = update.callAudioDeviceUid.trim().slice(0, 300);
    }
    if (update.callAudioDeviceKind === "output" || update.callAudioDeviceKind === "input") {
      this.data.callAudioDeviceKind = update.callAudioDeviceKind;
    }
    if (Array.isArray(update.callAudioChannels)) {
      this.data.callAudioChannels = normalizeChannels(update.callAudioChannels);
    }
    if (typeof update.calendarEnabled === "boolean") this.data.calendarEnabled = update.calendarEnabled;
    if (typeof update.prepEnabled === "boolean") this.data.prepEnabled = update.prepEnabled;
    if (typeof update.weeklyDigest === "boolean") this.data.weeklyDigest = update.weeklyDigest;
    if (Array.isArray(update.knowledgeFolders)) {
      this.data.knowledgeFolders = [...new Set(update.knowledgeFolders.map((folder) => path.resolve(String(folder))))].slice(0, 20);
    }
    if (typeof update.knowledgeEnabled === "boolean") this.data.knowledgeEnabled = update.knowledgeEnabled;
    if (typeof update.captureSharedScreens === "boolean") this.data.captureSharedScreens = update.captureSharedScreens;
    if (typeof update.liveNudges === "boolean") this.data.liveNudges = update.liveNudges;
    if (typeof update.coaching === "boolean") this.data.coaching = update.coaching;
    if (["local", "openrouter"].includes(update.aiProvider)) this.data.aiProvider = update.aiProvider;
    if (typeof update.noteTemplate === "string" && /^[a-z-]{2,20}$/.test(update.noteTemplate)) this.data.noteTemplate = update.noteTemplate;
    if (typeof update.localAiModelId === "string" && /^[a-z0-9.-]{1,60}$/.test(update.localAiModelId)) this.data.localAiModelId = update.localAiModelId;
    if (["often", "normal", "rarely"].includes(update.liveNudgeFrequency)) this.data.liveNudgeFrequency = update.liveNudgeFrequency;
    for (const key of ["coachCues", "coachChip", "callGoals", "knowledgeCues", "practiceVoice"]) if (typeof update[key] === "boolean") this.data[key] = update[key];
    if (COACH_MODES.includes(update.coachMode)) this.data.coachMode = update.coachMode;
    if (COACH_FRAMEWORKS.includes(update.coachFramework)) this.data.coachFramework = update.coachFramework;
    if (COACH_FOCUSES.includes(update.coachFocus)) this.data.coachFocus = update.coachFocus;
    if (typeof update.coachChecklist === "string") this.data.coachChecklist = update.coachChecklist.slice(0, 1000);
    if (typeof update.coachCompetitors === "string") this.data.coachCompetitors = update.coachCompetitors.slice(0, 500);
    if (typeof update.whatsNewSeen === "string") this.data.whatsNewSeen = update.whatsNewSeen.slice(0, 20);
    if (Array.isArray(update.dictationSnippets)) this.data.dictationSnippets = normalizeSnippets(update.dictationSnippets);
    if (typeof update.dictationWhisper === "boolean") this.data.dictationWhisper = update.dictationWhisper;
    if (typeof update.dictationHistory === "boolean") this.data.dictationHistory = update.dictationHistory;
    if (Array.isArray(update.dictationStyleRules)) this.data.dictationStyleRules = normalizeStyleRules(update.dictationStyleRules);
    if (update.dictationStylePresets && typeof update.dictationStylePresets === "object") {
      const presets = {};
      for (const preset of STYLE_PRESETS) {
        const value = update.dictationStylePresets[preset.id];
        if (["casual", "formal", "plain", "off"].includes(value)) presets[preset.id] = value;
      }
      this.data.dictationStylePresets = { ...(this.data.dictationStylePresets || {}), ...presets };
    }
    if (Array.isArray(update.dictionary)) this.data.dictionary = normalizeDictionary(update.dictionary);
    if (typeof update.speakerSeparation === "boolean") this.data.speakerSeparation = update.speakerSeparation;
    if (typeof update.learnZoomVoices === "boolean") this.data.learnZoomVoices = update.learnZoomVoices;
    if (["off", "light", "ai"].includes(update.dictationCleanup)) this.data.dictationCleanup = update.dictationCleanup;
    if (typeof update.notionSyncEnabled === "boolean" && !update.notesDestination) {
      this.data.notesDestination = update.notionSyncEnabled ? "both" : "folder";
      this.data.notionSyncEnabled = update.notionSyncEnabled;
    }
    if (typeof update.onboardingCompleted === "boolean") this.data.onboardingCompleted = update.onboardingCompleted;
    if (update.notionAuth === "cli" || update.notionAuth === "composio") this.data.notionAuth = update.notionAuth;
    if (typeof update.notionComposioAccount === "string") this.data.notionComposioAccount = update.notionComposioAccount;
    if (typeof update.notionDatabaseName === "string") this.data.notionDatabaseName = update.notionDatabaseName.trim();
    if (typeof update.notionDataSourceId === "string") {
      this.data.notionDataSourceId = update.notionDataSourceId.trim();
    }

    if (update.clearOpenRouterKey) {
      delete this.data.openRouterKey;
      this.defaults.openRouterKey = "";
    } else if (update.openRouterKey) {
      if (!this.safeStorage.isEncryptionAvailable()) {
        throw new Error("macOS secure storage is unavailable; the API key was not saved.");
      }
      this.data.openRouterKey = this.safeStorage
        .encryptString(update.openRouterKey.trim())
        .toString("base64");
      this.defaults.openRouterKey = "";
    }

    await fs.mkdir(path.dirname(this.filePath), { recursive: true, mode: 0o700 });
    const temporaryPath = `${this.filePath}.tmp`;
    await fs.writeFile(temporaryPath, `${JSON.stringify(this.data, null, 2)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
    await fs.rename(temporaryPath, this.filePath);
    return this.publicState();
  }
}

module.exports = { DEFAULT_OPENROUTER_MODEL, NOTES_DESTINATIONS, SettingsStore };
