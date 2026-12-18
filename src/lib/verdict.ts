// delcc-app/src/lib/verdict.ts
// Verdict watcher: stream-first, poll-fallback. The SSE payload shape is not in the contract
// ("OK"), so a stream event is only a WAKE-UP — every state still comes from the REST detail GET.
// That keeps the SubmissionDetail shape identical on both paths.
import { api, type SubmissionDetail } from "./api";
import { openSubmissionStream, type SubStreamHandle } from "./substream";

export interface WatchOpts {
  id: number;
  contestKey?: string | null;
  participationId?: number | null;   // stream only exists for contest participations
  token: () => string | null;
  onState: (s: SubmissionDetail, via: "stream" | "poll", terminal: boolean) => void;
  onTimeout: (last: SubmissionDetail | null) => void;
  onError: (e: unknown) => void;
  maxMs?: number;
}

const PENDING = ["QU", "W", "P", "G", "J", "judging", "waiting", "pending", "queued", ""];
const heuristicDone = (s: any) => {
  const st = String(s.status || ""), disp = String(s.status_display || s.result || "").toLowerCase();
  return !PENDING.includes(st) && !PENDING.includes(disp);
};

export function watchVerdict(o: WatchOpts): () => void {
  let stopped = false, streamLive = false, last: SubmissionDetail | null = null;
  let wake: (() => void) | null = null, updatePending = false;
  let stream: SubStreamHandle | null = null;
  const stop = () => {
    stopped = true;
    clearTimeout(deadline);
    stream?.close(); stream = null;
    wake?.();
  };
  // Enforce the deadline even while a detail request or stream open is pending.
  const deadline = window.setTimeout(() => {
    if (stopped) return;
    stop();
    o.onTimeout(last);
  }, o.maxMs ?? 120_000);

  async function streamLoop(pid: number) {
    const token = o.token();
    if (!token || stopped) return;
    try {
      const handle = await openSubmissionStream({ type: "participation", id: pid }, token, {
        onReady: () => { if (!stopped) { streamLive = true; wake?.(); } },
        onUpdate: () => {
          // Coalesce events during a REST read into one immediate follow-up.
          if (!stopped) { updatePending = true; wake?.(); }
        },
        onDown: () => { if (!stopped) { streamLive = false; wake?.(); } },
      });
      if (stopped) handle.close(); else stream = handle;
    } catch { if (!stopped) { streamLive = false; wake?.(); } }
  }

  const nap = (ms: number) => new Promise<void>((res) => {
    const finish = () => { clearTimeout(t); wake = null; res(); };
    const t = window.setTimeout(finish, ms);
    wake = finish;
  });

  void (async () => {
    if (o.participationId != null) void streamLoop(o.participationId);
    for (;;) {
      if (stopped) return;
      try {
        const token = o.token();
        if (!token) { stop(); return; }
        updatePending = false;
        const s = await (o.contestKey ? api.submissionContest(token, o.contestKey, o.id) : api.submission(token, o.id));
        if (stopped) return;
        last = s;
        const term = typeof s.is_terminal === "boolean" ? s.is_terminal : heuristicDone(s);
        o.onState(s, streamLive ? "stream" : "poll", term);
        if (term) { stop(); return; }
      } catch (e) { if (!stopped) { stop(); o.onError(e); } return; }
      if (stopped) return;
      if (!updatePending) await nap(streamLive ? 10_000 : 2_000);  // stream live: slow safety poll
    }
  })();

  return stop;
}
