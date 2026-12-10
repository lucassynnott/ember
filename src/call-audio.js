const { EventEmitter } = require("node:events");
const path = require("node:path");
const { spawn, execFile } = require("node:child_process");

const READY_TIMEOUT_MS = 15000;
const KILL_AFTER_MS = 2000;

function audiotapPath() {
  const { app } = require("electron");
  return app.isPackaged
    ? path.join(process.resourcesPath, "bin", "meeting-notes-audiotap")
    : path.join(app.getAppPath(), "native", "audiotap", "meeting-notes-audiotap");
}

function listOutputDevices({ binaryPath } = {}) {
  return new Promise((resolve) => {
    try {
      const bin = binaryPath || audiotapPath();
      execFile(bin, ["list"], { timeout: 10000, maxBuffer: 1024 * 1024 }, (err, stdout) => {
        if (err) return resolve([]);
        try {
          const parsed = JSON.parse(String(stdout));
          if (!Array.isArray(parsed)) return resolve([]);
          resolve(
            parsed
              .filter((d) => d && typeof d.uid === "string" && typeof d.name === "string")
              .map((d) => ({ uid: d.uid, name: d.name })),
          );
        } catch {
          resolve([]);
        }
      });
    } catch {
      resolve([]);
    }
  });
}

function tapError(code, message) {
  const err = new Error(message || code);
  err.code = code;
  return err;
}

// Runs the audiotap helper for one output device and emits its mono float32 PCM.
class CallAudioTap extends EventEmitter {
  constructor({ binaryPath, readyTimeoutMs = READY_TIMEOUT_MS, killAfterMs = KILL_AFTER_MS } = {}) {
    super();
    this.binaryPath = binaryPath;
    this.readyTimeoutMs = readyTimeoutMs;
    this.killAfterMs = killAfterMs;
    this.child = null;
    this.ended = false;
    this.exited = null;
  }

  start(name) {
    return new Promise((resolve, reject) => {
      let settled = false;
      let ready = false;
      let helperError = null;
      let stderrBuf = "";
      let pcmRemainder = Buffer.alloc(0);
      let readyTimer = null;

      const settle = (fn, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(readyTimer);
        fn(value);
      };

      let child;
      try {
        child = spawn(this.binaryPath || audiotapPath(), ["tap", "--device-name", name], {
          stdio: ["pipe", "pipe", "pipe"],
        });
      } catch (err) {
        return reject(tapError("failed", err.message));
      }
      this.child = child;
      child.stdin.on("error", () => {});

      readyTimer = setTimeout(() => {
        this.stop();
        settle(reject, tapError("permission", "The audio tap didn't start in time. Check the audio recording permission."));
      }, this.readyTimeoutMs);

      const endTap = (code) => {
        if (this.ended) return;
        this.ended = true;
        this.exited = code;
        if (!settled) {
          settle(reject, tapError(helperError?.code || "failed", helperError?.message || `Audio helper exited (${code})`));
        }
        this.emit("exit", code);
      };

      const handleLine = (line) => {
        const text = line.trim();
        if (!text) return;
        let msg;
        try {
          msg = JSON.parse(text);
        } catch {
          return;
        }
        if (msg && msg.ready === true && !ready) {
          const sampleRate = Number(msg.sampleRate);
          if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
            helperError = { code: "failed", message: "The audio helper reported an invalid sample rate" };
            settle(reject, tapError("failed", helperError.message));
            this.stop();
            return;
          }
          ready = true;
          settle(resolve, { sampleRate });
        } else if (msg && typeof msg.error === "string") {
          const code = ["not-found", "permission", "failed"].includes(msg.error) ? msg.error : "failed";
          helperError = { code, message: msg.message || msg.error };
          if (ready) {
            // Started after ready, then died: the tap is over.
            if (!this.ended) {
              this.ended = true;
              this.emit("exit", 2);
            }
          } else {
            settle(reject, tapError(code, helperError.message));
            this.stop();
          }
        }
      };

      child.stderr.on("data", (chunk) => {
        stderrBuf += chunk.toString("utf8");
        let idx;
        while ((idx = stderrBuf.indexOf("\n")) >= 0) {
          const line = stderrBuf.slice(0, idx);
          stderrBuf = stderrBuf.slice(idx + 1);
          handleLine(line);
        }
      });

      child.stdout.on("data", (chunk) => {
        if (this.ended) return;
        const buf = pcmRemainder.length ? Buffer.concat([pcmRemainder, chunk]) : chunk;
        const usable = buf.length - (buf.length % 4);
        pcmRemainder = Buffer.from(buf.subarray(usable));
        if (!usable) return;
        const copy = new Uint8Array(usable);
        copy.set(buf.subarray(0, usable));
        this.emit("data", new Float32Array(copy.buffer));
      });

      child.on("error", (err) => {
        helperError = helperError || { code: "failed", message: err.message };
        endTap(null);
      });
      child.on("close", (code) => {
        if (stderrBuf) {
          const rest = stderrBuf;
          stderrBuf = "";
          handleLine(rest);
        }
        endTap(code);
      });
    });
  }

  stop() {
    const child = this.child;
    if (!child || child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
    return new Promise((resolve) => {
      let killTimer = null;
      const done = () => {
        clearTimeout(killTimer);
        resolve();
      };
      child.once("close", done);
      child.once("error", done);
      try {
        child.stdin.end();
      } catch {}
      try {
        child.kill("SIGTERM");
      } catch {}
      killTimer = setTimeout(() => {
        try {
          child.kill("SIGKILL");
        } catch {}
      }, this.killAfterMs);
    });
  }
}

// Keeps one tap alive for a call: notices silence or exit, retries, and throttles notifications.
// A start only counts once PCM arrives after ready (within firstDataMs), since a helper can say
// ready and then deliver nothing.
class CallAudioSupervisor extends EventEmitter {
  constructor({
    name,
    binaryPath,
    readyTimeoutMs,
    createTap = () => new CallAudioTap({ binaryPath, readyTimeoutMs }),
    firstDataMs = 1500,
    retryMs = 3000,
    silenceMs = 3000,
    notifyEveryMs = 60000,
    now = Date.now,
    setTimer = setTimeout,
    clearTimer = clearTimeout,
  }) {
    super();
    Object.assign(this, { name, createTap, firstDataMs, retryMs, silenceMs, notifyEveryMs, now, setTimer, clearTimer });
    this.tap = null;
    this.stopped = false;
    this.lastData = 0;
    this.lastNotify = null;
    this.lostEmitted = false;
    this.watchdog = null;
    this.retryTimer = null;
    this.pendingFinish = null;
  }

  async start() {
    const tap = this.createTap();
    let started;
    try {
      started = await this.launch(tap);
    } catch (err) {
      Promise.resolve(tap.stop()).catch(() => {});
      throw err;
    }
    if (this.stopped) {
      Promise.resolve(tap.stop()).catch(() => {});
      return started.format;
    }
    this.attach(tap, started.first);
    return started.format;
  }

  // Starts the tap and waits for its first PCM chunk after ready -> { format, first }.
  // Rejects if the start fails, the helper exits, or no PCM arrives within firstDataMs.
  launch(tap) {
    return new Promise((resolve, reject) => {
      let format = null;
      let first = null;
      let timer = null;
      let done = false;
      const finish = (err) => {
        if (done) return;
        done = true;
        this.clearTimer(timer);
        if (this.pendingFinish === finish) this.pendingFinish = null;
        tap.removeListener("data", onData);
        tap.removeListener("exit", onExit);
        if (err) reject(err);
        else resolve({ format, first });
      };
      const onData = (samples) => {
        if (first) return;
        first = samples;
        if (format) finish();
      };
      // Before ready the start's own rejection carries the helper's error code.
      const onExit = () => {
        if (format) finish(tapError("failed", "The audio helper exited before sending audio"));
      };
      this.pendingFinish = finish;
      tap.on("data", onData);
      tap.on("exit", onExit);
      let starting;
      try {
        starting = Promise.resolve(tap.start(this.name));
      } catch (err) {
        starting = Promise.reject(err);
      }
      starting.then((started) => {
        format = started;
        if (this.stopped || first) return finish();
        timer = this.setTimer(() => finish(tapError("failed", `No audio arrived from ${this.name}`)), this.firstDataMs);
      }, finish);
    });
  }

  attach(tap, first) {
    this.tap = tap;
    this.lastData = this.now();
    tap.on("data", (samples) => {
      if (this.tap !== tap) return;
      this.lastData = this.now();
      this.emit("data", samples);
    });
    tap.on("exit", () => {
      if (this.tap === tap) this.drop();
    });
    this.armWatchdog(tap, this.silenceMs);
    if (first) this.emit("data", first);
  }

  armWatchdog(tap, delay) {
    this.clearTimer(this.watchdog);
    this.watchdog = this.setTimer(() => {
      if (this.stopped || this.tap !== tap) return;
      const quiet = this.now() - this.lastData;
      if (quiet >= this.silenceMs) this.drop();
      else this.armWatchdog(tap, this.silenceMs - quiet);
    }, delay);
  }

  // Throttling applies to "lost" only; a suppressed "lost" suppresses its paired "back".
  notifyLost() {
    if (this.lostEmitted) return;
    const t = this.now();
    if (this.lastNotify !== null && t - this.lastNotify < this.notifyEveryMs) return;
    this.lastNotify = t;
    this.lostEmitted = true;
    this.emit("lost");
  }

  notifyBack() {
    if (!this.lostEmitted) return;
    this.lostEmitted = false;
    this.emit("back");
  }

  drop() {
    if (this.stopped || !this.tap) return;
    const old = this.tap;
    this.tap = null;
    this.clearTimer(this.watchdog);
    old.removeAllListeners("data");
    Promise.resolve(old.stop()).catch(() => {});
    this.notifyLost();
    this.scheduleRetry();
  }

  scheduleRetry() {
    this.clearTimer(this.retryTimer);
    this.retryTimer = this.setTimer(() => this.retry(), this.retryMs);
  }

  async retry() {
    if (this.stopped) return;
    const tap = this.createTap();
    try {
      const { format, first } = await this.launch(tap);
      if (this.stopped) {
        tap.stop();
        return;
      }
      this.emit("format", format); // before the first chunk, so the resampler follows it
      this.attach(tap, first);
      this.notifyBack();
    } catch {
      Promise.resolve(tap.stop()).catch(() => {});
      if (!this.stopped) this.scheduleRetry();
    }
  }

  stop() {
    this.stopped = true;
    if (this.pendingFinish) this.pendingFinish();
    this.clearTimer(this.watchdog);
    this.clearTimer(this.retryTimer);
    const tap = this.tap;
    this.tap = null;
    if (tap) Promise.resolve(tap.stop()).catch(() => {});
  }
}

module.exports = { audiotapPath, listOutputDevices, CallAudioTap, CallAudioSupervisor };
