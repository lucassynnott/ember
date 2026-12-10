const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { listOutputDevices, CallAudioTap, CallAudioSupervisor } = require("../src/call-audio");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "call-audio-"));
const fake = path.join(dir, "fake-audiotap");
fs.writeFileSync(
  fake,
  `#!/usr/bin/env node
const mode = process.env.FAKE_MODE || "ok";
const cmd = process.argv[2];
if (cmd === "list") { process.stdout.write(JSON.stringify([{uid:"u1",name:"Chat"},{uid:"u2",name:"Music"}])+"\\n"); process.exit(0); }
if (mode === "not-found") { process.stderr.write(JSON.stringify({error:"not-found",message:"nope"})+"\\n"); process.exit(2); }
if (mode === "hang") { setInterval(()=>{},1000); process.stdin.resume(); return; }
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
process.stdin.on("end", () => process.exit(0));
process.stdin.resume();
process.on("SIGTERM", () => process.exit(0));
`,
);
fs.chmodSync(fake, 0o755);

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

test("an error line after ready emits exit", async () => {
  const tap = tapWith("late-error");
  const exited = new Promise((r) => tap.once("exit", r));
  await tap.start("Chat");
  await exited;
});

// Supervisor with fake timers and taps.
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

test("supervisor: silence -> lost once, retry, then format and back", async () => {
  const h = harness();
  await h.sup.start();
  await h.advance(3000);
  assert.deepEqual(h.events, ["lost"]);
  assert.equal(h.taps.length, 1);
  assert.equal(h.taps[0].stopped, true);
  await h.advance(3000);
  assert.equal(h.taps.length, 2);
  assert.deepEqual(h.events, ["lost", "format"]);
  await h.advance(60000);
  // the new tap is silent too; but the throttle window has passed so lost is allowed again
  assert.ok(h.events.includes("lost"));
});

test("supervisor: back is emitted once the throttle window has passed", async () => {
  const h = harness({ plan: [null, "fail", "fail"] });
  await h.sup.start();
  await h.advance(3000); // lost
  await h.advance(3000); // retry 1 fails
  await h.advance(3000); // retry 2 fails
  await h.advance(60000);
  await h.advance(3000); // retry 3 succeeds
  assert.ok(h.events.includes("back"));
  assert.equal(h.events.filter((e) => e === "lost").length, 1);
});

test("supervisor: second drop within notifyEveryMs still retries without a second lost", async () => {
  const h = harness();
  await h.sup.start();
  await h.advance(3000); // lost
  await h.advance(3000); // retry -> tap 2
  await h.taps[1].emit("exit", 1); // drops again right away
  assert.equal(h.events.filter((e) => e === "lost").length, 1);
  await h.advance(3000);
  assert.equal(h.taps.length, 3);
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
  assert.equal(got.length, 1);
});

test("supervisor: stop cancels pending retries", async () => {
  const h = harness();
  await h.sup.start();
  await h.advance(3000); // lost, retry scheduled
  h.sup.stop();
  await h.advance(10000);
  assert.equal(h.taps.length, 1);
});
