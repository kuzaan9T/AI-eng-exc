"use client";

import { useState } from "react";
import type { CatalogItem } from "@/lib/catalog";
import { postJson, timeAgo, type Report, type SentEvent } from "./types";
import styles from "./dashboard.module.css";

type Props = {
  item: CatalogItem;
  runCount: number;
  waitingCount: number;
  reports: Report[];
  onSent: (sent: SentEvent) => void;
  onShowRuns: () => void;
};

export default function FunctionCard({ item, runCount, waitingCount, reports, onSent, onShowRuns }: Props) {
  const [payload, setPayload] = useState(JSON.stringify(item.payload, null, 2));
  const [count, setCount] = useState(1);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const isCron = item.event === null;
  const isRegister = item.event === "user/registered";

  async function send() {
    setError("");
    setNote("");

    let data: unknown;
    try {
      data = JSON.parse(payload || "{}");
    } catch {
      setError("That's not valid JSON");
      return;
    }

    setSending(true);
    try {
      let ids: string[];
      if (isRegister) {
        // goes through the normal register route like a real signup would
        const res = await postJson("/api/users/register", data);
        ids = res.ids;
        setNote(`Created ${res.user.id}, event sent`);
      } else {
        const res = await postJson("/api/send", { name: item.event, data, count });
        ids = res.ids;
        setNote(ids.length > 1 ? `Sent ${ids.length} events` : "Event sent");
      }
      onSent({ name: item.event!, data, ids, at: new Date().toISOString() });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className={styles.card}>
      <div className={styles.cardHead}>
        <div>
          <span className={styles.section}>{item.section}</span>
          <h3>{item.title}</h3>
        </div>
        <span className={styles.concept}>{item.concept}</span>
      </div>

      <p className={styles.desc}>{item.description}</p>
      {item.tryThis && <p className={styles.tip}>Try: {item.tryThis}</p>}

      {isCron ? (
        <div className={styles.reports}>
          <div className={styles.label}>Latest reports</div>
          {reports.length === 0 && <p className={styles.muted}>Nothing yet, first one comes at the next full minute.</p>}
          {reports.slice(0, 4).map((r) => (
            <div key={r.generatedAt} className={styles.report}>
              <span>{new Date(r.generatedAt).toLocaleTimeString()}</span>
              <span>{r.metrics.users} users</span>
              <span>${r.metrics.revenue.toLocaleString()}</span>
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className={styles.label}>
            {isRegister ? "POST /api/users/register" : <>event: <code>{item.event}</code></>}
          </div>
          <textarea
            className={styles.payload}
            value={payload}
            onChange={(e) => setPayload(e.target.value)}
            rows={Math.min(8, payload.split("\n").length + 1)}
            spellCheck={false}
          />
          <div className={styles.sendRow}>
            {!isRegister && (
              <label className={styles.count}>
                ×
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={count}
                  onChange={(e) => setCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                />
              </label>
            )}
            <button className={styles.primary} onClick={send} disabled={sending}>
              {sending ? "Sending..." : isRegister ? "Register user" : "Send event"}
            </button>
            <button className={styles.ghost} onClick={() => setPayload(JSON.stringify(item.payload, null, 2))}>
              Reset
            </button>
          </div>
          {error && <p className={styles.error}>{error}</p>}
          {note && <p className={styles.ok}>{note}</p>}
        </>
      )}

      <button className={styles.runsLink} onClick={onShowRuns}>
        {runCount} recent run{runCount === 1 ? "" : "s"}
        {waitingCount > 0 && <span className={styles.waitingBadge}>{waitingCount} waiting</span>}
        <span>→</span>
      </button>
    </div>
  );
}

export function SentHistory({ history, onClear }: { history: SentEvent[]; onClear: () => void }) {
  if (history.length === 0) return <p className={styles.muted}>Nothing sent yet.</p>;
  return (
    <>
      <ul className={styles.history}>
        {history.map((h, i) => (
          <li key={i}>
            <code>{h.name}</code>
            {h.ids.length > 1 && <span className={styles.muted}> ×{h.ids.length}</span>}
            <span className={styles.muted}> · {timeAgo(h.at)}</span>
            <div className={styles.historyData}>{JSON.stringify(h.data)}</div>
          </li>
        ))}
      </ul>
      <button className={styles.ghost} onClick={onClear}>Clear history</button>
    </>
  );
}
