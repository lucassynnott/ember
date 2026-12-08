const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { socketRequest } = require("./phonon-transcription");

// The server is read through Electron's asar hook and written out, since Python can't open an asar.
const SERVER_SCRIPT = path.join(__dirname, "cohere-stt-server.py");

/**
 * Cohere Transcribe 2 through mlx-audio: one Python server per model on a private Unix socket,
 * fed 16 kHz float32 segments. The same shape as LivePhononTranscriber, so recording and dictation
 * share it through TranscriberService.
 */
class LiveCohereTranscriber {
  constructor({ pythonPath, modelPath, language = process.env.EMBER_TRANSCRIBE_LANGUAGE || "auto", probe = false }) {
    this.pythonPath = pythonPath;
    this.modelPath = modelPath;
    this.language = language;
    this.probe = probe;
    // macOS caps a Unix socket path at 104 bytes and its temp folder already takes ~50, so the
    // name carries a short hash of the model path rather than the model's folder name.
    const modelHash = crypto.createHash("sha1").update(modelPath).digest("hex").slice(0, 8);
    const stamp = `${process.pid}-${modelHash}`;
    this.socketPath = path.join(os.tmpdir(), `meeting-notes-cohere-${stamp}.sock`);
    this.scriptPath = path.join(os.tmpdir(), `meeting-notes-cohere-${stamp}.py`);
    this.child = null;
    this.stderr = "";
    this.exitError = null;
  }

  async start() {
    if (this.child) return;
    await fs.rm(this.socketPath, { force: true });
    await fs.writeFile(this.scriptPath, await fs.readFile(SERVER_SCRIPT), { mode: 0o600 });
    const args = [
      this.scriptPath,
      "--model",
      this.modelPath,
      "--unix-socket",
      this.socketPath,
      "--language",
      this.language,
      ...(this.probe ? ["--probe"] : []),
    ];
    const child = spawn(this.pythonPath, args, {
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1", PYTHONUNBUFFERED: "1" },
    });
    this.child = child;
    this.exitError = null;
    const capture = (chunk) => {
      this.stderr = (this.stderr + chunk).slice(-12000);
    };
    child.stdout.on("data", capture);
    child.stderr.on("data", capture);
    child.once("error", (error) => {
      this.exitError = error;
    });
    child.once("close", (code) => {
      if (code) this.exitError = new Error(`Cohere server exited with code ${code}: ${this.stderr || "no details"}`);
      this.child = null;
    });

    // Loading 2.6 GB of weights and compiling the Metal kernels takes a while the first time.
    const deadline = Date.now() + 180000;
    while (Date.now() < deadline) {
      if (this.exitError) throw this.exitError;
      try {
        const health = JSON.parse(await socketRequest(this.socketPath, { pathname: "/health" }));
        if (health.status === "ok") return;
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    await this.stop();
    throw new Error("Cohere Transcribe 2 model loading timed out.");
  }

  async transcribe(samples) {
    if (!this.child) throw this.exitError || new Error("Cohere server is not running.");
    const pcm = samples instanceof Float32Array ? samples : new Float32Array(samples);
    const body = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength);
    const text = await socketRequest(this.socketPath, {
      method: "POST",
      pathname: "/transcribe",
      headers: { "Content-Type": "application/octet-stream", "Content-Length": body.length },
      body,
    });
    return JSON.parse(text).text || "";
  }

  async stop() {
    const child = this.child;
    if (child) {
      child.kill("SIGTERM");
      await new Promise((resolve) => {
        const timeout = setTimeout(() => {
          child.kill("SIGKILL");
          resolve();
        }, 3000);
        child.once("close", () => {
          clearTimeout(timeout);
          resolve();
        });
      });
    }
    this.child = null;
    await fs.rm(this.socketPath, { force: true });
    await fs.rm(this.scriptPath, { force: true });
  }
}

module.exports = { LiveCohereTranscriber, SERVER_SCRIPT };
