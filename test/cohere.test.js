const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { CATALOG, ModelManager, catalogTargetPath } = require("../src/model-manager");
const { detectTranscriptionModels } = require("../src/transcription-models");
const { LiveCohereTranscriber, SERVER_SCRIPT } = require("../src/cohere-transcription");

const sha256 = (buffer) => crypto.createHash("sha256").update(buffer).digest("hex");

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "cohere-test-"));
}

function fakeHub(files) {
  const requests = [];
  const fetchImpl = async (url, { headers = {} } = {}) => {
    requests.push(url);
    const name = url.replace(/^.*\/resolve\/[^/]+\//, "");
    const body = files[name];
    if (!body) return new Response("missing", { status: 404 });
    const start = headers.Range ? Number(headers.Range.match(/bytes=(\d+)-/)[1]) : 0;
    return new Response(body.subarray(start), { status: start ? 206 : 200 });
  };
  return { fetchImpl, requests };
}

// A stand-in for uv: makes the venv and the mlx-audio package marker the real one would.
function fakeUv(supportDir, log) {
  const bin = path.join(supportDir, "bin");
  fs.mkdirSync(bin, { recursive: true });
  const uv = path.join(bin, "uv");
  fs.writeFileSync(
    uv,
    `#!/bin/bash
echo "$@" >> "${log}"
if [ "$1" = "venv" ]; then
  venv="\${@: -1}"
  mkdir -p "$venv/bin" && printf '#!/bin/sh\\n' > "$venv/bin/python" && chmod +x "$venv/bin/python"
elif [ "$1" = "pip" ]; then
  venv=$(dirname "$(dirname "$4")")
  mkdir -p "$venv/lib/python3.13/site-packages/mlx_audio/stt/models/cohere_asr_v2"
fi
`,
    { mode: 0o755 },
  );
  return uv;
}

function cohereEntry(id, files, target) {
  return {
    id,
    type: "cohere",
    label: id,
    realtime: true,
    install: {
      kind: "huggingface",
      runtime: "mlx-audio",
      repo: "example/cohere",
      revision: "0".repeat(40),
      target,
      files: Object.entries(files).map(([name, body]) => ({ name, size: body.length, sha256: sha256(body) })),
    },
  };
}

const COHERE_FILES = {
  "config.json": Buffer.from('{"model_type":"cohere_asr_v2"}'),
  "model.safetensors": crypto.randomBytes(20_000),
  "tokenizer.json": Buffer.from("{}"),
  "alignment_tokenizer/tokenizer.json": Buffer.from("{}"),
};

test("the catalog offers Cohere Transcribe 2 and Nano as pinned 8-bit MLX downloads", () => {
  const cohere = CATALOG.filter((entry) => entry.type === "cohere");
  assert.deepEqual(
    cohere.map((entry) => entry.install.repo),
    ["mlx-community/cohere-transcribe-2.0-8bit", "mlx-community/cohere-transcribe-2.0-nano-8bit"],
  );
  for (const entry of cohere) {
    assert.equal(entry.realtime, true);
    assert.equal(entry.install.kind, "huggingface");
    assert.equal(entry.install.runtime, "mlx-audio");
    assert.match(entry.install.revision, /^[0-9a-f]{40}$/);
    const weights = entry.install.files.find((file) => file.name === "model.safetensors");
    assert.match(weights.sha256, /^[0-9a-f]{64}$/);
    assert.ok(entry.install.files.some((file) => file.name === "alignment_tokenizer/tokenizer.json"));
    assert.ok(entry.install.files.some((file) => file.name === "config.json"));
  }
});

test("downloads a model whose files live in subdirectories", async () => {
  const root = tempDir();
  const hub = fakeHub(COHERE_FILES);
  fakeUv(root, path.join(root, "uv.log"));
  const manager = new ModelManager({
    catalog: [cohereEntry("c", COHERE_FILES, "c-8bit")],
    modelsDir: path.join(root, "models"),
    supportDir: root,
    sttVenv: path.join(root, "stt-venv"),
    fetchImpl: hub.fetchImpl,
  });
  await manager.install("c");
  const target = path.join(root, "models", "c-8bit");
  assert.deepEqual(fs.readFileSync(path.join(target, "alignment_tokenizer", "tokenizer.json")), COHERE_FILES["alignment_tokenizer/tokenizer.json"]);
  assert.deepEqual(fs.readFileSync(path.join(target, "model.safetensors")), COHERE_FILES["model.safetensors"]);
  assert.equal(fs.existsSync(`${target}.partial`), false);
});

test("installs the MLX speech runtime once for all Cohere models and removes it with the last one", async () => {
  const root = tempDir();
  const log = path.join(root, "uv.log");
  fakeUv(root, log);
  const sttVenv = path.join(root, "stt-venv");
  const manager = new ModelManager({
    catalog: [cohereEntry("big", COHERE_FILES, "big-8bit"), cohereEntry("nano", COHERE_FILES, "nano-8bit")],
    modelsDir: path.join(root, "models"),
    supportDir: root,
    sttVenv,
    fetchImpl: fakeHub(COHERE_FILES).fetchImpl,
  });
  const states = [];
  manager.on("progress", (progress) => states.push(progress));

  assert.equal(await manager.sttPython(), null);
  await manager.install("big");
  assert.equal(await manager.sttPython(), path.join(sttVenv, "bin", "python"));
  assert.ok(states.some((state) => state.state === "installing" && /runtime/i.test(state.message)));
  assert.equal(states.at(-1).state, "installed");
  const runs = fs.readFileSync(log, "utf8").trim().split("\n");
  assert.equal(runs.length, 2, "uv venv then uv pip install");
  assert.match(runs[1], /mlx-audio\[stt\]==0\.6\.10/);

  await manager.install("nano");
  assert.equal(fs.readFileSync(log, "utf8").trim().split("\n").length, 2, "the runtime is not installed twice");

  await manager.remove("big");
  assert.ok(fs.existsSync(sttVenv), "the runtime stays while Nano is installed");
  await manager.remove("nano");
  assert.equal(fs.existsSync(sttVenv), false);
});

test("re-installing an already downloaded model only repairs the runtime", async () => {
  const root = tempDir();
  fakeUv(root, path.join(root, "uv.log"));
  const entry = cohereEntry("big", COHERE_FILES, "big-8bit");
  const target = catalogTargetPath(entry, path.join(root, "models"));
  for (const [name, body] of Object.entries(COHERE_FILES)) {
    fs.mkdirSync(path.dirname(path.join(target, name)), { recursive: true });
    fs.writeFileSync(path.join(target, name), body);
  }
  const hub = fakeHub(COHERE_FILES);
  const manager = new ModelManager({
    catalog: [entry],
    modelsDir: path.join(root, "models"),
    supportDir: root,
    sttVenv: path.join(root, "stt-venv"),
    fetchImpl: hub.fetchImpl,
  });
  await manager.install("big");
  assert.deepEqual(hub.requests, []);
  assert.ok(await manager.sttPython());
});

test("detects an installed Cohere model only when its runtime is ready", async () => {
  // Only Cohere models: Phonon and Parakeet installs on the Mac running the tests show up too.
  const cohereModels = async (options) =>
    (await detectTranscriptionModels([], options)).filter((model) => model.type === "cohere");
  const root = tempDir();
  const modelsDir = path.join(root, "models");
  const entry = CATALOG.find((candidate) => candidate.id === "cohere-transcribe-2.0-nano");
  const target = catalogTargetPath(entry, modelsDir);
  fs.mkdirSync(target, { recursive: true });
  for (const name of ["config.json", "model.safetensors", "tokenizer.json"]) fs.writeFileSync(path.join(target, name), "x");

  assert.deepEqual(await cohereModels({ modelsDir, sttPython: null }), []);

  const python = path.join(root, "stt-venv", "bin", "python");
  const [model] = await cohereModels({ modelsDir, sttPython: python });
  assert.equal(model.type, "cohere");
  assert.equal(model.catalogId, "cohere-transcribe-2.0-nano");
  assert.equal(model.label, "Cohere Transcribe 2 Nano");
  assert.equal(model.path, target);
  assert.equal(model.runtime, python);
  assert.equal(model.realtime, true);
  assert.match(model.detail, /14 languages/);

  assert.deepEqual(await cohereModels({ modelsDir, sttPython: python, isInstalling: () => true }), []);
});

test("transcribes live segments through the Cohere server over a Unix socket", async (t) => {
  const python = spawnSync("python3", ["--version"]).status === 0 ? "python3" : null;
  if (!python) {
    t.skip("python3 is not installed");
    return;
  }
  const transcriber = new LiveCohereTranscriber({ pythonPath: python, modelPath: tempDir(), probe: true });
  try {
    await transcriber.start();
    const text = await transcriber.transcribe(new Float32Array(1600));
    assert.equal(text, "probe heard 1600 samples");
    assert.equal(await transcriber.transcribe(new Float32Array(0)), "");
  } finally {
    await transcriber.stop();
  }
  assert.equal(fs.existsSync(transcriber.socketPath), false);
});

test("starts for the full Transcribe 2 model despite macOS's 104-byte socket path limit", async (t) => {
  if (spawnSync("python3", ["--version"]).status !== 0) {
    t.skip("python3 is not installed");
    return;
  }
  const modelPath = path.join(tempDir(), "cohere-transcribe-2.0-8bit");
  fs.mkdirSync(modelPath);
  const transcriber = new LiveCohereTranscriber({ pythonPath: "python3", modelPath, probe: true });
  assert.ok(Buffer.byteLength(transcriber.socketPath) < 104, transcriber.socketPath);
  try {
    await transcriber.start();
    assert.equal(await transcriber.transcribe(new Float32Array(160)), "probe heard 160 samples");
  } finally {
    await transcriber.stop();
  }
});

test("the server script compiles", (t) => {
  if (spawnSync("python3", ["--version"]).status !== 0) {
    t.skip("python3 is not installed");
    return;
  }
  const result = spawnSync("python3", ["-I", "-c", "import ast, sys; ast.parse(open(sys.argv[1]).read(), sys.argv[1])", SERVER_SCRIPT], {
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
});
