const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const {
  buildTapArgs,
  formatCallAudioLabel,
  listAudioDevices,
  listOutputDevices,
  CallAudioTap,
  CallAudioSupervisor,
} = require("../src/call-audio");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "call-audio-"));
const fake = path.join(dir, "fake-audiotap");
fs.writeFileSync(
  fake,
  `#!/usr/bin/env node
const mode = process.env.FAKE_MODE || "ok";
const cmd = process.argv[2];
if (cmd === "list") {
  const payload = process.env.FAKE_LIST || JSON.stringify([
    { uid: "u1", name: "Chat", kind: "output", manufacturer: "Apple Inc.", channels: 10, channelNames: ["System L", "System R", "Game L", "Game R", "Chat L", "Chat R"], defaultChannels: [5, 6] },
    { uid: "u2", name: "Music", kind: "output", manufacturer: "Apple Inc.", channels: 2, channelNames: [], defaultChannels: [1, 2] },
    { uid: "u3", name: "GoXLR", kind: "input", manufacturer: "Rogue Amoeba Software, Inc.", channels: 6, channelNames: [], defaultChannels: [1, 2] },
  ]);
  process.stdout.write(payload + "\\n");
  process.exit(0);
}
if (mode === "echo-args") {
  process.stderr.write(JSON.stringify({ ready: true, sampleRate: 48000 }) + "\\n");
  process.stdout.write(Buffer.from(JSON.stringify(process.argv.slice(2))));
  process.exit(0);
}
if (mode === "not-found") { process.stderr.write(JSON.stringify({error:"not-found",message:"nope"})+"\\n"); process.exit(2); }
if (mode === "hang") { setInterval(()=>{},1000); process.stdin.resume(); return; }
if (mode === "noisy") process.stderr.write(JSON.stringify({debug:{tapChannels:1}})+"\\n");
process.stderr.write('{"ready":tr');
setTimeout(() => {
  process.stderr.write('ue,"sampleRate":48000}\\n');
  if (mode === "split") {
    process.stdout.write(Buffer.alloc(10, 1));
    setTimeout(() => process.stdout.write(Buffer.alloc(6, 1)), 50);
  }
  if (mode === "late-error") {
    setTimeout(() => { process.stderr.write(JSON.stringify({error:"failed",message:"x"})+"\\n"); process.exit(2); }, 50);
  }
}, 20);
process.stdin.on("end", () => { if (mode === "noisy") process.stderr.write(JSON.stringify({dropped:3})+"\\n"); process.exit(0); });
process.stdin.resume();
process.on("SIGTERM", () => process.exit(0));
`,
);
fs.chmodSync(fake, 0o755);
after(() => fs.rmSync(dir, { recursive: true, force: true }));

function tapWith(mode, opts = {}) {
  process.env.FAKE_MODE = mode;
  return new CallAudioTap({ binaryPath: fake, ...opts });
}

test("listOutputDevices parses the helper's JSON", async () => {
  assert.deepEqual(await listOutputDevices({ binaryPath: fake }), [
    { uid: "u1", name: "Chat" },
    { uid: "u2", name: "Music" },
  ]);
});

test("listOutputDevices resolves [] when the binary is missing", async () => {
  assert.deepEqual(await listOutputDevices({ binaryPath: path.join(dir, "missing") }), []);
});

test("listAudioDevices returns both input and output devices with channel metadata", async () => {
  const list = await listAudioDevices({ binaryPath: fake });
  assert.equal(list.length, 3);
  assert.deepEqual(list[0], {
    uid: "u1",
    name: "Chat",
    kind: "output",
    manufacturer: "Apple Inc.",
    channels: 10,
    channelNames: ["System L", "System R", "Game L", "Game R", "Chat L", "Chat R"],
    defaultChannels: [5, 6],
  });
  assert.deepEqual(list[2], {
    uid: "u3",
    name: "GoXLR",
    kind: "input",
    manufacturer: "Rogue Amoeba Software, Inc.",
    channels: 6,
    channelNames: [],
    defaultChannels: [1, 2],
  });
});

test("buildTapArgs and formatCallAudioLabel handle input/output targets and channel pairs", () => {
  assert.deepEqual(buildTapArgs("Chat"), ["tap", "--kind", "output", "--device-name", "Chat"]);
  assert.deepEqual(
    buildTapArgs({ name: "GoXLR", uid: "com.rogueamoeba.Loopback::abc", kind: "input", channels: [5, 6] }),
    ["tap", "--kind", "input", "--device-uid", "com.rogueamoeba.Loopback::abc", "--device-name", "GoXLR", "--channels", "5,6"],
  );
  assert.equal(formatCallAudioLabel({ name: "GoXLR", channels: [5, 6] }), "GoXLR (ch 5–6)");
  assert.equal(formatCallAudioLabel({ name: "GoXLR", channels: [23] }), "GoXLR (ch 23)");
  assert.equal(formatCallAudioLabel({ name: "Chat", channels: [] }), "Chat");
});

test("supervisor forwards uid, kind, and channels to tap.start", async () => {
  const received = [];
  const sup = new CallAudioSupervisor({
    name: "GoXLR",
    uid: "loopback-uid",
    kind: "input",
    channels: [5, 6],
    createTap: () => {
      const tap = new EventEmitter();
      tap.start = async (target) => {
        received.push(target);
        queueMicrotask(() => tap.emit("data", new Float32Array(1)));
        return { sampleRate: 48000 };
      };
      tap.stop = async () => {};
      return tap;
    },
  });
  await sup.start();
  sup.stop();
  assert.deepEqual(received, [{ name: "GoXLR", uid: "loopback-uid", kind: "input", channels: [5, 6] }]);
});

test("start resolves the sample rate from a ready line split across chunks", async () => {
  const tap = tapWith("ok");
  assert.deepEqual(await tap.start("Chat"), { sampleRate: 48000 });
  await tap.stop();
});

test("data is re-aligned to whole float32 samples", async () => {
  const tap = tapWith("split");
  let total = 0;
  tap.on("data", (f) => {
    assert.ok(f instanceof Float32Array);
    total += f.length;
  });
  await tap.start("Chat");
  await new Promise((r) => setTimeout(r, 300));
  await tap.stop();
  assert.equal(total, 4);
});

test("not-found exit rejects with the helper's code", async () => {
  const tap = tapWith("not-found");
  await assert.rejects(tap.start("Nope"), (e) => e.code === "not-found");
});

test("a helper that never says ready is killed and rejects with permission", async () => {
  const tap = tapWith("hang", { readyTimeoutMs: 100 });
  await assert.rejects(tap.start("Chat"), (e) => e.code === "permission");
});

test("an error line before ready rejects right away", async () => {
  const tap = tapWith("not-found", { readyTimeoutMs: 60000 });
  await assert.rejects(tap.start("Nope"), (e) => e.code === "not-found");
});

test("an error line after ready emits exit", async () => {
  const tap = tapWith("late-error");
  const exited = new Promise((r) => tap.once("exit", r));
  await tap.start("Chat");
  await exited;
});

test("unknown stderr JSON lines (debug, dropped) are ignored", async () => {
  const tap = tapWith("noisy");
  const exited = new Promise((r) => tap.once("exit", r));
  assert.deepEqual(await tap.start("Chat"), { sampleRate: 48000 });
  await tap.stop();
  assert.equal(await exited, 0);
});

test("supervisor passes readyTimeoutMs through to its tap", async () => {
  process.env.FAKE_MODE = "hang";
  const sup = new CallAudioSupervisor({ name: "Chat", binaryPath: fake, readyTimeoutMs: 100 });
  const t0 = Date.now();
  await assert.rejects(sup.start(), (e) => e.code === "permission");
  assert.ok(Date.now() - t0 < 5000);
  sup.stop();
});

test("supervisor keeps the helper's error code on a failed first start", async () => {
  process.env.FAKE_MODE = "not-found";
  const sup = new CallAudioSupervisor({ name: "Nope", binaryPath: fake });
  await assert.rejects(sup.start(), (e) => e.code === "not-found");
  sup.stop();
});

// Supervisor with fake timers and taps. Plan steps: null = ready then PCM, "nodata" = ready but
// no PCM, "manual" = ready and the test sends PCM, "fail" = start rejects, "pending" = start waits.
function harness(extra = {}) {
  let t = 1000;
  const timers = [];
  const taps = [];
  const plan = extra.plan || [];
  const sup = new CallAudioSupervisor({
    name: "Chat",
    createTap: () => {
      const tap = new EventEmitter();
      const step = plan[taps.length];
      tap.start = async () => {
        if (step === "fail") throw new Error("nope");
        if (step === "pending") await new Promise((r) => (tap.release = r));
        if (!step) queueMicrotask(() => tap.emit("data", new Float32Array(1)));
        return { sampleRate: 48000 };
      };
      tap.stopped = false;
      tap.stop = async () => {
        tap.stopped = true;
      };
      taps.push(tap);
      return tap;
    },
    now: () => t,
    setTimer: (fn, ms) => {
      const h = { fn, at: t + ms, cleared: false };
      timers.push(h);
      return h;
    },
    clearTimer: (h) => {
      if (h) h.cleared = true;
    },
  });
  const advance = async (ms) => {
    t += ms;
    for (const h of timers.filter((x) => !x.cleared && x.at <= t)) {
      h.cleared = true;
      h.fn();
    }
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
  };
  const events = [];
  for (const e of ["lost", "back", "format"]) sup.on(e, (v) => events.push(e));
  return { sup, taps, advance, events, timers };
}

const count = (h, e) => h.events.filter((x) => x === e).length;

test("supervisor: silence -> lost once, retry after retryMs, then format and back", async () => {
  const h = harness();
  await h.sup.start();
  await h.advance(3000);
  assert.deepEqual(h.events, ["lost"]);
  assert.equal(h.taps.length, 1);
  assert.equal(h.taps[0].stopped, true);
  await h.advance(3000);
  assert.equal(h.taps.length, 2);
  assert.deepEqual(h.events, ["lost", "format", "back"]);
});

test("supervisor: back is emitted even when recovery is within the notify window", async () => {
  const h = harness({ plan: [null, "fail", null] });
  await h.sup.start();
  await h.advance(3000); // lost
  await h.advance(3000); // retry fails
  await h.advance(3000); // retry succeeds, still well within 60 s
  assert.deepEqual(h.events, ["lost", "format", "back"]);
});

test("supervisor: a throttled lost suppresses its paired back but still retries", async () => {
  const h = harness();
  await h.sup.start();
  await h.advance(3000); // lost
  await h.advance(3000); // retry -> tap 2, back
  assert.deepEqual(h.events, ["lost", "format", "back"]);
  h.taps[1].emit("exit", 1); // second drop inside the window
  assert.equal(count(h, "lost"), 1);
  await h.advance(3000); // retry -> tap 3
  assert.equal(h.taps.length, 3);
  assert.deepEqual(h.events, ["lost", "format", "back", "format"]);
});

test("supervisor: lost is emitted again after a back once the window has passed", async () => {
  const h = harness();
  await h.sup.start();
  await h.advance(3000); // lost
  await h.advance(3000); // back
  await h.advance(60000); // tap 2 silent, window passed
  assert.equal(count(h, "lost"), 2);
});

test("supervisor: data resets the silence window and is forwarded", async () => {
  const h = harness();
  const got = [];
  h.sup.on("data", (f) => got.push(f));
  await h.sup.start();
  await h.advance(2000);
  h.taps[0].emit("data", new Float32Array(2));
  await h.advance(2000);
  assert.deepEqual(h.events, []);
  assert.equal(got.length, 2); // the first chunk (which completed the start) and this one
});

test("supervisor: the first start resolves only once PCM arrives", async () => {
  const h = harness({ plan: ["manual"] });
  let resolved = false;
  const started = h.sup.start().then((f) => {
    resolved = true;
    return f;
  });
  await h.advance(0);
  assert.equal(resolved, false);
  h.taps[0].emit("data", new Float32Array(1));
  assert.deepEqual(await started, { sampleRate: 48000 });
  assert.equal(h.sup.tap, h.taps[0]);
});

test("supervisor: a first start that's ready but sends no PCM rejects after firstDataMs", async () => {
  const h = harness({ plan: ["nodata"] });
  let error = null;
  const started = h.sup.start().catch((e) => (error = e));
  await h.advance(0); // let the start reach its PCM wait
  await h.advance(1499);
  assert.equal(error, null);
  await h.advance(1);
  await started;
  assert.equal(error.code, "failed");
  assert.equal(h.taps[0].stopped, true);
  assert.equal(h.sup.tap, null);
});

test("supervisor: a retry that's ready but sends no PCM stays lost and retries again", async () => {
  const h = harness({ plan: [null, "nodata", null] });
  await h.sup.start();
  await h.advance(3000); // lost
  await h.advance(3000); // retry -> tap 2, ready but silent
  await h.advance(1500); // no PCM in time
  assert.deepEqual(h.events, ["lost"]);
  assert.equal(h.taps[1].stopped, true);
  await h.advance(3000); // retry -> tap 3 with PCM
  assert.equal(h.taps.length, 3);
  assert.deepEqual(h.events, ["lost", "format", "back"]);
});

test("supervisor: stop cancels pending retries", async () => {
  const h = harness();
  await h.sup.start();
  await h.advance(3000); // lost, retry scheduled
  h.sup.stop();
  await h.advance(10000);
  assert.equal(h.taps.length, 1);
});

test("supervisor: stop during an in-flight retry stops the new tap and emits nothing", async () => {
  const h = harness({ plan: [null, "pending"] });
  await h.sup.start();
  await h.advance(3000); // lost
  await h.advance(3000); // retry starts, still pending
  assert.equal(h.taps.length, 2);
  h.sup.stop();
  h.taps[1].release();
  await new Promise((r) => setImmediate(r));
  assert.equal(h.taps[1].stopped, true);
  assert.deepEqual(h.events, ["lost"]);
  assert.equal(h.sup.tap, null);
});

test("supervisor: stop during the first start stops that tap", async () => {
  const h = harness({ plan: ["pending"] });
  const started = h.sup.start();
  h.sup.stop();
  h.taps[0].release();
  await started;
  assert.equal(h.taps[0].stopped, true);
  assert.equal(h.sup.tap, null);
});
