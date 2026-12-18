// delcc-app/src/lib/substream.ts
// pass #164 (He's queued lane): the submission SSE streams — the client side.
//
// Wire format (live probe 2026-11-12, dev account, /submissions/stream):
//   event: ready
//   data: {"schema_version":1,"scope":"public_practice","replay_supported":false}
//   : heartbeat
// Any other named event carries an update signal; the view refreshes through the
// DOCUMENTED REST call (the stream is the bell, the GET is the data — no invented
// payload semantics, exactly the honest-client line).
//
// Two transports, one interface: the Tauri shell opens the stream (EventSource
// cannot carry an Authorization header and api_fetch buffers whole bodies), the
// browser-dev fallback reads the same wire via fetch + ReadableStream. The caller
// owns reconnection and liveness; this module owns ONE connection.
export type StreamKind = { type: "public" } | { type: "participation"; id: number };

export interface SubStreamHandlers {
  onReady(info: unknown): void;
  onUpdate(): void;
  onDown(reason: string): void;
}

export interface SubStreamHandle {
  close(): void;
}

const API_BASE = "https://oj.tmathcoding.vn/api/v3";

export function streamPath(kind: StreamKind): string {
  return kind.type === "public"
    ? "/submissions/stream"
    : `/participations/${kind.id}/submissions/stream`;
}

interface Frame { event: string; data: string }

// A terminal reason belongs to the transport. It must stop the reader or
// native pump before notifying the consumer and never dispatch another frame.
function dispatchFrame(raw: string, h: SubStreamHandlers): string | undefined {
  let f: Frame;
  try {
    const parsed = JSON.parse(raw) as { event?: unknown; data?: unknown };
    if (typeof parsed.event !== "string" || typeof parsed.data !== "string") return;
    f = { event: parsed.event, data: parsed.data };
  } catch { return; }
  switch (f.event) {
    case "ready": {
      let info: unknown = f.data;
      try { info = JSON.parse(f.data); } catch { /* keep the raw string */ }
      h.onReady(info);
      return;
    }
    case "down": return f.data;
    case "closed": return f.data || "stream closed";
    default:
      h.onUpdate();
      return;
  }
}

async function tauriStream(kind: StreamKind, token: string, h: SubStreamHandlers): Promise<SubStreamHandle | null> {
  // dynamic import — plain-browser dev has no bridge
  const m = await import("@tauri-apps/api/core");
  // F7 (the Gemini audit): the not-in-Tauri case is the ONLY fallback path. A real
  // rejection from the shell (MAX_STREAMS, the malformed path, the timeout) used to
  // fall through to the UNBOUNDED browser stream — bypassing the shell's 4-slot
  // bound entirely. The re-throw surfaces the shell's own error to the caller.
  if (!(typeof m.invoke === "function" && (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__)) return null;
  let closed = false;
  let id: number | null = null;
  const close = () => {
    closed = true;
    if (id == null) return;
    void m.invoke("submission_stream_stop", { id }).catch(() => { /* already gone */ });
    id = null;
  };
  const chan = new m.Channel<string>();
  chan.onmessage = (msg: string) => {
    if (closed) return;
    const reason = dispatchFrame(msg, h);
    if (reason != null) { close(); h.onDown(reason); }
  };
  try {
    id = await m.invoke<number>("submission_stream_start", { path: streamPath(kind), token, onEvent: chan });
  } catch (e) {
    throw e instanceof Error ? e : new Error(String(e));
  }
  // The shell can report an HTTP refusal on the channel before returning its id.
  if (closed) close();
  return { close };
}

// Bounds count wire bytes, before decoding or dispatch, including complete frames.
const BROWSER_LINE_CAP = 64 * 1024;
const BROWSER_FRAME_CAP = 256 * 1024;
const BROWSER_DATA_LINES = 64;
function browserStream(kind: StreamKind, token: string, h: SubStreamHandlers): SubStreamHandle {
  const ctrl = new AbortController();
  let stopped = false, reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  const close = () => {
    stopped = true;
    ctrl.abort();
    if (reader) void reader.cancel().catch(() => {});
  };
  void (async () => {
    let reason = "stream ended";
    try {
      const r = await fetch(API_BASE + streamPath(kind), {
        headers: { Authorization: `Bearer ${token}`, Accept: "text/event-stream" }, signal: ctrl.signal,
      });
      if (r.body) reader = r.body.getReader();
      if (stopped) return; // late response after close: cancel it in finally before reading
      if (!r.ok || !reader) throw new Error(`HTTP ${r.status}`);
      const dec = new TextDecoder();
      let line: number[] = [], frameBytes = 0, event = "", data: string[] = [];
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done || stopped) break;
        for (const byte of chunk.value) {
          if (stopped) break;
          if (++frameBytes > BROWSER_FRAME_CAP) throw new Error("stream frame exceeds 256 KiB");
          if (byte !== 10) {
            if (line.length >= BROWSER_LINE_CAP) throw new Error("stream line exceeds 64 KiB");
            line.push(byte);
            continue;
          }
          const text = dec.decode(new Uint8Array(line)).replace(/\r$/, "");
          line = [];
          if (!text) {
            if (event || data.length) {
              const terminal = dispatchFrame(JSON.stringify({ event: event || "message", data: data.join("\n") }), h);
              if (terminal != null) { reason = terminal; return; }
            }
            frameBytes = 0; event = ""; data = [];
          } else if (text.startsWith("event:")) event = text.slice(6).trim();
          else if (text.startsWith("data:")) {
            if (data.length >= BROWSER_DATA_LINES) throw new Error("stream frame exceeds 64 data lines");
            data.push(text.slice(5).replace(/^ /, ""));
          }
        }
      }
    } catch (e) { reason = e instanceof Error ? e.message : String(e); }
    finally {
      // Refusal/EOF/error owns the same cleanup as explicit caller cancellation.
      ctrl.abort();
      // An uncooperative underlying cancel promise must not delay fallback polling.
      try { if (reader) void reader.cancel().catch(() => {}); } catch { /* already closed */ }
      try { reader?.releaseLock(); } catch { /* reader is already released */ }
      reader = null;
      if (!stopped) { stopped = true; h.onDown(reason); }
    }
  })();
  return { close };
}

export async function openSubmissionStream(kind: StreamKind, token: string, h: SubStreamHandlers): Promise<SubStreamHandle> {
  const viaShell = await tauriStream(kind, token, h);
  return viaShell ?? browserStream(kind, token, h);
}
