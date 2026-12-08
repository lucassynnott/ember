"""Ember's Cohere Transcribe 2 server.

Loads a local MLX checkpoint with mlx-audio and transcribes 16 kHz mono float32 PCM posted to a
Unix socket. Ember starts one per model and talks to it from cohere-transcription.js:

  GET  /health          -> {"status": "ok"} once the model is loaded
  POST /transcribe      -> {"text": "..."}; body is raw little-endian float32 samples

``--probe`` serves without a model (it echoes the sample count) so the plumbing can be tested on
any machine.
"""

import argparse
import json
import os
import signal
import socket
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

SAMPLE_RATE = 16000


def parse_args(argv):
    parser = argparse.ArgumentParser(description="Serve a Cohere Transcribe 2 checkpoint over a Unix socket.")
    parser.add_argument("--model", required=True, help="Directory holding the MLX checkpoint")
    parser.add_argument("--unix-socket", required=True, help="Path of the Unix socket to listen on")
    parser.add_argument("--language", default="auto", help="Language code, or auto to let the model pick")
    parser.add_argument("--transcript-mode", default="verbatim", choices=["verbatim", "clean"])
    parser.add_argument("--probe", action="store_true", help="Serve without a model, echoing the sample count")
    return parser.parse_args(argv)


class ProbeModel:
    def transcribe(self, samples):
        return f"probe heard {len(samples)} samples" if len(samples) else ""


class CohereModel:
    def __init__(self, model_dir, language, transcript_mode):
        from pathlib import Path

        import numpy as np
        from mlx_audio.stt import load

        self.np = np
        self.language = None if language in ("", "auto") else language
        self.transcript_mode = transcript_mode
        self.model = load(Path(model_dir))

    def transcribe(self, samples):
        if not len(samples):
            return ""
        waveform = self.np.frombuffer(samples, dtype="<f4")
        result = self.model.generate(
            waveform,
            language=self.language,
            transcript_mode=self.transcript_mode,
            sample_rate=SAMPLE_RATE,
        )
        return (result.text or "").strip()


def pcm_from(body):
    # A float32 view over the request body; drop a trailing partial sample rather than fail.
    usable = len(body) - (len(body) % 4)
    return memoryview(body)[:usable].cast("f")


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    model = None

    def log_message(self, *_args):
        pass

    def _send(self, status, payload):
        data = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/health":
            self._send(200, {"status": "ok"})
        else:
            self._send(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/transcribe":
            self._send(404, {"error": "not found"})
            return
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else b""
        try:
            text = self.model.transcribe(pcm_from(body))
        except Exception as error:  # noqa: BLE001 - reported to the client, which decides what to do
            self._send(500, {"error": f"{type(error).__name__}: {error}"})
            return
        self._send(200, {"text": text})


class UnixHTTPServer(HTTPServer):
    address_family = socket.AF_UNIX

    def server_bind(self):
        try:
            os.unlink(self.server_address)
        except FileNotFoundError:
            pass
        self.socket.bind(self.server_address)
        os.chmod(self.server_address, 0o600)
        self.server_name = "ember"
        self.server_port = 0


def main(argv=None):
    args = parse_args(sys.argv[1:] if argv is None else argv)
    Handler.model = ProbeModel() if args.probe else CohereModel(args.model, args.language, args.transcript_mode)
    server = UnixHTTPServer(args.unix_socket, Handler)

    def shut_down(*_signal):
        raise SystemExit(0)

    signal.signal(signal.SIGTERM, shut_down)
    signal.signal(signal.SIGINT, shut_down)
    print(f"[ember] serving on {args.unix_socket}", file=sys.stderr, flush=True)
    try:
        server.serve_forever()
    finally:
        server.server_close()
        try:
            os.unlink(args.unix_socket)
        except FileNotFoundError:
            pass


if __name__ == "__main__":
    main()
