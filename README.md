<div align="center">

<img src="build/icon.png" alt="Ember's icon: the five-bar waveform in a flame gradient on a charcoal tile" width="128" height="128">

# Ember

### Your calls, your voice and everything you save, on your Mac

**One app instead of Granola, Wispr Flow, Cluely, Loom, Snatch, a cloud drive, a clipboard manager and a read-later app.**<br>
Transcribe and summarise any call live, get help and tips while you're on it, ask questions about every call you've had, hold a hotkey to type or edit by voice in any app, record and edit your screen and share it as a link, keep your cloud storage in Finder, copy text from anything on screen, paste from everything you've copied, and save posts and pages from the web into boards.<br>
<sub>Formerly Meeting Notes. Existing installs update to Ember on their own and keep everything.</sub>

[![Download](https://img.shields.io/badge/download-latest%20release-ff7a2f?style=flat-square)](https://github.com/lucassynnott/ember/releases/latest)
![macOS 14.4+](https://img.shields.io/badge/macOS-14.4%2B-171717?style=flat-square&logo=apple)
![Apple Silicon](https://img.shields.io/badge/Apple%20Silicon-arm64-171717?style=flat-square)
![License: MIT](https://img.shields.io/badge/license-MIT-eeeae0?style=flat-square)

<img src="docs/screenshot.png" alt="Ember recording a call: your notes, the running summary, decisions and actions on the left, and the live transcript on a vertical rail on the right, with each speaker in their own colour and a ember orange tick marking who is speaking now" width="900">

[Website](https://ember.appliedleverage.io) · [Install](#install) · [Why](#one-app-instead-of-eight) · [Features](#features) · [Tour](#a-look-around) · [Calls](#how-it-works) · [Dictation](#dictation) · [Recordings](#screen-recordings) · [Ember Drive](#ember-drive) · [Models](#transcription-models) · [Notion](#save-calls-to-notion) · [Privacy](#privacy) · [Development](#development)

</div>

---

## One app instead of eight

| You'd use | For | Ember does it with |
|---|---|---|
| **Granola** | Meeting notes | Live on-device transcription of calls in any app, speakers told apart by voice, your own notes filled in from the transcript, a running summary with decisions and action items, prep cards before calls, a speaking coach, action items you tick off, and answers to any question about past calls |
| **Cluely** | Live AI help during calls | Ask during a call by typing or quietly out loud, press a shortcut for suggestions from what's just been said, and get tips on their own when one would help. Answers draw on the call so far, what's shared on screen, your playbooks and earlier calls with the same people |
| **Wispr Flow** | Speech to text anywhere | Hold a hotkey in any app and speak: the text is cleaned up, matched to the app's style and typed where your cursor is. Select text and say what to change to rewrite it |
| **Snatch** | Copying text you can't select | Press ⌘⇧2 and drag over anything on screen (a paused video, a screen share, a PDF, a photo): the text is read on your Mac and copied. QR codes and barcodes too |
| **Pocket, Eden** | Saving things from the web | Press ⌃⌘S in your browser to save the page you're on, or paste a link. Posts, articles and videos become cards with their image and text, each with a one-line summary and tags, sorted into boards |
| **Loom, Screen Studio** | Screen recordings | Record your screen, a window or an area with your camera and microphone. Each recording is transcribed with a title, summary and chapters, finished with your webcam and a smooth cursor, polished in a built-in editor (zooms on your clicks, backgrounds, layouts, captions, cuts), and shared as a link that plays from your own Cloudflare account |
| **Mountain Duck, CloudMounter** | Cloud storage in Finder | Ember Drive mounts your Cloudflare R2, Backblaze B2, Amazon S3, Wasabi or other S3-compatible bucket as a real drive: files stream as you open them, changes upload in the background, pinned files stay offline, ⌃⌥O finds any file, and right-click shares a link |
| **Maccy, Paste** | Clipboard history | Everything you copy, searchable. Press ⌃⌘V in any app to find and paste it, pin what you reuse, skip password managers automatically |

Everything runs on one shared on-device model, so there's no monthly subscription and your audio never leaves your Mac. The AI parts (notes, Ask, live help, tips, prep, digests, drafts, AI cleanup) use your own [OpenRouter](https://openrouter.ai) key, so only text goes to the model you pick, or run fully **offline** on a model on your Mac. See [Privacy](#privacy) for exactly what.

## Features

**Calls**

<table>
<tr><td width="30%">🎙️ <b>Live, on-device transcription</b></td><td>Phonon-2, Cohere Transcribe 2 or Parakeet transcribe while you talk, entirely on your Mac. Download models with one click.</td></tr>
<tr><td width="30%">📹 <b>Records any call</b></td><td>Auto-record for Zoom, Google Meet, Microsoft Teams, Slack huddles, FaceTime, Webex, Discord, WhatsApp, Signal, Telegram and more, in the app or the browser. It starts a few seconds into the call and stops when it ends.</td></tr>
<tr><td width="30%">👥 <b>Speaker names</b></td><td>Your side is labelled with your name. Other people are told apart by voice on your Mac (Speaker 1, Speaker 2…); name someone once and later calls recognise them. Zoom calls use Zoom's names and teach the app those voices. Each speaker gets their own colour.</td></tr>
<tr><td width="30%">📝 <b>Notes as the call unfolds</b></td><td>A running summary, decisions and action items with owners. Type your own notes during the call, and each line is filled in from the transcript afterwards. Or dictate them: say “action item, Priya sends the deck by Friday” with your dictation shortcut and it goes into the call's notes instead of being typed.</td></tr>
<tr><td width="30%">🧾 <b>Note templates</b></td><td>Sales call, 1:1, Interview and Standup templates add their own sections (Objections and Next steps, Wins and Blockers, Strengths and Concerns…). Pick one for a call or let it follow the calendar title; set the default in Settings.</td></tr>
<tr><td width="30%">🧭 <b>Live help</b></td><td>Ask during a call: “what should I ask next?”, “how do I handle that objection?”, “sum up the call so far”. Answers come from the call so far, your knowledge base and earlier calls with these people, in a couple of glanceable lines. Type it, or hold Right ⌘ and ask quietly; your spoken question is kept out of the transcript. Press Right ⇧ + Right ⌘ for instant suggestions from what's just been said.</td></tr>
<tr><td width="30%">💡 <b>Tips during calls</b></td><td>Now and then a short tip pops up on its own, only when it would help: a question you haven't answered, an objection your playbook covers, or something you promised last time. Rarely, sometimes or often, and off for a call with one click. It never shows while you share your screen in Zoom.</td></tr>
<tr><td width="30%">🧠 <b>Live call coach</b></td><td>A goal for every call, suggested from your calendar, earlier calls and your playbooks, and a checklist (Discovery, BANT, MEDDIC, SPIN or your own) that ticks itself off as the call covers each point. A small chip at the top of the screen shows the goal, what's left and how long is left, hidden from screen sharing. When the other side mentions pricing, a competitor or an objection, the matching passage from your knowledge base shows straight away. Pick a coach for the kind of call: Sales coach, Executive assistant, Customer success, Interviewer, Pitch or General.</td></tr>
<tr><td width="30%">📈 <b>Scorecards and practice</b></td><td>After each call, a scorecard against its goal with one thing to try next time, taken from your playbooks. A weekly focus (talk less, ask more, fewer fillers, slow down) that the live cues watch for. And practice calls: the AI plays a prospect or client built from your knowledge base and raises your real objections, out loud, then reviews how you did.</td></tr>
<tr><td width="30%">🖼️ <b>See what was shared</b></td><td>When someone shares slides or a document, each new one is saved with its text (read on your Mac). The notes get a Shared on screen section with the images, live help knows what's on screen, and the images go into the Notion page too.</td></tr>
<tr><td width="30%">📚 <b>Knowledge base</b></td><td>Point it at folders of your own documents (sales playbooks, call scripts, product notes, training transcripts in Markdown, PDF, Word and more), and connect MCP servers you already use, like Linear, Notion, a wiki or CRM, with a browser sign-in or an access token. Live help, Ask, tips and prep cards use them and cite the source. Folders are read and searched on your Mac.</td></tr>
<tr><td width="30%">📅 <b>Calendar</b></td><td>Calls take their calendar event's name and list who was invited. Two minutes before a call, a prep card recaps your last calls with those people (or the last two of a repeating call) and what's still open, with an Open Zoom & join button.</td></tr>
<tr><td width="30%">✉️ <b>Follow-ups and digests</b></td><td>One click drafts the follow-up email or Slack message, in your voice: it reads a few things you've dictated before to match how you write. Every Friday afternoon a weekly digest sums up the week's calls, decisions and open action items.</td></tr>
<tr><td width="30%">🧑‍🤝‍🧑 <b>In-person meetings</b></td><td>Put your Mac on the table and choose In person: everyone in the room is told apart by voice from the microphone alone. Your own voice is learned from your calls, so your lines get your name.</td></tr>
<tr><td width="30%">⏭️ <b>Back-to-back calls</b></td><td>Start your next call while the last one's notes are still being written; each finishes in the background.</td></tr>
<tr><td width="30%">🗂️ <b>Save to a folder, Notion or Google Drive</b></td><td>Every call becomes a Markdown note, a page in a Notion database, or both, and optionally a Google Doc in a Drive folder you choose.</td></tr>
</table>

**Your calls, afterwards**

<table>
<tr><td width="30%">🏠 <b>Home</b></td><td>Your week at a glance: calls per day, time in calls, words spoken and your share of the talking, words dictated and typing time saved, your open action items to tick off, who you met, your speaking coach, and today's calendar.</td></tr>
<tr><td width="30%">📚 <b>Meetings</b></td><td>Every past call with its notes and transcript. Search everything, rename calls, file them in folders and tag them, and rename speakers.</td></tr>
<tr><td width="30%">✅ <b>Action items</b></td><td>Tick them off on Home, in each meeting, or on the Action items page: yours or everyone's, open or done, with search. Ticking updates the note itself, so Obsidian and your AI apps see it too (the Notion page isn't changed). Send any item to <b>Linear</b>, a <b>Notion</b> task database or <b>Apple Reminders</b>, or send yours automatically after each call. Ticking a sent item closes it there too.</td></tr>
<tr><td width="30%">🎯 <b>Speaking coach</b></td><td>For every call: your share of the talking, pace, filler words, questions asked, how often you talked over someone, your longest stretch, and one tip. Home shows the week.</td></tr>
<tr><td width="30%">💬 <b>Ask your meetings</b></td><td>Ask “What did I promise Priya?” and get an answer that links to the calls it came from. Ask about everything, one folder or one meeting, from the Meetings page or out loud from any app with Right ⌘.</td></tr>
</table>

**Screen recordings**

<table>
<tr><td width="30%">🎬 <b>Record your screen</b></td><td>Press ⌃⌘R (or New recording) and pick the whole screen, a window or an area, with your camera in a bubble you can drag and resize, your microphone, and optionally your Mac's sound. A countdown, pause and resume, and a small control bar while you record.</td></tr>
<tr><td width="30%">🧾 <b>Written up for you</b></td><td>Every recording is transcribed on your Mac and gets a title, summary and chapters. Click a chapter or a line of the transcript to jump there.</td></tr>
<tr><td width="30%">✨ <b>Finished as soon as you stop</b></td><td>Ember makes a ready-to-share version straight away: your webcam as a rounded square in the corner and a smooth, drawn cursor. What the recording page plays is exactly what Share, Copy video and Export send.</td></tr>
<tr><td width="30%">✂️ <b>Editor</b></td><td>Automatic zooms on your clicks with smooth spring camera moves and motion blur, a restyled cursor, backgrounds, padding and rounded corners, layouts (including side by side with the webcam on a third of the frame, for sales videos), a webcam you drag, resize and round on the preview, captions, cuts, speed, notes and blur boxes, music and sound effects. Export MP4 or GIF.</td></tr>
<tr><td width="30%">🔗 <b>Share as a link</b></td><td>Links play from your own Cloudflare account (free up to 10 GB, and the videos never pass through anyone else), set up in a few clicks through Composio. Name the video, add a password or an expiry, allow downloads, show the transcript. Share from the recording page, or straight from the editor's Export.</td></tr>
<tr><td width="30%">📥 <b>Any video, in bulk</b></td><td>Open or drag in as many video files as you like. Each is transcribed in turn on your Mac and can be edited and shared the same way.</td></tr>
<tr><td width="30%">⏱️ <b>Every word timed</b></td><td>Save any recording's transcript with the start and end of every word: Whisper-style JSON, a compact word list for AI video editors, SRT, VTT or plain text. Select several recordings to save all their transcripts at once. Hand an AI editor the words and their times instead of paying it to transcribe the video again.</td></tr>
</table>

**Ember Drive** <sub>macOS 26 or later</sub>

<table>
<tr><td width="30%">💽 <b>Your bucket as a drive</b></td><td>Cloudflare R2, Backblaze B2, Amazon S3, Wasabi or any S3-compatible service, mounted in Finder and its sidebar. Files open in under a second and stream in chunks as you use them; changes are kept on your Mac first and upload in the background, with retries, and conflicting edits from another Mac are saved as a copy.</td></tr>
<tr><td width="30%">⚡ <b>One-click setup</b></td><td>With Cloudflare connected, Ember makes an <code>ember-drive</code> bucket and a key that can only use it. Or follow the step-by-step guide for any provider; the setup is tested end to end before it's saved.</td></tr>
<tr><td width="30%">📌 <b>Offline files</b></td><td>Right-click a file or folder and choose Keep on This Mac: it downloads fully, stays when you're offline, and is kept up to date.</td></tr>
<tr><td width="30%">🔎 <b>⌃⌥O search</b></td><td>Find any file on the drive by name from anywhere. Return shows it in Finder, ⌥Return copies a share link, ⌘Return shares a video through Ember.</td></tr>
<tr><td width="30%">🗑️ <b>Trash and links</b></td><td>Deleted files stay in a 30-day trash. Right-click any file for a 7-day share link.</td></tr>
<tr><td width="30%">🗄️ <b>Back up Ember</b></td><td>Optionally keep copies of your recordings and notes in an Ember folder on the drive.</td></tr>
<tr><td width="30%">👻 <b>Replaces Ghost</b></td><td>If you used Ghost, Ember Drive brings its storage settings and offline files across in one click.</td></tr>
</table>

**Dictation**

<table>
<tr><td width="30%">⌨️ <b>Dictate anywhere</b></td><td>Hold a hotkey (fn, Right ⌥, F5, Home… anything), speak, and the text is typed into whatever field you're in, or copied if there isn't one.</td></tr>
<tr><td width="30%">✨ <b>Cleanup and style</b></td><td>Fillers and stutters are removed on your Mac. AI cleanup also applies your corrections (“Tuesday, no wait, Wednesday”) and matches the app: casual in Slack, professional in Mail, exactly as said in code editors.</td></tr>
<tr><td width="30%">✏️ <b>Edit by voice</b></td><td>Select text in any app, hold Right ⌥ + Right ⌘ and say “make this shorter” or “translate to Spanish”. The selection is rewritten in place.</td></tr>
<tr><td width="30%">📖 <b>Your dictionary</b></td><td>Teach it names and words it mishears; they're fixed in dictation, transcripts and notes. After a call, names the notes spotted as misheard are suggested for one-click adding.</td></tr>
<tr><td width="30%">🧩 <b>Snippets</b></td><td>Say “my calendar link” or “my address” and get the full text, exactly as you saved it.</td></tr>
<tr><td width="30%">🤫 <b>Whisper mode</b></td><td>Dictate under your breath in a quiet office: quiet speech is boosted before it's transcribed.</td></tr>
<tr><td width="30%">🕘 <b>History</b></td><td>Everything you dictate or rewrite by voice, searchable on the Dictation page, so nothing is lost if it landed in the wrong window.</td></tr>
</table>

**Clipboard**

<table>
<tr><td width="30%">🔎 <b>Grab text from screen</b></td><td>Press ⌘⇧2 and drag over anything: a paused video, a screen share, a PDF, a photo, a Zoom slide. The text is read on your Mac with Apple's Vision and copied, ready to paste. QR codes and barcodes are read too, and Read Text in Copied Image does the same for a screenshot on the clipboard.</td></tr>
<tr><td width="30%">🔖 <b>Saved and boards</b></td><td>Press ⌃⌘S in Safari, Chrome, Arc, Brave or Edge to save the page you're on, or copy a link anywhere and press it (or paste it into Saved). Posts, articles and videos are kept on your Mac as cards with their image and text, X posts with their full text, and each gets a one-line summary and tags when AI is set up. Sort them into boards in the sidebar.</td></tr>
<tr><td width="30%">📋 <b>Clipboard history</b></td><td>Everything you copy (text, links, images, files) is kept on your Mac. Press ⌃⌘V in any app to search it and paste, with ⌘1–9 for the latest nine, or browse it on the Clipboard page. Pin what you reuse. Copies from password managers are never kept.</td></tr>
</table>

**And**

<table>
<tr><td width="30%">🔌 <b>Works with your AI apps</b></td><td>A built-in MCP server lets Claude, Claude Code and Cursor search your calls, action items and knowledge base, and a <code>meeting-notes</code> command does the same in Terminal. Read only.</td></tr>
<tr><td width="30%">🧭 <b>Guided setup</b></td><td>A two-minute setup where you try dictation and Edit by voice, practise with the speaking coach, pick your shortcuts and connect your calendar and knowledge base.</td></tr>
<tr><td width="30%">🚀 <b>Always ready</b></td><td>A normal Mac app in the Dock and ⌘Tab, plus a small waveform in the menu bar that shows a glowing red dot while it records. Close the window and it keeps listening for calls; ⌘Q waits for a recording's notes before quitting. Opens at login if you like. Updates install themselves.</td></tr>
<tr><td width="30%">✈️ <b>Offline mode</b></td><td>Run every AI feature on your Mac with Gemma 4 instead of OpenRouter: nothing leaves your Mac, it's free, and it works without internet. Notes are shorter than a large cloud model's.</td></tr>
<tr><td width="30%">🔒 <b>Local by default</b></td><td>Audio, notes and voice prints stay on your Mac. No accounts, telemetry or analytics.</td></tr>
</table>

## A look around

**Home.** Your week at a glance: calls, time in calls, words spoken and your share of the talking, words dictated, your open action items to tick off, who you met, your speaking coach, and today's calendar with Join buttons.

<p align="center"><img src="docs/home.png" alt="The Home page: Good afternoon, Alex, four quick actions (Record a call, In-person meeting, Ask your meetings, Grab text), a New in 1.10 banner, this week's calls, time in calls, words spoken and words dictated in one strip, Recents with today's calendar beside recent calls, then open action items and who you met" width="900"></p>

**Meetings and Ask.** Every past call with its notes and transcript. Ask a question in plain English and the answer lists the calls it came from, each with an Open meeting note button.

<p align="center"><img src="docs/meetings-ask.png" alt="The Meetings page with the Ask bar open: the answer to What did I agree to do this week, followed by the three calls it used, each with an Open meeting note button" width="900"></p>

**Prep before calls.** Two minutes before a call, a card recaps your last calls with those people (or the last two in a repeating series) and what's still open. Open Zoom & join takes you straight into the meeting. The same card answers questions you ask out loud with Right ⌘.

<p align="center"><img src="docs/prep-card.png" alt="The prep card before an Acme renewal call: a recap of the last two calls, what's still open for you and for Dana, something worth raising, the calls it came from, and an Open Zoom and join button" width="560"></p>

**Tips during calls.** Only when it would help, a short tip appears above the pill. Here, a promise from last call that just came up again. More asks live help for the details.

<p align="center"><img src="docs/tip-card.png" alt="A tip during a call: Open promise from last call. Last call you said you'd send Acme the security questionnaire, and Dana just asked about the review, with a line to say, and More, Not now and No more tips this call buttons" width="560"></p>

**Speaking coach.** Every call shows your share of the talking, pace, filler words, questions asked, how often you talked over someone and your longest stretch, with one tip. Its action items have tick boxes too.

<p align="center"><img src="docs/speaking-coach.png" alt="A meeting's page: an action item with a tick box, then the Speaking coach with a talk share bar at 41 percent, pace 152 words a minute, 2.5 fillers per 100 words, 9 questions, talked over others twice, longest stretch 1 minute 44, and a tip" width="900"></p>

**Action items.** Every action item from your calls, grouped by call. Yours or everyone's, open or done; tick them off as you go.

<p align="center"><img src="docs/action-items.png" alt="The Action items page with Mine and Everyone's, Open and Done filters and search, listing open items grouped under their calls, each with an orange tick box" width="900"></p>

**Weekly digest.** Every Friday afternoon: the week in brief, decisions, open action items with yours first, and everyone you met, each linked to its call.

<p align="center"><img src="docs/weekly-digest.png" alt="The Weekly digest page: the week in brief, decisions, open action items and people, each linked to its call" width="900"></p>

**Knowledge base.** Folders of your own documents, plus connected sources: MCP servers like your wiki or docs, signed in once. Their answers are cited like any document.

<p align="center"><img src="docs/knowledge-sources.png" alt="Settings, Knowledge base: two folders, Sales playbooks and Product notes, the index with 42 documents, and two connected sources, a Sales wiki by URL and Product docs by command, each with its search tool" width="620"></p>

**Clipboard.** Everything you've copied and the text you grabbed from the screen, as cards you can search, pin and copy again. ⌃⌘V opens the same history over any app.

<p align="center"><img src="docs/clipboard.png" alt="The Clipboard page: a search bar, Filter, Pinned and From screen, a tip banner, then cards for a pinned contact block, text grabbed from a screen, a link, a copied chart image and a file" width="900"></p>

**Saved and boards.** Posts, articles and videos saved from your browser with ⌃⌘S, each with its image, a one-line summary and tags, sorted into boards in the sidebar.

<p align="center"><img src="docs/saved.png" alt="The Saved page with boards in the sidebar (Pricing research, Onboarding ideas, Content swipe file) and cards for an X post, an article, a video and a LinkedIn post being summarised, each with tags" width="900"></p>

## Install

> **Requires** an Apple Silicon Mac on macOS 14.4 or later.

1. Download **`Ember-<version>-arm64.dmg`** from the [latest release](https://github.com/lucassynnott/ember/releases/latest).
2. Open it and drag **Ember** into Applications, then open Ember like any other app. It's signed with a Developer ID and **notarized by Apple**, so there's no warning to get past.
3. A short welcome window walks you through the rest in a few minutes, with an animated figure for each step: your name, the **Microphone**, **Screen & System Audio Recording** and **Accessibility** permissions (each explained when it's asked for, with a microphone level check), a transcription model, AI notes (an [OpenRouter](https://openrouter.ai) key or the offline model), where notes go, your calendar, tips and briefings, and your knowledge base. You try dictation and Grab text on the spot, set your shortcuts, set up **Ember Drive** if you like, practise a short talk with the speaking coach, and can turn on **Open at login**. Reopen it any time from the waveform in the menu bar: **Welcome & Setup…**

Ember lives in your Dock and your menu bar. To keep it in the Dock when it isn't running, right-click its icon and choose **Options → Keep in Dock**.

**Updates are automatic.** Ember checks for a new version every few hours, downloads it in the background and installs it the next time you restart the app. It never restarts during a call. **Settings → Updates** shows your version and has **Check for updates** and **Restart to update**. Updates are notarized too.

**Coming from Meeting Notes?** It updates to Ember on its own and keeps your calls, settings, sign-ins and permissions. Copies older than 1.4.0 need one download by hand; after that they update themselves.

## Screen recordings

Press **⌃⌘R** (change it in **Settings → Screen recording**) to set up a recording: the whole screen, a window or an area, with your camera, microphone and, optionally, your Mac's sound. Press it again to start and again to stop. The recording opens in the editor while it's transcribed, and Ember makes its finished version in the background.

- **Recordings** lists everything, with search, folders and filters. Each recording plays as it will be shared, with its summary, chapters and transcript beside it.
- **Open videos…** brings in any videos you pick (or drop on the page) to transcribe, edit and share. Several are brought in one after another and transcribed in turn.
- **Save transcript** (on a recording's transcript) saves it with every word timed, as JSON, a compact word list, SRT, VTT or text. Select several recordings and use **Save transcripts** to save them all into a folder.
- **Edit video** opens the editor. Its **Export** saves an MP4 or GIF, or uploads it as a link; once a recording has an edit, the recording page can show either version.
- **Share** makes a link on your own Cloudflare share page. The first time, a card walks you through connecting Cloudflare through Composio; Ember then makes an `ember-shares` bucket and an `ember-share` Worker in your account, and nothing else in it is touched.

## Ember Drive

Needs macOS 26 or later. Set it up in **Settings → Ember Drive** (or the welcome window):

- **Use my Cloudflare** makes an `ember-drive` R2 bucket and a key limited to it, tests it and mounts the drive.
- **Another provider** walks you through Backblaze B2, Cloudflare R2, Amazon S3, Wasabi or any S3-compatible service, with links to each page you need, then runs a six-step test (sign in, write, read, delete, the 30-day trash rule and a share link) and only saves a setup that works.
- **Add to sidebar** asks for your Mac's password once, so the drive mounts in `/Volumes` and sits in Finder's sidebar. Without it, the drive mounts at `~/Ember Drive`.

The drive stays mounted when Ember quits. In Finder, right-click a file on it and open **Services** for **Copy Ember Drive Share Link**, **Keep on This Mac**, **Remove Offline Copy** and **Share with Ember**. Recently used data is cached on your Mac (5 to 250 GB, your choice); offline files are kept separately and never removed.

## How it works

1. **Start recording**, or let it start on its own when a call begins in Zoom, Meet, Teams, Slack, FaceTime or another call app. The waveform in the menu bar gets a glowing red dot while it runs, and the sidebar shows **Recording**.
2. Your microphone and the Mac's system audio are recorded together and transcribed separately, so your words are always labelled with your name. The other side is told apart by voice, or named by Zoom.
3. Live notes refresh during the call, and you can type your own notes beside them. Ask live help anything, press Right ⇧ + Right ⌘ for suggestions, and tips pop up when one would help. If calendar access is on, the call takes its event's name.
4. When it ends, Ember tidies the speaker labels, fills in your notes, works out your speaking coach, and writes `YYYY-MM-DD-HHMM.md` (title, your notes, summary, decisions, action items and the full transcript) next to the `.webm` audio. It saves to Notion too if you've turned that on. Calls saved only to Notion keep a local copy, so they still appear on the Meetings page.

<details>
<summary><b>Recording calls automatically</b></summary>

- Turn it on in **Settings → Meetings → Record calls automatically**.
- **Zoom** is read through Accessibility: recording starts 2.5 seconds after Zoom shows an active meeting with someone in it, carries on through screen sharing, and stops 5 seconds after the meeting and sharing windows have gone.
- **Other apps** are noticed when they start using your microphone: Microsoft Teams, Slack huddles, FaceTime, Webex, Discord, WhatsApp, Signal, Telegram, Tuple, Around, GoTo, RingCentral and Amazon Chime.
- **Browser calls** (Google Meet, Teams, Zoom, Whereby, Jitsi and Webex in Chrome, Safari, Arc, Helium and others) count once the browser uses the microphone while showing the meeting tab. Switching tabs afterwards keeps the recording going.
- A call ends 15 seconds after its app lets go of the microphone, so a brief drop doesn't split the recording. Native apps also count as still in the call while they play call audio, so muting doesn't stop it.
- Automatic recordings only stop on their own; recordings you start yourself never stop when an app closes. Pressing **Stop** pauses automation until that call ends.

</details>

<details>
<summary><b>Speaker names</b></summary>

- **You:** the microphone you choose in **Settings → General** (the system default or a named input, with a level test).
- **Zoom:** a small native observer reads participant names and the active-speaker indicator from the macOS Accessibility tree. A segment is named only when one speaker clearly dominates it.
- **Everyone else:** each stretch of the other side's speech gets a voice print (a [WeSpeaker](https://github.com/wenet-e2e/wespeaker) model run with [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx), downloaded once, 26 MB). Prints that sound alike become Speaker 1, Speaker 2… and are tidied when the call ends.
- **Naming people:** click a speaker on the Meetings page and type who it is. The whole note is updated and their voice is remembered, so later calls name them. Voices from Zoom calls are learned automatically. A known name is only used when the match is clear; otherwise it stays Speaker 2.
- **Settings → Meetings** lists known voices with a Forget button. Voice prints can't be turned back into audio.

</details>

<details>
<summary><b>Calendar, prep cards and the weekly digest</b></summary>

- Turn on **Settings → Meetings → Name calls from your calendar**. It reads the Calendar app on your Mac, including Google and Outlook accounts added in System Settings, so macOS asks for Calendar access once.
- A recording takes the name of the event it falls in (one with a call link, other attendees or a meeting-like title) and the note lists who was invited. Their names help the AI spell them and are suggested when you name a speaker.
- **Prep cards:** about two minutes before a call with people you've met, a card recaps your last calls with them and what's still open. For a repeating event it recaps the last two calls in the series. **Open Zoom & join** opens Zoom straight into the meeting; Meet and Teams links open those. First calls stay quiet.
- **Weekly digest:** on Fridays from 4 pm the week's calls are summed up on the **Weekly digest** page, with a copy in a `Weekly digests` folder beside your notes, where `[[call]]` links open each call's note in Obsidian.

</details>

## Dictation

Speech to text anywhere on your Mac, like Wispr Flow, but transcribed on-device. Turn on **Settings → Dictation**, then hold the shortcut anywhere on your Mac, speak, and let go. A small pill at the bottom of the screen shows that it's listening. Your words are then:

- **typed into the text field you're in**: the app pastes with ⌘V and then restores whatever was on your clipboard before; or
- **copied to the clipboard** when no text field is focused (or it's a password field). The pill says so.

| Setting | Options |
|---|---|
| Shortcut | Any key or combination: fn, left or right ⌘ ⌥ ⌃ ⇧ on their own, F1–F20, Home, End, Page Up/Down, Ins, Del, letters, Space… Click **Change…** and press it. |
| Mode | **Hold to talk** (release to insert) or **Press to start, press again to insert** |
| Clipboard | Optionally keep the dictated text on the clipboard after pasting |

- **Cancel:** Esc cancels a dictation. A modifier-only shortcut such as Right ⌥ is cancelled automatically when you use it in a normal shortcut (Right ⌥+2 still types €), and taps shorter than 0.3 s are ignored.
- **Model:** dictation uses the transcription model selected below and keeps it loaded while dictation is on, so text appears about half a second after you let go. Phonon-2 uses about 1.1 GB of memory while loaded.
- **Terminals:** apps that draw their own text (Terminal, iTerm2, Warp, Ghostty and others) are always pasted into.
- **Using fn on its own:** set **System Settings → Keyboard → Press 🌐 key to** “Do Nothing” so macOS doesn't also open the emoji picker.
- **Permissions:** dictation needs **Accessibility** (to see the shortcut and paste) and **Microphone**.

**Clean up, style and your dictionary.** **Light** cleanup removes ums and stutters on your Mac. **AI** cleanup also applies your corrections ("Tuesday, no wait, Wednesday") and fixes punctuation in about half a second, falling back to Light if it's slow. With AI on, **Style by app** makes dictation casual in chat apps, professional in email, and exactly as said in code editors and terminals, where spoken symbols become characters ("dash b" becomes `-b`). You can add your own apps. **Settings → Dictionary** holds names and words it mishears, with what they're often heard as, and **snippets**: phrases like “my calendar link” that are replaced with your saved text (AI cleanup never rewrites it).

**Whisper mode** (Settings → Dictation) lowers the silence threshold and boosts quiet speech, for dictating under your breath. **Dictation history** keeps what you dictate and rewrite on your Mac (never password fields), searchable on the **Dictation** page with one-click copy; turn it off or clear it any time.

**Three more shortcuts**, set in **Settings → Dictation** or during setup:

| Shortcut | Default | Does |
|---|---|---|
| Ask | Right ⌘ | Ask a question about your meetings out loud. The answer appears in a card above the pill, with links to the calls it used. Esc closes it. |
| Edit | Right ⌥ + Right ⌘ | Rewrite the selected text in any app by saying what to change. The text is read from the selection, or copied with your clipboard put back. |
| Live help | Right ⇧ + Right ⌘ | During a call: suggestions from what's just been said, in the same card. |

<p align="center"><img src="docs/dictation-settings.png" alt="Settings, Dictation page: the shortcut, hold or press mode, Clean up set to Light, and Style by app with chat apps set to Casual" width="620"></p>

## Grab text and clipboard history

**Grab text from screen** (⌘⇧2 by default, set in **Settings → Clipboard**) shows the macOS crosshair: drag over an area, or press Space to pick a whole window, and the text in it is copied. It's read on your Mac with Apple's Vision, usually in under half a second and in many languages, and lines that wrap are joined into paragraphs unless you turn on **Keep line breaks**. A QR code or barcode in the area is decoded instead, so a link on a slide becomes a link on your clipboard. The screenshot is deleted straight after it's read. **Read Text in Copied Image** in the menu bar does the same for an image you've copied. It needs Screen Recording, which calls already use.

**Clipboard history** keeps what you copy: text, links, images (up to 150) and files. Press ⌃⌘V in any app and a picker opens over it: type to search, ↑↓ to choose, Return to paste into the app you were in, ⌘Return to copy only, ⌘1–9 for the latest nine, ⌘P to pin, ⌘⌫ to delete, Tab to switch between All, Text, Links, Images, Files and Pinned. The **Clipboard** page in the app shows the same history to search, pin, copy and clear.

- **Never kept:** copies an app marks as secret or temporary (the [nspasteboard.org](http://nspasteboard.org) convention that 1Password, Bitwarden and others follow), anything copied in a password manager (1Password, Bitwarden, Apple Passwords, Keychain Access, LastPass, Dashlane, KeePassXC and more), and apps you add under **Never keep copies from**. Dictation's own paste isn't recorded twice.
- **How long:** 1, 7, 30 (default) or 90 days, or until you delete it. Pinned items stay until you unpin them. The picker is hidden from screen sharing.

## Saved and boards

**Saved** keeps posts, articles, videos and pages from across the web, like Eden's Library. Press **⌃⌘S** (set in **Settings → Clipboard**) while a page is open in Safari, Chrome, Arc, Brave, Edge or Vivaldi to save it; macOS asks once per browser to let Ember read the page's address. In other apps, copy a link first and press ⌃⌘S. You can also paste a link into Saved's search bar or anywhere on the page, or press **Save** on a link in the Clipboard page.

Each link is read on your Mac: its title, author, site, preview image and main text. Posts on X and TikTok come through their public embed endpoints, so they keep their text without a login; other sites that need one (LinkedIn, Instagram) keep their title and preview. With AI set up, each item gets a one-line summary and up to four tags, reusing tags you already have; the page's text goes to your OpenRouter model, or stays on your Mac in offline mode. Turn it off in Settings → Clipboard.

Make **boards** with **+** next to Boards in the sidebar, then use **Add to board** on any card. An item can be on several boards; deleting a board keeps its items. Search covers titles, summaries, tags and the saved text.

## Transcription models

Pick a model in **Settings → Transcription model**. Each card has **Download**, **Use** and **Remove** buttons. A download shows a progress bar, can be cancelled, and resumes where it stopped. The menu bar's **Transcription Model** submenu switches between installed models.

| Model | Languages | When | Size |
|---|---|---|---|
| **Phonon-2** | English | Live | ~1.2 GB* |
| Cohere Transcribe 2 | 14 (European, Arabic, Chinese, Japanese, Korean, Vietnamese) | Live | 2.6 GB† |
| Cohere Transcribe 2 Nano | 14 | Live | 570 MB† |
| Parakeet TDT 0.6B v3 | 25 European | Live | 670 MB |
| Parakeet TDT 0.6B v2 | English | Live | 661 MB |
| Whisper large-v3 turbo | 99 | After call | 574 MB |
| Whisper base.en | English | After call | 148 MB |

<sub>* Including its Python runtime. † Plus a shared MLX runtime of a few hundred MB, installed with the first Cohere model. Whisper models also need `brew install whisper-cpp ffmpeg`.</sub>

**Phonon-2** from [Fermion Research](https://www.fermionresearch.com/research/phonon-2/) is a 164 MB compressed Parakeet TDT model that runs on the Apple Silicon GPU with MLX. It loads in about 12 s, then transcribes each speech segment in under 0.1 s.

**Cohere Transcribe 2** and its 450M-parameter **Nano** are Cohere's open (Apache 2.0) speech models from [December 2026](https://cohere.com/blog/transcribe-2). Ember runs the 8-bit MLX builds from mlx-community on the Apple Silicon GPU through [mlx-audio](https://github.com/Blaizzy/mlx-audio). The language is picked automatically; set `EMBER_TRANSCRIBE_LANGUAGE=en` (or another of the 14 codes) in `.env` to fix it, which helps on very short dictations.

<p align="center"><img src="docs/settings.png" alt="The Settings window on the Transcription page: Phonon-2 in use, Parakeet v3 downloading at 44%, and Download and Remove actions" width="620"></p>

<details>
<summary><b>Download and install details</b></summary>

- Hugging Face models (`istupakov/parakeet-tdt-0.6b-v3-onnx`, `istupakov/parakeet-tdt-0.6b-v2-onnx`, `mlx-community/cohere-transcribe-2.0-8bit`, `mlx-community/cohere-transcribe-2.0-nano-8bit`, `ggerganov/whisper.cpp`) are pinned to a commit and checked against SHA-256 hashes. They're moved into `~/Library/Application Support/MeetingNotes/models` only once complete.
- Phonon-2 installs itself. A pinned standalone `uv` (downloaded if you don't have it) provides Python 3.13 and the `fermion-research` runtime in `~/Library/Application Support/MeetingNotes/phonon-venv`. While recording, the app runs `fermion serve phonon-2` on a private Unix socket.
- The Cohere models share one `mlx-audio` runtime in `~/Library/Application Support/MeetingNotes/stt-venv`, installed with the same `uv` after the first of them downloads and removed with the last. While recording, the app runs a small Python server (`src/cohere-stt-server.py`) on a private Unix socket and posts each speech segment to it.
- Models installed another way are detected too:
  - a `fermion` CLI set with `FERMION_BIN`;
  - Parakeet folders from the Handy app;
  - whisper.cpp models set with `WHISPER_MODEL` or in standard locations.
- Optional Groq or OpenAI Whisper keys in `.env` enable cloud transcription after the call. Leave them out to keep transcription local.

</details>

## Save calls to Notion

After each call, Ember adds it as a page in a Notion database. The page has the summary, decisions, action items (as checkboxes) and the full speaker-labelled transcript. If you typed your own notes, they come first. It also gets these properties: **Date**, **Duration (min)**, **Source**, **Action items**, **Transcription** and **Summary model**.

Pages are named after the call (its calendar event or an AI-written title), and **Source** says how it started, such as Manual or Google Meet auto.

In **Settings → Notes & connections**, choose **Notion** or **Both**, then sign in one of two ways. Neither needs a terminal.

| | **Connect Notion** | **Log in to Notion via Composio** |
|---|---|---|
| Uses | The official [Notion CLI](https://ntn.dev) (`ntn`) | The [Composio CLI](https://composio.dev) and your Composio account |
| First-time download | 5 MB from Notion, if `ntn` isn't installed | 110 MB from GitHub, if `composio` isn't installed |
| Sign-in | Your browser opens Notion; check the code matches | Your browser opens Composio, then Notion to allow access |

Downloads show a progress bar and are checked against a pinned SHA-256 before they run. Once you're signed in, pick an existing database or let Ember create **Call Transcripts** in a page you choose. You can switch between the two sign-ins later with **Use Composio instead** / **Use the Notion CLI instead**.

Each page is created in a single request, so a failed save never leaves a half-written page. A local ledger prevents duplicates and queues failed saves, which are retried when the app starts and after the next call.

## Permissions

| Permission | Why | Required |
|---|---|---|
| Microphone | Records your voice, and dictation | Yes |
| Screen & System Audio Recording | Records other participants via system audio, saves slides shared in a call (if that's on), and reads the area you pick with Grab text | Yes |
| Accessibility | Reads Zoom participant names and the active speaker, browser window titles to spot meeting tabs, and lets the dictation, Ask, Edit, live help, Grab text and clipboard history shortcuts work and paste. It never clicks or controls other apps. | For Zoom names, browser calls and the shortcuts |
| Calendars | Names calls after their event, lists attendees, prep cards and Home's calendar | Only if you turn on the calendar |
| Camera | The webcam bubble in screen recordings | Only for recordings with your camera |
| File System Extensions | Mounting Ember Drive (Ember turns it on for you) | Only for Ember Drive |

If macOS remembers an old permission, quit Ember, toggle its entry off and on in **System Settings → Privacy & Security**, and reopen it.

## Use with Claude, Cursor and Terminal

Open **Settings → AI apps**:

- **Command line tool** installs `ember` in `~/.local/bin`:

  ```sh
  ember search acme pricing          # calls that mention it, with the matching passages
  ember list --from 2026-09-01 --folder Clients
  ember show 2026-10-01-1605         # one call's notes and transcript
  ember actions --owner priya        # open action items
  ember kb objection handling        # your knowledge base
  ember transcribe demo.mp4 --format words           # any video or audio, every word timed
  ember transcribe *.mp4 --format json --out-dir ~/Transcripts
  ember mcp                          # the MCP server, on stdio
  ```

- **Claude Desktop** and **Cursor**: **Connect** adds Ember to their MCP servers (the previous config is kept as a `.bak`). For **Claude Code**, copy the `claude mcp add` line shown there. Any other MCP app takes the JSON shown there.
- The server offers `search_meetings`, `list_meetings`, `get_meeting`, `get_action_items`, `search_knowledge` and `transcribe_media`. It only reads, except that `transcribe_media` saves a transcript file when asked to. `transcribe_media` transcribes any video or audio file (or several) with Parakeet on your Mac, every word timed, so an AI that edits video by its words can start from the transcript. It runs as the app's own binary in Node mode (`ELECTRON_RUN_AS_NODE=1`), so there's nothing else to install.

**The other way round:** **Settings → Knowledge base → Connected sources** lets Ember use your MCP servers as knowledge. Add one by URL or by the command that starts it. Servers that use OAuth (Linear, Notion and others) open your browser to sign in; others take an optional access token. Sign-ins are refreshed automatically and stored encrypted. Its search tool is picked for you. Ask, prep cards and live help send it your question, never the call transcript, and wait at most 8 seconds.

## Connections

**Settings → Notes & connections** sends action items to Linear (as issues), a Notion task database (as rows) or Apple Reminders, and saves every call's notes as a Google Doc in a Drive folder you choose. Send items one at a time from the Action items page or a meeting, or turn on **After each call, send action items** for yours or everyone's.

Linear, Notion and Google Drive connect through [Composio](https://composio.dev), two ways:

- **Ember (default):** no account needed. You sign in to each app in your browser; Composio holds the sign-in, and Ember reaches it through a small relay (`server/composio-relay`) that can only create issues, rows and docs. Each install has its own random secret, so no one else can use your connections.
- **Your own Composio account:** uses the Composio CLI and the connections in your account.

Apple Reminders is native and works offline (macOS asks for Reminders access the first time).

Ticking a sent item done (or un-ticking it) updates it there too: the Linear issue moves to your team's done state, the reminder is completed, and the Notion row's Status or checkbox is set. Google Docs keep the note's headings, bullets and checkboxes.

## Offline mode

**Settings → AI notes → Where AI runs → This Mac (offline)** runs notes, Ask, live help, tips, prep cards, digests, drafts, Edit by voice and AI cleanup on a model on your Mac, with Apple's MLX:

| Model | Download | Good for |
|---|---|---|
| Gemma 4 E2B (default) | 2.6 GB | Tips, Ask and live help; quick notes. About 4 GB of memory while running. |
| Gemma 4 E4B | 5.2 GB | Fuller notes and cleaner dictation. About 6.5 GB of memory while running. |

The model loads the first time it's needed (warming up as you press a shortcut or start a call) and frees its memory after a few idle minutes. If you already use Phonon-2, its runtime is reused; otherwise a small MLX runtime (about 100 MB) is installed with the first model. Until a model is downloaded, the AI features stay off; offline mode never falls back to the cloud. The models were picked in a bake-off on the app's own prompts; a large cloud model still writes more thorough notes. Gemma is made by Google, under Google's Gemma terms.

## Privacy

- **Stays on your Mac:** audio, transcripts, notes, voice prints, your calendar, pictures of shared screens, and your knowledge base documents (only matching passages go out with a question). Live transcription with Phonon-2, Parakeet or Whisper and speaker separation never leave the Mac. Dictation stats store word counts only; dictation history, if kept, stays on your Mac. Clipboard history and text grabbed from the screen are read and kept only on your Mac, with the files readable only by you. The speaking coach is worked out on your Mac.
- **In offline mode, nothing leaves your Mac** for AI: every feature runs on the on-device model.
- **Otherwise, leaves your Mac** only to your [OpenRouter](https://openrouter.ai) model and only for features you use:
  - the transcript text, to write notes (with your own notes and the text read from shared slides, if any);
  - your question plus the notes, transcript and knowledge base passages it needs, for Ask, live help, prep cards, weekly digests and follow-up drafts;
  - with tips during calls on, the latest part of the call every few minutes, with matching passages from your knowledge base folders (never sent to connected MCP sources);
  - the dictated text (never the audio) with AI cleanup on, and the selected text with your instruction for Edit by voice.
- **Connections:** only what you send. An action item's text (and the call's title and date) goes to Linear or Notion when you send it; with a Drive folder chosen, each call's notes go to Google Drive. These pass through Composio. Reminders stay on your Mac.
- **Your MCP sources** get your question (never transcript text) when you've connected one; **AI apps** you connect get whatever they ask for, which then goes to that app's AI provider.
- **Also leaves**, if you turn it on: the finished note (and, with the Notion CLI, the shared-slide images) to Notion (through Composio's servers if you signed in with Composio), and audio only if you configure a cloud Whisper provider.
- **Screen recordings** stay on your Mac. A recording you share is uploaded to **your own** Cloudflare account, and only when you share it.
- **Ember Drive** files go to the storage you chose, straight from your Mac; its keys stay on your Mac, in Ember Drive's own protected folder. Backups of recordings and notes to the drive happen only if you turn them on.
- **Your API key**, MCP access tokens and sign-ins are encrypted with macOS secure storage and never sent back to the app's windows.
- **Update checks** go to this repo's GitHub releases; nothing about you is sent.
- **No accounts, telemetry or analytics.**

## Development

Requires macOS 14.4+, Node.js 22+, [Bun](https://bun.sh), Rust/Cargo and the Xcode command-line tools.

```sh
git clone https://github.com/lucassynnott/ember.git
cd ember
npm install
npm run build:worker && npm run build:zoom-observer && npm run build:hotkey && npm run build:calendar && npm run build:extract && npm run build:screens && npm run build:grab && npm run build:record   # native helpers
npm run build:drive  # Ember Drive: needs Xcode and XcodeGen, and a Developer ID team with the FSKit capability
npm start            # builds the React renderer, then launches Electron
npm test
```

The windows are a Vite + React app in `renderer/`, built only from [shadcn/ui](https://ui.shadcn.com) components (Radix base, Hugeicons) on Tailwind v4. `cd renderer && bun run dev` serves them for UI work; the design system is documented in [`DESIGN.md`](DESIGN.md).

`npm run dist` builds the native helpers and packages a signed `dist/Ember-<version>-arm64.dmg` and `.zip`. It signs with the first Developer ID Application identity in your keychain; set `CSC_IDENTITY_AUTO_DISCOVERY=false` to build unsigned. Configuration options are documented in [`.env.example`](.env.example).

To publish a version, bump `version` in `package.json` and run `npm run release -- notes.md`. That runs the tests, builds and signs the app, has Apple notarize the app and the DMG (through a `notarytool` keychain profile named `ember-notary`, saved once with `xcrun notarytool store-credentials`), staples them, checks both with `spctl`, then publishes a GitHub release here with the DMG, zip and `latest-mac.yml`, which installed copies check for updates. To try an update before publishing, serve a `dist/` folder over HTTP and launch the installed app with `MEETING_NOTES_UPDATE_URL=http://localhost:8000/`.

<details>
<summary><b>Project layout</b></summary>

| Path | What it does |
|---|---|
| `src/main.js` | Electron main process: tray, windows, recording lifecycle |
| `renderer/` | Vite + React + shadcn/ui windows: `main-window/` (Home, live notes, Meetings, Ask, digest), `settings/`, `onboarding/`, `dictation/` (pill), `ask-card/` (answer and prep card) |
| `src/model-manager.js` | Model catalog, verified downloads, Phonon-2 installer |
| `src/phonon-transcription.js`, `src/live-transcription.js` | Phonon-2 server client and Parakeet worker client |
| `src/summary.js`, `src/note.js` | Note generation (and `aiTarget`, where every AI request goes) and the Markdown note |
| `src/local-ai.js` | Offline mode: the local relay and the on-device model server |
| `src/composio-apps.js`, `src/action-destinations.js`, `server/composio-relay/` | Connections: Linear, Notion, Reminders and Google Drive, and the Composio relay Worker |
| `src/library.js` | The Meetings page: notes, copies, titles, folders, tags, speaker renames |
| `src/ask.js`, `src/prep.js`, `src/digest.js`, `src/follow-up.js` | Ask, prep cards, weekly digests and follow-up drafts |
| `src/speakers.js`, `src/voice-embedder-worker.js` | Voice prints, speaker grouping and known voices |
| `src/call-detection.js`, `src/zoom-accessibility.js`, `src/zoom-auto-recording.js` | Calls in any app, Zoom speaker names, auto-record state machine |
| `src/calendar.js`, `src/join-link.js` | Calendar events for calls, and Zoom/Meet/Teams join links |
| `src/dictation.js`, `src/dictation-cleanup.js`, `src/dictation-style.js`, `src/dictionary.js` | Dictation, cleanup, whisper mode, per-app style and your dictionary |
| `src/snippets.js`, `src/dictation-history.js` | Snippets, and the Dictation page's history |
| `src/coach.js` | The speaking coach |
| `src/call-coach.js`, `src/live-coach.js`, `src/call-goals.js`, `src/kb-cues.js`, `src/coach-loop.js`, `src/coach-modes.js`, `src/practice.js` | The live call coach: goals and checklists, cues, knowledge base cues, scorecards, coach modes and practice calls |
| `src/media-transcribe.js`, `src/word-timing.js` | Transcribing any file with every word timed, and the transcript formats |
| `src/mcp-server.js`, `src/cli.js`, `src/ai-connect.js` | The MCP server, the `ember` command, and connecting Claude and Cursor |
| `src/mcp-client.js`, `src/mcp-oauth.js`, `src/knowledge-sources.js` | MCP servers as knowledge sources, with OAuth sign-in |
| `src/voice-ask.js`, `src/command-mode.js`, `src/ask-card.js` | Ask by voice, Edit by voice, and the floating card |
| `src/knowledge.js`, `src/live-help.js`, `src/live-nudges.js` | The knowledge base index and search, live help during calls, and tips |
| `src/shared-screens.js` | Watching the call's window for shared slides, and placing them beside the note |
| `src/notion-sync.js`, `src/notion-connect.js`, `src/composio-notion.js` | Notion saves, sign-in and API calls |
| `src/stats.js`, `src/updater.js`, `src/tray-icon.js` | Home's numbers, background updates, the menu bar icon |
| `native/parakeet-worker` | Rust ONNX Parakeet worker |
| `native/zoom-observer` | Swift observer: Zoom's Accessibility tree, and which apps are using the microphone |
| `native/hotkey` | Swift event-tap helper: shortcuts, shortcut recorder, focus and selection, copy and paste |
| `native/calendar` | Swift EventKit helper for calendar events |
| `native/extract` | Swift PDFKit helper that reads PDFs for the knowledge base |
| `native/screens` | Swift ScreenCaptureKit + Vision helper that saves and reads slides shared in a call |
| `native/record` | Swift helper for screen recordings: capture, cursor, webcam, the editor's export compositor, imports and waveforms |
| `native/drive` | Ember Drive: the storage engine (`DriveCore`), the FSKit drive (`DriveFS`) and the helper app for Finder actions, offline files and search (`Agent`) |
| `src/screen-recorder.js`, `src/recordings.js` | Recording windows and the recordings library |
| `src/cloudflare-share.js`, `src/share-worker.js`, `src/share-guide.js` | Share links: setup in your Cloudflare account, the share page Worker, and the setup guide |
| `src/drive.js`, `renderer/src/drive/` | Ember Drive: talking to its helper, one-click Cloudflare setup, backups, settings and search |
| `renderer/src/editor/`, `renderer/src/record/` | The video editor, and the recording setup, controls and countdown windows |

</details>

## License

[MIT](LICENSE). Model weights carry their own licences: Phonon-2 and Parakeet are CC-BY-4.0, Whisper is MIT, and the WeSpeaker voice model follows its VoxCeleb training data (CC-BY-4.0).
