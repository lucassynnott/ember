const fs = require("node:fs");
const { normalizeHotkey } = require("./hotkey");
const os = require("node:os");
const path = require("node:path");
const dotenv = require("dotenv");
const { CAPTURE_PREFERENCES } = require("./capture-config");

function expandHome(value) {
  if (!value) return value;
  return value === "~" ? os.homedir() : value.replace(/^~(?=\/)/, os.homedir());
}

function loadEnvironment(appPath) {
  const candidates = [
    path.join(process.cwd(), ".env"),
    path.join(appPath, ".env"),
    path.join(path.dirname(process.execPath), ".env"),
    path.join(os.homedir(), "MeetingNotes", ".env"),
  ];

  for (const candidate of [...new Set(candidates)]) {
    if (fs.existsSync(candidate)) dotenv.config({ path: candidate, override: false, quiet: true });
  }
}

function modelCandidates() {
  return [
    process.env.WHISPER_MODEL,
    path.join(os.homedir(), "Library", "Application Support", "MeetingNotes", "models", "ggml-medium.bin"),
    path.join(os.homedir(), "whisper.cpp", "models", "ggml-medium.bin"),
    "/opt/homebrew/share/whisper-cpp/models/ggml-medium.bin",
    "/usr/local/share/whisper-cpp/models/ggml-medium.bin",
  ].filter(Boolean);
}

function findWhisperModel() {
  return modelCandidates().find((candidate) => fs.existsSync(expandHome(candidate))) || null;
}

function getSettings(overrides = {}) {
  return {
    notesDir: expandHome(overrides.notesDir || process.env.MEETING_NOTES_DIR || "~/MeetingNotes"),
    speakerName: overrides.speakerName || process.env.SPEAKER_NAME || "Me",
    autoRecordZoomMeetings: overrides.autoRecordZoomMeetings ?? false,
    microphoneLabel: overrides.microphoneLabel || process.env.MICROPHONE_LABEL || CAPTURE_PREFERENCES.microphoneLabel,
    callAudioDevice: typeof overrides.callAudioDevice === "string" ? overrides.callAudioDevice : "",
    callAudioDeviceUid: typeof overrides.callAudioDeviceUid === "string" ? overrides.callAudioDeviceUid : "",
    callAudioDeviceKind: overrides.callAudioDeviceKind === "input" ? "input" : "output",
    callAudioChannels: Array.isArray(overrides.callAudioChannels) ? overrides.callAudioChannels : [],
    mappedSystemOutputLabel:
      process.env.SYSTEM_AUDIO_LABEL || CAPTURE_PREFERENCES.mappedSystemOutputLabel,
    whisperBinary: expandHome(process.env.WHISPER_CPP_BIN || "whisper-cli"),
    whisperModel: findWhisperModel(),
    transcriptionModelId: overrides.transcriptionModelId || "",
    notionSyncEnabled: overrides.notionSyncEnabled ?? false,
    notesDestination: overrides.notesDestination || (overrides.notionSyncEnabled ? "both" : "folder"),
    dictationEnabled: overrides.dictationEnabled ?? false,
    dictationHotkey: normalizeHotkey(overrides.dictationHotkey),
    dictationMode: overrides.dictationMode === "toggle" ? "toggle" : "hold",
    voiceAskEnabled: overrides.voiceAskEnabled ?? true,
    commandModeEnabled: overrides.commandModeEnabled ?? true,
    liveHelpEnabled: overrides.liveHelpEnabled ?? true,
    liveHelpHotkey: overrides.liveHelpHotkey
      ? normalizeHotkey(overrides.liveHelpHotkey)
      : { keyCode: null, modifiers: ["rightCommand", "rightShift"] },
    commandHotkey: overrides.commandHotkey
      ? normalizeHotkey(overrides.commandHotkey)
      : { keyCode: null, modifiers: ["rightOption", "rightCommand"] },
    askHotkey: overrides.askHotkey ? normalizeHotkey(overrides.askHotkey) : { keyCode: null, modifiers: ["rightCommand"] },
    dictationKeepOnClipboard: overrides.dictationKeepOnClipboard ?? false,
    grabTextEnabled: overrides.grabTextEnabled ?? true,
    grabHotkey: overrides.grabHotkey ? normalizeHotkey(overrides.grabHotkey) : { keyCode: 19, modifiers: ["leftCommand", "leftShift"], keyName: "2" },
    grabKeepLineBreaks: overrides.grabKeepLineBreaks ?? false,
    clipboardHistoryEnabled: overrides.clipboardHistoryEnabled ?? true,
    clipboardHotkey: overrides.clipboardHotkey ? normalizeHotkey(overrides.clipboardHotkey) : { keyCode: 9, modifiers: ["leftCommand", "leftControl"], keyName: "v" },
    clipboardKeepDays: overrides.clipboardKeepDays ?? 30,
    clipboardIgnoreApps: overrides.clipboardIgnoreApps || [],
    savedEnabled: overrides.savedEnabled ?? true,
    saveHotkey: overrides.saveHotkey ? normalizeHotkey(overrides.saveHotkey) : { keyCode: 1, modifiers: ["leftCommand", "leftControl"], keyName: "s" },
    savedAi: overrides.savedAi ?? true,
    recordEnabled: overrides.recordEnabled ?? true,
    recordHotkey: overrides.recordHotkey ? normalizeHotkey(overrides.recordHotkey) : { keyCode: 15, modifiers: ["leftCommand", "leftControl"], keyName: "r" },
    recordCamera: overrides.recordCamera ?? true,
    recordCameraId: overrides.recordCameraId || "",
    recordMode: overrides.recordMode || "screen",
    recordCountdown: overrides.recordCountdown ?? true,
    recordHideCursor: overrides.recordHideCursor ?? true,
    recordAutoFinish: overrides.recordAutoFinish ?? true,
    driveBackupRecordings: overrides.driveBackupRecordings ?? false,
    driveBackupNotes: overrides.driveBackupNotes ?? false,
    recordSystemAudio: overrides.recordSystemAudio ?? false,
    recordCountdownSeconds: overrides.recordCountdownSeconds ?? 3,
    dictationCleanup: overrides.dictationCleanup || "light",
    speakerSeparation: overrides.speakerSeparation ?? true,
    dictionary: overrides.dictionary || [],
    dictationStyleRules: overrides.dictationStyleRules || [],
    dictationSnippets: overrides.dictationSnippets || [],
    dictationWhisper: overrides.dictationWhisper ?? false,
    dictationHistory: overrides.dictationHistory ?? true,
    dictationStylePresets: overrides.dictationStylePresets || {},
    calendarEnabled: overrides.calendarEnabled ?? false,
    prepEnabled: overrides.prepEnabled ?? true,
    weeklyDigest: overrides.weeklyDigest ?? true,
    knowledgeFolders: overrides.knowledgeFolders || [],
    knowledgeEnabled: overrides.knowledgeEnabled ?? true,
    captureSharedScreens: overrides.captureSharedScreens ?? true,
    liveNudges: overrides.liveNudges ?? true,
    coaching: overrides.coaching ?? true,
    liveNudgeFrequency: overrides.liveNudgeFrequency || "normal",
    coachMode: overrides.coachMode || "sales",
    coachCues: overrides.coachCues ?? true,
    coachChip: overrides.coachChip ?? true,
    callGoals: overrides.callGoals ?? true,
    coachFramework: overrides.coachFramework || "auto",
    coachChecklist: overrides.coachChecklist || "",
    coachFocus: overrides.coachFocus || "auto",
    knowledgeCues: overrides.knowledgeCues ?? true,
    coachCompetitors: overrides.coachCompetitors || "",
    practiceVoice: overrides.practiceVoice ?? true,
    aiProvider: overrides.aiProvider === "local" ? "local" : "openrouter",
    noteTemplate: overrides.noteTemplate || "auto",
    localAiModelId: overrides.localAiModelId || "gemma-4-e2b-text",
    learnZoomVoices: overrides.learnZoomVoices ?? true,
    notionDataSourceId: overrides.notionDataSourceId || process.env.NOTION_DATA_SOURCE_ID || "",
    notionDatabaseName: overrides.notionDatabaseName || "",
    notionAuth: overrides.notionAuth === "composio" ? "composio" : "cli",
    notionComposioAccount: overrides.notionComposioAccount || "",
    transcriptionProvider: (process.env.TRANSCRIPTION_PROVIDER || "auto").toLowerCase(),
    openAiKey: process.env.OPENAI_API_KEY || "",
    groqKey: process.env.GROQ_API_KEY || "",
    openRouterKey: overrides.openRouterKey || process.env.OPENROUTER_API_KEY || "",
    openRouterModel:
      overrides.openRouterModel || process.env.OPENROUTER_MODEL || "openai/gpt-5.6-luna",
    ffmpegBinary: expandHome(process.env.FFMPEG_BIN || "ffmpeg"),
  };
}

module.exports = {
  expandHome,
  getSettings,
  loadEnvironment,
  modelCandidates,
};
