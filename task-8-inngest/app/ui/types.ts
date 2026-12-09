export type Step = { name: string; status: string; attempts: number; op: string | null };

export type Run = {
  id: string;
  function: string;
  status: string;
  eventId: string | null;
  eventName: string | null;
  cron: string | null;
  queuedAt: string;
  startedAt: string | null;
  endedAt: string | null;
  steps: Step[];
  waiting: boolean;
  requestId: string | null;
};

export type RunDetail = Run & { input: unknown; output: unknown };

export type SentEvent = {
  name: string;
  data: unknown;
  ids: string[];
  at: string;
};

export type Report = {
  date: string;
  metrics: { users: number; revenue: number };
  generatedAt: string;
};

export async function postJson(url: string, body?: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json;
}

export function timeAgo(iso: string | null) {
  if (!iso) return "";
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}

export function duration(start: string | null, end: string | null) {
  if (!start) return "";
  const ms = (end ? new Date(end).getTime() : Date.now()) - new Date(start).getTime();
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
}
