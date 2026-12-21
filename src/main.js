const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { fileURLToPath } = require("node:url");
const { execFile, spawn } = require("node:child_process");
const { Readable } = require("node:stream");
const {
  app,
  BrowserWindow,
  clipboard,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  Notification,
  protocol,
  safeStorage,
  screen,
  session,
  shell,
  systemPreferences,
  Tray,
} = require("electron");
const { allocateMeetingPaths, writeMeetingNote } = require("./note");
const { getSettings, loadEnvironment, modelCandidates } = require("./config");
const { LiveParakeetTranscriber } = require("./live-transcription");
const { LivePhononTranscriber, encodeWav } = require("./phonon-transcription");
const { LiveCohereTranscriber } = require("./cohere-transcription");
const { TranscriberService } = require("./transcriber-service");
const { DictationController, boostQuietSpeech, splitForTranscription } = require("./dictation");
const { DictationOverlay } = require("./dictation-overlay");
const { VoiceAskController } = require("./voice-ask");
const { AskCard } = require("./ask-card");
const { CommandModeController, rewriteSelection } = require("./command-mode");
const { CalendarReader, attendeeNames, calendarHelperPath, matchEvent } = require("./calendar");
const { pastMeetingsWith, prepMessages, seriesMeetings, upcomingEvents } = require("./prep");
const { joinTarget } = require("./join-link");
const { KnowledgeBase, PLAYBOOK_WORDS, knowledgeBlock } = require("./knowledge");
const { CallCoach } = require("./call-coach");
const { callCoachingOn, startingCoaching } = require("./coaching-switch");
const { CoachChip } = require("./coach-chip");
const { knowledgeQuery } = require("./call-goals");
const { FOCUSES, TipFeedback, focusProgress, parseScorecard, scorecardMessages, weeklyFocus } = require("./coach-loop");
const { MODES: COACH_MODES, modeFor, modePrompt } = require("./coach-modes");
const { SCENARIOS, cleanReply, practiceReviewMessages, prospectMessages, scenarioFor } = require("./practice");
const aiConnect = require("./ai-connect");
const { KnowledgeSources } = require("./knowledge-sources");
const mcpOAuth = require("./mcp-oauth");
const { NudgeScheduler, nudgeMessages, parseNudge } = require("./live-nudges");
const { SUGGEST_QUESTION, liveHelpMessages } = require("./live-help");
const { ScreenWatcher, placeSlides, screenTarget, screensHelperPath } = require("./shared-screens");
const { DigestStore, digestMessages, weekFromId, weekOf } = require("./digest");
const { UsageStats, meetingStats, isMe } = require("./stats");
const { DictationHistory } = require("./dictation-history");
const { CoachStore, coachStats, combineStats, practiceStats } = require("./coach");
const { cleanDictation } = require("./dictation-cleanup");
const { applyDictionary, vocabularyHint } = require("./dictionary");
const { styleFor } = require("./dictation-style");
const { HotkeyHelper, hotkeyHelperPath, hotkeyLabel, normalizeHotkey } = require("./hotkey");
const { transcribeLocally } = require("./transcription");
const { NotionSync } = require("./notion-sync");
const { AI_CATALOG, AI_MODELS_DIR, MODELS_DIR, ModelManager, SUPPORT_DIR, catalogTargetPath, downloadVerified } = require("./model-manager");
const { findParakeet, readWav, timeLines } = require("./word-timing");
const { FORMATS: TRANSCRIPT_FORMATS, formatTranscript, segmentWords } = require("./media-transcribe");
const { LocalAI } = require("./local-ai");
const { TEMPLATES, templateFor } = require("./note-templates");
const { callNoteCommand } = require("./call-notes");
const { DictionarySuggestions } = require("./dictionary-suggestions");
const { ClipboardHistory } = require("./clipboard-history");
const { ClipboardPicker } = require("./clipboard-picker");
const { ScreenText } = require("./screen-text");
const { SavedLibrary } = require("./saved-library");
const { findUrl, readImage, readPage } = require("./page-fetch");
const { tagSavedItem } = require("./save-tagger");
const { HostedComposio, InstallSecret, PersonalComposio } = require("./composio-apps");
const { ActionSender, Integrations } = require("./action-destinations");
const { MODEL: VOICE_MODEL, SAME_SPEAKER_IN_ROOM, SpeakerTracker, VoiceBank, VoiceEmbedder, normalize } = require("./speakers");
const { NotionConnect } = require("./notion-connect");
const { processMeeting } = require("./process-meeting");
const { MeetingLibrary } = require("./library");
const { buildMessages, streamCompletion } = require("./ask");
const { FOLLOW_UP_KINDS, followUpMessages, voiceSamples } = require("./follow-up");
const { SettingsStore } = require("./settings-store");
const { aiTarget, summarizeTranscript, callOpenAiCompatible, parseJsonObject } = require("./summary");
const { ScreenRecorder } = require("./screen-recorder");
const { ShareService, ShareStore, hashPassword, newShareId, retime } = require("./cloudflare-share");
const { DriveService, safeName } = require("./drive");
const { CLOUDFLARE_KEYS, ShareGuide } = require("./share-guide");
const { RecordingsStore, WRITE_UP_PROMPT, parseWriteUp, timedSegments, wavToSamples, writeUpPrompt } = require("./recordings");
const { detectTranscriptionModels } = require("./transcription-models");
const { segmentSpeaker, ZoomAccessibilityObserver } = require("./zoom-accessibility");
const { ZoomAutoRecordingController } = require("./zoom-auto-recording");
const { CallTracker } = require("./call-detection");
const { CallAudioSupervisor, CallAudioTap, audiotapPath, formatCallAudioLabel, listAudioDevices, normalizeTarget } = require("./call-audio");
const { TrayIcon } = require("./tray-icon");
const { Updater } = require("./updater");

const commandWaiters = new Map();
let tray;
let trayIcon;
let recorderWindow;
let settingsWindow;
let onboardingWindow;
let settingsStore;
// Offline mode: on-device AI models, and the local relay their requests go through.
let aiModels = null;
let localAI = null;
// Action items to Linear, Notion and Reminders, and notes to Google Drive.
let actionSender = null;
let settings;
let transcriptionModels = [];
let phase = "idle";
let statusMessage = "Ready";
let currentRecording = null;
let liveTranscriber = null;
let liveTranscriberModel = null;
let hotkeyHelper = null;
let dictationOverlay = null;
let dictation = null;
let voiceAsk = null;
let askCard = null;
let coachChip = null;
let tipFeedback = null;
let commandMode = null;
let calendarReader = null;
let knowledgeBase = null;
let knowledgeWatchers = [];
let knowledgeTimer = null;
let knowledgeFoldersKey = null;

function extractHelperPath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, "bin", "meeting-notes-extract")
    : path.join(app.getAppPath(), "native", "extract", "meeting-notes-extract");
}

function publishKnowledge(extra = {}) {
  sendToPanels("knowledge:state", { ...knowledgeBase?.status(), ...extra });
}

function reindexKnowledge() {
  if (!knowledgeBase) return Promise.resolve(null);
  const folders = settings.knowledgeFolders || [];
  publishKnowledge({ indexing: true, done: 0, total: 0 });
  return knowledgeBase
    .index(folders, { onProgress: ({ done, total }) => publishKnowledge({ indexing: true, done, total }) })
    .then((status) => {
      publishKnowledge();
      return status;
    })
    .catch((error) => {
      console.error("Knowledge base indexing failed:", error.message);
      publishKnowledge({ error: error.message });
      return null;
    });
}

// Re-indexes when the folders change, and a few seconds after anything inside them changes.
function syncKnowledge() {
  const folders = settings.knowledgeFolders || [];
  const key = JSON.stringify(folders);
  if (key === knowledgeFoldersKey) return;
  knowledgeFoldersKey = key;
  for (const watcher of knowledgeWatchers) watcher.close();
  knowledgeWatchers = [];
  for (const folder of folders) {
    try {
      knowledgeWatchers.push(
        fs.watch(folder, { recursive: true }, () => {
          clearTimeout(knowledgeTimer);
          knowledgeTimer = setTimeout(() => void reindexKnowledge(), 5000);
        }),
      );
    } catch (error) {
      console.error(`Can't watch ${folder}:`, error.message);
    }
  }
  void reindexKnowledge();
}

// The floating answer card, shared by voice-ask and the prep card.
function ensureAskCard() {
  if (askCard) return askCard;
  askCard = new AskCard({
    getMeetings: async () => (await library.list()).meetings,
    onOpenMeeting: (id) => {
      showControlsWindow();
      recorderWindow?.webContents.send("app:open-meeting", id);
    },
  });
  askCard.on("closed", () => {
    hotkeyHelper?.setDictating(false, "prep");
    hotkeyHelper?.setDictating(false, "live");
    suggestAbort?.abort();
  });
  askCard.on("join", (link) => void joinCall(link));
  askCard.on("action", (name) => void nudgeAction(name));
  askCard.on("open-source", (file) => void openKnowledgeFile(file).catch((error) => console.error(error.message)));
  return askCard;
}

// Prep cards: a brief before a calendar call, from earlier calls with the same people.
const prepShown = new Set();
let prepTimer = null;
let prepAbort = null;

async function showPrep(event, { force = false } = {}) {
  const key = `${event.start}|${event.title}`;
  if (!settings.prepEnabled || !settings.aiKey || (!force && prepShown.has(key))) return false;
  prepShown.add(key);
  const names = event.attendees?.length ? event.attendees : [];
  const corpus = await library.corpus();
  // A repeating call is briefed from its last two occurrences, plus other calls with the same people.
  const series = event.recurring ? seriesMeetings(corpus, event) : [];
  const withPeople = names.length ? pastMeetingsWith(corpus, names, { before: Number(event.start) || Date.now() }) : [];
  const meetings = [...series, ...withPeople.filter((meeting) => !series.includes(meeting))].slice(0, 5);
  // Nothing to brief on for a first call, so stay quiet.
  if (!meetings.length) return false;
  if (dictation?.state !== "idle" || voiceAsk?.capturing || commandMode?.busy) return false;
  const card = ensureAskCard();
  const minutes = Math.round((Number(event.start) - Date.now()) / 60000);
  const when = minutes > 0 ? ` · starts in ${minutes} min` : "";
  await card.show({
    kind: "prep",
    question: `Before ${event.title || "your call"}${when}`,
    join: event.link ? joinTarget(event.link) : null,
    text: "",
    status: "answering",
  });
  hotkeyHelper?.setDictating(true, "prep");
  prepAbort?.abort();
  const controller = new AbortController();
  prepAbort = controller;
  let text = "";
  let prepKnowledge = { text: "", sources: {} };
  try {
    await streamCompletion({
      ...aiTarget(settings),
      messages: prepMessages({
        event,
        meetings,
        series,
        speakerName: settings.speakerName,
        vocabulary: settings.vocabulary,
        knowledge: (prepKnowledge = await knowledgeFor(`${event.title || ""} ${(event.attendees || []).join(" ")}`, 3)).text,
      }),
      signal: controller.signal,
      onDelta: (delta) => {
        text += delta;
        card.update({ text });
      },
    });
    card.update({ text, status: "done", sources: prepKnowledge.sources });
  } catch (error) {
    if (!controller.signal.aborted) card.update({ status: "error", error: error.message });
  }
  return true;
}

async function checkUpcomingCalls() {
  if (!settings?.calendarEnabled || !settings.prepEnabled || !calendarReader || phase !== "idle") return;
  try {
    const now = Date.now();
    const events = await calendarReader.events(now - 60_000, now + 5 * 60_000);
    for (const event of upcomingEvents(events, now)) {
      const attendees = attendeeNames(event, settings.speakerName);
      if (await showPrep({ ...event, attendees })) break;
    }
  } catch (error) {
    console.error("Prep check failed:", error.message);
  }
}

// Weekly digests: written on Fridays from 4 pm, or whenever you ask.
let digestStore = null;
let usageStats = null;
let dictationHistory = null;
let dictionarySuggestions = null;
let clipboardHistory = null;
let clipboardPicker = null;
let screenText = null;
let savedLibrary = null;
// Copies the app makes itself (dictation's paste, a grab, a paste from history) aren't recorded twice.
let clipboardMuteUntil = 0;
const muteClipboard = (ms = 1500) => {
  clipboardMuteUntil = Date.now() + ms;
};
// Password managers and the like: their copies are never kept, even unmarked ones.
const CLIPBOARD_SECRET_APPS = new Set([
  "com.1password.1password", "com.agilebits.onepassword7", "com.agilebits.onepassword-osx", "com.bitwarden.desktop",
  "com.apple.keychainaccess", "com.apple.Passwords", "com.lastpass.LastPass", "com.dashlane.dashlanephonefinal",
  "in.sinew.Enpass-Desktop", "org.keepassxc.keepassxc", "com.keepassxc.keepassxc", "com.nordpass.macos.NordPass",
  "com.proton.pass.desktop", "com.apple.systempreferences",
]);
let coachStore = null;
let knowledgeSources = null;
// Bump when Home's "New in…" tile has something new to show people who are upgrading.
const WHATS_NEW_VERSION = "1.10";

function remember(entry) {
  if (!settings.dictationHistory || !dictationHistory) return;
  void dictationHistory.add(entry).then(() => recorderWindow?.webContents.send("history:changed"));
}
let digestTimer = null;
let digestWriting = null;

async function writeDigest(weekId, { onDelta = () => {}, signal } = {}) {
  if (!settings.aiKey) throw new Error("Digests need AI. Add an OpenRouter key or download an on-device model in Settings → AI notes.");
  const week = weekFromId(weekId);
  const meetings = (await library.corpus())
    .filter((meeting) => meeting.startedAt >= week.start && meeting.startedAt < week.end)
    .sort((a, b) => a.startedAt - b.startedAt);
  if (!meetings.length) throw new Error("There were no calls with notes that week.");
  const text = await streamCompletion({
    ...aiTarget(settings),
    messages: digestMessages({ meetings, week, speakerName: settings.speakerName, vocabulary: settings.vocabulary }),
    signal,
    onDelta,
  });
  const markdown = `# ${week.label}\n\n${text.trim()}\n`;
  await digestStore.save(week.id, markdown);
  // A copy beside your notes, where [[call]] links open the call's note in Obsidian.
  if (settings.notesDestination !== "notion") {
    const folder = path.join(settings.notesDir, "Weekly digests");
    await fsp.mkdir(folder, { recursive: true });
    await fsp.writeFile(path.join(folder, `${week.id}.md`), markdown, { mode: 0o600 });
  }
  recorderWindow?.webContents.send("digests:changed");
  return { ...week, markdown };
}

async function checkWeeklyDigest() {
  const now = new Date();
  if (!settings?.weeklyDigest || !settings.aiKey || now.getDay() !== 5 || now.getHours() < 16 || digestWriting) return;
  const week = weekOf(now);
  if (await digestStore.get(week.id)) return;
  const calls = (await library.list()).meetings.filter((meeting) => meeting.hasNote && meeting.startedAt >= week.start && meeting.startedAt < week.end);
  if (!calls.length) return;
  digestWriting = writeDigest(week.id)
    .then(() => notify("Your weekly digest is ready", `${calls.length} ${calls.length === 1 ? "call" : "calls"} this week. Open Ember → Weekly digest.`))
    .catch((error) => console.error("Weekly digest failed:", error.message))
    .finally(() => {
      digestWriting = null;
    });
}

function syncDigest() {
  clearInterval(digestTimer);
  digestTimer = settings?.weeklyDigest ? setInterval(() => void checkWeeklyDigest(), 10 * 60_000) : null;
  if (settings?.weeklyDigest) setTimeout(() => void checkWeeklyDigest(), 30_000);
}

function syncPrep() {
  clearInterval(prepTimer);
  prepTimer = settings?.calendarEnabled && settings.prepEnabled ? setInterval(() => void checkUpcomingCalls(), 60_000) : null;
}

// Finds the calendar event a recording belongs to, when calendar naming is on.
async function lookUpCalendarEvent(recording) {
  if (!settings.calendarEnabled || !calendarReader) return null;
  try {
    const from = recording.startedAt.getTime();
    const to = recording.endedAt?.getTime() || Date.now();
    const events = await calendarReader.events(from - 3 * 3_600_000, to + 3_600_000);
    return matchEvent(events, { startedAt: from, endedAt: to, callApp: recording.callApp, selfName: settings.speakerName });
  } catch (error) {
    console.error("Calendar lookup failed:", error.message);
    return null;
  }
}
const transcribers = new TranscriberService({
  createTranscriber: (model) =>
    model.type === "phonon"
      ? new LivePhononTranscriber({ binaryPath: model.path })
      : model.type === "cohere"
        ? new LiveCohereTranscriber({ pythonPath: model.runtime, modelPath: model.path })
        : new LiveParakeetTranscriber({ app, modelPath: model.path }),
});
let notionSync = null;
let library = null;
const modelManager = new ModelManager();
const notionConnect = new NotionConnect({
  openExternal: (url) => shell.openExternal(url),
  getAuth: () => ({ method: settings?.notionAuth, composioAccount: settings?.notionComposioAccount }),
});
notionConnect.on("progress", (progress) => {
  sendToPanels("notion:progress", progress);
});
let updater = null;
let liveSummaryTimer = null;
let zoomObserver = null;
let zoomAutoRecording = null;
let zoomState = {
  accessibility: "not-granted",
  meetingOpen: false,
  participants: [],
  activeSpeakers: [],
};
let liveSummaryInFlight = false;
let openRouterModelsCache = null;
let quitAfterProcessing = false;
let isQuitting = false;
let permissionState = { microphone: "unknown", screen: "unknown", accessibility: "unknown" };

function installFinderPath() {
  const additions = ["/opt/homebrew/bin", "/usr/local/bin"];
  const current = (process.env.PATH || "").split(path.delimiter);
  process.env.PATH = [...new Set([...additions, ...current])].join(path.delimiter);
}

const RENDERER_DIR = path.join(__dirname, "..", "renderer", "dist");
const WINDOW_CHROME = {
  titleBarStyle: "hiddenInset",
  trafficLightPosition: { x: 18, y: 17 },
  backgroundColor: "#161616",
};

function notify(title, body) {
  if (Notification.isSupported()) new Notification({ title, body }).show();
}

// Brings the main window forward on a page: "home" (the dashboard), "now" (the live call, or Home
// when there isn't one) or "meetings".
function openMainWindow(page = "now") {
  showControlsWindow();
  recorderWindow?.webContents.send("app:navigate", page);
}

// Brings the app to the front too, since it's often opened from the menu bar or a shortcut while
// another app is active.
function showControlsWindow() {
  if (!recorderWindow || recorderWindow.isDestroyed()) return;
  if (recorderWindow.isMinimized()) recorderWindow.restore();
  recorderWindow.show();
  app.focus({ steal: true });
  recorderWindow.focus();
}

// After signing in in the browser, come back to the window the sign-in started from.
function bringBack(window = settingsWindow && !settingsWindow.isDestroyed() ? settingsWindow : recorderWindow) {
  if (!window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  window.show();
  app.focus({ steal: true });
  window.focus();
}

async function showSettingsWindow(section = "") {
  const page = /^[a-z]{2,20}$/.test(String(section)) ? String(section) : "";
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    if (page) settingsWindow.webContents.send("settings:section", page);
    if (settingsWindow.isMinimized()) settingsWindow.restore();
    settingsWindow.show();
    app.focus({ steal: true });
    settingsWindow.focus();
    return;
  }
  settingsWindow = new BrowserWindow({
    width: 880,
    height: 680,
    minWidth: 760,
    minHeight: 520,
    show: false,
    title: "Ember Settings",
    ...WINDOW_CHROME,
    // Inside the floating sidebar panel.
    trafficLightPosition: { x: 26, y: 27 },
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  settingsWindow.once("ready-to-show", () => settingsWindow?.show());
  settingsWindow.on("closed", () => {
    settingsWindow = null;
  });
  await settingsWindow.loadFile(path.join(RENDERER_DIR, "settings.html"), page ? { hash: page } : undefined);
}

// Settings and the welcome window share the same live events.
function sendToPanels(channel, payload) {
  for (const window of [settingsWindow, onboardingWindow]) {
    if (window && !window.isDestroyed()) window.webContents.send(channel, payload);
  }
}

async function showOnboardingWindow() {
  if (onboardingWindow && !onboardingWindow.isDestroyed()) {
    onboardingWindow.show();
    onboardingWindow.focus();
    return;
  }
  onboardingWindow = new BrowserWindow({
    // Wide enough for the step figures on the right; they hide on a narrower window.
    width: 1240,
    height: 660,
    minWidth: 820,
    minHeight: 600,
    show: false,
    resizable: true,
    fullscreenable: false,
    title: "Welcome to Ember",
    ...WINDOW_CHROME,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  onboardingWindow.once("ready-to-show", () => {
    onboardingWindow?.show();
    app.focus({ steal: true });
  });
  onboardingWindow.on("closed", () => {
    onboardingWindow = null;
    // Closed before finishing: fall back to the main window, which shows what's still missing.
    if (!isQuitting && !settingsStore.onboardingCompleted()) showControlsWindow();
  });
  await onboardingWindow.loadFile(path.join(RENDERER_DIR, "onboarding.html"));
}

// Current permission state without showing any macOS prompt.
function currentPermissions() {
  const screen = systemPreferences.getMediaAccessStatus("screen");
  return {
    microphone: systemPreferences.getMediaAccessStatus("microphone"),
    screen: permissionState.screen === "granted" ? "granted" : screen,
    accessibility: accessibilityStatus(false),
  };
}

const PRIVACY_PANES = {
  microphone: "Privacy_Microphone",
  screen: "Privacy_ScreenCapture",
  accessibility: "Privacy_Accessibility",
};

async function requestPermission(kind) {
  if (kind === "microphone") {
    if (systemPreferences.getMediaAccessStatus("microphone") === "not-determined") {
      await systemPreferences.askForMediaAccess("microphone");
    } else if (systemPreferences.getMediaAccessStatus("microphone") !== "granted") {
      await shell.openExternal(`x-apple.systempreferences:com.apple.preference.security?${PRIVACY_PANES.microphone}`);
    }
  } else if (kind === "screen") {
    // Starting a capture is what makes macOS ask; if it's been refused before, open the pane instead.
    const granted = await sendRecorderCommand("request-screen-permission", {
      mappedSystemOutputLabel: settings.mappedSystemOutputLabel,
    })
      .then(() => true)
      .catch(() => false);
    if (granted) permissionState = { ...permissionState, screen: "granted" };
    else await shell.openExternal(`x-apple.systempreferences:com.apple.preference.security?${PRIVACY_PANES.screen}`);
  } else if (kind === "accessibility") {
    if (!systemPreferences.isTrustedAccessibilityClient(true)) {
      await shell.openExternal(`x-apple.systempreferences:com.apple.preference.security?${PRIVACY_PANES.accessibility}`);
    }
  }
  const state = currentPermissions();
  permissionState = { ...permissionState, ...state };
  syncZoomObserver(state.accessibility);
  publishPermissionState();
  return state;
}

function suggestedName() {
  try {
    return require("node:child_process").execFileSync("/usr/bin/id", ["-F"], { encoding: "utf8", timeout: 2000 }).trim();
  } catch {
    return "";
  }
}

function publishPermissionState() {
  recorderWindow?.webContents.send("permissions:state", permissionState);
}

// Telling other speakers apart: the voice model, the worker that runs it and the voices you've named.
const VOICE_MODEL_PATH = path.join(SUPPORT_DIR, "models", "voices", VOICE_MODEL.fileName);
let voiceEmbedder = null;
let voiceBank = null;
let voiceModel = { state: "missing" };
let voiceDownload = null;

function publishVoiceModel(state) {
  voiceModel = state;
  sendToPanels("voices:state", voiceModel);
}

async function ensureVoiceModel() {
  if (!settings?.speakerSeparation) return false;
  if (voiceModel.state === "ready") return true;
  if (voiceDownload) return voiceDownload;
  voiceDownload = (async () => {
    try {
      await fsp.access(VOICE_MODEL_PATH);
    } catch {
      const partial = `${VOICE_MODEL_PATH}.partial`;
      await fsp.mkdir(path.dirname(VOICE_MODEL_PATH), { recursive: true });
      let last = 0;
      publishVoiceModel({ state: "downloading", received: 0, total: VOICE_MODEL.size });
      await downloadVerified({
        url: VOICE_MODEL.url,
        destination: partial,
        expectedSize: VOICE_MODEL.size,
        sha256: VOICE_MODEL.sha256,
        onBytes: (received) => {
          if (Date.now() - last < 150 && received < VOICE_MODEL.size) return;
          last = Date.now();
          publishVoiceModel({ state: "downloading", received, total: VOICE_MODEL.size });
        },
      });
      await fsp.rename(partial, VOICE_MODEL_PATH);
    }
    voiceEmbedder ||= new VoiceEmbedder(VOICE_MODEL_PATH);
    publishVoiceModel({ state: "ready" });
    return true;
  })()
    .catch((error) => {
      console.error("Voice model unavailable:", error.message);
      publishVoiceModel({ state: "failed", error: error.message });
      return false;
    })
    .finally(() => {
      voiceDownload = null;
    });
  return voiceDownload;
}

function speakersFile(stem) {
  return path.join(app.getPath("userData"), "speakers", `${path.basename(stem)}.json`);
}

// Tidies the call's speaker groups, names known voices, learns Zoom voices and relabels the transcript.
async function finishSpeakers(recording) {
  const tracker = recording.speakerTracker;
  if (!tracker || !voiceBank) return;
  try {
    const { labels, speakers } = tracker.finalize(await voiceBank.list());
    for (const segment of recording.transcriptSegments) {
      if (segment.voiceLabel && labels[segment.voiceLabel]) segment.speaker = labels[segment.voiceLabel];
      // In a room, your lines are the ones in your voice (for the speaking coach).
      if (recording.inPerson && segment.source === "microphone") segment.you = segment.speaker === settings.speakerName;
    }
    if (Object.keys(labels).length) {
      recorderWindow?.webContents.send("meeting:relabel", { startedAt: recording.startedAt.getTime(), labels });
    }
    // On a normal call the microphone is you: keep your voice so in-person meetings can name you.
    const self = recording.selfVoice;
    const yourName = String(settings.speakerName || "").trim();
    if (!recording.inPerson && self?.sum && self.seconds >= 30 && yourName && yourName !== "Me") {
      await voiceBank.learn(yourName, normalize(self.sum), self.seconds);
    }
    if (settings.learnZoomVoices) {
      for (const [name, voice] of recording.zoomVoices) {
        await voiceBank.learn(name, normalize(voice.sum), voice.seconds);
      }
    }
    await refreshDictionary();
    const saved = { ...speakers };
    for (const [name, voice] of recording.zoomVoices) {
      saved[name] = { embedding: normalize(voice.sum), seconds: Math.round(voice.seconds), known: true };
    }
    await fsp.mkdir(path.dirname(speakersFile(recording.stem)), { recursive: true, mode: 0o700 });
    await fsp.writeFile(speakersFile(recording.stem), `${JSON.stringify({ speakers: saved })}\n`, { mode: 0o600 });
  } catch (error) {
    console.error("Couldn't finish speaker labels:", error.message);
  }
}

// Your dictionary plus names the app already knows: yours and the voices you've named.
async function refreshDictionary() {
  const names = [settings.speakerName, ...(voiceBank ? (await voiceBank.summary()).map((voice) => voice.name) : [])]
    .filter((name) => name && !/^Me$/i.test(name));
  const entries = [...(settings.dictionary || [])];
  for (const name of names) {
    if (!entries.some((entry) => entry.term.toLowerCase() === name.toLowerCase())) entries.push({ term: name, heardAs: [] });
  }
  settings.dictionaryEntries = entries;
  settings.vocabulary = vocabularyHint(entries.map((entry) => entry.term));
}

// Shared screens: while a call records, its window is watched and new slides are saved.
function startScreenWatcher(recording) {
  if (!settings.captureSharedScreens || recording.screenWatcher || currentRecording !== recording) return;
  const target = screenTarget({ zoom: zoomState, call: callState });
  if (!target) return;
  const watcher = new ScreenWatcher({
    binaryPath: screensHelperPath(app),
    outDir: path.join(app.getPath("userData"), "shared", path.basename(recording.stem)),
    target,
    onSlide: (slide) => {
      const seconds = Math.max(0, Math.round((slide.at - recording.startedAt.getTime()) / 1000));
      const time = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
      recording.slides.push({ file: slide.file, text: slide.text, at: slide.at, time });
      recorderWindow?.webContents.send("meeting:slides", {
        startedAt: recording.startedAt.getTime(),
        count: recording.slides.length,
        latest: slide.text.split("\n").find((line) => line.trim().length > 3) || "",
      });
    },
  });
  recording.screenWatcher = watcher;
  watcher.start().catch((error) => console.error("Shared screen capture couldn't start:", error.message));
}

let callState = null;
const callTracker = new CallTracker();
function publishZoomState() {
  recorderWindow?.webContents.send("zoom:state", { ...zoomState, call: callState });
}
function publishZoomAutomationState(state = zoomAutoRecording?.snapshot()) {
  if (state) recorderWindow?.webContents.send("zoom:auto-recording-state", state);
}

function accessibilityStatus(prompt = false) {
  return systemPreferences.isTrustedAccessibilityClient(prompt) ? "granted" : "not-granted";
}

// The observer also reports which apps use the microphone, which works without Accessibility.
function syncZoomObserver() {
  zoomObserver?.start();
  publishZoomState();
}

async function requestRequiredPermissions({ showResult = true } = {}) {
  showControlsWindow();
  let microphone = systemPreferences.getMediaAccessStatus("microphone");
  let screen = systemPreferences.getMediaAccessStatus("screen");

  if (microphone !== "granted") {
    const granted = await systemPreferences.askForMediaAccess("microphone");
    microphone = granted ? "granted" : systemPreferences.getMediaAccessStatus("microphone");
  }

  let screenRequestSucceeded = false;
  try {
    await sendRecorderCommand("request-screen-permission", {
      mappedSystemOutputLabel: settings.mappedSystemOutputLabel,
    });
    screenRequestSucceeded = true;
  } catch {
    screenRequestSucceeded = false;
  }

  const reportedScreenStatus = systemPreferences.getMediaAccessStatus("screen");
  screen = screenRequestSucceeded
    ? "granted"
    : reportedScreenStatus === "granted"
      ? "system-audio-unavailable"
      : reportedScreenStatus;
  const accessibility = accessibilityStatus(showResult);
  permissionState = { microphone, screen, accessibility };
  syncZoomObserver(accessibility);
  publishPermissionState();
  recorderWindow?.webContents.send("app:state", { phase, message: statusMessage });

  if (showResult) {
    const missingMicrophone = microphone !== "granted";
    const missingScreen = screen !== "granted";
    const missingAccessibility = accessibility !== "granted";
    if (missingMicrophone || missingScreen || missingAccessibility) {
      const { response } = await dialog.showMessageBox({
        type: "warning",
        title: "Permissions required",
        message: "Ember still needs macOS permission",
        detail: [
          `Microphone: ${microphone}`,
          `Screen & System Audio Recording: ${screen}`,
          `Accessibility for Zoom names: ${accessibility}`,
          "",
          "Accessibility is optional for recording, but required for Zoom participant names.",
        ].join("\n"),
        buttons: ["Open System Settings", "Later"],
        defaultId: 0,
        cancelId: 1,
      });
      if (response === 0) {
        const pane = missingMicrophone
          ? "Privacy_Microphone"
          : missingScreen
            ? "Privacy_ScreenCapture"
            : "Privacy_Accessibility";
        await shell.openExternal(`x-apple.systempreferences:com.apple.preference.security?${pane}`);
      }
    } else {
      await dialog.showMessageBox({
        type: "info",
        title: "Permissions granted",
        message: "Microphone, Screen Recording, and Accessibility access are ready.",
      });
    }
  }
  return permissionState;
}

function setStatus(nextPhase, message) {
  phase = nextPhase;
  statusMessage = message;
  rebuildMenu();
  recorderWindow?.webContents.send("app:state", { phase, message });
  zoomAutoRecording?.recordingStateChanged();
}

/** Ember Drive in the menu bar menu: its state, opening it, search, and mounting. */
function driveMenuItems() {
  const status = drive?.status;
  if (!status?.supported) return [];
  if (!status.configured) return [{ type: "separator" }, { label: "Set Up Ember Drive…", click: () => void showSettingsWindow("drive") }];
  const uploads = status.pendingUploads ? ` · uploading ${status.pendingUploads}` : "";
  const offline = status.pins?.syncing ? ` · downloading ${status.pins.done}/${status.pins.total}` : "";
  return [
    { type: "separator" },
    { label: `Ember Drive: ${status.mounted ? "connected" : status.needsEnable ? "turned off in macOS" : "not mounted"}${uploads}${offline}`, enabled: false },
    ...(status.needsEnable ? [{ label: "Turn On Ember Drive…", click: () => void showSettingsWindow("drive") }] : []),
    ...(status.notice?.message ? [{ label: status.notice.message, enabled: false }] : []),
    ...(status.mounted
      ? [
          { label: "Open Ember Drive", click: () => void drive.request("open").catch(() => {}) },
          { label: "Search Ember Drive… (⌃⌥O)", click: () => showDriveSearch() },
          { label: "Unmount", click: () => void drive.request("unmount").catch(() => {}) },
        ]
      : [{ label: "Mount Ember Drive", click: () => void drive.request("mount").catch(() => {}) }]),
    { label: "Ember Drive Settings…", click: () => void showSettingsWindow("drive") },
  ];
}

function rebuildMenu() {
  if (app.isReady()) Menu.setApplicationMenu(buildAppMenu());
  if (!tray) return;
  trayIcon?.setRecording(phase === "recording");
  tray.setToolTip(phase === "recording" ? "Ember: recording" : "Ember");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: statusMessage, enabled: false },
      ...(finishingCalls.size
        ? [{ label: `Writing notes for ${finishingCalls.size} ${finishingCalls.size === 1 ? "call" : "calls"}…`, enabled: false }]
        : []),
      { type: "separator" },
      { label: "Open Ember", click: () => openMainWindow("home") },
      ...(phase === "idle" ? [] : [{ label: "Show Live Notes", click: () => openMainWindow("now") }]),
      { type: "separator" },
      {
        label: "Start Recording",
        enabled: phase === "idle",
        click: () => {
          zoomAutoRecording?.manualStartRequested();
          void startRecording({ origin: "manual" });
        },
      },
      {
        label: "Start In-Person Meeting",
        enabled: phase === "idle",
        click: () => {
          zoomAutoRecording?.manualStartRequested();
          void startRecording({ origin: "manual", inPerson: true });
        },
      },
      {
        label: "Stop Recording",
        enabled: phase === "recording",
        click: () => void stopRecording({ reason: "manual" }),
      },
      ...driveMenuItems(),
      { type: "separator" },
      ...(screenRecorder?.recording ? [{ label: "Show Recording Controls", click: () => screenRecorder.showControls() }] : []),
      screenRecorder?.recording
        ? { label: "Stop Screen Recording", click: () => screenRecorder.stop() }
        : {
            label: settings?.recordEnabled ? `Record Screen… (${hotkeyLabel(settings.recordHotkey)})` : "Record Screen…",
            click: () => void screenRecorder?.open(),
          },
      { type: "separator" },
      {
        label: settings?.dictationEnabled
          ? hotkeyHelper && hotkeyHelper.status.tap === false
            ? "Dictation needs Accessibility access"
            : `Dictation: ${hotkeyLabel(settings.dictationHotkey)} (${settings.dictationMode === "toggle" ? "press" : "hold"})`
          : "Dictation off",
        enabled: false,
      },
      {
        label: settings?.grabTextEnabled ? `Grab Text from Screen (${hotkeyLabel(settings.grabHotkey)})` : "Grab Text from Screen",
        click: () => void grabScreenText(),
      },
      {
        label: "Read Text in Copied Image",
        click: () => void grabScreenText({ fromClipboard: true }),
      },
      {
        label: settings?.clipboardHistoryEnabled ? `Clipboard History (${hotkeyLabel(settings.clipboardHotkey)})` : "Clipboard History",
        click: () => {
          showControlsWindow();
          recorderWindow?.webContents.send("app:open-page", "clipboard");
        },
      },
      {
        label: "Copy Last Dictation",
        enabled: Boolean(dictation?.lastText),
        click: () => clipboard.writeText(dictation.lastText),
      },
      { type: "separator" },
      {
        label: "Transcription Model",
        submenu: [
          ...transcriptionModels.map((model) => ({
            label: model.realtime ? model.label : `${model.label} (after recording)`,
            type: "radio",
            checked: activeTranscriptionModel()?.id === model.id,
            enabled: phase === "idle",
            click: () => void selectTranscriptionModel(model.id),
          })),
          ...(transcriptionModels.length ? [{ type: "separator" }] : []),
          { label: "Download Models…", click: () => void showSettingsWindow() },
        ],
      },
      { label: "Settings…", click: () => void showSettingsWindow() },
      { label: "Welcome & Setup…", click: () => void showOnboardingWindow() },
      ...updateMenuItems(),
      { label: "Open Notes Folder", click: () => void shell.openPath(settings.notesDir) },
      { type: "separator" },
      {
        label: "Request Microphone + Screen Access…",
        enabled: phase === "idle",
        click: () => void requestRequiredPermissions({ showResult: true }),
      },
      { type: "separator" },
      {
        label: "Quit Ember",
        enabled: true,
        click: () => void quitGracefully(),
      },
    ]),
  );
}

function sendRecorderCommand(action, payload = {}) {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID();
    const timeout = setTimeout(() => {
      commandWaiters.delete(id);
      reject(new Error(`Recorder ${action} command timed out.`));
    }, 120000);
    commandWaiters.set(id, {
      resolve: (value) => {
        clearTimeout(timeout);
        resolve(value);
      },
      reject: (error) => {
        clearTimeout(timeout);
        reject(error);
      },
    });
    recorderWindow.webContents.send("recorder:command", { id, action, payload });
  });
}

function waitForStreamOpen(stream) {
  return new Promise((resolve, reject) => {
    stream.once("open", resolve);
    stream.once("error", reject);
  });
}

function closeStream(stream) {
  return new Promise((resolve, reject) => {
    stream.once("error", reject);
    stream.end(resolve);
  });
}

function activeTranscriptionModel() {
  return (
    transcriptionModels.find((model) => model.id === settings.transcriptionModelId) ||
    transcriptionModels.find((model) => model.realtime) ||
    transcriptionModels[0] ||
    null
  );
}

function libraryChanged() {
  recorderWindow?.webContents.send("library:changed");
  scheduleDriveBackup();
}

function notionReady() {
  return Boolean(notionSync?.enabled());
}

// Writes the local note when Notion was the only destination but couldn't take it.
async function saveNoteLocallyInstead(result, reason, startedAt) {
  try {
    await writeMeetingNote(result.notePath, result.markdown);
    recorderWindow?.webContents.send("meeting:saved", { notePath: result.notePath, notion: false, startedAt });
    libraryChanged();
    notify("Meeting notes saved to your folder", reason);
  } catch (error) {
    console.error("Could not write the fallback note:", error);
    notify("Couldn't save the meeting note", error.message);
  }
}

function saveMeetingToNotion(recording, result) {
  if (!notionReady()) return;
  notionSync
    .saveMeeting({
      startedAt: recording.startedAt,
      endedAt: recording.endedAt,
      origin: recording.origin,
      callApp: recording.callApp,
      transcript: result.transcript,
      analysis: result.analysis,
      notePath: result.notePath,
      audioPath: result.audioPath,
      slideFiles: recording.slideFiles,
    })
    .then((page) => {
      if (!page.skipped && !page.duplicate) notify("Saved to Notion", "Call Transcripts");
      libraryChanged();
      if (!page.skipped) {
        recorderWindow?.webContents.send("meeting:saved", {
          startedAt: recording.startedAt.getTime(),
          notePath: result.noteWritten ? result.notePath : null,
          notion: true,
          notionUrl: page.url || null,
        });
      }
      retryPendingNotionSaves();
    })
    .catch((error) => {
      console.error("Notion sync failed:", error);
      if (!result.noteWritten) {
        void saveNoteLocallyInstead(result, `Notion couldn't be reached (${error.message}). It will retry later.`, recording.startedAt.getTime());
      } else {
        notify("Notion save failed. It will retry", error.message);
      }
    });
}

function retryPendingNotionSaves() {
  if (!notionSync?.enabled()) return;
  notionSync
    .retryPending()
    .then(({ saved }) => {
      if (saved.length) {
        notify("Saved to Notion", `${saved.length} earlier call${saved.length === 1 ? "" : "s"} synced`);
      }
    })
    .catch((error) => console.error("Notion retry failed:", error));
}

function modelListState() {
  const active = activeTranscriptionModel();
  return {
    selectedId: active?.id || "",
    installed: transcriptionModels,
    catalog: modelManager.catalog().map((entry) => {
      const installed = transcriptionModels.find((model) => model.catalogId === entry.id);
      return {
        id: entry.id,
        label: entry.label,
        source: entry.source,
        languages: entry.languages,
        realtime: entry.realtime,
        sizeLabel: entry.sizeLabel,
        detail: entry.detail,
        installedModelId: installed?.id || null,
        progress: modelManager.status(entry.id),
      };
    }),
  };
}

async function selectTranscriptionModel(modelId) {
  if (phase !== "idle") throw new Error("Stop the current recording before switching models.");
  if (!transcriptionModels.some((model) => model.id === modelId)) {
    throw new Error("That transcription model is not installed.");
  }
  await settingsStore.save({ transcriptionModelId: modelId });
  await refreshRuntimeSettings();
  const state = modelListState();
  sendToPanels("models:changed", state);
  return state;
}

function transcriptText(recording = currentRecording) {
  return (
    recording?.transcriptSegments
      ?.map((segment) => `${segment.speaker}: ${segment.text}`)
      .join("\n")
      .trim() || ""
  );
}

function formatElapsed(startedAt, observedAt = Date.now()) {
  const timestamp = Number(observedAt);
  const elapsedAt = Number.isFinite(timestamp) ? timestamp : Date.now();
  const seconds = Math.max(0, Math.floor((elapsedAt - startedAt.getTime()) / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function scheduleLiveSummary() {
  if (liveSummaryTimer || liveSummaryInFlight || phase !== "recording") return;
  if (transcriptText().split(/\s+/).filter(Boolean).length < 40) return;
  liveSummaryTimer = setTimeout(() => {
    liveSummaryTimer = null;
    void updateLiveSummary();
    // The on-device model shares this Mac with live transcription, so it refreshes less often.
  }, settings.aiLocal ? 90000 : 20000);
}

async function updateLiveSummary() {
  if (liveSummaryInFlight || !currentRecording || !settings.aiKey) return;
  const recording = currentRecording;
  const transcript = transcriptText(recording);
  if (!transcript) return;
  liveSummaryInFlight = true;
  try {
    const analysis = await summarizeTranscript(transcript, settings);
    recording.liveAnalysis = analysis;
    if (currentRecording === recording) recorderWindow?.webContents.send("meeting:analysis", analysis);
  } catch (error) {
    console.error("Live notes update failed:", error.message);
  } finally {
    liveSummaryInFlight = false;
  }
}

// The Settings "Call audio" test: one short tap whose level drives the meter under the picker.
let callAudioTest = null;

function stopCallAudioTest() {
  const test = callAudioTest;
  callAudioTest = null;
  if (!test) return;
  test.sender.removeListener("destroyed", test.onDestroyed);
  test.tap.stop();
}

function pcmBuffer(chunk) {
  return chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength);
}

ipcMain.handle("call-audio:devices", () => listAudioDevices({ binaryPath: audiotapPath() }).catch(() => []));

ipcMain.handle("call-audio:test-start", async (event, target) => {
  stopCallAudioTest();
  const sender = event.sender;
  const tap = new CallAudioTap({ binaryPath: audiotapPath() });
  const test = { tap, sender, onDestroyed: () => stopCallAudioTest() };
  callAudioTest = test;
  sender.once("destroyed", test.onDestroyed);
  let sum = 0;
  let count = 0;
  let lastSent = 0;
  tap.on("data", (chunk) => {
    for (let index = 0; index < chunk.length; index += 1) sum += chunk[index] * chunk[index];
    count += chunk.length;
    const now = Date.now();
    if (now - lastSent < 100 || !count) return;
    const level = Math.min(1, Math.sqrt(sum / count));
    sum = 0;
    count = 0;
    lastSent = now;
    if (callAudioTest === test && !sender.isDestroyed()) sender.send("call-audio:level", level);
  });
  try {
    const started = await tap.start(normalizeTarget(target));
    // Another test (or a recording) may have replaced this one while the helper was starting.
    if (callAudioTest !== test) {
      tap.stop();
      return { error: "failed", message: "The test was replaced." };
    }
    return { sampleRate: started.sampleRate };
  } catch (error) {
    if (callAudioTest === test) stopCallAudioTest();
    return { error: error.code || "failed", message: error.message };
  }
});

ipcMain.handle("call-audio:test-stop", () => {
  stopCallAudioTest();
});

// inPerson: everyone is in the room, so the microphone's speech is told apart by voice too.
async function startRecording({ origin = "manual", inPerson = false } = {}) {
  if (phase !== "idle") return false;
  setStatus("starting", "Requesting permissions…");
  let recording;
  try {
    const permissions = await requestRequiredPermissions({ showResult: false });
    if (permissions.microphone !== "granted") throw new Error("Microphone permission was denied.");
    if (permissions.screen !== "granted") throw new Error("Screen Recording permission was denied.");

    const transcriptionModel = activeTranscriptionModel();
    if (!transcriptionModel) {
      throw new Error("No local transcription model was found. Open Settings to select a model.");
    }
    if (transcriptionModel.realtime) {
      setStatus("starting", `Loading ${transcriptionModel.label}…`);
      liveTranscriber = await transcribers.acquire(transcriptionModel);
      liveTranscriberModel = transcriptionModel;
    }

    const startedAt = new Date();
    const paths = await allocateMeetingPaths(settings.notesDir, startedAt);
    const stream = fs.createWriteStream(paths.audioPath, { flags: "wx", mode: 0o600 });
    await waitForStreamOpen(stream);
    if (inPerson) origin = "in-person";
    const callApp = origin === "zoom-auto" ? zoomAutoRecording?.source() || "Zoom" : null;
    recording = {
      origin,
      callApp,
      ...paths,
      startedAt,
      stream,
      transcriptionModel,
      speakerName: settings.speakerName,
      transcriptSegments: [],
      transcriptionQueue: Promise.resolve(),
      userNotes: "",
      privateSpeech: [],
      slides: [],
      screenWatcher: null,
      inPerson,
      speakerTracker: settings.speakerSeparation && (await ensureVoiceModel()) ? new SpeakerTracker({ known: voiceBank ? await voiceBank.list() : [], ...(inPerson ? { threshold: SAME_SPEAKER_IN_ROOM } : {}) }) : null,
      // Your own voice, learned from the microphone on normal calls so in-person meetings can name you.
      selfVoice: { sum: null, seconds: 0 },
      // Lines dictated into the call ("action item …"), kept apart from what's typed in Your notes.
      voiceNotes: [],
      zoomVoices: new Map(),
      nudges: new NudgeScheduler({ frequency: settings.liveNudgeFrequency, startedAt: startedAt.getTime() }),
      // Coach and tips for this call: starts from Settings, flipped by the switch next to Stop.
      coachingOn: startingCoaching(settings),
    };
    currentRecording = recording;
    if (settings.aiLocal && settings.aiKey) void localAI?.warm();
    recorderWindow.webContents.send("meeting:reset", recording.startedAt.getTime());
    startScreenWatcher(recording);
    startCallCoach(recording);
    recorderWindow.webContents.send("coaching:state", coachingState());
    void lookUpCalendarEvent(recording).then((event) => {
      if (!event || currentRecording !== recording) return;
      recording.calendar = event;
      recording.coach?.setCalendar(event);
      recorderWindow?.webContents.send("meeting:calendar", { ...event, startedAt: recording.startedAt.getTime() });
      // If the brief didn't show before the call (it started early, or the app just opened), show it now.
      void showPrep(event);
    });

    // Call audio from one chosen output or input device (and optional channel pair) instead of the whole Mac;
    // a failed start falls back to the Mac.
    stopCallAudioTest();
    let callAudio = null;
    let callAudioFallback = "";
    const callAudioTarget = normalizeTarget({
      name: settings.callAudioDevice,
      uid: settings.callAudioDeviceUid,
      kind: settings.callAudioDeviceKind,
      channels: settings.callAudioChannels,
    });
    if (callAudioTarget.name || callAudioTarget.uid) {
      const callAudioLabel = formatCallAudioLabel(callAudioTarget) || callAudioTarget.name || callAudioTarget.uid;
      // A shorter ready wait than the Settings test: the call is waiting on it.
      const supervisor = new CallAudioSupervisor({ ...callAudioTarget, binaryPath: audiotapPath(), readyTimeoutMs: 5000 });
      supervisor.on("data", (chunk) => {
        if (currentRecording === recording) recorderWindow?.webContents.send("call-audio:pcm", pcmBuffer(chunk));
      });
      supervisor.on("format", (format) => {
        if (currentRecording === recording) recorderWindow?.webContents.send("call-audio:format", format);
      });
      supervisor.on("lost", () => {
        if (currentRecording === recording) notify("Ember", `Lost ${callAudioLabel}; the other side isn't being recorded. Ember will pick it up again when it's back.`);
      });
      supervisor.on("back", () => {
        if (currentRecording === recording) notify("Ember", `${callAudioLabel} is back.`);
      });
      setStatus("starting", `Connecting to ${callAudioLabel}…`);
      try {
        const started = await supervisor.start();
        recording.callAudio = supervisor;
        callAudio = { device: callAudioLabel, sampleRate: started.sampleRate };
      } catch (error) {
        supervisor.stop();
        const permissionPane =
          callAudioTarget.kind === "input"
            ? "System Settings → Privacy & Security → Microphone"
            : "System Settings → Privacy & Security → Screen & System Audio Recording";
        callAudioFallback =
          error?.code === "not-found"
            ? `${callAudioLabel} isn't connected, so Ember is recording the whole Mac for this call.`
            : error?.code === "permission"
              ? `Ember isn't allowed to record ${callAudioLabel}, so it's recording the whole Mac for this call. Allow it in ${permissionPane}.`
              : `Ember couldn't listen to ${callAudioLabel}, so it's recording the whole Mac for this call.`;
      }
    }

    await sendRecorderCommand("start", {
      microphoneLabel: settings.microphoneLabel,
      mappedSystemOutputLabel: settings.mappedSystemOutputLabel,
      callAudio,
    });
    setStatus("recording", `Recording with ${transcriptionModel.label} · Call audio: ${callAudio ? callAudio.device : "Whole Mac"}`);
    if (callAudioFallback) notify("Ember", callAudioFallback);
    else notify(
      origin === "zoom-auto" ? `${callApp} call detected` : "Ember",
      origin === "zoom-auto"
        ? "Recording and live transcription started automatically."
        : inPerson
          ? recording.speakerTracker
            ? "In-person meeting started. Everyone in the room is told apart by voice."
            : "In-person meeting started. Turn on speaker separation in Settings → Meetings to tell people apart."
          : "Recording and live transcription started.",
    );
    return true;
  } catch (error) {
    recording?.callAudio?.stop();
    if (recording?.stream) recording.stream.destroy();
    if (recording?.audioPath) await fsp.rm(recording.audioPath, { force: true });
    await releaseLiveTranscriber();
    currentRecording = null;
    setStatus("idle", "Ready");
    await dialog.showMessageBox({
      type: "error",
      title: "Could not start recording",
      message: error.message,
      detail: "Check permissions and choose an installed transcription model in Settings.",
    });
    return false;
  }
}

// Calls whose notes are still being written. Recording is free again as soon as the live transcript
// is final, so the next call can start while OpenRouter writes the last one's notes.
const finishingCalls = new Map();

function publishFinishing() {
  const jobs = [...finishingCalls.values()].map(({ startedAt, title, message }) => ({ startedAt, title, message }));
  recorderWindow?.webContents.send("meeting:jobs", jobs);
  rebuildMenu();
}

function quitWhenFinished() {
  if (quitAfterProcessing && !finishingCalls.size && phase === "idle") {
    isQuitting = true;
    app.quit();
  }
}

async function stopRecording({ reason = "manual" } = {}) {
  if (phase !== "recording" || !currentRecording) return false;
  if (reason === "manual") zoomAutoRecording?.manualStopRequested();
  const recording = currentRecording;
  setStatus("stopping", "Finishing live transcript…");
  if (reason === "zoom-auto") {
    notify(`${recording.callApp || "Zoom"} call ended`, "Recording stopped automatically. Finalizing notes…");
  }
  clearTimeout(liveSummaryTimer);
  liveSummaryTimer = null;
  stopCallCoach(recording);

  recording.screenWatcher?.stop();
  recording.callAudio?.stop();
  try {
    await sendRecorderCommand("stop");
    await recording.transcriptionQueue;
    await releaseLiveTranscriber();
    await closeStream(recording.stream);
    recording.endedAt = new Date();
  } catch (error) {
    if (!recording.stream.closed) recording.stream.destroy();
    await releaseLiveTranscriber();
    currentRecording = null;
    setStatus("idle", "Ready — the recording didn't finish cleanly; audio was kept");
    void dialog.showMessageBox({
      type: "error",
      title: "Recording didn't finish cleanly",
      message: error.message,
      detail: `The source audio is safe at:\n${recording.audioPath}`,
    });
    quitWhenFinished();
    return false;
  }

  // The microphone, system audio and live transcriber are free: ready for the next call.
  currentRecording = null;
  setStatus("idle", "Ready");
  const startedAt = recording.startedAt.getTime();
  const job = { startedAt, title: recording.calendar?.title || null, message: "Writing notes…" };
  finishingCalls.set(startedAt, job);
  publishFinishing();
  void finishMeeting(recording, (message) => {
    job.message = message;
    publishFinishing();
  }).finally(() => {
    finishingCalls.delete(startedAt);
    publishFinishing();
    quitWhenFinished();
  });
  return true;
}

// After a call: send its action items (if auto-send is on) and save its notes to Google Drive (if chosen).
async function afterCallIntegrations(meetingId, markdown, title) {
  if (!actionSender) return;
  // The note has to be readable on the Meetings page first.
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const failures = [];
  const sent = await actionSender.autoSend(meetingId).catch((error) => [{ error: error.message }]);
  for (const result of sent) if (result?.error) failures.push(result.error);
  const state = await actionSender.state().catch(() => null);
  if (state?.driveFolder && state.connected.googledrive && markdown) {
    await actionSender.saveNotesToDrive(meetingId, markdown, title).catch((error) => failures.push(`Google Drive: ${error.message}`));
  }
  if (sent.some((result) => result && !result.error) || state?.driveFolder) {
    recorderWindow?.webContents.send("integrations:changed");
    sendToPanels("integrations:changed");
  }
  if (failures.length) notify("Couldn't send everything", failures[0].slice(0, 180));
}

// Everything after the recording itself: speaker names, the AI notes, the note file and Notion.
async function finishMeeting(recording, onProgress) {
  const startedAt = recording.startedAt.getTime();
  try {
    await finishSpeakers(recording);
    await coachStore?.save(path.basename(recording.stem), recording.transcriptSegments, recording.coaching || null).catch((error) => {
      console.error("Couldn't keep the call's timing for the speaking coach:", error.message);
    });
    recording.calendar ||= await lookUpCalendarEvent(recording);
    onProgress("Writing notes…");
    const attendees = recording.calendar?.attendees || [];
    // Slides go beside the note (folder, or the app's own copy for Notion-only calls).
    const stem = path.basename(recording.stem);
    const notionOnly = settings.notesDestination === "notion";
    const noteDirectory = !notionOnly || !notionReady() ? settings.notesDir : path.join(app.getPath("userData"), "library");
    const placed = await placeSlides(recording.slides, noteDirectory, stem).catch((error) => {
      console.error("Couldn't keep the shared slides:", error.message);
      return [];
    });
    const slides = recording.slides.slice(0, placed.length).map((slide, index) => ({ ...slide, image: placed[index] }));
    recording.slideFiles = placed.map((relative) => path.join(noteDirectory, relative));
    const result = await processMeeting({
      ...recording,
      slides,
      title: recording.calendar?.title || "",
      template: templateFor({ chosen: recording.template, setting: settings.noteTemplate, title: recording.calendar?.title || "" }),
      userNotes: [recording.userNotes, ...(recording.voiceNotes || [])].filter((line) => String(line || "").trim()).join("\n"),
      attendees,
      writeNote: !notionOnly || !notionReady(),
      transcript: transcriptText(recording),
      transcriptionProvider:
        recording.transcriptionModel.realtime
          ? recording.transcriptionModel.label
          : undefined,
      // Attendees' names help the notes spell them right.
      settings: attendees.length
        ? { ...settings, vocabulary: vocabularyHint([...settings.dictionaryEntries.map((entry) => entry.term), ...attendees]) }
        : settings,
      onProgress,
    });
    recorderWindow?.webContents.send("meeting:analysis", { ...result.analysis, startedAt });
    void scoreCall(stem, recording).catch((error) => console.error("Couldn't score the call:", error.message));
    if (result.analysis.misheard?.length && dictionarySuggestions) {
      void dictionarySuggestions
        .add(result.analysis.misheard, { meeting: recording.calendar?.title || result.analysis.title || "", dictionary: settings.dictionaryEntries || [] })
        .then((added) => added && settingsWindow && !settingsWindow.isDestroyed() && settingsWindow.webContents.send("dictionary:suggestions-changed"))
        .catch(() => {});
    }
    // Calls that only go to Notion still get a copy on this Mac, so the Meetings page can show them.
    void afterCallIntegrations(stem, result.markdown, recording.calendar?.title || result.analysis?.title || "Meeting notes");
    if (!result.noteWritten) {
      await library.saveCopy(path.basename(recording.stem), result.markdown).catch((error) => {
        console.error("Could not keep a local copy of the meeting:", error);
      });
    }
    libraryChanged();
    if (result.noteWritten) {
      notify(
        "Meeting notes saved",
        notionOnly ? "Notion isn't set up yet, so the note was saved to your folder." : result.notePath,
      );
      recorderWindow?.webContents.send("meeting:saved", { notePath: result.notePath, notion: false, startedAt });
    }
    saveMeetingToNotion(recording, result);
    return true;
  } catch (error) {
    void dialog.showMessageBox({
      type: "error",
      title: "Meeting processing failed",
      message: error.message,
      detail: `The source audio is safe at:\n${recording.audioPath}`,
    });
    return false;
  }
}

async function releaseLiveTranscriber() {
  const model = liveTranscriberModel;
  liveTranscriber = null;
  liveTranscriberModel = null;
  if (model) await transcribers.release(model);
}

const clipboardAccess = {
  snapshot() {
    const formats = clipboard.availableFormats();
    return {
      empty: formats.length === 0,
      text: clipboard.readText(),
      html: clipboard.readHTML(),
      rtf: clipboard.readRTF(),
      image: formats.some((format) => format.startsWith("image/")) ? clipboard.readImage() : null,
    };
  },
  writeText: (text) => {
    muteClipboard();
    clipboard.writeText(text);
  },
  readText: () => clipboard.readText(),
  restore(snapshot) {
    muteClipboard();
    if (snapshot.empty) {
      clipboard.clear();
      return;
    }
    const data = {};
    if (snapshot.text) data.text = snapshot.text;
    if (snapshot.html) data.html = snapshot.html;
    if (snapshot.rtf) data.rtf = snapshot.rtf;
    if (snapshot.image && !snapshot.image.isEmpty()) data.image = snapshot.image;
    clipboard.write(data);
  },
};

async function transcribeDictation(input) {
  const samples = settings.dictationWhisper ? boostQuietSpeech(input) : input;
  const model = activeTranscriptionModel();
  if (!model) throw new Error("No transcription model is installed. Open Settings to download one.");
  if (!model.realtime) {
    const wavPath = path.join(app.getPath("temp"), `meeting-notes-dictation-${Date.now()}.wav`);
    await fsp.writeFile(wavPath, encodeWav(samples), { mode: 0o600 });
    try {
      return await transcribeLocally(wavPath, { ...settings, whisperModel: model.path });
    } finally {
      await fsp.rm(wavPath, { force: true });
    }
  }
  const transcriber = await transcribers.acquire(model);
  try {
    // Phonon-2 and Cohere Transcribe 2 split long audio themselves; the Parakeet worker takes at most 30 s at a time.
    const pieces = model.type === "parakeet" ? splitForTranscription(samples) : [samples];
    const parts = [];
    for (const piece of pieces) parts.push((await transcriber.transcribe(piece)).trim());
    return parts.filter(Boolean).join(" ");
  } finally {
    await transcribers.release(model);
  }
}

function ensureHotkeyHelper() {
  if (hotkeyHelper) return hotkeyHelper;
  hotkeyHelper = new HotkeyHelper({ binaryPath: hotkeyHelperPath(app) });
  hotkeyHelper.on("error", (error) => console.error("Hotkey helper:", error.message));
  // Offline mode: start loading the model while you're still speaking.
  const warmAi = (needed) => () => settings.aiLocal && settings.aiKey && needed() && void localAI?.warm();
  hotkeyHelper.on("down", warmAi(() => settings.dictationCleanup === "ai"));
  hotkeyHelper.on("ask:down", warmAi(() => true));
  hotkeyHelper.on("command:down", warmAi(() => true));
  hotkeyHelper.on("status", () => {
    rebuildMenu();
    publishDictationStatus();
  });
  hotkeyHelper.start();
  dictationOverlay = new DictationOverlay({
    getMicrophoneLabel: () => settings.microphoneLabel,
    // Speech to dictation, Ask or Edit during a call is kept out of the meeting's transcript.
    onCaptureStart: () => {
      if (currentRecording) currentRecording.privateSpeech.push({ start: Date.now() - 300, end: Infinity });
    },
    onCaptureEnd: () => {
      const window = currentRecording?.privateSpeech.at(-1);
      if (window && window.end === Infinity) window.end = Date.now() + 500;
    },
  });
  dictation = new DictationController({
    helper: hotkeyHelper,
    overlay: dictationOverlay,
    transcribe: transcribeDictation,
    // During a call, "action item …", "note …" or "decision …" goes into the call's notes.
    intercept: async (text) => {
      const recording = currentRecording;
      if (!recording || phase !== "recording") return null;
      const command = callNoteCommand(text);
      if (!command) return null;
      recording.voiceNotes.push(command.line);
      recorderWindow?.webContents.send("meeting:voice-note", { startedAt: recording.startedAt.getTime(), line: command.line });
      return command.kind === "action" ? "Action item added to the call" : command.kind === "decision" ? "Decision added to the call" : "Added to the call's notes";
    },
    clean: async (text, focus) => {
      const style = styleFor(focus, { rules: settings.dictationStyleRules, presets: settings.dictationStylePresets });
      const result = await cleanDictation(text, settings, { style: style.instruction, styleName: style.name });
      if (result.fallback) console.warn(`Dictation cleanup fell back to on-device: ${result.fallback}`);
      return result.text;
    },
    clipboard: clipboardAccess,
    getSettings: () => settings,
    preflight: () =>
      voiceAsk?.capturing || commandMode?.busy
        ? "Finish what you're saying first"
        : activeTranscriptionModel()
          ? null
          : "Download a model in Settings first",
  });
  commandMode = new CommandModeController({
    helper: hotkeyHelper,
    overlay: dictationOverlay,
    clipboard: clipboardAccess,
    transcribe: transcribeDictation,
    clean: async (text) => (await cleanDictation(text, { ...settings, dictationCleanup: "light" })).text,
    rewrite: ({ selection, instruction }) => rewriteSelection({ selection, instruction, settings }),
    getSettings: () => settings,
    isBusy: () => dictation?.state !== "idle" || Boolean(voiceAsk?.capturing),
    preflight: () => {
      if (!activeTranscriptionModel()) return "Download a model in Settings first";
      if (!settings.aiKey) return "Editing by voice needs AI: add a key or on-device model in Settings";
      return null;
    },
  });
  hotkeyHelper.on("escape", () => {
    if (askCard?.visible && !voiceAsk?.capturing && voiceAsk?.state === "idle") {
      prepAbort?.abort();
      askCard.hide();
    }
  });
  hotkeyHelper.on("grab:down", () => void grabScreenText());
  hotkeyHelper.on("clipboard:down", () => void toggleClipboardPicker());
  hotkeyHelper.on("save:down", () => void saveFromShortcut());
  hotkeyHelper.on("record:down", () => void screenRecorder?.toggle());
  hotkeyHelper.on("pasteboard", (message) => void recordCopy(message));
  hotkeyHelper.on("suggest:down", () => {
    if (dictation?.state !== "idle" || voiceAsk?.capturing || commandMode?.busy) return;
    void suggestNow();
  });
  commandMode.on("result", ({ instruction, after, app }) => {
    console.log(`Command mode in ${app || "unknown app"}: ${instruction}`);
    remember({ text: after, app, kind: "edit", instruction });
  });
  commandMode.on("error", (error) => console.error("Command mode failed:", error.message));
  ensureAskCard();
  voiceAsk = new VoiceAskController({
    helper: hotkeyHelper,
    overlay: dictationOverlay,
    card: askCard,
    transcribe: transcribeDictation,
    clean: async (text) => (await cleanDictation(text, { ...settings, dictationCleanup: "light" })).text,
    // During a call, a spoken question gets live help; otherwise it asks your meetings.
    answer: (request) => (currentRecording && phase === "recording" ? liveHelp(request) : answerQuestion(request)),
    isLive: () => Boolean(currentRecording && phase === "recording"),
    getSettings: () => settings,
    isBusy: () => dictation?.state !== "idle" || Boolean(commandMode?.busy),
    preflight: () => {
      if (!activeTranscriptionModel()) return "Download a model in Settings first";
      if (!settings.aiKey) return "Ask needs AI: add a key or on-device model in Settings";
      return null;
    },
  });
  dictation.on("result", ({ text, app, secure }) => {
    rebuildMenu();
    // Never keep what was dictated into a password field.
    if (!secure) remember({ text, app, kind: "dictation" });
    void usageStats?.recordDictation(text).then(() => recorderWindow?.webContents.send("dashboard:changed"));
  });
  dictation.on("delivery", ({ delivery, focus }) =>
    console.log(
      `Dictation ${delivery} → ${focus?.app || "unknown app"} (${focus?.bundleId || "?"}) role=${focus?.role || "none"} editable=${focus?.editable} chromium=${focus?.chromium} focusFound=${focus?.focusFound}`,
    ),
  );
  dictation.on("error", (error) => console.error("Dictation failed:", error.message));
  return hotkeyHelper;
}

function dictationStatus() {
  return {
    enabled: Boolean(settings?.dictationEnabled),
    running: Boolean(hotkeyHelper?.child),
    accessibility: hotkeyHelper?.status.accessibility ?? null,
    tap: hotkeyHelper?.status.tap ?? null,
    hotkeyLabel: hotkeyLabel(settings?.dictationHotkey),
  };
}

function publishDictationStatus() {
  sendToPanels("dictation:status", dictationStatus());
}

async function syncDictation() {
  syncClipboardTools();
  if (!settings.dictationEnabled && !settings.voiceAskEnabled && !settings.commandModeEnabled && !settings.liveHelpEnabled) {
    hotkeyHelper?.setHotkey(null);
    hotkeyHelper?.setHotkey(null, "ask");
    hotkeyHelper?.setHotkey(null, "command");
    hotkeyHelper?.setHotkey(null, "suggest");
    await transcribers.keepWarm(null).catch((error) => console.error(error));
    publishDictationStatus();
    return;
  }
  const helper = ensureHotkeyHelper();
  helper.setHotkey(settings.dictationEnabled ? settings.dictationHotkey : null);
  helper.setHotkey(settings.voiceAskEnabled ? settings.askHotkey : null, "ask");
  helper.setHotkey(settings.commandModeEnabled ? settings.commandHotkey : null, "command");
  helper.setHotkey(settings.liveHelpEnabled ? settings.liveHelpHotkey : null, "suggest");
  void dictationOverlay.preload();
  const model = activeTranscriptionModel();
  transcribers
    .keepWarm(model?.realtime ? model : null)
    .catch((error) => console.error("Could not preload the dictation model:", error.message));
  publishDictationStatus();
}

function updateMenuItems() {
  const state = updater?.state;
  if (!state?.supported) return [];
  if (state.state === "ready") {
    return [
      {
        label: phase === "idle" ? `Restart to Update to ${state.version}` : `Update ${state.version} installs after this call`,
        enabled: phase === "idle",
        click: () => installUpdate(),
      },
    ];
  }
  if (state.state === "downloading") return [{ label: `Downloading update ${state.version || ""}… ${state.percent || 0}%`, enabled: false }];
  return [{ label: "Check for Updates…", enabled: state.state !== "checking", click: () => void updater.check() }];
}

function installUpdate() {
  if (phase !== "idle") return false;
  isQuitting = true;
  return updater.install();
}

// The menu bar at the top of the screen while the app is in front. No Reload or developer tools, so
// nothing can interrupt a recording.
function buildAppMenu() {
  return Menu.buildFromTemplate([
    {
      label: "Ember",
      submenu: [
        { label: "About Ember", click: () => app.showAboutPanel() },
        { type: "separator" },
        { label: "Settings…", accelerator: "Command+,", click: () => void showSettingsWindow() },
        { label: "Check for Updates…", click: () => void updater?.check?.() },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide", label: "Hide Ember" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { label: "Quit Ember", accelerator: "Command+Q", click: () => void quitGracefully() },
      ],
    },
    { role: "editMenu" },
    {
      label: "Meeting",
      submenu: [
        {
          label: "Start Recording",
          enabled: phase === "idle",
          click: () => {
            zoomAutoRecording?.manualStartRequested();
            void startRecording({ origin: "manual" });
          },
        },
        {
          label: "Start In-Person Meeting",
          enabled: phase === "idle",
          click: () => {
            zoomAutoRecording?.manualStartRequested();
            void startRecording({ origin: "manual", inPerson: true });
          },
        },
        { label: "Stop Recording", enabled: phase === "recording", click: () => void stopRecording({ reason: "manual" }) },
        { type: "separator" },
        { label: "Grab Text from Screen", click: () => void grabScreenText() },
        { label: "Save Link from Browser or Clipboard", click: () => void saveFromShortcut() },
        {
          label: "Saved",
          click: () => {
            showControlsWindow();
            recorderWindow?.webContents.send("app:open-page", "saved");
          },
        },
        {
          label: "Clipboard History",
          click: () => {
            showControlsWindow();
            recorderWindow?.webContents.send("app:open-page", "clipboard");
          },
        },
      ],
    },
    {
      role: "windowMenu",
      submenu: [
        { role: "minimize" },
        { role: "zoom" },
        { type: "separator" },
        { label: "Ember", accelerator: "Command+0", click: () => showControlsWindow() },
        { role: "front" },
      ],
    },
  ]);
}

async function quitGracefully() {
  quitAfterProcessing = true;
  if (phase === "recording") {
    await stopRecording({ reason: "quit" });
    return;
  }
  // Notes still being written finish first.
  if (finishingCalls.size) {
    notify("Quitting after your notes are written", `${finishingCalls.size} ${finishingCalls.size === 1 ? "call is" : "calls are"} still being finished.`);
    return;
  }
  isQuitting = true;
  app.quit();
}

async function createRecorderWindow() {
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ["screen"] });
      if (!sources[0]) throw new Error("No macOS display was available for audio capture.");
      callback({ video: sources[0], audio: "loopback" });
    } catch (error) {
      console.error("Display media request failed:", error.message);
      callback({});
    }
  });

  recorderWindow = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 940,
    minHeight: 620,
    show: false,
    resizable: true,
    title: "Ember",
    ...WINDOW_CHROME,
    // Inside the floating sidebar panel.
    trafficLightPosition: { x: 26, y: 27 },
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  await recorderWindow.loadFile(path.join(RENDERER_DIR, "index.html"));
  recorderWindow.on("close", (event) => {
    if (isQuitting) return;
    event.preventDefault();
    recorderWindow.hide();
  });
  recorderWindow.webContents.send("app:state", { phase, message: statusMessage });
  publishPermissionState();
  publishZoomAutomationState();
}

async function refreshRuntimeSettings() {
  transcriptionModels = await detectTranscriptionModels(modelCandidates(), {
    isInstalling: (id) => modelManager.isBusy(id),
  });
  const persisted = settingsStore.runtime();
  if (!persisted.transcriptionModelId && transcriptionModels.length) {
    persisted.transcriptionModelId =
      transcriptionModels.find((model) => model.realtime)?.id || transcriptionModels[0].id;
  }
  settings = getSettings(persisted);
  await applyAiTarget();
  await refreshDictionary();
  const activeModel = activeTranscriptionModel();
  if (activeModel?.type === "whisper") settings.whisperModel = activeModel.path;
  await fsp.mkdir(settings.notesDir, { recursive: true, mode: 0o700 });
  rebuildMenu();
  zoomAutoRecording?.settingsChanged();
  if (settings.speakerSeparation) void ensureVoiceModel();
  syncPrep();
  syncDigest();
  syncKnowledge();
  void syncDictation();
}

// The installed on-device model the user picked, or null while it's missing or still downloading.
async function localModelPath() {
  const entry = AI_CATALOG.find((candidate) => candidate.id === settings?.localAiModelId);
  if (!entry || !aiModels || aiModels.isBusy(entry.id)) return null;
  const target = catalogTargetPath(entry, AI_MODELS_DIR);
  return fs.existsSync(path.join(target, "config.json")) && fs.existsSync(path.join(target, "model.safetensors")) ? target : null;
}

// Where the AI features send requests. Offline mode never falls back to OpenRouter.
async function applyAiTarget() {
  if (settings.aiProvider === "local") {
    const ready = Boolean(localAI && (await localModelPath()) && (await aiModels.mlxPython()));
    settings.aiLocal = true;
    settings.aiEndpoint = ready ? await localAI.endpoint() : null;
    settings.aiKey = ready ? localAI.token : "";
  } else {
    settings.aiLocal = false;
    settings.aiEndpoint = null;
    settings.aiKey = settings.openRouterKey;
    localAI?.stop();
  }
}

async function aiModelState() {
  const python = aiModels ? await aiModels.mlxPython() : null;
  return {
    selectedId: settings?.localAiModelId,
    runtime: Boolean(python),
    runtimeShared: Boolean(python && python.includes("phonon-venv")),
    models: await Promise.all(
      AI_CATALOG.map(async (entry) => {
        const target = catalogTargetPath(entry, AI_MODELS_DIR);
        return {
          id: entry.id,
          label: entry.label,
          source: entry.source,
          sizeLabel: entry.sizeLabel,
          detail: entry.detail,
          installed: !aiModels?.isBusy(entry.id) && fs.existsSync(path.join(target, "model.safetensors")),
          progress: aiModels?.status(entry.id) || null,
        };
      }),
    ),
  };
}

async function listOpenRouterModels() {
  if (openRouterModelsCache && Date.now() - openRouterModelsCache.loadedAt < 10 * 60 * 1000) {
    return openRouterModelsCache.models;
  }
  const response = await fetch("https://openrouter.ai/api/v1/models", {
    headers: settings.openRouterKey
      ? { Authorization: `Bearer ${settings.openRouterKey}` }
      : undefined,
  });
  if (!response.ok) throw new Error(`OpenRouter model list failed (${response.status}).`);
  const payload = await response.json();
  const models = (payload.data || [])
    .filter((model) => model.id && model.name)
    .map((model) => ({
      id: model.id,
      name: model.name,
      provider: model.id.split("/")[0],
      contextLength: model.context_length || null,
    }))
    .sort((left, right) => left.name.localeCompare(right.name));
  openRouterModelsCache = { loadedAt: Date.now(), models };
  return models;
}

ipcMain.handle("recording:append-chunk", async (_event, chunk) => {
  if (!["starting", "recording", "stopping"].includes(phase)) {
    throw new Error("No writable recording is active.");
  }
  const stream = currentRecording?.stream;
  if (!stream || stream.destroyed) throw new Error("The audio file stream is not available.");
  await new Promise((resolve, reject) => {
    stream.write(Buffer.from(chunk), (error) => (error ? reject(error) : resolve()));
  });
  return true;
});

ipcMain.handle(
  "transcription:append-pcm",
  async (_event, { source, samples: chunk, startedAt, endedAt }) => {
    const recording = currentRecording;
    if (
      !recording ||
      !liveTranscriber ||
      !["starting", "recording", "stopping"].includes(phase)
    ) {
      return false;
    }
    if (source !== "microphone" && source !== "system") {
      throw new Error("Unknown live transcription audio source.");
    }
    const samples = new Float32Array(chunk);
    // Your microphone while you were dictating or asking privately isn't part of the call.
    if (source === "microphone" && recording.privateSpeech.some((window) => endedAt > window.start && startedAt < window.end)) return false;
    recording.transcriptionQueue = recording.transcriptionQueue.then(async () => {
      const seconds = samples.length / 16000;
      // The other side's voice print is taken alongside transcription, to tell people apart.
      // In a room the microphone hears everyone; on a call it's you, and that's how your voice is learned.
      const roomVoice = recording.inPerson && source === "microphone";
      const learnSelf = source === "microphone" && !recording.inPerson && voiceEmbedder && recording.speakerTracker && seconds >= 2;
      const wantsVoice = (source === "system" || roomVoice || learnSelf) && voiceEmbedder && recording.speakerTracker && seconds >= 1;
      const [rawText, embedding] = await Promise.all([
        liveTranscriber.transcribe(samples),
        wantsVoice ? voiceEmbedder.embed(samples).catch(() => null) : null,
      ]);
      const text = applyDictionary(rawText.trim(), settings.dictionaryEntries);
      if (!text) return;
      const zoomSpeaker =
        source === "system" ? zoomObserver?.resolveSpeaker({ startedAt, endedAt }) : null;
      let voiceLabel = null;
      if (embedding && learnSelf) {
        const print = normalize(embedding);
        const self = recording.selfVoice;
        self.sum = self.sum ? self.sum.map((value, index) => value + print[index] * seconds) : print.map((value) => value * seconds);
        self.seconds += seconds;
      } else if (embedding && roomVoice) {
        voiceLabel = recording.speakerTracker.add(embedding, seconds);
      } else if (embedding && zoomSpeaker) {
        const voice = recording.zoomVoices.get(zoomSpeaker) || { sum: new Array(embedding.length).fill(0), seconds: 0 };
        const print = normalize(embedding);
        voice.sum = voice.sum.map((value, index) => value + print[index] * seconds);
        voice.seconds += seconds;
        recording.zoomVoices.set(zoomSpeaker, voice);
      } else if (embedding) {
        voiceLabel = recording.speakerTracker.add(embedding, seconds);
      }
      // A stretch too short to judge in a room continues with whoever spoke last.
      if (recording.inPerson && source === "microphone" && !voiceLabel) voiceLabel = recording.lastRoomVoice || null;
      if (recording.inPerson && source === "microphone" && voiceLabel) recording.lastRoomVoice = voiceLabel;
      const segment = {
        text,
        source,
        speaker:
          (voiceLabel && recording.speakerTracker.displayName(voiceLabel)) ||
          segmentSpeaker({
            source,
            configuredSpeakerName: recording.speakerName,
            zoomSpeaker,
          }),
        voiceLabel,
        timestamp: formatElapsed(recording.startedAt, startedAt),
        // For the speaking coach: seconds from the start of the call, and whether it was you.
        you: source === "microphone" && !recording.inPerson,
        start: startedAt ? Math.max(0, (Number(startedAt) - recording.startedAt.getTime()) / 1000) : undefined,
        end: endedAt ? Math.max(0, (Number(endedAt) - recording.startedAt.getTime()) / 1000) : undefined,
      };
      recording.transcriptSegments.push(segment);
      recorderWindow?.webContents.send("meeting:transcript", segment);
      scheduleLiveSummary();
      const moment = coachSegment(recording);
      void maybeNudge(moment.tip ? { trigger: moment.tip } : {});
    });
    await recording.transcriptionQueue;
    return true;
  },
);

// The notes template for the call in progress ("auto" follows the setting and the calendar title).
ipcMain.handle("meeting:template", async (_event, id) => {
  if (!currentRecording) return null;
  currentRecording.template = TEMPLATES.some((template) => template.id === id) ? id : "auto";
  return currentRecording.template;
});
ipcMain.handle("templates:list", () => TEMPLATES.map(({ id, label, sections }) => ({ id, label, sections })));

// What you type in "Your notes" during a call; expanded with the transcript when it ends.
ipcMain.handle("meeting:user-notes", async (_event, text) => {
  if (!currentRecording) return false;
  currentRecording.userNotes = String(text || "").slice(0, 20000);
  return true;
});

ipcMain.handle("app:start-recording", async (_event, options) => {
  zoomAutoRecording?.manualStartRequested();
  return startRecording({ origin: "manual", inPerson: Boolean(options?.inPerson) });
});
ipcMain.handle("app:stop-recording", async () => stopRecording({ reason: "manual" }));
ipcMain.handle("app:hide-controls", () => recorderWindow?.hide());
ipcMain.handle("permissions:request", async () => requestRequiredPermissions({ showResult: true }));
ipcMain.handle("onboarding:permissions", async () => currentPermissions());
ipcMain.handle("onboarding:request-permission", async (_event, kind) => {
  if (!PRIVACY_PANES[kind]) throw new Error("Unknown permission.");
  return requestPermission(kind);
});
ipcMain.handle("onboarding:suggested-name", async () => suggestedName());
// Onboarding's coach practice: a short talk, transcribed on this Mac and scored like a call.
let practicing = false;
ipcMain.handle("practice:start", async () => {
  if (!activeTranscriptionModel()) throw new Error("Install a transcription model first; it's on the Transcription step.");
  if (practicing || (dictation && dictation.state !== "idle") || voiceAsk?.capturing || commandMode?.busy) throw new Error("Finish what you're saying first.");
  ensureHotkeyHelper();
  practicing = true;
  try {
    await dictationOverlay.startCapture();
  } catch (error) {
    practicing = false;
    throw error;
  }
  return true;
});
ipcMain.handle("practice:stop", async () => {
  if (!practicing) return null;
  practicing = false;
  const samples = await dictationOverlay.stopCapture({ tailMs: 200 });
  const text = (await transcribeDictation(samples)).replace(/\s+/g, " ").trim();
  return practiceStats(applyDictionary(text, settings.dictionaryEntries), samples);
});
ipcMain.handle("practice:cancel", () => {
  if (!practicing) return false;
  practicing = false;
  dictationOverlay?.cancelCapture();
  return true;
});

ipcMain.handle("onboarding:finish", async () => {
  await settingsStore.save({ onboardingCompleted: true, whatsNewSeen: WHATS_NEW_VERSION });
  await refreshRuntimeSettings();
  onboardingWindow?.close();
  showControlsWindow();
  return true;
});
ipcMain.handle("settings:open", async (_event, section) => showSettingsWindow(section));
ipcMain.handle("notes:open-folder", async () => shell.openPath(settings.notesDir));
ipcMain.handle("notes:open-note", async (_event, notePath) => {
  // Links the windows may open: Notion pages, the Notion and Composio sign-in pages, and OpenRouter keys.
  if (/^https:\/\/((www\.)?notion\.so|app\.notion\.com|(dashboard|connect)\.composio\.dev|openrouter\.ai)\//.test(String(notePath || ""))) {
    return shell.openExternal(String(notePath));
  }
  const resolved = path.resolve(String(notePath || ""));
  if (!resolved.startsWith(path.resolve(settings.notesDir) + path.sep) || !resolved.endsWith(".md")) {
    throw new Error("That note isn't in your notes folder.");
  }
  return shell.openPath(resolved);
});
ipcMain.handle("settings:get", async () => {
  const {
    openRouterKey: _openRouterKey,
    openAiKey: _openAiKey,
    groqKey: _groqKey,
    aiKey: _aiKey,
    aiEndpoint: _aiEndpoint,
    ...publicSettings
  } = settings;
  return {
    ...settingsStore.publicState(),
    ...publicSettings,
    aiReady: Boolean(settings.aiKey),
    ...loginItemState(),
    transcriptionModels,
  };
});
ipcMain.handle("settings:choose-notes-folder", async () => {
  const result = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow() || settingsWindow || recorderWindow, {
    title: "Choose where Ember are saved",
    defaultPath: settings.notesDir,
    properties: ["openDirectory", "createDirectory"],
  });
  return result.canceled ? null : result.filePaths[0];
});
// Open at login, through macOS's login items service (SMAppService). The older API Electron used
// by default is ignored on macOS 13 and up. macOS may ask you to allow it in Login Items.
const LOGIN_ITEM = { type: "mainAppService" };

function loginItemState() {
  const status = app.getLoginItemSettings(LOGIN_ITEM).status || "not-registered";
  return { launchAtLogin: status === "enabled" || status === "requires-approval", loginItemStatus: status };
}

function setLaunchAtLogin(on) {
  try {
    app.setLoginItemSettings({ ...LOGIN_ITEM, openAtLogin: Boolean(on) });
  } catch (error) {
    console.error("Couldn't change Open at login:", error.message);
  }
  // Clear an entry left by the older API, so the app isn't started twice.
  if (!on && app.getLoginItemSettings().openAtLogin) app.setLoginItemSettings({ openAtLogin: false });
}

// Turned on with the older API (Meeting Notes 1.9 and before): move it to the login items service.
function migrateLoginItem() {
  if (!app.isPackaged) return;
  const legacy = app.getLoginItemSettings();
  if (legacy.openAtLogin && app.getLoginItemSettings(LOGIN_ITEM).status !== "enabled") {
    app.setLoginItemSettings({ openAtLogin: false });
    setLaunchAtLogin(true);
  }
}

// Whether macOS started the app at login, so it can wait in the menu bar. macOS doesn't always say,
// so a launch within two minutes of the login session starting counts too.
function openedAtLogin() {
  if (app.getLoginItemSettings().wasOpenedAtLogin) return true;
  if (!loginItemState().launchAtLogin) return false;
  try {
    const pid = require("node:child_process").execFileSync("/usr/bin/pgrep", ["-xu", String(process.getuid()), "loginwindow"], { timeout: 1000 }).toString().trim().split("\n")[0];
    const seconds = Number(require("node:child_process").execFileSync("/bin/ps", ["-o", "etimes=", "-p", pid], { timeout: 1000 }).toString().trim());
    return Number.isFinite(seconds) && seconds < 120;
  } catch {
    return false;
  }
}

ipcMain.handle("settings:open-login-items", async () => {
  await shell.openExternal("x-apple.systempreferences:com.apple.LoginItems-Settings.extension");
  return true;
});
ipcMain.handle("settings:save", async (_event, update) => {
  if (typeof update.launchAtLogin === "boolean") {
    setLaunchAtLogin(update.launchAtLogin);
    const { launchAtLogin: _launchAtLogin, ...rest } = update;
    update = rest;
    if (!Object.keys(update).length) {
      return { ...settingsStore.publicState(), aiReady: Boolean(settings.aiKey), aiLocal: settings.aiLocal, ...loginItemState(), transcriptionModels };
    }
  }
  if (phase !== "idle") throw new Error("Stop the current recording before changing settings.");
  const sameKey = (left, right) =>
    left && right && left.keyCode === right.keyCode && [...left.modifiers].sort().join() === [...right.modifiers].sort().join();
  const shortcuts = {
    dictationHotkey: settings.dictationHotkey,
    askHotkey: settings.askHotkey,
    commandHotkey: settings.commandHotkey,
    liveHelpHotkey: settings.liveHelpHotkey,
    grabHotkey: settings.grabHotkey,
    clipboardHotkey: settings.clipboardHotkey,
    saveHotkey: settings.saveHotkey,
    recordHotkey: settings.recordHotkey,
  };
  for (const name of Object.keys(shortcuts)) {
    if (!update[name]) continue;
    const next = normalizeHotkey(update[name]);
    if (Object.entries(shortcuts).some(([other, current]) => other !== name && sameKey(next, current))) {
      throw new Error("Dictation, Ask, Edit, Live help, Grab text, Clipboard history, Save link and Record screen each need their own shortcut.");
    }
  }
  if (
    update.transcriptionModelId &&
    !transcriptionModels.some((model) => model.id === update.transcriptionModelId)
  ) {
    throw new Error("The selected transcription model is no longer available.");
  }
  if (
    update.notionDataSourceId?.trim() &&
    !/^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(update.notionDataSourceId.trim())
  ) {
    throw new Error("The Notion data source ID should be a 32-character ID such as 1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d.");
  }
  const notesDirBefore = settings.notesDir;
  const state = await settingsStore.save(update);
  await refreshRuntimeSettings();
  if (settings.notesDir !== notesDirBefore) libraryChanged();
  return { ...state, aiReady: Boolean(settings.aiKey), aiLocal: settings.aiLocal, ...loginItemState(), transcriptionModels };
});
function recordingStem() {
  return currentRecording ? path.basename(currentRecording.stem) : null;
}
ipcMain.handle("library:list", async () => library.list());
ipcMain.handle("library:search", async (_event, query) => library.search(query));
ipcMain.handle("library:get", async (_event, id) => library.get(id));
ipcMain.handle("library:update", async (_event, id, changes) => {
  const meta = await library.update(id, changes);
  libraryChanged();
  return meta;
});
ipcMain.handle("library:remove", async (_event, id) => {
  if (id === recordingStem()) throw new Error("That call is still recording.");
  await library.remove(id);
  await coachStore?.remove(id).catch(() => {});
  libraryChanged();
  return true;
});
// Action items across your meetings, and ticking them off in the note.
ipcMain.handle("actions:list", async () =>
  (await library.actionItems()).map((item) => ({ ...item, mine: isMe(item.owner, settings.speakerName) })),
);
ipcMain.handle("actions:set", async (_event, id, index, done) => {
  await library.setActionDone(String(id), Number(index), Boolean(done));
  // Same in Linear, Notion or Reminders, if the item was sent there.
  void actionSender?.syncDone(String(id), Number(index), Boolean(done)).catch((error) => notify("Couldn't update it everywhere", error.message.slice(0, 180)));
  libraryChanged();
  recorderWindow?.webContents.send("dashboard:changed");
  return true;
});
// The speaking coach for one call, and for this week's calls together.
ipcMain.handle("coach:get", async (_event, id) => {
  const meeting = await library.get(id);
  return meeting ? coachStore.statsFor(meeting, { you: settings.speakerName }) : null;
});
ipcMain.handle("coach:week", async () => {
  const weekAgo = Date.now() - 7 * 86_400_000;
  const recent = (await library.list()).meetings.filter((meeting) => meeting.startedAt >= weekAgo).slice(0, 40);
  const stats = [];
  for (const summary of recent) {
    const meeting = await library.get(summary.id).catch(() => null);
    if (meeting) stats.push(await coachStore.statsFor(meeting, { you: settings.speakerName }));
  }
  return combineStats(stats);
});
ipcMain.handle("library:create-folder", async (_event, name) => {
  const folder = await library.createFolder(name);
  libraryChanged();
  return folder;
});
ipcMain.handle("library:rename-folder", async (_event, id, name) => {
  const folder = await library.renameFolder(id, name);
  libraryChanged();
  return folder;
});
ipcMain.handle("library:delete-folder", async (_event, id) => {
  await library.deleteFolder(id);
  libraryChanged();
  return true;
});
const askRequests = new Map();
async function askScopeIds(scope = {}) {
  if (scope.kind === "meeting") return [String(scope.id)];
  if (scope.kind !== "folder" && scope.kind !== "unfiled") return null;
  const { meetings, folders } = await library.list();
  const known = new Set(folders.map((folder) => folder.id));
  return meetings
    .filter((meeting) => (scope.kind === "folder" ? meeting.folderId === scope.id : !meeting.folderId || !known.has(meeting.folderId)))
    .map((meeting) => meeting.id);
}
// Knowledge base passages for a question, numbered for citing, or nothing when it's off or empty.
// Passages from your knowledge base folders and connected MCP sources. Sources only ever receive
// sourceQuery (your own question), never call transcript.
async function knowledgeFor(query, limit = 6, sourceQuery = query) {
  if (!settings.knowledgeEnabled) return { text: "", sources: {} };
  const local = settings.knowledgeFolders?.length && knowledgeBase ? knowledgeBase.search(query, { limit }) : [];
  const external = knowledgeSources ? await knowledgeSources.search(sourceQuery).catch(() => []) : [];
  return knowledgeBlock([...local, ...external]);
}

// Answers a question about past meetings, streaming the reply through onDelta.
async function answerQuestion({ question, history = [], scope = { kind: "all" }, signal, onDelta }) {
  const text = String(question || "").trim().slice(0, 2000);
  if (!text) throw new Error("Type a question first.");
  if (!settings.aiKey) throw new Error("Ask needs AI. Add an OpenRouter key or download an on-device model in Settings → AI notes.");
  const meetings = await library.corpus(await askScopeIds(scope));
  const knowledge = await knowledgeFor(text);
  if (!meetings.length && !knowledge.text) {
    throw new Error(scope?.kind === "meeting" ? "This meeting has no notes on this Mac to ask about." : "There are no meeting notes here to ask about yet.");
  }
  const answer = await streamCompletion({
    ...aiTarget(settings),
    messages: buildMessages({
      meetings,
      question: text,
      history: Array.isArray(history) ? history : [],
      speakerName: settings.speakerName,
      knowledge: knowledge.text,
    }),
    signal,
    onDelta,
  });
  return { text: answer, meetingCount: meetings.length, sources: knowledge.sources };
}

// Live help during a call: the call so far, your knowledge base and earlier calls with these people.
async function liveHelp({ question, history = [], signal, onDelta }) {
  const recording = currentRecording;
  if (!recording) return answerQuestion({ question, history, signal, onDelta });
  const text = String(question || "").trim().slice(0, 2000);
  if (!text) throw new Error("Type a question first.");
  if (!settings.aiKey) throw new Error("Live help needs AI. Add an OpenRouter key or download an on-device model in Settings → AI notes.");
  const transcript = transcriptText(recording);
  const knowledge = await knowledgeFor(`${text}\n${transcript.slice(-800)}`, 6, text);
  const earlier = await earlierCallsFor(recording);
  const answer = await streamCompletion({
    ...aiTarget(settings),
    messages: liveHelpMessages({
      question: text,
      transcript,
      notes: recording.liveAnalysis || null,
      onScreen: recording.slides.at(-1)?.text || "",
      knowledge: knowledge.text,
      earlier,
      speakerName: settings.speakerName,
      vocabulary: settings.vocabulary,
      history: Array.isArray(history) ? history : [],
    }),
    signal,
    onDelta,
  });
  return { text: answer, sources: knowledge.sources, live: true };
}

// Earlier calls in the same series, or with the same people, for live help and tips.
async function earlierCallsFor(recording) {
  const corpus = await library.corpus();
  const attendees = recording.calendar?.attendees || [];
  const series = recording.calendar?.recurring ? seriesMeetings(corpus, { ...recording.calendar, start: recording.startedAt.getTime() }) : [];
  const withPeople = attendees.length ? pastMeetingsWith(corpus, attendees, { before: recording.startedAt.getTime(), limit: 3 }) : [];
  return [...series, ...withPeople.filter((meeting) => !series.includes(meeting))].slice(0, 4);
}

// Tips during calls: a check now and then, and a card only when there's something worth saying.
let nudgeInFlight = false;
let nudgeHideTimer = null;
let currentNudge = null;
const NUDGE_VISIBLE_MS = 30_000;

// trigger: "question" or "objection" when the other side just asked or pushed back, the moment a tip helps most.
async function maybeNudge({ trigger = null } = {}) {
  const recording = currentRecording;
  if (!recording?.nudges || nudgeInFlight || phase !== "recording") return;
  if (settings.liveNudges === false || !settings.aiKey || !callCoachingOn(settings, recording)) return;
  await tipFeedback?.load();
  recording.nudges.setFrequency(tipFeedback ? tipFeedback.adjustedFrequency(settings.liveNudgeFrequency) : settings.liveNudgeFrequency);
  const transcript = transcriptText(recording);
  const words = transcript.split(/\s+/).filter(Boolean).length;
  if (!(trigger ? recording.nudges.dueForEvent() : recording.nudges.due(words))) return;
  // Never over something you're using, and never while you're sharing your screen in Zoom.
  if (askCard?.visible || zoomState?.screenSharing) return;
  if ((dictation && dictation.state !== "idle") || voiceAsk?.capturing || commandMode?.busy) return;
  recording.nudges.checked(words);
  nudgeInFlight = true;
  try {
    // Only this Mac's knowledge base folders: connected MCP sources are only ever sent your own questions. The
    // search is led by what they just said, the call's goal and the checklist points still open, and prefers
    // playbooks, objection handling and battlecards.
    const coach = recording.coach?.summary();
    const query = knowledgeQuery({ segments: recording.transcriptSegments, goal: coach?.goal, items: coach?.items || [], covered: coach?.covered || [] }) || transcript.slice(-1500);
    const local = settings.knowledgeEnabled && settings.knowledgeFolders?.length && knowledgeBase ? knowledgeBase.search(query, { limit: 6, maxChars: 6500, prefer: PLAYBOOK_WORDS }) : [];
    const knowledge = knowledgeBlock(local);
    const [system, user] = nudgeMessages({
      transcript,
      notes: recording.liveAnalysis || null,
      onScreen: recording.slides.at(-1)?.text || "",
      knowledge: knowledge.text,
      earlier: await earlierCallsFor(recording),
      speakerName: settings.speakerName,
      vocabulary: settings.vocabulary,
      shown: recording.nudges.shown,
      goal: coach?.goal || "",
      openPoints: (coach?.items || []).filter((item) => !coach.covered.includes(item.id)).map((item) => item.label),
      feedback: tipFeedback?.promptHint() || "",
      trigger,
      coaching: modePrompt(modeFor(recording.coach?.mode?.id || settings.coachMode), "tips"),
    });
    const raw = await callOpenAiCompatible({
      ...aiTarget(settings),
      system: system.content,
      user: user.content,
      headers: { "HTTP-Referer": "https://local.meetingnotes", "X-Title": "Ember" },
      signal: AbortSignal.timeout(20_000),
      extraBody: { provider: { sort: "latency" } },
    });
    const tip = parseNudge(raw);
    // The call may have ended, or you may have opened the card, while the model was thinking.
    if (!tip || currentRecording !== recording || !callCoachingOn(settings, recording) || askCard?.visible || recording.nudges.isRepeat(tip.text)) return;
    recording.nudges.record(tip.text);
    const sources = Object.fromEntries(Object.entries(knowledge.sources).filter(([id]) => tip.cite.includes(id)));
    const cited = tip.cite.filter((id) => !id.startsWith("kb:")).map((id) => `[[${id}]]`).join(" ");
    await showTip({ ...tip, kind: Object.keys(sources).length && tip.kind === "other" ? "knowledge" : tip.kind }, { text: [tip.text, cited].filter(Boolean).join(" "), sources });
  } catch (error) {
    console.error("Call tip check failed:", error.message);
  } finally {
    nudgeInFlight = false;
  }
}

/** Shows a tip in the floating card, and hides it again after a while unless you're using it. */
async function showTip(tip, { text = tip.text, sources = {}, fromKnowledge = false } = {}) {
  currentNudge = tip;
  const card = ensureAskCard();
  await card.show({ kind: "nudge", question: tip.title, text, status: "done", sources, fromKnowledge });
  clearTimeout(nudgeHideTimer);
  nudgeHideTimer = setTimeout(() => {
    if (askCard?.state.kind === "nudge" && askCard.visible) askCard.hide();
  }, NUDGE_VISIBLE_MS);
}

// Live coaching for the call: delivery cues, the goal and checklist, cues from your knowledge base and time nudges,
// shown on the coach chip and the live view. See call-coach.js.
let coachTimer = null;
const COACH_TICK_MS = 5_000;

function coachAi(system, user) {
  return callOpenAiCompatible({
    ...aiTarget(settings),
    system,
    user,
    headers: { "HTTP-Referer": "https://local.meetingnotes", "X-Title": "Ember" },
    signal: AbortSignal.timeout(settings.aiLocal ? 60_000 : 25_000),
    extraBody: { provider: { sort: "latency" } },
  });
}

function knowledgeSearch() {
  return settings.knowledgeEnabled && settings.knowledgeFolders?.length && knowledgeBase ? (query, options) => knowledgeBase.search(query, options) : null;
}

function ensureCoachChip() {
  if (coachChip) return coachChip;
  coachChip = new CoachChip();
  coachChip.on("action", (name, value) => void coachChipAction(name, value));
  return coachChip;
}

function publishCoach(recording) {
  if (!recording?.coach || currentRecording !== recording) return;
  const state = recording.coach.state();
  recorderWindow?.webContents.send("coach:state", state);
  // The chip is for the goal and the delivery cues; with both off there's nothing for it to show.
  if (settings.coachChip === false || recording.coachHidden || (settings.coachCues === false && settings.callGoals === false)) {
    if (coachChip?.visible) coachChip.hide();
    return;
  }
  if (coachChip?.visible) coachChip.update(state);
  else void ensureCoachChip().show(state);
}

function startCallCoach(recording) {
  if (!callCoachingOn(settings, recording)) return;
  if (settings.coachCues === false && settings.callGoals === false && settings.knowledgeCues === false) return;
  const coach = new CallCoach({
    startedAt: recording.startedAt.getTime(),
    settings,
    search: knowledgeSearch(),
    topics: knowledgeBase?.topics(),
    ai: settings.aiKey ? coachAi : null,
    earlier: () => earlierCallsFor(recording),
    local: Boolean(settings.aiLocal),
  });
  recording.coach = coach;
  // Turned back on mid-call: the calendar event was looked up when the call started.
  if (recording.calendar) coach.setCalendar(recording.calendar);
  coach.on("state", () => publishCoach(recording));
  coach.on("error", (error) => console.error("Live coach:", error.message));
  publishCoach(recording);
  void currentFocus()
    .then((focus) => focus && currentRecording === recording && coach.setFocus(focus))
    .catch(() => {});
  clearInterval(coachTimer);
  coachTimer = setInterval(() => {
    if (currentRecording !== recording || phase !== "recording") return;
    const words = recording.transcriptSegments.reduce((sum, segment) => sum + String(segment.text).split(/\s+/).filter(Boolean).length, 0);
    void coach.tick(recording.transcriptSegments, words);
  }, COACH_TICK_MS);
}

/** A new line in the call: instant cues, and whether it's the moment for a tip. */
function coachSegment(recording) {
  if (!recording.coach) return {};
  const moment = recording.coach.onSegment(recording.transcriptSegments);
  if (moment.knowledgeCue && !askCard?.visible && !zoomState?.screenSharing && dictation?.state === "idle" && !voiceAsk?.capturing && !commandMode?.busy) {
    const cue = moment.knowledgeCue;
    void showTip({ kind: "knowledge", title: cue.title, text: cue.text }, { text: `${cue.text} [[kb:1]]`, sources: { "kb:1": { file: cue.file, name: cue.name } }, fromKnowledge: true });
  }
  return moment;
}

function stopCallCoach(recording) {
  clearInterval(coachTimer);
  coachTimer = null;
  if (!recording.coach) return;
  recording.coaching = recording.coach.summary();
  recording.coach.end();
  coachChip?.hide();
}

function coachingState() {
  const recording = currentRecording;
  return { active: Boolean(recording), on: recording ? callCoachingOn(settings, recording) : startingCoaching(settings) };
}

/** The switch next to Stop: turns the coach and tips off (really stopping them) or back on for this call only. */
function setCallCoaching(on) {
  const recording = currentRecording;
  if (!recording) return coachingState();
  recording.coachingOn = Boolean(on);
  if (recording.coachingOn) {
    if (!recording.coach) startCallCoach(recording);
  } else {
    stopCallCoach(recording);
    recording.coach = null;
    clearTimeout(nudgeHideTimer);
    currentNudge = null;
    if (askCard?.visible && askCard.state?.kind === "nudge") askCard.hide();
    recorderWindow?.webContents.send("coach:state", null);
  }
  const state = coachingState();
  recorderWindow?.webContents.send("coaching:state", state);
  return state;
}

async function coachChipAction(name, value) {
  const recording = currentRecording;
  if (name === "coaching-off") setCallCoaching(false);
  if (name === "toggle-item" && recording?.coach) recording.coach.toggleItem(String(value));
  if (name === "hide") {
    if (recording) recording.coachHidden = true;
    coachChip?.hide();
  }
  if (name === "open-live") {
    showControlsWindow();
    recorderWindow?.webContents.send("app:open-live");
  }
  if (name === "open-source" && value) void openKnowledgeFile(String(value)).catch((error) => console.error(error.message));
  if (name === "settings") void showSettingsWindow("zoom");
}

ipcMain.handle("coach:state", () => currentRecording?.coach?.state() || null);
ipcMain.handle("coaching:get", () => coachingState());
ipcMain.handle("coaching:set", (_event, on) => setCallCoaching(on === true));
ipcMain.handle("coach:modes", () => Object.entries(COACH_MODES).map(([id, mode]) => ({ id, label: mode.label, description: mode.description })));
ipcMain.handle("coach:set-goal", (_event, text) => {
  currentRecording?.coach?.setGoal(text);
  return currentRecording?.coach?.state() || null;
});
ipcMain.handle("coach:suggest-goal", async () => {
  const coach = currentRecording?.coach;
  if (!coach) return null;
  coach.goal = null;
  coach.goalAsked = false;
  await coach.suggestGoal(currentRecording.transcriptSegments);
  return coach.state();
});
ipcMain.handle("coach:set-framework", (_event, id) => {
  if (!["discovery", "bant", "meddic", "spin", "custom", "none"].includes(id)) return null;
  currentRecording?.coach?.setFramework(id, settings.coachChecklist);
  return currentRecording?.coach?.state() || null;
});
ipcMain.handle("coach:toggle-item", (_event, id) => {
  currentRecording?.coach?.toggleItem(String(id));
  return currentRecording?.coach?.state() || null;
});
ipcMain.handle("coach:show-chip", () => {
  const recording = currentRecording;
  if (!recording?.coach) return false;
  recording.coachHidden = false;
  void ensureCoachChip().show(recording.coach.state());
  return true;
});

// The week's coach stats, each call's, and the focus that comes from them.
async function weekOfCalls(days = 7) {
  const since = Date.now() - days * 86_400_000;
  const recent = (await library.list()).meetings.filter((meeting) => meeting.startedAt >= since).slice(0, 40);
  const calls = [];
  for (const summary of recent) {
    const meeting = await library.get(summary.id).catch(() => null);
    if (meeting) calls.push({ id: summary.id, title: summary.title, startedAt: summary.startedAt, stats: await coachStore.statsFor(meeting, { you: settings.speakerName }) });
  }
  return calls.sort((a, b) => a.startedAt - b.startedAt);
}

async function currentFocus() {
  if (settings.coachFocus === "off" || !coachStore) return null;
  return weeklyFocus(combineStats((await weekOfCalls()).map((call) => call.stats)), settings.coachFocus);
}

ipcMain.handle("coach:focus", async () => {
  if (settings.coachFocus === "off" || !coachStore) return { focus: null, progress: null, choices: Object.entries(FOCUSES).map(([id, focus]) => ({ id, label: focus.label })), chosen: settings.coachFocus };
  const calls = await weekOfCalls();
  const focus = weeklyFocus(combineStats(calls.map((call) => call.stats)), settings.coachFocus);
  return {
    focus,
    progress: focus ? focusProgress(focus.id, calls) : null,
    choices: Object.entries(FOCUSES).map(([id, item]) => ({ id, label: item.label })),
    chosen: settings.coachFocus,
  };
});
ipcMain.handle("coach:set-focus", async (_event, id) => {
  if (!["auto", "off", ...Object.keys(FOCUSES)].includes(id)) return false;
  await settingsStore.save({ coachFocus: id });
  await refreshRuntimeSettings();
  sendToPanels("settings:changed", settingsStore.publicState());
  return true;
});

// After a call: a scorecard against its goal, held to your playbooks, with one thing to try next time.
async function scoreCall(stem, recording) {
  if (!coachStore || !settings.aiKey || !recording.coaching) return;
  const coaching = recording.coaching;
  if (!coaching.goal && !coaching.items?.length) return;
  const stats = coachStats(recording.transcriptSegments, { you: settings.speakerName });
  if (!stats) return;
  const focus = coaching.focus ? FOCUSES[coaching.focus] : null;
  const search = knowledgeSearch();
  const open = (coaching.items || []).filter((item) => !coaching.covered.includes(item.id)).map((item) => item.label).join(" ");
  const theirs = recording.transcriptSegments.filter((segment) => !segment.you).slice(-6).map((segment) => segment.text).join(" ");
  const knowledge = search ? knowledgeBlock(search(`${coaching.goal} ${open} ${focus?.label || ""} ${theirs.slice(-600)} next step`, { limit: 5, maxChars: 5000, prefer: PLAYBOOK_WORDS })) : { text: "", sources: {} };
  const [system, user] = scorecardMessages({
    goal: coaching.goal,
    framework: coaching.framework,
    items: coaching.items,
    covered: coaching.covered,
    stats,
    focus,
    knowledge: knowledge.text,
    transcript: transcriptText(recording),
    speakerName: settings.speakerName,
    coaching: modePrompt(modeFor(coaching.mode || settings.coachMode), "review"),
  });
  const card = parseScorecard(await coachAi(system, user));
  if (!card) return;
  const sources = Object.fromEntries(Object.entries(knowledge.sources).filter(([id]) => card.tryNext?.cite.includes(id)));
  await coachStore.updateCoaching(stem, { scorecard: { ...card, sources, at: Date.now() } });
  recorderWindow?.webContents.send("coach:scorecard", { id: stem });
}

ipcMain.handle("coach:call", async (_event, id) => (coachStore ? coachStore.coaching(String(id)) : null));

// Practice calls: the AI plays a prospect built from your knowledge base, you answer out loud.
let roleplay = null;
let roleplayVoice = null;

function practiceKnowledge(scenario, history = []) {
  const search = knowledgeSearch();
  if (!search) return { text: "", sources: {} };
  const recent = history.slice(-4).map((turn) => turn.text).join(" ");
  return knowledgeBlock(search(`${scenario.query} ${recent.slice(-500)}`, { limit: 5, maxChars: 5000, prefer: PLAYBOOK_WORDS }));
}

function speakReply(text) {
  roleplayVoice?.kill();
  roleplayVoice = null;
  if (!settings.practiceVoice || process.platform !== "darwin" || !text) return;
  roleplayVoice = spawn("/usr/bin/say", ["-r", "190", text], { stdio: "ignore" });
  roleplayVoice.on("exit", () => (roleplayVoice = null));
}

ipcMain.handle("roleplay:scenarios", () => ({
  scenarios: Object.entries(SCENARIOS).map(([id, scenario]) => ({ id, label: scenario.label })),
  hasKnowledge: Boolean(knowledgeSearch()),
  hasAi: Boolean(settings.aiKey),
  voice: settings.practiceVoice !== false,
}));
ipcMain.handle("roleplay:start", async (_event, options = {}) => {
  if (!settings.aiKey) throw new Error("Practice calls need AI. Add an OpenRouter key or download an on-device model in Settings → AI notes.");
  if (phase === "recording") throw new Error("Finish your call first.");
  const scenario = scenarioFor(String(options.scenario || "discovery"), String(options.custom || ""));
  roleplay = { scenario, difficulty: ["easy", "normal", "hard"].includes(options.difficulty) ? options.difficulty : "normal", history: [] };
  return roleplayReply();
});
async function roleplayReply() {
  const session = roleplay;
  const knowledge = practiceKnowledge(session.scenario, session.history);
  const [system, user] = prospectMessages({ scenario: session.scenario, difficulty: session.difficulty, knowledge: knowledge.text, history: session.history, speakerName: settings.speakerName });
  const text = cleanReply(await coachAi(system, user));
  if (roleplay !== session) return null;
  if (!text) throw new Error("The practice partner didn't answer. Try again.");
  session.history.push({ role: "them", text });
  speakReply(text);
  return { text, history: session.history };
}
ipcMain.handle("roleplay:say", async (_event, said) => {
  if (!roleplay) throw new Error("Start a practice call first.");
  const text = String(said || "").trim().slice(0, 2000);
  if (!text) throw new Error("Nothing was heard. Try again.");
  roleplayVoice?.kill();
  roleplay.history.push({ role: "you", text });
  return roleplayReply();
});
ipcMain.handle("roleplay:end", async () => {
  roleplayVoice?.kill();
  const session = roleplay;
  roleplay = null;
  if (!session || session.history.filter((turn) => turn.role === "you").length < 2) return null;
  const knowledge = practiceKnowledge(session.scenario, session.history);
  const focus = await currentFocus().catch(() => null);
  const [system, user] = practiceReviewMessages({ scenario: session.scenario, history: session.history, knowledge: knowledge.text, speakerName: settings.speakerName, focus });
  const card = parseScorecard(await coachAi(system, user));
  if (!card) throw new Error("The review didn't come back. Try again.");
  return { ...card, sources: Object.fromEntries(Object.entries(knowledge.sources).filter(([id]) => card.tryNext?.cite.includes(id))) };
});
ipcMain.handle("roleplay:stop-voice", () => {
  roleplayVoice?.kill();
  return true;
});

// The buttons on a tip: More (live help on that tip), or no more tips this call.
// Settings changed from a card: saved straight to the store, since a call may be recording.
async function saveFromCard(update, message) {
  await settingsStore.save(update);
  await refreshRuntimeSettings();
  sendToPanels("settings:changed", settingsStore.publicState());
  const card = ensureAskCard();
  card.update({ text: message, status: "done", confirmed: true });
  clearTimeout(nudgeHideTimer);
  nudgeHideTimer = setTimeout(() => card.hide(), 3200);
}

const FEWER = { often: "normal", normal: "rarely" };
const FREQUENCY_NAMES = { often: "Often", normal: "Sometimes", rarely: "Rarely" };

async function nudgeAction(name) {
  clearTimeout(nudgeHideTimer);
  if ((name === "nudge:helpful" || name === "nudge:unhelpful") && currentNudge) {
    const helpful = name === "nudge:helpful";
    await tipFeedback?.record({ kind: currentNudge.kind || "other", helpful, title: currentNudge.title, text: currentNudge.text }).catch(() => {});
    askCard?.update({ rated: helpful ? "up" : "down" });
    // A thumbs down also closes it; a thumbs up leaves it there to use.
    if (!helpful) nudgeHideTimer = setTimeout(() => askCard?.hide(), 900);
    return;
  }
  if (name === "nudge:settings" || name === "prep:settings") {
    askCard?.hide();
    void showSettingsWindow("zoom");
    return;
  }
  if (name === "nudge:fewer") {
    const next = FEWER[settings.liveNudgeFrequency || "normal"];
    if (!next) {
      if (currentRecording?.nudges) currentRecording.nudges.off = true;
      await saveFromCard({ liveNudges: false }, "Tips are off. Turn them back on in Settings → Meetings.");
      return;
    }
    currentRecording?.nudges?.setFrequency(next);
    await saveFromCard({ liveNudgeFrequency: next }, `Tips are now set to ${FREQUENCY_NAMES[next]}. Change it any time in Settings → Meetings.`);
    return;
  }
  if (name === "prep:off") {
    await saveFromCard({ prepEnabled: false }, "Briefings before calls are off. Turn them back on in Settings → Meetings.");
    return;
  }
  if (name === "nudge:off") {
    if (currentRecording?.nudges) currentRecording.nudges.off = true;
    askCard?.hide();
    return;
  }
  if (name === "nudge:more" && currentNudge && currentRecording) {
    const tip = currentNudge;
    const card = ensureAskCard();
    suggestAbort?.abort();
    const controller = new AbortController();
    suggestAbort = controller;
    await card.show({ kind: "live", question: tip.title, text: "", status: "answering" });
    hotkeyHelper?.setDictating(true, "live");
    let text = "";
    try {
      const result = await liveHelp({
        question: `You showed me this tip: "${tip.text}". Tell me more: why it matters now and exactly what I could say.`,
        signal: controller.signal,
        onDelta: (delta) => {
          if (suggestAbort !== controller) return;
          text += delta;
          card.update({ text });
        },
      });
      if (suggestAbort === controller) card.update({ text: result.text || text, status: "done", sources: result.sources || {} });
    } catch (error) {
      if (!controller.signal.aborted && suggestAbort === controller) card.update({ status: "error", error: error.message });
    }
  }
}

// The live help shortcut: suggestions for the call as it stands, shown in the floating card.
let suggestAbort = null;
async function suggestNow() {
  if (!currentRecording || phase !== "recording") {
    dictationOverlay?.show("error", "Live help works during a call");
    return;
  }
  if (!settings.aiKey) {
    dictationOverlay?.show("error", "Live help needs AI: add a key or on-device model in Settings");
    return;
  }
  const recording = currentRecording;
  const card = ensureAskCard();
  suggestAbort?.abort();
  const controller = new AbortController();
  suggestAbort = controller;
  await card.show({ kind: "live", question: recording.calendar?.title ? `Suggestions for ${recording.calendar.title}` : "Suggestions for this call", text: "", status: "answering" });
  hotkeyHelper?.setDictating(true, "live");
  let text = "";
  try {
    const result = await liveHelp({
      question: SUGGEST_QUESTION,
      signal: controller.signal,
      onDelta: (delta) => {
        if (suggestAbort !== controller) return;
        text += delta;
        card.update({ text });
      },
    });
    if (suggestAbort === controller) card.update({ text: result.text || text, status: "done", sources: result.sources || {} });
  } catch (error) {
    if (!controller.signal.aborted && suggestAbort === controller) card.update({ status: "error", error: error.message });
  }
}

ipcMain.handle("live:ask", async (event, requestId, { question, history } = {}) => {
  const controller = new AbortController();
  askRequests.set(requestId, controller);
  try {
    return await liveHelp({
      question,
      history,
      signal: controller.signal,
      onDelta: (delta) => {
        if (!event.sender.isDestroyed()) event.sender.send("ask:delta", { requestId, delta });
      },
    });
  } catch (error) {
    if (controller.signal.aborted) return { text: "", cancelled: true };
    throw error;
  } finally {
    askRequests.delete(requestId);
  }
});

ipcMain.handle("ask:start", async (event, requestId, { question, history, scope } = {}) => {
  const controller = new AbortController();
  askRequests.set(requestId, controller);
  try {
    return await answerQuestion({
      question,
      history,
      scope,
      signal: controller.signal,
      onDelta: (delta) => {
        if (!event.sender.isDestroyed()) event.sender.send("ask:delta", { requestId, delta });
      },
    });
  } catch (error) {
    if (controller.signal.aborted) return { text: "", cancelled: true };
    throw error;
  } finally {
    askRequests.delete(requestId);
  }
});
// Drafts a follow-up email or Slack message for a meeting, streaming it like Ask.
ipcMain.handle("follow-up:draft", async (event, requestId, id, kind) => {
  if (!settings.aiKey) throw new Error("Drafts need AI. Add an OpenRouter key or download an on-device model in Settings → AI notes.");
  const meeting = await library.get(String(id));
  if (!meeting.hasNote) throw new Error("This call has no notes on this Mac to draft from.");
  const controller = new AbortController();
  askRequests.set(requestId, controller);
  const draftKind = FOLLOW_UP_KINDS.includes(kind) ? kind : "email";
  // Past dictations, so the draft sounds like the user. Only when they keep dictation history.
  const history = settings.dictationHistory && dictationHistory ? await dictationHistory.list({ limit: 200 }).catch(() => null) : null;
  try {
    const text = await streamCompletion({
      ...aiTarget(settings),
      messages: followUpMessages({
        meeting,
        kind: draftKind,
        speakerName: settings.speakerName,
        vocabulary: settings.vocabulary,
        samples: voiceSamples(history?.entries, draftKind),
      }),
      signal: controller.signal,
      onDelta: (delta) => {
        if (!event.sender.isDestroyed()) event.sender.send("ask:delta", { requestId, delta });
      },
    });
    return { text };
  } catch (error) {
    if (controller.signal.aborted) return { text: "", cancelled: true };
    throw error;
  } finally {
    askRequests.delete(requestId);
  }
});

ipcMain.handle("ask:cancel", async (_event, requestId) => {
  askRequests.get(requestId)?.abort();
  return true;
});
// App names for the dictation style rules' suggestions.
ipcMain.handle("apps:installed", async () => {
  const folders = ["/Applications", "/System/Applications", path.join(app.getPath("home"), "Applications")];
  const names = new Set();
  for (const folder of folders) {
    const entries = await fsp.readdir(folder).catch(() => []);
    for (const entry of entries) if (entry.endsWith(".app")) names.add(entry.slice(0, -4));
  }
  return [...names].sort((a, b) => a.localeCompare(b));
});
// The Now page's numbers.
ipcMain.handle("dashboard:get", async () => {
  const now = new Date();
  const meetings = await library.corpus();
  return {
    ...meetingStats(meetings, { now, speakerName: settings.speakerName }),
    dictation: await usageStats.dictation(weekOf(now), now),
    dictationEnabled: Boolean(settings.dictationEnabled),
  };
});
// Today's events for the Now page, only when calendar access is on.
ipcMain.handle("calendar:today", async () => {
  if (!settings.calendarEnabled || !calendarReader) return { enabled: false, events: [] };
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const events = await calendarReader.events(start.getTime(), start.getTime() + 86_400_000).catch(() => []);
  return {
    enabled: true,
    events: events
      .sort((a, b) => a.start - b.start)
      .map((event) => ({
        title: event.title || "Busy",
        start: event.start,
        end: event.end,
        link: event.link || null,
        attendees: attendeeNames(event, settings.speakerName),
        calendar: event.calendar || "",
      })),
  };
});
// Joins a call from its calendar link: Zoom links open the Zoom app straight into the meeting.
async function joinCall(link) {
  const target = joinTarget(link);
  if (target) await shell.openExternal(target.url);
}
ipcMain.handle("calendar:open-link", async (_event, link) => joinCall(link));
ipcMain.handle("knowledge:state", async () => ({ ...knowledgeBase?.status(), folders: settings.knowledgeFolders || [] }));
ipcMain.handle("knowledge:add-folder", async () => {
  const result = await dialog.showOpenDialog(settingsWindow || BrowserWindow.getFocusedWindow(), {
    title: "Choose a folder for your knowledge base",
    properties: ["openDirectory", "multiSelections"],
  });
  if (result.canceled) return settings.knowledgeFolders || [];
  const folders = [...new Set([...(settings.knowledgeFolders || []), ...result.filePaths])];
  await settingsStore.save({ knowledgeFolders: folders });
  await refreshRuntimeSettings();
  return folders;
});
ipcMain.handle("knowledge:remove-folder", async (_event, folder) => {
  const folders = (settings.knowledgeFolders || []).filter((entry) => entry !== folder);
  await settingsStore.save({ knowledgeFolders: folders });
  await refreshRuntimeSettings();
  return folders;
});
ipcMain.handle("knowledge:reindex", async () => reindexKnowledge());
// MCP servers as knowledge sources.
ipcMain.handle("knowledge:sources", async () => knowledgeSources.list());
ipcMain.handle("knowledge:add-source", async (_event, source) => {
  const list = await knowledgeSources.add(source || {});
  void knowledgeSources.warm();
  return list;
});
ipcMain.handle("knowledge:update-source", async (_event, id, changes) => knowledgeSources.update(String(id), changes || {}));
ipcMain.handle("knowledge:remove-source", async (_event, id) => knowledgeSources.remove(String(id)));
ipcMain.handle("knowledge:sign-in-source", async (_event, id) => knowledgeSources.signInAgain(String(id)));
ipcMain.handle("knowledge:test-source", async (_event, query) => knowledgeSources.search(String(query || "")));

// Connect AI apps: the meeting-notes command and the MCP server for Claude, Claude Code and Cursor.
function connectSpec() {
  return aiConnect.launchSpec({ execPath: process.execPath, appPath: app.getAppPath() });
}
async function connectState() {
  const spec = connectSpec();
  const cliPath = aiConnect.cliPath();
  // Login shells add ~/.local/bin on most setups; check the shell's real PATH rather than ours.
  const shellPath = await new Promise((resolve) => {
    require("node:child_process").execFile(process.env.SHELL || "/bin/zsh", ["-ilc", 'printf "<<%s>>" "$PATH"'], { timeout: 4000 }, (error, stdout) =>
      resolve(/<<(.*)>>/.exec(String(stdout || ""))?.[1] || ""),
    );
  });
  const onPath = shellPath.split(":").includes(path.dirname(cliPath));
  return {
    cli: { installed: await aiConnect.cliInstalled(spec), path: cliPath, onPath },
    clients: await Promise.all(Object.keys(aiConnect.CLIENTS).map((id) => aiConnect.clientStatus(id, spec))),
    snippets: aiConnect.snippets(spec, { cliOnPath: onPath && (await aiConnect.cliInstalled(spec)) }),
  };
}
ipcMain.handle("connect:state", async () => connectState());
ipcMain.handle("connect:install-cli", async () => {
  await aiConnect.installCli(connectSpec());
  return connectState();
});
ipcMain.handle("connect:client", async (_event, id, connect) => {
  if (connect) await aiConnect.connectClient(id, connectSpec());
  else await aiConnect.disconnectClient(id, connectSpec());
  return connectState();
});
ipcMain.handle("connect:copy", (_event, text) => {
  clipboard.writeText(String(text || ""));
  return true;
});
// Opens a cited document, only from your knowledge base folders.
async function openKnowledgeFile(file) {
  // Passages from MCP sources have no file to open.
  if (String(file || "").startsWith("mcp:")) return;
  const resolved = path.resolve(String(file || ""));
  const inside = (settings.knowledgeFolders || []).some((folder) => resolved.startsWith(path.resolve(folder) + path.sep));
  if (!inside) throw new Error("That file isn't in your knowledge base.");
  await shell.openPath(resolved);
}
ipcMain.handle("knowledge:open", async (_event, file) => openKnowledgeFile(file));
// Clipboard history and "Grab text from screen".
function clipboardChanged() {
  recorderWindow?.webContents.send("clipboard:changed");
  if (clipboardPicker?.window && !clipboardPicker.window.isDestroyed()) clipboardPicker.window.webContents.send("clipboard:changed");
}

let lastClipboardPrune = 0;
function syncClipboardTools() {
  if (!settings.grabTextEnabled && !settings.clipboardHistoryEnabled && settings.savedEnabled === false && !settings.recordEnabled && !hotkeyHelper) return;
  // The shortcuts need Accessibility; until setup has asked for it, wait rather than prompt.
  if (!hotkeyHelper && accessibilityStatus(false) !== "granted") return;
  const helper = ensureHotkeyHelper();
  helper.setHotkey(settings.grabTextEnabled ? settings.grabHotkey : null, "grab");
  helper.setHotkey(settings.clipboardHistoryEnabled ? settings.clipboardHotkey : null, "clipboard");
  helper.setHotkey(settings.savedEnabled !== false ? settings.saveHotkey : null, "save");
  helper.setHotkey(settings.recordEnabled ? settings.recordHotkey : null, "record");
  helper.watchPasteboard(settings.clipboardHistoryEnabled);
  if (!settings.clipboardHistoryEnabled) clipboardPicker?.hide({ restoreFocus: true });
  lastClipboardPrune = 0;
}

function ignoredCopy(message) {
  if (message.hidden || CLIPBOARD_SECRET_APPS.has(message.bundleId)) return true;
  const names = (settings.clipboardIgnoreApps || []).map((name) => name.toLowerCase());
  return names.includes(String(message.app || "").toLowerCase()) || names.includes(String(message.bundleId || "").toLowerCase());
}

async function recordCopy(message) {
  if (!settings.clipboardHistoryEnabled || !clipboardHistory) return;
  if (Date.now() < clipboardMuteUntil || ignoredCopy(message)) return;
  try {
    const source = { app: message.app, bundleId: message.bundleId };
    let added = null;
    const fileUrl = message.file ? clipboard.read("public.file-url") : "";
    const text = clipboard.readText();
    if (fileUrl.startsWith("file://")) {
      added = await clipboardHistory.add({ ...source, kind: "file", text: fileURLToPath(fileUrl) });
    } else if (text.trim()) {
      added = await clipboardHistory.add({ ...source, text });
    } else if (message.image) {
      const image = clipboard.readImage();
      if (image.isEmpty()) return;
      const png = image.toPNG();
      if (png.length > 25 * 1024 * 1024) return;
      added = await clipboardHistory.addImage({ ...source, png, ...image.getSize() });
    }
    if (Date.now() - lastClipboardPrune > 60 * 60 * 1000) {
      lastClipboardPrune = Date.now();
      await clipboardHistory.prune(settings.clipboardKeepDays);
    }
    if (added) clipboardChanged();
  } catch (error) {
    console.error("Couldn't keep a copy in the clipboard history:", error.message);
  }
}

function writeClipboardEntry(entry) {
  muteClipboard();
  if (entry.kind === "image") {
    const image = nativeImage.createFromPath(clipboardHistory.imagePath(entry));
    if (image.isEmpty()) throw new Error("That image is no longer on this Mac.");
    clipboard.writeImage(image);
  } else {
    clipboard.writeText(entry.text);
  }
}

// Pastes a history item into the app that was in front when the picker opened.
async function chooseFromHistory({ id, how, target }) {
  const entry = await clipboardHistory?.get(id);
  if (!entry) return;
  writeClipboardEntry(entry);
  void clipboardHistory.touch(id).then(clipboardChanged);
  if (!target?.pid || !hotkeyHelper) return;
  await hotkeyHelper.activate(target.pid).catch(() => {});
  if (how === "copy") return;
  await new Promise((resolve) => setTimeout(resolve, 140));
  await hotkeyHelper.paste().catch((error) => console.error("Couldn't paste from the clipboard history:", error.message));
}

async function toggleClipboardPicker() {
  if (!settings.clipboardHistoryEnabled || !clipboardHistory) return;
  if (!clipboardPicker) {
    clipboardPicker = new ClipboardPicker();
    clipboardPicker.on("choose", (choice) => void chooseFromHistory(choice));
    clipboardPicker.on("restore-focus", (target) => void hotkeyHelper?.activate(target.pid).catch(() => {}));
    clipboardPicker.on("open-page", () => {
      showControlsWindow();
      recorderWindow?.webContents.send("app:open-page", "clipboard");
    });
  }
  if (clipboardPicker.visible) {
    clipboardPicker.hide({ restoreFocus: true });
    return;
  }
  const focus = await hotkeyHelper?.focus().catch(() => null);
  await clipboardPicker.show(focus?.pid ? { pid: focus.pid, app: focus.app || "", bundleId: focus.bundleId || "" } : null);
}

// Pick an area of the screen (or use the copied image) and put the text in it on the clipboard.
async function grabScreenText({ fromClipboard = false } = {}) {
  if (!screenText || screenText.busy) return;
  ensureHotkeyHelper();
  await dictationOverlay.preload().catch(() => {});
  if (!fromClipboard && currentPermissions().screen !== "granted") {
    dictationOverlay.show("error", "Grab text needs Screen Recording. Turn on Ember in System Settings.");
    await shell.openExternal(`x-apple.systempreferences:com.apple.preference.security?${PRIVACY_PANES.screen}`);
    return;
  }
  try {
    const options = { keepLineBreaks: settings.grabKeepLineBreaks };
    const read = fromClipboard ? await screenText.fromClipboard(options) : await screenText.capture(options);
    if (!read) return;
    const result = read.result;
    if (!result) {
      dictationOverlay.show("empty", fromClipboard ? "No text in the copied image" : "No text found there");
      return;
    }
    muteClipboard();
    clipboard.writeText(result.text);
    if (settings.clipboardHistoryEnabled && clipboardHistory) {
      await clipboardHistory.add({ text: result.text, kind: result.kind, app: fromClipboard ? "Copied image" : "Screen", source: "screen" });
      clipboardChanged();
    }
    const words = result.text.split(/\s+/).filter(Boolean).length;
    const message =
      result.kind === "link" ? "Link copied" : result.kind === "qr" ? "QR code copied" : result.kind === "barcode" ? "Barcode copied" : `Copied ${words} ${words === 1 ? "word" : "words"}`;
    dictationOverlay.show("copied", message);
  } catch (error) {
    console.error("Grab text failed:", error.message);
    dictationOverlay.show("error", fromClipboard ? error.message : "Couldn't read the text there");
  }
}

const clipboardEntryView = (() => {
  const thumbnails = new Map();
  return (entry) => {
    if (entry.kind !== "image") return entry;
    if (!thumbnails.has(entry.id)) {
      const image = nativeImage.createFromPath(clipboardHistory.imagePath(entry));
      thumbnails.set(entry.id, image.isEmpty() ? "" : image.resize({ width: Math.min(480, image.getSize().width || 480) }).toDataURL());
    }
    return { ...entry, thumbnail: thumbnails.get(entry.id) };
  };
})();

ipcMain.handle("clipboard:list", async (_event, query, kind) => {
  if (!clipboardHistory) return { entries: [], total: 0 };
  const result = await clipboardHistory.list({ query: String(query || ""), kind: String(kind || ""), limit: 200 });
  return { ...result, entries: result.entries.map(clipboardEntryView) };
});
ipcMain.handle("clipboard:pin", async (_event, id, pinned) => {
  await clipboardHistory?.pin(String(id), Boolean(pinned));
  clipboardChanged();
  return true;
});
ipcMain.handle("clipboard:remove", async (_event, id) => {
  await clipboardHistory?.remove(String(id));
  clipboardChanged();
  return true;
});
ipcMain.handle("clipboard:clear", async (_event, includePinned) => {
  await clipboardHistory?.clear({ includePinned: Boolean(includePinned) });
  clipboardChanged();
  return true;
});
ipcMain.handle("clipboard:copy", async (_event, id) => {
  const entry = await clipboardHistory?.get(String(id));
  if (!entry) throw new Error("That item is no longer in the history.");
  writeClipboardEntry(entry);
  await clipboardHistory.touch(entry.id);
  clipboardChanged();
  return true;
});
ipcMain.handle("clipboard:grab", async (_event, fromClipboard) => {
  // The window would otherwise sit over what you want to read.
  if (!fromClipboard) recorderWindow?.hide();
  await grabScreenText({ fromClipboard: Boolean(fromClipboard) });
  return true;
});

// Saved: posts, articles and pages from across the web, sorted into boards.
function savedChanged() {
  recorderWindow?.webContents.send("saved:changed");
}

// Browsers whose current page can be read with AppleScript. Others (Firefox) use a copied link.
const BROWSER_SCRIPTS = {
  "com.apple.Safari": "URL of front document",
  "com.apple.SafariTechnologyPreview": "URL of front document",
  "com.google.Chrome": "URL of active tab of front window",
  "com.google.Chrome.beta": "URL of active tab of front window",
  "com.brave.Browser": "URL of active tab of front window",
  "com.microsoft.edgemac": "URL of active tab of front window",
  "company.thebrowser.Browser": "URL of active tab of front window",
  "com.vivaldi.Vivaldi": "URL of active tab of front window",
  "org.chromium.Chromium": "URL of active tab of front window",
  "net.imput.helium": "URL of active tab of front window",
};

function browserUrl(bundleId) {
  const script = BROWSER_SCRIPTS[bundleId];
  if (!script) return Promise.resolve(null);
  return new Promise((resolve) => {
    execFile("/usr/bin/osascript", ["-e", `tell application id "${bundleId}" to return ${script}`], { timeout: 3000 }, (error, stdout) =>
      resolve(error ? null : findUrl(stdout.trim())),
    );
  });
}

let savedQueue = Promise.resolve();

// Reads the page, keeps a small copy of its image, then asks the AI for a summary and tags.
function readSavedItem(id) {
  savedQueue = savedQueue.then(async () => {
    let item = await savedLibrary.get(id);
    if (!item) return;
    try {
      const page = await readPage(item.url);
      item = await savedLibrary.update(id, { ...page, imageUrl: page.image, status: settings.savedAi !== false && settings.aiKey ? "tagging" : "ready", error: "" });
      if (item?.mergedFrom) {
        savedChanged();
        return;
      }
      savedChanged();
      const bytes = await readImage(page.image).catch(() => null);
      const image = bytes ? nativeImage.createFromBuffer(bytes) : null;
      if (image && !image.isEmpty()) {
        const { width } = image.getSize();
        await savedLibrary.setImage(id, (width > 900 ? image.resize({ width: 900 }) : image).toJPEG(82), "jpg");
        savedChanged();
      }
      if (settings.savedAi !== false && settings.aiKey) {
        if (settings.aiLocal) void localAI?.warm();
        const tags = (await savedLibrary.tags()).map((entry) => entry.tag);
        const tagged = await tagSavedItem(await savedLibrary.get(id), settings, tags).catch((error) => {
          console.error("Couldn't tag a saved page:", error.message);
          return null;
        });
        await savedLibrary.update(id, { ...(tagged || {}), status: "ready" });
        savedChanged();
      }
    } catch (error) {
      await savedLibrary.update(id, { status: "failed", error: error.message });
      savedChanged();
    }
  });
  return savedQueue;
}

async function saveLink(input, { board = null, source = "paste" } = {}) {
  const url = findUrl(input);
  if (!url) throw new Error("That isn't a web link.");
  const { item, existing } = await savedLibrary.add(url, { board, source });
  savedChanged();
  if (!existing || item.status === "failed") void readSavedItem(item.id);
  return { id: item.id, existing };
}

// The save shortcut: the page open in your browser, or else a link you've just copied.
async function saveFromShortcut() {
  if (!savedLibrary) return;
  ensureHotkeyHelper();
  await dictationOverlay.preload().catch(() => {});
  const focus = await hotkeyHelper?.focus().catch(() => null);
  const url = (await browserUrl(focus?.bundleId)) || findUrl(clipboard.readText());
  if (!url) {
    dictationOverlay.show("error", "Copy a link, or open the page in your browser, then press it again");
    return;
  }
  try {
    const { existing } = await saveLink(url, { source: "shortcut" });
    dictationOverlay.show("copied", existing ? "Already saved, moved to the top" : "Saved");
  } catch (error) {
    dictationOverlay.show("error", error.message);
  }
}

const savedThumbnails = new Map();
function savedItemView(item) {
  const { text: _text, ...rest } = item;
  const file = savedLibrary.imagePath(item);
  if (file && !savedThumbnails.has(item.image)) {
    const image = nativeImage.createFromPath(file);
    savedThumbnails.set(item.image, image.isEmpty() ? "" : image.toDataURL());
  }
  return { ...rest, excerpt: String(item.text || item.description || "").slice(0, 400), thumbnail: file ? savedThumbnails.get(item.image) : "" };
}

ipcMain.handle("saved:list", async (_event, filter = {}) => {
  if (!savedLibrary) return { items: [], total: 0 };
  const result = await savedLibrary.list({
    query: String(filter.query || ""),
    board: String(filter.board || ""),
    tag: String(filter.tag || ""),
    kind: String(filter.kind || ""),
  });
  return { ...result, items: result.items.map(savedItemView) };
});
ipcMain.handle("saved:boards", async () => (savedLibrary ? savedLibrary.boards() : []));
ipcMain.handle("saved:tags", async () => (savedLibrary ? savedLibrary.tags() : []));
ipcMain.handle("saved:add", async (_event, input, board) => saveLink(String(input || ""), { board: board ? String(board) : null, source: "paste" }));
ipcMain.handle("saved:retry", async (_event, id) => {
  await savedLibrary.update(String(id), { status: "reading", error: "" });
  savedChanged();
  void readSavedItem(String(id));
  return true;
});
ipcMain.handle("saved:remove", async (_event, id) => {
  await savedLibrary.remove(String(id));
  savedChanged();
  return true;
});
ipcMain.handle("saved:set-board", async (_event, id, board, included) => {
  await savedLibrary.setBoard(String(id), String(board), Boolean(included));
  savedChanged();
  return true;
});
ipcMain.handle("saved:set-tags", async (_event, id, tags) => {
  await savedLibrary.setTags(String(id), Array.isArray(tags) ? tags : []);
  savedChanged();
  return true;
});
ipcMain.handle("saved:create-board", async (_event, name) => {
  const board = await savedLibrary.createBoard(String(name || ""));
  savedChanged();
  return board;
});
ipcMain.handle("saved:rename-board", async (_event, id, name) => {
  await savedLibrary.renameBoard(String(id), String(name || ""));
  savedChanged();
  return true;
});
ipcMain.handle("saved:remove-board", async (_event, id) => {
  await savedLibrary.removeBoard(String(id));
  savedChanged();
  return true;
});
ipcMain.handle("saved:open", async (_event, id) => {
  const item = await savedLibrary.get(String(id));
  if (!item || !/^https?:\/\//.test(item.url)) throw new Error("That link can't be opened.");
  await shell.openExternal(item.url);
  return true;
});

// Words the notes AI thinks were misheard on calls, offered in Settings → Dictionary.
ipcMain.handle("dictionary:suggestions", async () => (dictionarySuggestions ? dictionarySuggestions.list() : []));
// Added ones are saved through settings:save by the page; dismissed ones aren't suggested again.
ipcMain.handle("dictionary:suggestion", async (_event, term, accepted) => {
  await dictionarySuggestions?.take(String(term || ""), { dismiss: !accepted });
  return true;
});
ipcMain.handle("history:list", async (_event, query) => dictationHistory.list({ query: String(query || "") }));
ipcMain.handle("history:copy", async (_event, id) => {
  const entry = await dictationHistory.get(String(id));
  if (entry) clipboard.writeText(entry.text);
  return Boolean(entry);
});
ipcMain.handle("history:remove", async (_event, id) => {
  await dictationHistory.remove(String(id));
  return true;
});
ipcMain.handle("history:clear", async () => {
  await dictationHistory.clear();
  return true;
});
ipcMain.handle("digests:list", async () => digestStore.list());
ipcMain.handle("digests:get", async (_event, id) => digestStore.get(String(id)));
ipcMain.handle("digests:write", async (event, requestId, id) => {
  const controller = new AbortController();
  askRequests.set(requestId, controller);
  try {
    return await writeDigest(String(id), {
      signal: controller.signal,
      onDelta: (delta) => {
        if (!event.sender.isDestroyed()) event.sender.send("ask:delta", { requestId, delta });
      },
    });
  } finally {
    askRequests.delete(requestId);
  }
});
ipcMain.handle("calendar:status", async () => (calendarReader ? calendarReader.status().catch(() => "unknown") : "unknown"));
ipcMain.handle("calendar:connect", async () => {
  const status = await calendarReader.request();
  if (status === "granted") await settingsStore.save({ calendarEnabled: true });
  await refreshRuntimeSettings();
  return status;
});
ipcMain.handle("calendar:open-privacy", async () =>
  shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_Calendars"),
);
ipcMain.handle("voices:state", async () => ({ ...voiceModel, voices: voiceBank ? await voiceBank.summary() : [] }));
ipcMain.handle("voices:retry", async () => ensureVoiceModel());
ipcMain.handle("voices:forget", async (_event, id) => {
  await voiceBank.forget(String(id));
  await refreshDictionary();
  return voiceBank.summary();
});
ipcMain.handle("voices:names", async () => (voiceBank ? (await voiceBank.summary()).map((voice) => voice.name) : []));
// Renames a speaker in one meeting and remembers their voice for later calls.
ipcMain.handle("library:rename-speaker", async (_event, id, from, to) => {
  await library.renameSpeaker(id, from, to);
  const name = String(to).replace(/\s+/g, " ").trim();
  let learned = false;
  try {
    const file = speakersFile(String(id));
    const data = JSON.parse(await fsp.readFile(file, "utf8"));
    const voice = data.speakers?.[from];
    if (voice) {
      learned = Boolean(await voiceBank.learn(name, voice.embedding, voice.seconds));
      await refreshDictionary();
      delete data.speakers[from];
      data.speakers[name] = { ...voice, known: true };
      await fsp.writeFile(file, `${JSON.stringify(data)}\n`, { mode: 0o600 });
    }
  } catch {
    // Older calls have no voice prints, so only the note changes.
  }
  libraryChanged();
  return { learned };
});
ipcMain.handle("library:open-note", async (_event, id) => shell.openPath(await library.filePath(id, "note")));
ipcMain.handle("library:reveal", async (_event, id, kind) => {
  shell.showItemInFolder(await library.filePath(id, kind === "audio" ? "audio" : "note"));
  return true;
});
ipcMain.handle("openrouter:list-models", async () => listOpenRouterModels());
ipcMain.handle("models:list", async () => modelListState());
ipcMain.handle("ai-models:list", async () => aiModelState());
// Connections: Linear, Notion, Google Drive (through Composio) and Apple Reminders.
let integrationJob = null;
ipcMain.handle("integrations:state", async () => actionSender.state());
ipcMain.handle("integrations:set-mode", async (_event, mode) => actionSender.setMode(String(mode)));
ipcMain.handle("integrations:connect", async (event, toolkit) => {
  if (!["linear", "notion", "googledrive"].includes(toolkit)) throw new Error("That app isn't supported.");
  integrationJob?.controller.abort();
  const job = { controller: new AbortController() };
  integrationJob = job;
  try {
    const result = await actionSender.connect(toolkit, {
      job,
      signal: job.controller.signal,
      progress: (update) => sendToPanels("integrations:progress", { toolkit, ...update }),
      onWaiting: () => sendToPanels("integrations:progress", { toolkit, state: "waiting", message: "Finish signing in in your browser." }),
    });
    bringBack(BrowserWindow.fromWebContents(event.sender));
    return result;
  } finally {
    if (integrationJob === job) integrationJob = null;
  }
});
ipcMain.handle("integrations:cancel", () => integrationJob?.controller.abort());
ipcMain.handle("integrations:disconnect", async (_event, toolkit) => actionSender.disconnect(String(toolkit)));
ipcMain.handle("integrations:options", async (_event, kind, query) => actionSender.options(String(kind), String(query || "")));
ipcMain.handle("integrations:choose", async (_event, kind, choice) => actionSender.choose(String(kind), choice || null));
ipcMain.handle("integrations:auto-send", async (_event, options) => actionSender.setAutoSend(options || {}));
ipcMain.handle("integrations:sent", async () => actionSender.sent());
// Opens a sent item or a saved Doc: only Linear, Notion and Google Docs links.
ipcMain.handle("integrations:open", async (_event, url) => {
  const target = new URL(String(url));
  if (target.protocol !== "https:" || !/(^|\.)(linear\.app|notion\.so|docs\.google\.com)$/.test(target.hostname)) throw new Error("That link can't be opened.");
  await shell.openExternal(target.href);
});
ipcMain.handle("integrations:send", async (_event, meetingId, index, destination) => {
  const result = await actionSender.send(String(meetingId), Number(index), String(destination));
  recorderWindow?.webContents.send("integrations:changed");
  return result;
});
ipcMain.handle("ai-models:install", async (_event, id) => {
  void aiModels.install(String(id)).catch((error) => console.error("On-device model install failed:", error.message));
  return aiModelState();
});
ipcMain.handle("ai-models:cancel", async (_event, id) => {
  aiModels.cancel(String(id));
  return aiModelState();
});
ipcMain.handle("ai-models:remove", async (_event, id) => {
  if (String(id) === settings.localAiModelId) localAI?.stop();
  await aiModels.remove(String(id));
  return aiModelState();
});
ipcMain.handle("notion:status", async () =>
  notionConnect.status(settings.notionDataSourceId, settings.notionDatabaseName),
);
ipcMain.handle("notion:connect", async (event, method) => {
  const chosen = method === "composio" ? "composio" : "cli";
  const account = await notionConnect.connect(chosen);
  bringBack(BrowserWindow.fromWebContents(event.sender));
  if (account) {
    const switched = chosen !== settings.notionAuth;
    await settingsStore.save({ notionAuth: chosen, notionComposioAccount: account.accountId || "" });
    await refreshRuntimeSettings();
    // A different sign-in may not see the saved database; if not, pick one again.
    if (switched && settings.notionDataSourceId) {
      const reachable = await notionConnect
        .request("GET", `v1/data_sources/${settings.notionDataSourceId}`, undefined, 30000)
        .then(() => true)
        .catch(() => false);
      if (!reachable) {
        await settingsStore.save({ notionDataSourceId: "", notionDatabaseName: "" });
        await refreshRuntimeSettings();
      }
    }
  }
  settingsWindow?.focus();
  return { account, status: await notionConnect.status(settings.notionDataSourceId, settings.notionDatabaseName) };
});
ipcMain.handle("notion:cancel", async () => notionConnect.cancel());
ipcMain.handle("notion:search", async (_event, query) => notionConnect.search(String(query || "")));
ipcMain.handle("notion:use-database", async (_event, { id, name }) => {
  if (!/^[0-9a-f-]{32,36}$/i.test(String(id || ""))) throw new Error("That isn't a Notion database.");
  const state = await settingsStore.save({ notionDataSourceId: id, notionDatabaseName: name || "" });
  await refreshRuntimeSettings();
  retryPendingNotionSaves();
  return state;
});
ipcMain.handle("notion:create-database", async (_event, parentPageId) => {
  const database = await notionConnect.createDatabase(String(parentPageId || ""));
  const state = await settingsStore.save({ notionDataSourceId: database.id, notionDatabaseName: database.name });
  await refreshRuntimeSettings();
  return { database, state };
});
ipcMain.handle("notion:disconnect", async () => {
  const state = await settingsStore.save({ notionDataSourceId: "", notionDatabaseName: "", notesDestination: "folder" });
  await refreshRuntimeSettings();
  return state;
});
ipcMain.handle("updates:status", async () => updater?.state || { state: "idle", supported: false, currentVersion: app.getVersion() });
ipcMain.handle("updates:check", async () => updater?.check());
ipcMain.handle("updates:install", async () => {
  if (phase !== "idle") throw new Error("Finish the current call first; the update installs right after.");
  return installUpdate();
});
ipcMain.handle("dictation:status", async () => dictationStatus());
ipcMain.handle("dictation:capture-hotkey", async () => {
  const hotkey = await ensureHotkeyHelper().capture();
  return hotkey ? { hotkey, label: hotkeyLabel(hotkey) } : null;
});
ipcMain.handle("dictation:cancel-capture", async () => hotkeyHelper?.cancelCapture());
ipcMain.handle("models:install", async (_event, id) => {
  modelManager.install(id).catch((error) => console.error(`Model install failed (${id}):`, error));
  return true;
});
ipcMain.handle("models:cancel", async (_event, id) => modelManager.cancel(id));
ipcMain.handle("models:remove", async (_event, id) => {
  if (phase !== "idle") throw new Error("Stop the current recording before removing a model.");
  const selected = activeTranscriptionModel();
  await modelManager.remove(id);
  if (selected?.catalogId === id) await settingsStore.save({ transcriptionModelId: "" });
  await refreshRuntimeSettings();
  return modelListState();
});
ipcMain.handle("models:select", async (_event, modelId) => selectTranscriptionModel(modelId));

ipcMain.on("recorder:command-result", (_event, { id, result, error }) => {
  const waiter = commandWaiters.get(id);
  if (!waiter) return;
  commandWaiters.delete(id);
  if (error) waiter.reject(new Error(error));
  else waiter.resolve(result);
});


/* Ember Record: screen recordings with the camera and microphone, written up like calls. */

let recordings = null;
let screenRecorder = null;
let recordingQueue = Promise.resolve();

protocol.registerSchemesAsPrivileged([
  { scheme: "ember-media", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

function recordHelperPath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, "bin", "meeting-notes-record")
    : path.join(app.getAppPath(), "native", "record", "meeting-notes-record");
}

function recordingsChanged() {
  recorderWindow?.webContents.send("recordings:changed");
  scheduleDriveBackup();
}

function openRecording(id, { edit = false, share = false } = {}) {
  showControlsWindow();
  recorderWindow?.webContents.send("app:open-recording", id, edit, share);
}

/* Ember Drive: cloud storage as a drive in Finder (native/drive), with search, offline files and backups. */

let drive = null;
let driveSearchWindow = null;

// Installed from the zip Ember ships, beside the drive's socket; development runs use the build where it is.
function driveHelperPath() {
  return app.isPackaged
    ? path.join(app.getPath("home"), "Library", "Application Support", "Ember Drive", "Ember Drive.app")
    : path.join(app.getAppPath(), "native", "drive", "build", "export", "Ember Drive.app");
}

function sendToAllWindows(channel, payload) {
  for (const window of BrowserWindow.getAllWindows()) if (!window.isDestroyed()) window.webContents.send(channel, payload);
}

function startDrive() {
  drive = new DriveService({
    helperApp: driveHelperPath(),
    bundle: app.isPackaged ? { zip: path.join(process.resourcesPath, "EmberDrive.zip"), version: path.join(process.resourcesPath, "EmberDrive.version") } : null,
    cleanStrays: !app.isPackaged,
    onStatus: () => {
      sendToAllWindows("drive:status", driveStatus());
      rebuildMenu();
      scheduleDriveBackup();
    },
    onEvent: (name, data) => {
      if (name === "openSearch") showDriveSearch();
      else if (name === "test") sendToAllWindows("drive:test", data);
      else if (name === "shareFile") void shareFromDrive(data?.path);
    },
  });
  if (!drive.status.supported) return;
  drive.start().catch((error) => console.warn("Ember Drive:", error.message));
  // ⌃⌥O searches the whole drive, from anywhere.
  globalShortcut.register("Control+Alt+O", () => {
    if (drive?.status.configured) toggleDriveSearch();
    else void showSettingsWindow("drive");
  });
}

/** The drive's state, and whether Ghost (which Ember Drive replaces) is still installed. */
function driveStatus() {
  return { ...(drive?.status || { supported: false }), ghostInstalled: fs.existsSync("/Applications/Ghost.app") };
}

function toggleDriveSearch() {
  if (driveSearchWindow?.isVisible()) driveSearchWindow.hide();
  else showDriveSearch();
}

function showDriveSearch() {
  if (!driveSearchWindow || driveSearchWindow.isDestroyed()) {
    driveSearchWindow = new BrowserWindow({
      width: 640,
      height: 440,
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      movable: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      fullscreenable: false,
      hasShadow: true,
      backgroundColor: "#00000000",
      webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    driveSearchWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    void driveSearchWindow.loadFile(path.join(RENDERER_DIR, "record.html"), { hash: "drive-search" });
    // Clicking away closes it.
    driveSearchWindow.on("blur", () => setTimeout(() => driveSearchWindow?.isFocused() === false && driveSearchWindow.hide(), 150));
  }
  // On the display the pointer is on, a little above the middle.
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const { x, y, width, height } = display.workArea;
  driveSearchWindow.setPosition(Math.round(x + (width - 640) / 2), Math.round(y + height / 2 - height * 0.12 - 220));
  driveSearchWindow.webContents.send("drive:search-open");
  driveSearchWindow.show();
  driveSearchWindow.focus();
}

/** A video on the drive, shared through Ember: brought in as a recording, then its share dialog opens. */
async function shareFromDrive(file) {
  if (!file || !/\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(file)) {
    notify("Ember Drive", "Pick a video to share with Ember.");
    return;
  }
  try {
    const id = await importVideo(file);
    openRecording(id, { share: true });
  } catch (error) {
    notify("Couldn't share that video", error.message);
  }
}

/* Backups: recordings and notes kept in an "Ember" folder on the drive, when turned on. */

let driveBackupTimer = null;
let driveBackupRunning = false;

function scheduleDriveBackup(delay = 30_000) {
  if (!drive?.mountPath || !(settings?.driveBackupRecordings || settings?.driveBackupNotes)) return;
  clearTimeout(driveBackupTimer);
  driveBackupTimer = setTimeout(() => void backUpToDrive(), delay);
}

async function backUpToDrive() {
  if (driveBackupRunning || !drive?.mountPath) return 0;
  driveBackupRunning = true;
  let copied = 0;
  try {
    if (settings.driveBackupRecordings && recordings) {
      for (const item of recordings.list()) {
        const stored = recordings.get(item.id);
        if (!stored || item.status === "recording" || autoFinishing.has(item.id)) continue;
        const name = safeName(item.title);
        const folder = `Recordings/${item.createdAt.slice(0, 10)} ${name}`;
        if (await drive.backUp(plainVideo(item.id), `${folder}/${name}.mp4`).catch(() => false)) copied += 1;
        if (item.edited && (await drive.backUp(editedVideo(item.id), `${folder}/${name} (edited).mp4`).catch(() => false))) copied += 1;
        const transcript = (stored.transcript || []).map((line) => line.text).join(" ").trim();
        if (transcript || stored.summary) {
          const text = [`# ${item.title}`, "", stored.summary || "", "", ...(stored.chapters || []).map((chapter) => `- ${chapter.title}`), "", transcript].join("\n");
          const file = path.join(recordings.folder(item.id), "backup.md");
          const before = await fsp.readFile(file, "utf8").catch(() => null);
          if (before !== text) await fsp.writeFile(file, text, { mode: 0o600 });
          if (await drive.backUp(file, `${folder}/${name}.md`).catch(() => false)) copied += 1;
        }
      }
    }
    if (settings.driveBackupNotes && settings.notesDir && fs.existsSync(settings.notesDir)) {
      const walk = async (dir) => {
        for (const entry of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
          if (entry.name.startsWith(".")) continue;
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) await walk(full);
          else if (entry.name.endsWith(".md") && (await drive.backUp(full, `Notes/${path.relative(settings.notesDir, full)}`).catch(() => false))) copied += 1;
        }
      };
      await walk(settings.notesDir);
    }
  } finally {
    driveBackupRunning = false;
  }
  return copied;
}

const DRIVE_COMMANDS = new Set(["settings", "test", "save", "forget", "mount", "unmount", "open", "sidebar", "pin", "unpin", "sync", "search", "share", "reveal", "cache", "cacheLimit", "clearCache", "migrate", "purge", "enable"]);
ipcMain.handle("drive:status", async () => driveStatus());
// The provider guides' links: only the storage providers' own sign-up and console pages.
const DRIVE_GUIDE_HOSTS = new Set(["www.backblaze.com", "secure.backblaze.com", "dash.cloudflare.com", "s3.console.aws.amazon.com", "console.aws.amazon.com", "wasabi.com", "console.wasabisys.com"]);
ipcMain.handle("drive:open-guide", async (_event, url) => {
  const target = new URL(String(url || ""));
  if (target.protocol !== "https:" || !DRIVE_GUIDE_HOSTS.has(target.hostname)) throw new Error("That link can't be opened.");
  await shell.openExternal(target.href);
});
ipcMain.handle("drive:request", async (_event, cmd, args = {}) => {
  if (!DRIVE_COMMANDS.has(cmd)) throw new Error("That isn't something Ember Drive does.");
  return drive.request(cmd, args, cmd === "test" || cmd === "search" ? 300_000 : 60_000);
});
ipcMain.handle("drive:setup-cloudflare", async (_event, options = {}) => {
  if (!drive?.status.supported) throw new Error("Ember Drive needs macOS 26 or later.");
  return drive.setUpWithCloudflare(
    (method, apiPath, body) => actionSender.cloudflare(method, apiPath, body),
    (message) => sendToAllWindows("drive:setup-progress", message),
    { dryRun: Boolean(options?.dryRun) },
  );
});
ipcMain.handle("drive:backup-now", async () => backUpToDrive());
ipcMain.handle("drive:copy-link", async (_event, key) => {
  const url = await drive.request("share", { key });
  clipboard.writeText(url);
  return url;
});
ipcMain.handle("drive:share-video", async (_event, key) => {
  if (!drive?.mountPath) throw new Error("Ember Drive isn't mounted.");
  driveSearchWindow?.hide();
  await shareFromDrive(path.join(drive.mountPath, key));
});
ipcMain.handle("drive:hide-search", async () => driveSearchWindow?.hide());
ipcMain.handle("drive:open-search", async () => showDriveSearch());
// Where macOS lists drive extensions to turn on: Login Items & Extensions.
ipcMain.handle("drive:open-extension-settings", async () => shell.openExternal("x-apple.systempreferences:com.apple.LoginItems-Settings.extension"));
// After bringing Ghost's drive across: Ghost is quit, unmounted and moved to the Trash (only when you ask).
ipcMain.handle("drive:remove-ghost", async () => {
  await new Promise((resolve) => execFile("/usr/bin/osascript", ["-e", 'tell application id "com.lucassynnott.ghost" to quit'], () => resolve()));
  await new Promise((resolve) => execFile("/usr/sbin/diskutil", ["unmount", "/Volumes/Ghost"], () => resolve()));
  if (fs.existsSync("/Applications/Ghost.app")) await shell.trashItem("/Applications/Ghost.app");
  return true;
});

const EDITOR_DIR = path.join(app.getPath("userData"), "editor");
const EDITOR_CURSORS_DIR = path.join(EDITOR_DIR, "cursors");
const EDITOR_WALLPAPERS_DIR = path.join(EDITOR_DIR, "wallpapers");
const EDITOR_ASSETS_DIR = path.join(EDITOR_DIR, "assets");
const MEDIA_TYPES = {
  mp4: "video/mp4", mov: "video/quicktime", m4v: "video/mp4", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
  mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", aac: "audio/aac", flac: "audio/flac", ogg: "audio/ogg",
  woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf",
};

// ember-media://recording/<id>/video, with byte ranges so the player can seek.
async function serveRecordingMedia(request) {
  try {
    const url = new URL(request.url);
    const [, id, kind] = url.pathname.split("/");
    let file = null;
    if (url.hostname === "recording" && ["video", "thumb", "edited", "finished", "camera", "system"].includes(kind) && recordings?.get(id)) file = recordings.file(id, kind);
    // The editor's own files: macOS cursors, wallpapers, and backgrounds and audio you've added.
    else if (url.hostname === "cursor" && /^[a-z-]+$/.test(id)) file = path.join(EDITOR_CURSORS_DIR, `${id}.png`);
    else if (url.hostname === "wallpaper" && /^[\w-]+$/.test(id)) file = path.join(EDITOR_WALLPAPERS_DIR, `${id}${kind === "thumb" ? ".thumb" : ""}.jpg`);
    else if (url.hostname === "asset" && /^[\w-]+\.(png|jpe?g|webp|gif|mp4|mov|m4v|mp3|m4a|wav|aac|flac|ogg|woff2?|ttf)$/i.test(id)) file = path.join(EDITOR_ASSETS_DIR, id);
    if (!file) return new Response("Not found", { status: 404 });
    const { size } = await fsp.stat(file);
    const type = MEDIA_TYPES[path.extname(file).slice(1).toLowerCase()] || "application/octet-stream";
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || "");
    if (!range || (!range[1] && !range[2])) {
      return new Response(Readable.toWeb(fs.createReadStream(file)), {
        headers: { "Content-Type": type, "Content-Length": String(size), "Accept-Ranges": "bytes" },
      });
    }
    const start = Math.max(0, range[1] ? Number(range[1]) : size - Number(range[2]));
    const end = Math.min(size - 1, range[1] && range[2] ? Number(range[2]) : size - 1);
    if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    return new Response(Readable.toWeb(fs.createReadStream(file, { start, end })), {
      status: 206,
      headers: {
        "Content-Type": type,
        "Content-Length": String(end - start + 1),
        "Content-Range": `bytes ${start}-${end}/${size}`,
        "Accept-Ranges": "bytes",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

// Short pieces, so the transcript can be clicked to jump to a moment.
async function transcribeRecording(wavPath) {
  const model = activeTranscriptionModel();
  if (!model) throw new Error("No transcription model is installed. Download one in Settings → Transcription.");
  if (!model.realtime) {
    const text = String((await transcribeLocally(wavPath, { ...settings, whisperModel: model.path })) || "").trim();
    return text ? [{ start: 0, end: 0, text }] : [];
  }
  const { samples } = wavToSamples(await fsp.readFile(wavPath));
  const pieces = splitForTranscription(samples, { maxSeconds: 14, searchSeconds: 5 });
  const transcriber = await transcribers.acquire(model);
  try {
    const texts = [];
    for (const piece of pieces) {
      let peak = 0;
      for (let index = 0; index < piece.length; index += 16) peak = Math.max(peak, Math.abs(piece[index]));
      texts.push(piece.length < 3200 || peak < 0.01 ? "" : await transcriber.transcribe(piece));
    }
    return timedSegments(samples, pieces, texts);
  } finally {
    await transcribers.release(model);
  }
}

function processRecording(id) {
  recordingQueue = recordingQueue.then(() => writeUpRecording(id)).catch((error) => console.error("Recording write-up:", error));
  return recordingQueue;
}

async function writeUpRecording(id) {
  if (!recordings.get(id)) return;
  // A call's live transcription comes first: recordings wait until it and its notes are done.
  while (phase !== "idle" || finishingCalls.size) await new Promise((resolve) => setTimeout(resolve, 5000));
  if (!recordings.get(id)) return;
  await recordings.update(id, { status: "processing", error: null });
  recordingsChanged();
  try {
    const wav = recordings.file(id, "wav");
    let transcript = recordings.get(id).transcript || [];
    if (!transcript.length && fs.existsSync(wav)) {
      transcript = await transcribeRecording(wav);
      await recordings.update(id, { transcript });
      recordingsChanged();
    }
    let writeUp = null;
    if (transcript.length && settings.aiKey) {
      try {
        if (settings.aiLocal) await localAI?.warm();
        const raw = await callOpenAiCompatible({
          ...aiTarget(settings),
          system: WRITE_UP_PROMPT,
          user: writeUpPrompt(transcript, recordings.get(id).duration),
          headers: { "HTTP-Referer": "https://local.meetingnotes", "X-Title": "Ember" },
          signal: AbortSignal.timeout(180000),
        });
        writeUp = parseWriteUp(parseJsonObject(raw), recordings.get(id).duration);
      } catch (error) {
        console.warn("Recording write-up failed:", error.message);
      }
    }
    const item = recordings.get(id);
    if (!item) return;
    await recordings.update(id, {
      title: item.title || writeUp?.title || "",
      summary: writeUp?.summary || item.summary || "",
      chapters: writeUp ? writeUp.chapters : item.chapters || [],
      status: "ready",
      writtenUp: Boolean(writeUp) || Boolean(item.writtenUp),
    });
    await fsp.rm(wav, { force: true });
  } catch (error) {
    if (recordings.get(id)) await recordings.update(id, { status: "failed", error: error.message });
  }
  recordingsChanged();
}

function startEmberRecord() {
  recordings = new RecordingsStore({ dir: path.join(app.getPath("userData"), "recordings") });
  protocol.handle("ember-media", serveRecordingMedia);
  screenRecorder = new ScreenRecorder({
    binaryPath: recordHelperPath(),
    rendererDir: RENDERER_DIR,
    preload: path.join(__dirname, "record-preload.js"),
    store: recordings,
    getSettings: () => ({ ...settings, recordHotkeyLabel: settings.recordEnabled ? hotkeyLabel(settings.recordHotkey) : "" }),
    savePrefs: async (update) => {
      await settingsStore.save(update);
      Object.assign(settings, update);
    },
    notify,
  });
  let wasRecording = false;
  screenRecorder.on("state", () => {
    if (screenRecorder.recording !== wasRecording) rebuildMenu();
    wasRecording = screenRecorder.recording;
  });
  screenRecorder.on("idle", () => {
    wasRecording = false;
    rebuildMenu();
  });
  screenRecorder.on("recorded", (id) => {
    recordingsChanged();
    // Straight into the editor, to trim and polish while it's transcribed.
    openRecording(id, { edit: true });
    void processRecording(id);
    autoFinish(id);
  });
  for (const item of recordings.list()) {
    if (recordings.get(item.id).status === "pending") void processRecording(item.id);
  }
  // Finished versions made in an earlier look are made again in the current one; the earlier builds kept
  // them as the edit, which they're not.
  void (async () => {
    for (const item of recordings.list()) {
      const stored = recordings.get(item.id);
      if (stored.edited?.auto) {
        await fsp.rm(recordings.file(item.id, "edited"), { force: true }).catch(() => {});
        await recordings.update(item.id, { edited: null });
        autoFinish(item.id);
      } else if (staleFinish(stored)) autoFinish(item.id);
    }
  })();
  void recoverRecordings();
  startDrive();
}

// A recording cut short (Ember quit or crashed while recording) is looked at next time and brought
// back if its file can still be read.
async function recoverRecordings() {
  if (screenRecorder?.busy) return;
  const names = await fsp.readdir(recordings.dir).catch(() => []);
  for (const name of names) {
    if (recordings.get(name) || !/^\d{8}-\d{6}(-\d+)?$/.test(name)) continue;
    const video = path.join(recordings.dir, name, "recording.mp4");
    const tried = path.join(recordings.dir, name, ".recovery-tried");
    const stat = await fsp.stat(video).catch(() => null);
    if (!stat || stat.size < 50_000 || fs.existsSync(tried)) continue;
    // Tried once: a file that can't be read now won't be readable later either.
    await fsp.writeFile(tried, new Date().toISOString()).catch(() => {});
    const fixed = path.join(recordings.dir, name, "recovered.mp4");
    const result = await new Promise((resolve) =>
      execFile(recordHelperPath(), ["import", "--source", video, "--out", fixed], { timeout: 10 * 60 * 1000 }, (_error, stdout) => {
        try {
          resolve(JSON.parse(String(stdout || "").trim().split("\n").pop()));
        } catch {
          resolve(null);
        }
      }),
    );
    if (result?.type !== "done" || !(result.duration > 0.5)) continue;
    await fsp.rename(fixed, video);
    for (const extra of ["recovered.jpg", "recovered.wav"]) {
      const from = path.join(recordings.dir, name, extra);
      if (fs.existsSync(from)) await fsp.rename(from, path.join(recordings.dir, name, extra.replace("recovered", "recording")));
    }
    await recordings.add(name, {
      createdAt: new Date(stat.birthtimeMs || stat.mtimeMs).toISOString(),
      title: "Recovered recording",
      duration: Math.round(result.duration * 10) / 10,
      width: result.width,
      height: result.height,
      source: "Recovered after Ember closed",
      status: "pending",
      camera: fs.existsSync(path.join(recordings.dir, name, "recording.camera.mp4")) ? { layout: null } : null,
    });
    recordingsChanged();
    notify("Recording recovered", "A screen recording that was cut short is back in Recordings.");
    void processRecording(name);
  }
}

const fileNameSafe = (name) => String(name || "Recording").replace(/[\\/:*?"<>|]+/g, "-").trim().slice(0, 100) || "Recording";

ipcMain.handle("recordings:list", async (_event, query) => (recordings?.list(query) || []).map((item) => ({ ...item, finishing: autoFinishing.has(item.id) })));
ipcMain.handle("recordings:get", async (_event, id) => {
  // Opening a recording gets its plain version made, if it hasn't been, so it's ready to share.
  if (recordings?.get(id)) autoFinish(id);
  const item = recordings?.detail(id);
  return item ? { ...item, finishing: autoFinishing.has(id) } : null;
});
ipcMain.handle("recordings:folders", async () => recordings?.folders || []);
ipcMain.handle("recordings:folder-create", async (_event, name, color) => {
  const folder = await recordings.createFolder(name, color);
  recordingsChanged();
  return folder;
});
ipcMain.handle("recordings:folder-update", async (_event, id, changes) => {
  const folder = await recordings.updateFolder(id, changes || {});
  recordingsChanged();
  return folder;
});
ipcMain.handle("recordings:folder-delete", async (_event, id) => {
  await recordings.deleteFolder(id);
  recordingsChanged();
  return true;
});
ipcMain.handle("recordings:set-folder", async (_event, ids, folder) => {
  for (const id of [].concat(ids)) if (recordings.get(id)) await recordings.update(id, { folder: folder || null });
  recordingsChanged();
  return true;
});
ipcMain.handle("recordings:new", async () => screenRecorder?.open());
ipcMain.handle("recordings:open-folder", async () => {
  await fsp.mkdir(recordings.dir, { recursive: true });
  await shell.openPath(recordings.dir);
});
// Videos, brought in as recordings to edit, transcribe and share: picked (one or many) or dropped on the page.
const VIDEO_TYPES = ["mp4", "mov", "m4v", "webm", "mkv", "avi"];
ipcMain.handle("recordings:import", async (event) => {
  const { canceled, filePaths } = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender) || recorderWindow, {
    properties: ["openFile", "multiSelections"],
    filters: [{ name: "Videos", extensions: VIDEO_TYPES }],
  });
  if (canceled || !filePaths.length) return null;
  return importVideos(filePaths, event.sender);
});
ipcMain.handle("recordings:import-files", async (event, files) => {
  const paths = (Array.isArray(files) ? files : [])
    .map(String)
    .filter((file) => path.isAbsolute(file) && VIDEO_TYPES.includes(path.extname(file).slice(1).toLowerCase()) && fs.existsSync(file));
  if (!paths.length) throw new Error("Those aren't videos Ember can open. Try MP4, MOV, M4V, WebM, MKV or AVI.");
  return importVideos(paths, event.sender);
});

/** Brings videos in one at a time; each is transcribed in turn once it's in. */
async function importVideos(files, sender) {
  const ids = [];
  const failed = [];
  const progress = (done) => !sender.isDestroyed() && sender.send("recordings:import-progress", { done, total: files.length });
  progress(0);
  for (const [index, file] of files.entries()) {
    try {
      ids.push(await importVideo(file));
    } catch (error) {
      failed.push({ name: path.basename(file), error: error.message });
    }
    progress(index + 1);
  }
  return { ids, failed };
}

/** Brings any video in as a recording to edit, transcribe and share. */
async function importVideo(source) {
  const id = recordings.newId();
  const folder = recordings.folder(id);
  await fsp.mkdir(folder, { recursive: true, mode: 0o700 });
  const result = await new Promise((resolve) => {
    execFile(recordHelperPath(), ["import", "--source", source, "--out", recordings.file(id, "video")], { timeout: 30 * 60 * 1000, maxBuffer: 1e6 }, (_error, stdout) => {
      const line = String(stdout || "").trim().split("\n").pop();
      try {
        resolve(JSON.parse(line));
      } catch {
        resolve({ type: "error", message: "Couldn't bring that video in." });
      }
    });
  });
  if (result.type !== "done") {
    await fsp.rm(folder, { recursive: true, force: true });
    throw new Error(result.message || "Couldn't bring that video in.");
  }
  await recordings.add(id, {
    createdAt: new Date().toISOString(),
    title: path.basename(source).replace(/\.\w+$/, ""),
    duration: Math.round(result.duration * 10) / 10,
    width: result.width,
    height: result.height,
    source: "Imported video",
    status: "pending",
  });
  recordingsChanged();
  void processRecording(id);
  return id;
}
ipcMain.handle("recordings:rename", async (_event, id, title) => {
  await recordings.update(id, { title: String(title || "").replace(/\s+/g, " ").trim().slice(0, 120) });
  recordingsChanged();
  return true;
});
ipcMain.handle("recordings:remove", async (_event, id) => {
  // Deleting a shared recording takes its link down too.
  const share = recordings.get(id)?.share;
  if (share) await shareService().remove(share.id).catch((error) => console.warn("Unshare on delete:", error.message));
  await recordings.remove(id, (folder) => shell.trashItem(folder));
  recordingsChanged();
  return true;
});
ipcMain.handle("recordings:retry", async (_event, id) => {
  if (recordings.get(id)) await recordings.update(id, { status: "pending", error: null });
  recordingsChanged();
  void processRecording(id);
  return true;
});
// The recording as the recording page shows it: the plain finished version (webcam and cursor), or as recorded.
function plainVideo(id) {
  const file = recordings.file(id, "finished");
  return recordings.get(id)?.finished && fs.existsSync(file) ? file : recordings.file(id, "video");
}
// The editor's export, when there is one.
function editedVideo(id) {
  const file = recordings.file(id, "edited");
  const item = recordings.get(id);
  return item?.edited && !item.edited.auto && fs.existsSync(file) ? file : plainVideo(id);
}
ipcMain.handle("recordings:reveal", async (_event, id) => {
  await finished(id);
  shell.showItemInFolder(plainVideo(id));
});
// The video itself on the clipboard, ready to paste into Slack, Mail or Finder.
ipcMain.handle("recordings:copy-file", async (_event, id) => {
  await finished(id);
  const file = plainVideo(id);
  const escaped = file.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  clipboard.writeBuffer(
    "NSFilenamesPboardType",
    Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><array><string>${escaped}</string></array></plist>`),
  );
  return true;
});
ipcMain.handle("recordings:export", async (_event, id) => {
  const item = recordings.detail(id);
  if (!item) return null;
  const { canceled, filePath } = await dialog.showSaveDialog(recorderWindow, {
    defaultPath: path.join(app.getPath("downloads"), `${fileNameSafe(item.title)}.mp4`),
    filters: [{ name: "MPEG-4 video", extensions: ["mp4"] }],
  });
  if (canceled || !filePath) return null;
  await finished(id);
  await fsp.copyFile(plainVideo(id), filePath);
  return filePath;
});

/* The editor: edit.json beside the recording, and an export rendered by the record helper. */

const recordingExports = new Map();

/*
 * Finishing: straight after a recording, a finished version in your default style (webcam bubble,
 * smooth cursor, zooms), planned by the editor in a hidden window and rendered by the record helper.
 * Sharing, copying and exporting wait for it, so they never send the bare screen.
 */
const autoFinishing = new Map();
const autoChildren = new Map();
let autoFinishQueue = Promise.resolve();

// The look the finished version is made in; one made in an earlier look is made again.
const FINISH_LOOK = "plain-2";
function staleFinish(item) {
  return Boolean(item?.finished) && item.finished.look !== FINISH_LOOK;
}

function needsFinishing(id) {
  const item = recordings.get(id);
  if (!item || (item.finished && !staleFinish(item) && fs.existsSync(recordings.file(id, "finished"))) || item.status === "recording") return false;
  if (fs.existsSync(recordings.file(id, "camera"))) return true;
  try {
    return Boolean(JSON.parse(fs.readFileSync(recordings.file(id, "cursor"), "utf8")).cursorHidden);
  } catch {
    return false;
  }
}

function autoFinish(id) {
  if (settings?.recordAutoFinish === false || autoFinishing.has(id) || !needsFinishing(id)) return;
  const entry = { window: null, started: false, resolve: () => {} };
  entry.promise = new Promise((resolve) => (entry.resolve = resolve));
  autoFinishing.set(id, entry);
  recordingsChanged();
  autoFinishQueue = autoFinishQueue.then(() => runAutoFinish(id, entry)).catch((error) => {
    console.error("Finishing the recording:", error);
    endAutoFinish(id);
  });
}

async function runAutoFinish(id, entry) {
  // Not while a call is being recorded: it waits, as the write-up does.
  while (phase !== "idle" || finishingCalls.size) await new Promise((resolve) => setTimeout(resolve, 5000));
  if (autoFinishing.get(id) !== entry) return;
  if (!needsFinishing(id)) return endAutoFinish(id);
  const window = new BrowserWindow({
    show: false,
    width: 1280,
    height: 800,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  entry.window = window;
  // Closed before it planned anything (it couldn't): give up quietly.
  window.on("closed", () => !entry.started && endAutoFinish(id));
  const timer = setTimeout(() => !entry.started && endAutoFinish(id), 60000);
  await window.loadFile(path.join(RENDERER_DIR, "index.html"), { hash: `auto-finish=${encodeURIComponent(id)}` }).catch(() => endAutoFinish(id));
  await entry.promise;
  clearTimeout(timer);
}

function endAutoFinish(id) {
  const entry = autoFinishing.get(id);
  if (!entry) return;
  autoFinishing.delete(id);
  if (entry.window && !entry.window.isDestroyed()) entry.window.destroy();
  entry.resolve();
  recordingsChanged();
}

function stopAutoFinish(id) {
  autoChildren.get(id)?.kill();
  autoChildren.delete(id);
  endAutoFinish(id);
}

/** Waits for a recording's finished version, starting it if it was never made (older recordings). */
async function finished(id) {
  autoFinish(id);
  await autoFinishing.get(id)?.promise;
}

async function readJson(file) {
  try {
    return JSON.parse(await fsp.readFile(file, "utf8"));
  } catch {
    return null;
  }
}

ipcMain.handle("recordings:edit-load", async (_event, id) => {
  const item = recordings.get(id);
  if (!item) return null;
  const cursor = await readJson(recordings.file(id, "cursor"));
  const editor = await readJson(EDITOR_STATE_FILE);
  return {
    id,
    title: recordings.summaryOf(item).title,
    share: recordings.summaryOf(item).share || null,
    duration: item.duration,
    width: item.width,
    height: item.height,
    project: await readJson(recordings.file(id, "project")),
    pointer: Array.isArray(cursor?.samples) ? cursor.samples : null,
    cursorHidden: Boolean(cursor?.cursorHidden),
    hasCamera: fs.existsSync(recordings.file(id, "camera")),
    hasSystem: fs.existsSync(recordings.file(id, "system")),
    cameraLayout: item.camera?.layout || null,
    defaults: editor?.defaults || null,
    autoZooms: editor?.autoZooms !== false,
    transcript: item.transcript || [],
  };
});
ipcMain.handle("recordings:edit-save", async (_event, id, project) => {
  if (!recordings.get(id)) throw new Error("Unknown recording.");
  const text = JSON.stringify(project);
  if (text.length > 2_000_000) throw new Error("That edit is too large to save.");
  const file = recordings.file(id, "project");
  await fsp.writeFile(`${file}.tmp`, text, { mode: 0o600 });
  await fsp.rename(`${file}.tmp`, file);
  // "Last edited", for sorting the library; written at most once a minute.
  const item = recordings.get(id);
  if (!item.editedAt || Date.now() - Date.parse(item.editedAt) > 60000) await recordings.update(id, { editedAt: new Date().toISOString() });
  return true;
});
ipcMain.handle("recordings:edit-export", async (_event, id, spec, extra = {}) => {
  if (!recordings.get(id)) throw new Error("Unknown recording.");
  // The plain finished version, from its hidden window: its own file, so it never meets your edit.
  const auto = Boolean(extra.auto) && autoFinishing.has(id);
  if (auto && autoChildren.has(id)) return false;
  if (!auto && recordingExports.has(id)) throw new Error("This recording is already exporting.");
  if (!spec || !Array.isArray(spec.clips) || !spec.clips.length || !Array.isArray(spec.view) || spec.view.length > 60 * 60 * 60 * 4) {
    throw new Error("There's nothing to export.");
  }
  const gif = Boolean(spec.gif);
  // Clips from other recordings: their files, in the order the plan numbers them.
  spec.sourceFiles = (Array.isArray(spec.sources) ? spec.sources : []).map((other) => {
    if (!recordings.get(other)) throw new Error("A clip's recording has been deleted.");
    return recordings.file(other, "video");
  });
  // Exporting to share: no file to save, the edited version is what gets uploaded.
  const toShare = (Boolean(extra.share) || auto) && !gif;
  // Where the finished video goes, asked first so the export can run while you get on with things.
  let savePath = null;
  if (!toShare) {
    const { canceled, filePath } = await dialog.showSaveDialog(recorderWindow, {
      defaultPath: path.join(app.getPath("downloads"), `${fileNameSafe(recordings.summaryOf(recordings.get(id)).title)}.${gif ? "gif" : "mp4"}`),
      filters: [gif ? { name: "GIF", extensions: ["gif"] } : { name: "MPEG-4 video", extensions: ["mp4"] }],
    });
    if (canceled || !filePath) return false;
    savePath = filePath;
  }
  // Added audio and video backgrounds must be the editor's own copies.
  const asset = (url) => {
    const match = /^ember-media:\/\/asset\/([\w-]+\.\w+)\/file$/.exec(String(url || ""));
    if (match) return path.join(EDITOR_ASSETS_DIR, match[1]);
    // A clip's own sound, separated from it, plays from the recording itself.
    const own = /^ember-media:\/\/recording\/([\w-]+)\/video$/.exec(String(url || ""));
    return own && recordings.get(own[1]) ? recordings.file(own[1], "video") : null;
  };
  for (const block of spec.audio?.extras || []) block.file = asset(block.file);
  if (spec.audio?.extras) spec.audio.extras = spec.audio.extras.filter((block) => block.file && fs.existsSync(block.file));
  const backgroundVideo = asset(extra.backgroundVideo);
  // Webcam footage you added replaces (or stands in for) the recorded camera.
  const cameraFile = asset(extra.cameraFile);
  const camera = cameraFile && fs.existsSync(cameraFile) ? cameraFile : fs.existsSync(recordings.file(id, "camera")) ? recordings.file(id, "camera") : null;
  const captionsFile = typeof extra.captions === "string" && extra.captions.length < 2_000_000 ? extra.captions : null;
  const specPath = path.join(recordings.folder(id), auto ? "export-spec.auto.json" : "export-spec.json");
  await fsp.writeFile(specPath, JSON.stringify(spec), { mode: 0o600 });
  // The finished version is written aside and only takes its place when it's done.
  const autoOut = path.join(recordings.folder(id), "finished.part.mp4");
  const send = auto ? () => {} : (progress) => recorderWindow?.webContents.send("recordings:export-progress", { id, ...progress });
  const child = require("node:child_process").spawn(
    recordHelperPath(),
    [
      "export",
      "--source",
      recordings.file(id, "video"),
      "--spec",
      specPath,
      "--out",
      gif ? savePath : auto ? autoOut : recordings.file(id, "edited"),
      ...(camera ? ["--camera-source", camera] : []),
      ...(fs.existsSync(recordings.file(id, "system")) ? ["--system-source", recordings.file(id, "system")] : []),
      ...(backgroundVideo && fs.existsSync(backgroundVideo) ? ["--background-video", backgroundVideo] : []),
    ],
    { stdio: ["pipe", "pipe", "pipe"] },
  );
  if (auto) autoChildren.set(id, child);
  else recordingExports.set(id, child);
  if (auto) {
    const entry = autoFinishing.get(id);
    entry.started = true;
    // The picture is planned; the hidden editor isn't needed for the rest.
    setTimeout(() => entry.window && !entry.window.isDestroyed() && entry.window.destroy(), 300);
  }
  send({ state: "running", value: 0 });
  let buffer = "";
  let finished = false;
  const finish = async (message) => {
    if (finished) return;
    finished = true;
    if (recordingExports.get(id) === child) recordingExports.delete(id);
    if (autoChildren.get(id) === child) autoChildren.delete(id);
    await fsp.rm(specPath, { force: true });
    if (auto) {
      const item = recordings.get(id);
      if (message.type === "done" && item && autoFinishing.has(id)) {
        await fsp.rename(autoOut, recordings.file(id, "finished"));
        await recordings.update(id, {
          finished: { duration: Math.round(message.duration * 10) / 10, width: message.width, height: message.height, exportedAt: new Date().toISOString(), look: FINISH_LOOK },
        });
      } else {
        await fsp.rm(autoOut, { force: true });
        if (message.type !== "done" && message.type !== "cancelled") console.warn("Finishing the recording:", message.message);
      }
      endAutoFinish(id);
      return;
    }
    if (message.type === "done" && gif) {
      send({ state: "done", value: 1, path: savePath });
    } else if (message.type === "done" && recordings.get(id)) {
      await recordings.update(id, {
        edited: { duration: Math.round(message.duration * 10) / 10, width: message.width, height: message.height, exportedAt: new Date().toISOString() },
      });
      recordingsChanged();
      if (toShare) {
        send({ state: "done", value: 1, path: null });
        return;
      }
      try {
        await fsp.copyFile(recordings.file(id, "edited"), savePath);
        // Captions beside the video, if asked: name.srt and name.vtt.
        if (captionsFile) {
          const base = savePath.replace(/\.mp4$/i, "");
          await fsp.writeFile(`${base}.vtt`, captionsFile, "utf8");
          await fsp.writeFile(`${base}.srt`, vttToSrt(captionsFile), "utf8");
        }
        send({ state: "done", value: 1, path: savePath });
      } catch (error) {
        send({ state: "failed", value: 0, error: `Exported, but couldn't save it there: ${error.message}` });
      }
    } else if (message.type === "cancelled") {
      send({ state: "cancelled", value: 0 });
    } else {
      send({ state: "failed", value: 0, error: message.message || "The export failed." });
    }
  };
  child.stdout.on("data", (chunk) => {
    buffer += chunk.toString();
    let newline;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        continue;
      }
      if (message.type === "progress") send({ state: "running", value: message.value });
      else void finish(message);
    }
  });
  child.stderr.on("data", (chunk) => console.warn("Export:", chunk.toString().trim()));
  child.on("error", (error) => void finish({ type: "error", message: error.message }));
  child.on("close", () => void finish({ type: "error", message: "The export stopped unexpectedly." }));
  return true;
});
ipcMain.handle("recordings:edit-cancel", async (_event, id) => {
  recordingExports.get(id)?.stdin.write("cancel\n");
  return true;
});
// Back to the original: the edited video and the edit are both removed.
/* Sharing as links, from the user's own Cloudflare (connected through Composio). */

let shareServiceInstance = null;
let shareSetupJob = null;
const sharesInFlight = new Map();

function shareService() {
  shareServiceInstance ||= new ShareService({
    cloudflare: (method, apiPath, body) => actionSender.cloudflare(method, apiPath, body),
    store: new ShareStore({
      filePath: path.join(app.getPath("userData"), "share.json"),
      encrypt: (value) => {
        if (!safeStorage.isEncryptionAvailable()) throw new Error("macOS secure storage is unavailable, so sharing can't be set up.");
        return safeStorage.encryptString(value).toString("base64");
      },
      decrypt: (value) => safeStorage.decryptString(Buffer.from(value, "base64")),
    }),
  });
  return shareServiceInstance;
}

async function shareState() {
  const integrations = await actionSender.state();
  const config = shareService().config;
  return {
    connected: Boolean(integrations.connected.cloudflare),
    mode: integrations.mode,
    ready: Boolean(config && integrations.connected.cloudflare),
    url: config?.url || null,
    accountName: config?.accountName || null,
    setting: Boolean(shareSetupJob),
  };
}

const errorReply = (error) => ({ error: error.message, code: error.code || null, url: error.url || null });

let shareGuideInstance = null;
function shareGuide() {
  shareGuideInstance ||= new ShareGuide({ rendererDir: RENDERER_DIR });
  return shareGuideInstance;
}

const whenAborted = (job) =>
  new Promise((_resolve, reject) => {
    if (job.controller.signal.aborted) reject(new Error("Cancelled."));
    job.controller.signal.addEventListener("abort", () => reject(new Error("Cancelled.")));
  });

async function runShareSetup(onStep = () => {}) {
  const send = (update) => sendToPanels("share:progress", update);
  try {
    await shareService().setup((step) => {
      send({ state: "working", ...step });
      onStep(step);
    });
    send({ state: "done", message: "Ready to share." });
    return { ok: true, ...(await shareState()) };
  } catch (error) {
    send({ state: "failed", message: error.message, url: error.url || null });
    return { ok: false, ...errorReply(error) };
  }
}

// Setup with the floating guide: it says what's happening, and waits on you where Cloudflare needs
// you (turning on R2) or something went wrong, then tries again.
async function guidedSetup(guide, job) {
  for (;;) {
    guide.show({ step: "setup", substep: "account", message: null });
    const result = await runShareSetup((step) => guide.show({ step: "setup", substep: step.step }));
    if (result.ok) {
      guide.finish({ step: "done", url: result.url });
      return result;
    }
    if (result.code === "r2" && result.url) {
      guide.show({ step: "r2", url: result.url });
      await shell.openExternal(result.url);
    } else {
      guide.show({ step: "failed", message: result.error, canRetry: true });
    }
    await Promise.race([guide.waitFor("retry"), whenAborted(job)]);
  }
}

ipcMain.handle("share:state", async () => shareState());
// Connect Cloudflare in Composio, then set everything up. Cloudflare's API keys page opens beside
// Composio's form, since that's where the key it asks for is.
ipcMain.handle("share:connect", async (event) => {
  if (shareSetupJob) throw new Error("Sharing is already being set up.");
  const job = { controller: new AbortController() };
  shareSetupJob = job;
  const guide = shareGuide();
  const owner = BrowserWindow.fromWebContents(event.sender);
  guide.onCancel = () => job.controller.abort();
  guide.onBack = () => bringBack(owner);
  try {
    const before = await actionSender.state();
    if (!before.connected.cloudflare) {
      // 1. The key, from Cloudflare.
      sendToPanels("share:progress", { state: "waiting", step: "connect", message: "Follow the steps in the card at the top right of your screen." });
      guide.show({ step: "key", url: null });
      await shell.openExternal(CLOUDFLARE_KEYS);
      await Promise.race([guide.waitFor("copied"), whenAborted(job)]);
      // 2. Into Composio, which Ember watches for.
      guide.show({ step: "paste", url: null });
      await actionSender.connect("cloudflare", {
        job,
        signal: job.controller.signal,
        progress: (update) => update.url && guide.show({ step: "paste", url: update.url }),
        onWaiting: (url) => guide.show({ step: "paste", url: url || null }),
      });
    }
    // 3. Everything else.
    return await guidedSetup(guide, job);
  } catch (error) {
    const cancelled = job.controller.signal.aborted;
    sendToPanels("share:progress", { state: "failed", message: cancelled ? "Setup was cancelled." : error.message });
    // Connecting failed: start again from Ember, which reopens Composio.
    if (!cancelled) guide.show({ step: "failed", message: error.message, canRetry: false });
    return { ok: false, ...errorReply(cancelled ? new Error("Setup was cancelled.") : error) };
  } finally {
    if (shareSetupJob === job) shareSetupJob = null;
  }
});
ipcMain.handle("share:cancel", () => {
  shareSetupJob?.controller.abort();
  shareGuideInstance?.hide();
});
ipcMain.handle("share:setup", async () => {
  if (shareSetupJob) throw new Error("Sharing is already being set up.");
  const job = { controller: new AbortController() };
  shareSetupJob = job;
  const guide = shareGuide();
  guide.onCancel = () => job.controller.abort();
  guide.onBack = () => showControlsWindow();
  try {
    return await guidedSetup(guide, job);
  } catch (error) {
    return { ok: false, ...errorReply(error) };
  } finally {
    if (shareSetupJob === job) shareSetupJob = null;
  }
});
ipcMain.handle("share:disconnect", async () => {
  await shareService().store.clear();
  await actionSender.disconnect("cloudflare").catch(() => {});
  return shareState();
});
// Only Cloudflare's dashboard: to turn on R2, or look at the share Worker.
ipcMain.handle("share:open-cloudflare", async (_event, url) => {
  const target = new URL(String(url || "https://dash.cloudflare.com"));
  if (target.protocol !== "https:" || target.hostname !== "dash.cloudflare.com") throw new Error("That link can't be opened.");
  await shell.openExternal(target.href);
});

/** What the share page shows: the edited version's times when that's what's shared. */
/** What a share page shows: the editor's version's times when that's what's shared, else the recording's. */
async function shareDetails(id, options, previous = null, useEdited = false) {
  const item = recordings.get(id);
  const summary = recordings.summaryOf(item);
  const edited = useEdited && Boolean(summary.edited);
  const retimed = edited;
  const project = retimed ? await readJson(recordings.file(id, "project")) : null;
  const transcript = options.transcript === false ? [] : retimed ? retime(project, item.transcript || []) : item.transcript || [];
  const chapters = retimed ? retime(project, item.chapters || []) : item.chapters || [];
  const days = Number(options.expiresDays) || 0;
  let password = previous?.password || null;
  if (typeof options.password === "string") password = options.password ? hashPassword(options.password) : null;
  return {
    edited,
    details: {
      title: summary.title,
      summary: item.summary || "",
      chapters,
      transcript,
      duration: edited ? summary.edited.duration : summary.finished?.duration || item.duration,
      width: edited ? summary.edited.width : summary.finished?.width || item.width,
      height: edited ? summary.edited.height : summary.finished?.height || item.height,
      createdAt: item.createdAt,
      expiresAt: days ? new Date(Date.now() + days * 86400000).toISOString() : options.expiresDays === undefined ? previous?.expiresAt || null : null,
      password,
      download: options.download === undefined ? Boolean(previous?.download) : Boolean(options.download),
      hasThumb: fs.existsSync(recordings.file(id, "thumb")),
    },
  };
}

function shareRecord(share, details, edited, options) {
  return {
    id: share.id,
    url: share.url,
    sharedAt: new Date().toISOString(),
    expiresAt: details.expiresAt,
    hasPassword: Boolean(details.password),
    password: details.password,
    download: details.download,
    transcript: options.transcript !== false,
    edited,
  };
}

// Uploads the recording and copies its link straight away. From the recording page it's the plain version,
// exactly as the page shows it; from the editor (version: "edited") it's your edit.
ipcMain.handle("recordings:share", async (_event, id, options = {}) => {
  const useEdited = options.version === "edited";
  const item = recordings.get(id);
  if (!item) throw new Error("Unknown recording.");
  if (sharesInFlight.has(id)) throw new Error("This recording is already uploading.");
  const config = shareService().config;
  if (!config) return { error: "Set up sharing first.", code: "setup" };
  if (!useEdited) await finished(id);
  const shareId = item.share?.id || newShareId();
  const { edited, details } = await shareDetails(id, options, item.share, useEdited);
  const url = `${config.url}/v/${shareId}`;
  clipboard.writeText(url);
  const controller = new AbortController();
  sharesInFlight.set(id, controller);
  const send = (progress) => recorderWindow?.webContents.send("recordings:share-progress", { id, url, ...progress });
  send({ state: "uploading", value: 0 });
  try {
    const share = await shareService().share({
      shareId,
      video: edited ? editedVideo(id) : plainVideo(id),
      thumb: details.hasThumb ? recordings.file(id, "thumb") : null,
      details,
      signal: controller.signal,
      onProgress: (value) => send({ state: "uploading", value }),
    });
    await recordings.update(id, { share: shareRecord(share, details, edited, options) });
    recordingsChanged();
    send({ state: "done", value: 1 });
    return { ok: true, url: share.url };
  } catch (error) {
    send({ state: "failed", value: 0, error: error.message });
    return errorReply(error);
  } finally {
    sharesInFlight.delete(id);
  }
});
ipcMain.handle("recordings:share-cancel", async (_event, id) => sharesInFlight.get(id)?.abort());
// New settings for a shared video: no upload, the page just changes.
ipcMain.handle("recordings:share-update", async (_event, id, options = {}) => {
  const item = recordings.get(id);
  if (!item?.share) throw new Error("This recording isn't shared.");
  const { details } = await shareDetails(id, options, item.share, Boolean(item.share.edited));
  try {
    await shareService().update(item.share.id, details);
  } catch (error) {
    return errorReply(error);
  }
  await recordings.update(id, { share: { ...shareRecord(item.share, details, item.share.edited, { transcript: options.transcript ?? item.share.transcript }), sharedAt: item.share.sharedAt } });
  recordingsChanged();
  return { ok: true };
});
ipcMain.handle("recordings:unshare", async (_event, id) => {
  const item = recordings.get(id);
  if (!item?.share) return { ok: true };
  try {
    await shareService().remove(item.share.id);
  } catch (error) {
    // The video is still online, so it isn't forgotten here.
    return errorReply(error);
  }
  await recordings.update(id, { share: null });
  recordingsChanged();
  return { ok: true };
});
ipcMain.handle("recordings:open-share", async (_event, id) => {
  const share = recordings.get(id)?.share;
  if (share?.url?.startsWith("https://")) await shell.openExternal(share.url);
});

/* The editor's files and preferences */

const EDITOR_STATE_FILE = path.join(app.getPath("userData"), "editor.json");

function vttToSrt(vtt) {
  const cues = vtt.replace(/^WEBVTT[^\n]*\n+/, "").trim().split(/\n{2,}/);
  return cues.map((cue, index) => `${index + 1}\n${cue.replace(/(\d\d:\d\d:\d\d)\.(\d{3})/g, "$1,$2")}`).join("\n\n") + "\n";
}

async function editorState() {
  return (await readJson(EDITOR_STATE_FILE)) || { presets: [], defaults: null };
}
async function saveEditorState(state) {
  await fsp.writeFile(`${EDITOR_STATE_FILE}.tmp`, JSON.stringify(state, null, 2), { mode: 0o600 });
  await fsp.rename(`${EDITOR_STATE_FILE}.tmp`, EDITOR_STATE_FILE);
}

// macOS's cursor pictures, saved once by the record helper.
let cursorsReady = null;
function editorCursors() {
  cursorsReady ||= (async () => {
    const list = path.join(EDITOR_CURSORS_DIR, "cursors.json");
    if (!fs.existsSync(list)) {
      await new Promise((resolve) => {
        const child = require("node:child_process").spawn(recordHelperPath(), ["cursors", "--out", EDITOR_CURSORS_DIR], { stdio: "ignore" });
        child.on("exit", resolve);
        child.on("error", resolve);
      });
    }
    const entries = (await readJson(list)) || [];
    return entries.map((entry) => ({ name: entry.name, width: entry.width, height: entry.height, hotX: entry.hotX, hotY: entry.hotY, url: `ember-media://cursor/${entry.name}/image` }));
  })();
  return cursorsReady;
}
ipcMain.handle("editor:cursors", async () => editorCursors());

// The wallpapers on this Mac, as JPEGs (Chromium can't read HEIC), made once and kept.
let wallpapersReady = null;
function editorWallpapers() {
  wallpapersReady ||= (async () => {
    const sources = [];
    for (const folder of ["/System/Library/Desktop Pictures", "/Library/Desktop Pictures", path.join(os.homedir(), "Library/Application Support/com.apple.mobileAssetDesktop")]) {
      for (const name of await fsp.readdir(folder).catch(() => [])) {
        if (/\.(heic|jpe?g|png)$/i.test(name)) sources.push(path.join(folder, name));
      }
    }
    await fsp.mkdir(EDITOR_WALLPAPERS_DIR, { recursive: true });
    const seen = new Set();
    const wallpapers = [];
    for (const file of sources.sort()) {
      const label = path.basename(file).replace(/\.\w+$/, "");
      const id = label.toLowerCase().replace(/[^\w]+/g, "-").replace(/^-|-$/g, "");
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const full = path.join(EDITOR_WALLPAPERS_DIR, `${id}.jpg`);
      const thumb = path.join(EDITOR_WALLPAPERS_DIR, `${id}.thumb.jpg`);
      try {
        if (!fs.existsSync(full)) await execFileAsync("/usr/bin/sips", ["-s", "format", "jpeg", "-s", "formatOptions", "85", "--resampleHeightWidthMax", "3200", file, "--out", full]);
        if (!fs.existsSync(thumb)) await execFileAsync("/usr/bin/sips", ["-s", "format", "jpeg", "--resampleHeightWidthMax", "360", full, "--out", thumb]);
        wallpapers.push({ id, label, url: `ember-media://wallpaper/${id}/image`, thumb: `ember-media://wallpaper/${id}/thumb` });
      } catch (error) {
        console.warn("Wallpaper:", label, error.message);
      }
    }
    return wallpapers;
  })();
  return wallpapersReady;
}
const execFileAsync = (file, args) => new Promise((resolve, reject) => execFile(file, args, { timeout: 60000 }, (error, stdout) => (error ? reject(error) : resolve(stdout))));
ipcMain.handle("editor:wallpapers", async () => editorWallpapers());

// A file you choose for the editor (a background, a note's picture, music) is copied in, so the edit
// keeps working if the original moves.
const PICK_KINDS = {
  image: { name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "gif"] },
  video: { name: "Videos", extensions: ["mp4", "mov", "m4v"] },
  audio: { name: "Audio", extensions: ["mp3", "wav", "aac", "m4a", "flac", "ogg"] },
};
ipcMain.handle("editor:pick", async (_event, kind) => {
  const filter = PICK_KINDS[kind];
  if (!filter) throw new Error("Unknown kind of file.");
  const { canceled, filePaths } = await dialog.showOpenDialog(recorderWindow, { properties: ["openFile"], filters: [filter] });
  if (canceled || !filePaths[0]) return null;
  const source = filePaths[0];
  const extension = path.extname(source).slice(1).toLowerCase();
  const name = `${crypto.createHash("sha256").update(`${source}:${(await fsp.stat(source)).mtimeMs}`).digest("hex").slice(0, 20)}.${extension}`;
  await fsp.mkdir(EDITOR_ASSETS_DIR, { recursive: true });
  const target = path.join(EDITOR_ASSETS_DIR, name);
  if (!fs.existsSync(target)) await fsp.copyFile(source, target);
  return { name: path.basename(source), url: `ember-media://asset/${name}/file`, kind };
});

// The recording's sound level every 10 ms (loudest sample and RMS), for the editor's waveform: worked out once and kept.
ipcMain.handle("editor:levels", async (_event, target) => {
  const recording = /^ember-media:\/\/recording\/([\w-]+)\/(video|camera)$/.exec(String(target || ""));
  if (!recording || !recordings.get(recording[1])) return null;
  const file = recordings.file(recording[1], recording[2]);
  const cache = path.join(recordings.folder(recording[1]), `${recording[2]}.levels.json`);
  if (!fs.existsSync(file)) return null;
  const cached = await readJson(cache);
  if (cached?.rate) return cached;
  const output = await new Promise((resolve) =>
    execFile(recordHelperPath(), ["levels", "--source", file, "--rate", "100"], { maxBuffer: 64e6, timeout: 300000 }, (error, stdout) => resolve(error ? "" : stdout)),
  );
  try {
    const levels = JSON.parse(output);
    if (!levels?.rate) return null;
    await fsp.writeFile(cache, JSON.stringify(levels)).catch(() => {});
    return levels;
  } catch {
    return null;
  }
});

/* Editing by the transcript: every word timed (Parakeet when it's on this Mac, otherwise laid over the speech). */

const wordTimingJobs = new Map();

/** The Parakeet that times words, and whether Ember's own can be downloaded for it. */
function wordModel() {
  const folder = findParakeet(MODELS_DIR);
  return { available: Boolean(folder), installing: Boolean(modelListState()?.catalog?.find((entry) => entry.id === "parakeet-tdt-0.6b-v3")?.progress) };
}
ipcMain.handle("recordings:word-model", async () => wordModel());
ipcMain.handle("recordings:word-model-install", async () => {
  modelManager.install("parakeet-tdt-0.6b-v3").catch((error) => console.error("Parakeet install failed:", error));
  return true;
});

/** Every word of a recording's transcript timed, worked out once (Parakeet when it's here) and kept. */
async function recordingWords(id, { force = false, onProgress = () => {} } = {}) {
  const item = recordings.get(id);
  if (!item) throw new Error("Unknown recording.");
  const lines = item.transcript || [];
  if (!lines.length) return { lines: [], timing: null };
  if (!force && item.wordTiming && lines.every((line) => Array.isArray(line.words))) return { lines, timing: item.wordTiming };
  if (!wordTimingJobs.has(id)) {
    const job = (async () => {
      const wav = path.join(recordings.folder(id), "words.wav");
      const made = await new Promise((resolve) =>
        execFile(recordHelperPath(), ["wav", "--source", recordings.file(id, "video"), "--out", wav], { timeout: 600000 }, (error) => resolve(!error)),
      );
      if (!made) throw new Error("Couldn't read this recording's sound.");
      const samples = readWav(wav);
      await fsp.rm(wav, { force: true });
      const folder = findParakeet(MODELS_DIR);
      const transcriber = folder ? new LiveParakeetTranscriber({ app, modelPath: folder }) : null;
      try {
        if (transcriber) await transcriber.start();
        const result = await timeLines(samples, lines, { transcriber, onProgress: (value) => onProgress(value) });
        await recordings.update(id, { transcript: result.lines, wordTiming: result.timing });
        return result;
      } finally {
        await transcriber?.stop().catch(() => {});
      }
    })();
    wordTimingJobs.set(id, job);
    job.finally(() => wordTimingJobs.delete(id)).catch(() => {});
  }
  return wordTimingJobs.get(id);
}

ipcMain.handle("recordings:words", async (event, id, { force = false } = {}) => {
  const progress = (value) => !event.sender.isDestroyed() && event.sender.send("recordings:words-progress", { id, value });
  const result = await recordingWords(id, { force, onProgress: progress });
  return { ...result, model: wordModel() };
});

// The transcript with every word timed, saved as JSON, a compact word list, subtitles or plain text, for editing
// the video elsewhere (an AI editor reads the words and their times instead of transcribing the video again).
ipcMain.handle("recordings:export-transcript", async (event, id, format = "json") => {
  if (!TRANSCRIPT_FORMATS[format]) throw new Error("Unknown format.");
  const item = recordings.get(id);
  if (!item?.transcript?.length) throw new Error("This recording has no transcript yet.");
  const name = (item.title || "Recording").replace(/[/:\\]/g, "-").slice(0, 80);
  const { canceled, filePath } = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender) || recorderWindow, {
    defaultPath: path.join(app.getPath("downloads"), `${name}.${TRANSCRIPT_FORMATS[format].ext}`),
  });
  if (canceled || !filePath) return null;
  const progress = (value) => !event.sender.isDestroyed() && event.sender.send("recordings:words-progress", { id, value });
  const { lines, timing } = await recordingWords(id, { onProgress: progress });
  const words = lines.flatMap((line) => line.words || []);
  const text = formatTranscript(
    { source: `${name}.mp4`, duration: item.duration, model: timing === "parakeet" ? path.basename(findParakeet(MODELS_DIR) || "parakeet") : "aligned", segments: segmentWords(words) },
    format,
  );
  await fsp.writeFile(filePath, text, "utf8");
  return { path: filePath, words: words.length, timing };
});

// Many recordings' transcripts at once, into a folder you pick, one file each.
ipcMain.handle("recordings:export-transcripts", async (event, ids, format = "json") => {
  if (!TRANSCRIPT_FORMATS[format]) throw new Error("Unknown format.");
  const wanted = (Array.isArray(ids) ? ids : []).filter((id) => recordings.get(id));
  if (!wanted.length) return null;
  const { canceled, filePaths } = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender) || recorderWindow, {
    title: "Save the transcripts in…",
    buttonLabel: "Save here",
    defaultPath: app.getPath("downloads"),
    properties: ["openDirectory", "createDirectory"],
  });
  if (canceled || !filePaths[0]) return null;
  const saved = [];
  const skipped = [];
  const used = new Set();
  for (const [index, id] of wanted.entries()) {
    const item = recordings.get(id);
    const title = (item.title || "Recording").replace(/[/:\\]/g, "-").slice(0, 80);
    if (!item.transcript?.length) {
      skipped.push(title);
      continue;
    }
    if (!event.sender.isDestroyed()) event.sender.send("recordings:export-transcripts-progress", { done: index, total: wanted.length });
    const { lines, timing } = await recordingWords(id);
    const words = lines.flatMap((line) => line.words || []);
    let name = `${title}.${TRANSCRIPT_FORMATS[format].ext}`;
    for (let copy = 2; used.has(name.toLowerCase()); copy += 1) name = `${title} ${copy}.${TRANSCRIPT_FORMATS[format].ext}`;
    used.add(name.toLowerCase());
    const text = formatTranscript(
      { source: `${title}.mp4`, duration: item.duration, model: timing === "parakeet" ? path.basename(findParakeet(MODELS_DIR) || "parakeet") : "aligned", segments: segmentWords(words) },
      format,
    );
    await fsp.writeFile(path.join(filePaths[0], name), text, "utf8");
    saved.push(name);
  }
  return { folder: filePaths[0], first: saved[0] ? path.join(filePaths[0], saved[0]) : null, saved: saved.length, skipped };
});

// A file's waveform (the recording, or audio you added), worked out once and kept.
ipcMain.handle("editor:peaks", async (_event, target) => {
  let file = null;
  let cache = null;
  const recording = /^ember-media:\/\/recording\/([\w-]+)\/(video|camera)$/.exec(String(target || ""));
  const asset = /^ember-media:\/\/asset\/([\w-]+\.\w+)\/file$/.exec(String(target || ""));
  if (recording && recordings.get(recording[1])) {
    file = recordings.file(recording[1], recording[2]);
    cache = path.join(recordings.folder(recording[1]), `${recording[2]}.peaks.json`);
  } else if (asset) {
    file = path.join(EDITOR_ASSETS_DIR, asset[1]);
    cache = `${file}.peaks.json`;
  }
  if (!file || !fs.existsSync(file)) return [];
  const cached = await readJson(cache);
  if (Array.isArray(cached)) return cached;
  const output = await new Promise((resolve) => execFile(recordHelperPath(), ["peaks", "--source", file, "--count", "4000"], { maxBuffer: 4e6, timeout: 120000 }, (error, stdout) => resolve(error ? "[]" : stdout)));
  let peaks = [];
  try {
    peaks = JSON.parse(output);
  } catch {}
  if (peaks.length) await fsp.writeFile(cache, JSON.stringify(peaks)).catch(() => {});
  return peaks;
});

// Google Fonts for text notes: the font file is downloaded once and kept, so notes look the same
// offline and in exports.
ipcMain.handle("editor:fonts", async () => (await editorState()).fonts || []);
ipcMain.handle("editor:add-font", async (_event, link, name) => {
  const href = (/https:\/\/fonts\.googleapis\.com\/css2?\?[^"')\s]+/.exec(String(link || "")) || [])[0];
  if (!href) throw new Error("Paste a Google Fonts link (it starts with https://fonts.googleapis.com/css2?…).");
  const css = await (await fetch(href, { headers: { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15" }, signal: AbortSignal.timeout(15000) })).text();
  const family = (/font-family:\s*['"]([^'"]+)['"]/.exec(css) || [])[1];
  // The Latin part of the font, where there are several.
  const blocks = css.split("@font-face").filter((block) => block.includes("src:"));
  const block = blocks.find((item) => /\/\* latin \*\//.test(item)) || blocks.find((item) => !/\/\* [a-z-]+ \*\//.test(item)) || blocks[blocks.length - 1];
  const fileUrl = (/url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.(woff2|woff|ttf))\)/.exec(block || "") || [])[1];
  if (!family || !fileUrl) throw new Error("Couldn't find the font in that link.");
  const extension = path.extname(fileUrl).slice(1);
  const file = `${crypto.createHash("sha256").update(fileUrl).digest("hex").slice(0, 20)}.${extension}`;
  await fsp.mkdir(EDITOR_ASSETS_DIR, { recursive: true });
  const target = path.join(EDITOR_ASSETS_DIR, file);
  if (!fs.existsSync(target)) {
    const response = await fetch(fileUrl, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error("Couldn't download the font.");
    await fsp.writeFile(target, Buffer.from(await response.arrayBuffer()));
  }
  const state = await editorState();
  const label = String(name || family).trim().slice(0, 60) || family;
  state.fonts = [...(state.fonts || []).filter((font) => font.family !== family), { name: label, family, url: `ember-media://asset/${file}/file` }];
  await saveEditorState(state);
  return state.fonts;
});

ipcMain.handle("editor:presets", async () => (await editorState()).presets || []);
ipcMain.handle("editor:save-preset", async (_event, name, style) => {
  const state = await editorState();
  const label = String(name || "").trim().slice(0, 60);
  if (!label) throw new Error("Give the preset a name.");
  state.presets = [...(state.presets || []).filter((preset) => preset.name !== label), { id: crypto.randomUUID(), name: label, style, savedAt: new Date().toISOString() }];
  await saveEditorState(state);
  return state.presets;
});
ipcMain.handle("editor:delete-preset", async (_event, id) => {
  const state = await editorState();
  state.presets = (state.presets || []).filter((preset) => preset.id !== id);
  await saveEditorState(state);
  return state.presets;
});
ipcMain.handle("editor:set-auto-zooms", async (_event, on) => {
  const state = await editorState();
  state.autoZooms = Boolean(on);
  await saveEditorState(state);
  return true;
});
// The look you last used becomes the starting look for new recordings.
ipcMain.handle("editor:save-defaults", async (_event, style) => {
  const state = await editorState();
  state.defaults = style && typeof style === "object" ? style : null;
  await saveEditorState(state);
  return true;
});

ipcMain.handle("recordings:show-file", async (_event, file) => {
  if (typeof file === "string" && /\.(mp4|gif|json|txt|srt|vtt)$/i.test(file) && fs.existsSync(file)) shell.showItemInFolder(file);
});
ipcMain.handle("recordings:edit-discard", async (_event, id) => {
  if (!recordings.get(id)) return false;
  await fsp.rm(recordings.file(id, "edited"), { force: true });
  await fsp.rm(recordings.file(id, "project"), { force: true });
  await recordings.update(id, { edited: null });
  recordingsChanged();
  return true;
});

if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", () => showControlsWindow());

app.whenReady().then(async () => {
  installFinderPath();
  updater = new Updater({ app, autoUpdater: app.isPackaged ? require("electron-updater").autoUpdater : null });
  let lastUpdateState = "";
  updater.on("state", (state) => {
    sendToPanels("updates:state", state);
    if (state.state === "ready" && lastUpdateState !== "ready") {
      notify("Update ready", `Ember ${state.version} installs when you restart it.`);
    }
    if (state.state !== lastUpdateState || state.state !== "downloading") rebuildMenu();
    lastUpdateState = state.state;
  });
  updater.start();
  loadEnvironment(app.getAppPath());
  const environmentSettings = getSettings();
  settingsStore = new SettingsStore({
    filePath: path.join(app.getPath("userData"), "settings.json"),
    safeStorage,
    defaults: environmentSettings,
  });
  await settingsStore.load();
  modelManager.on("progress", (progress) => {
    sendToPanels("models:progress", progress);
  });
  modelManager.on("changed", async (id) => {
    await refreshRuntimeSettings();
    if (!modelManager.isBusy(id) && transcriptionModels.some((model) => model.catalogId === id)) {
      const entry = modelManager.catalog().find((candidate) => candidate.id === id);
      notify("Model ready", `${entry.label} is installed.`);
    }
    sendToPanels("models:changed", modelListState());
  });
  notionSync = new NotionSync({
    ledgerPath: path.join(app.getPath("userData"), "notion-sync.json"),
    getSettings: () => settings || {},
    request: (method, apiPath, body) => notionConnect.request(method, apiPath, body),
    uploadImage: (file) => notionConnect.uploadImage(file),
  });
  library = new MeetingLibrary({
    metadataPath: path.join(app.getPath("userData"), "library.json"),
    copiesDir: path.join(app.getPath("userData"), "library"),
    getNotesDir: () => settings.notesDir,
    notionLedgerPath: path.join(app.getPath("userData"), "notion-sync.json"),
    trashItem: (filePath) => shell.trashItem(filePath),
  });
  zoomAutoRecording = new ZoomAutoRecordingController({
    getEnabled: () => settings?.autoRecordZoomMeetings,
    getPhase: () => phase,
    getRecordingOrigin: () => currentRecording?.origin,
    onStart: () => startRecording({ origin: "zoom-auto" }),
    onStop: () => stopRecording({ reason: "zoom-auto" }),
    onState: publishZoomAutomationState,
  });
  zoomObserver = new ZoomAccessibilityObserver({
    app,
    onState: (state) => {
      zoomState = state;
      if (state.accessibility !== permissionState.accessibility) {
        permissionState = { ...permissionState, accessibility: state.accessibility };
        publishPermissionState();
      }
      publishZoomState();
      zoomAutoRecording.updateZoomState(state);
      if (currentRecording) startScreenWatcher(currentRecording);
    },
    onAudioApps: (apps) => {
      const call = callTracker.update(apps);
      const changed = JSON.stringify(call) !== JSON.stringify(callState);
      callState = call;
      if (changed) {
        console.log(call ? `Call detected: ${call.app}${call.via ? ` in ${call.via}` : ""} (mic ${call.active ? "on" : "off"})` : "No call");
        publishZoomState();
      }
      zoomAutoRecording.updateCallState(call);
      zoomAutoRecording.updateZoomAudio(apps.some((item) => item.bundleId === "us.zoom.xos" && (item.input || item.output)));
      // A call noticed after recording started still gets its screen watched.
      if (currentRecording) startScreenWatcher(currentRecording);
    },
  });
  zoomObserver.start();
  voiceBank = new VoiceBank(path.join(app.getPath("userData"), "voices.json"));
  calendarReader = new CalendarReader(calendarHelperPath(app));
  actionSender = new ActionSender({
    integrations: new Integrations(path.join(app.getPath("userData"), "integrations.json")),
    hosted: new HostedComposio({
      secret: new InstallSecret({
        filePath: path.join(app.getPath("userData"), "relay.json"),
        encrypt: (value) => safeStorage.encryptString(value).toString("base64"),
        decrypt: (value) => safeStorage.decryptString(Buffer.from(value, "base64")),
      }),
      openExternal: (url) => shell.openExternal(url),
    }),
    personal: new PersonalComposio({ cli: notionConnect.composio }),
    calendar: calendarReader,
    library,
    speakerName: () => settings.speakerName,
  });
  knowledgeBase = new KnowledgeBase({ indexPath: path.join(app.getPath("userData"), "knowledge", "index.json"), pdfHelper: extractHelperPath() });
  await knowledgeBase.load();
  knowledgeSources = new KnowledgeSources({
    filePath: path.join(app.getPath("userData"), "knowledge", "sources.json"),
    encrypt: (value) => {
      if (!safeStorage.isEncryptionAvailable()) throw new Error("macOS secure storage is unavailable, so the token wasn't saved.");
      return safeStorage.encryptString(value).toString("base64");
    },
    decrypt: (value) => safeStorage.decryptString(Buffer.from(value, "base64")),
    // OAuth servers: sign in in your default browser.
    signIn: async (url, options) => {
      const result = await mcpOAuth.signIn(url, {
        ...options,
        openBrowser: async (link) => {
          if (!/^https?:\/\//.test(link)) throw new Error("The sign-in address isn't a web page.");
          await shell.openExternal(link);
        },
      });
      bringBack();
      return result;
    },
  });
  digestStore = new DigestStore(path.join(app.getPath("userData"), "digests"));
  usageStats = new UsageStats(path.join(app.getPath("userData"), "stats.json"));
  dictationHistory = new DictationHistory(path.join(app.getPath("userData"), "dictation-history.json"));
  dictionarySuggestions = new DictionarySuggestions(path.join(app.getPath("userData"), "dictionary-suggestions.json"));
  clipboardHistory = new ClipboardHistory(path.join(app.getPath("userData"), "clipboard-history.json"));
  savedLibrary = new SavedLibrary(path.join(app.getPath("userData"), "saved"));
  screenText = new ScreenText({
    binary: app.isPackaged ? path.join(process.resourcesPath, "bin", "meeting-notes-grab") : path.join(app.getAppPath(), "native", "grab", "meeting-notes-grab"),
    tempDir: path.join(app.getPath("userData"), "tmp"),
  });
  coachStore = new CoachStore(path.join(app.getPath("userData"), "coach"));
  tipFeedback = new TipFeedback(path.join(app.getPath("userData"), "coach-feedback.json"));
  aiModels = new ModelManager({ catalog: AI_CATALOG, modelsDir: AI_MODELS_DIR });
  aiModels.on("progress", (progress) => sendToPanels("ai-models:progress", progress));
  aiModels.on("changed", async () => {
    await refreshRuntimeSettings();
    sendToPanels("ai-models:changed", await aiModelState());
  });
  localAI = new LocalAI({ getPython: () => aiModels.mlxPython(), getModelPath: () => localModelPath() });
  await refreshRuntimeSettings();
  // Settings exist from here on.
  startEmberRecord();
  if (settings.knowledgeEnabled) void knowledgeSources.warm();
  retryPendingNotionSaves();
  // The app's binary moves when it updates (and was renamed from Ember): keep the ember command and
  // Claude Desktop and Cursor entries pointing at it. Never from a development build.
  if (app.isPackaged) {
    void aiConnect
      .refreshConnections(aiConnect.launchSpec({ execPath: process.execPath, appPath: app.getAppPath() }))
      .then((changed) => changed.length && console.log("Repointed AI app connections:", changed.join(", ")))
      .catch((error) => console.error("Couldn't refresh AI app connections:", error.message));
  }
  // The internal name stays local-meeting-notes (it keeps your data and keychain items); people see Ember.
  app.setAboutPanelOptions({ applicationName: "Ember", applicationVersion: app.getVersion(), version: "", copyright: "Private by design. Runs on your Mac." });
  // A normal Dock app. Set explicitly: macOS can remember older versions' menu-bar-only setting.
  void app.dock?.show();
  Menu.setApplicationMenu(buildAppMenu());
  migrateLoginItem();
  await createRecorderWindow();
  tray = new Tray(nativeImage.createEmpty());
  trayIcon = new TrayIcon({ tray, nativeImage, nativeTheme });
  tray.setToolTip("Ember");
  rebuildMenu();
  if (settingsStore.onboardingCompleted() && !process.env.MEETING_NOTES_SHOW_WELCOME) {
    // Started by macOS at login: wait quietly in the menu bar.
    if (!openedAtLogin()) showControlsWindow();
    setTimeout(() => void requestRequiredPermissions({ showResult: false }), 600);
  } else {
    // First run: the welcome window asks for each permission when it explains why.
    permissionState = { ...permissionState, ...currentPermissions() };
    publishPermissionState();
    await showOnboardingWindow();
  }
  console.log(
    `Ember ready: microphone=${settings.microphoneLabel}, system=${settings.mappedSystemOutputLabel}`,
  );
}).catch((error) => {
  // A failure while starting must never leave the app running with no window and no menu bar icon.
  console.error("Ember couldn't start:", error);
  dialog.showErrorBox("Ember couldn't start", `${error?.stack || error}\n\nPlease report this at github.com/lucassynnott/ember/issues.`);
  app.exit(1);
});

app.on("will-quit", () => {
  globalShortcut.unregister("Control+Alt+O");
  // The drive stays mounted (its extension serves it); the helper goes with Ember.
  drive?.stop();
});

app.on("before-quit", (event) => {
  // A screen recording is saved before quitting.
  if (!isQuitting && screenRecorder?.recording) {
    event.preventDefault();
    void screenRecorder.stopAndWait().then(() => app.quit());
    return;
  }
  // ⌘Q and Dock → Quit wait for a recording and its notes, like Quit in the menu bar.
  if (!isQuitting && (phase !== "idle" || finishingCalls.size)) {
    event.preventDefault();
    void quitGracefully();
    return;
  }
  knowledgeSources?.closeAll();
  localAI?.close();
  zoomAutoRecording?.destroy();
  zoomObserver?.stop();
  isQuitting = true;
  clearTimeout(liveSummaryTimer);
  hotkeyHelper?.stop();
  void voiceEmbedder?.stop();
  dictationOverlay?.destroy();
  askCard?.destroy();
  clipboardPicker?.destroy();
  void transcribers.stopAll();
});
app.on("window-all-closed", () => {});
app.on("activate", () => {
  rebuildMenu();
  showControlsWindow();
});
