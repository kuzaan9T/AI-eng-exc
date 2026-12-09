"use client";

import { useEffect, useState } from "react";
import { postJson, timeAgo, duration, type Run, type RunDetail } from "./types";
import styles from "./dashboard.module.css";

const FINISHED = new Set(["COMPLETED", "FAILED", "CANCELLED", "SKIPPED"]);

function statusLabel(run: Run) {
  if (run.waiting) return "Waiting";
  if (run.status === "RUNNING" && run.steps.some((s) => s.op === "SLEEP" && s.status !== "COMPLETED")) return "Sleeping";
  return run.status.charAt(0) + run.status.slice(1).toLowerCase();
}

type Props = {
  run: Run;
  mine: boolean;
  onChanged: () => void;
};

export default function RunRow({ run, mine, onChanged }: Props) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [reason, setReason] = useState("");

  const finished = FINISHED.has(run.status);

  // load output when opened, and again when the run finishes
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch(`/api/runs/${run.id}`)
      .then((r) => r.json())
      .then((d) => !cancelled && setDetail(d))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, run.id, run.status, run.steps.length]);

  async function act(label: string, fn: () => Promise<unknown>) {
    setBusy(label);
    setError("");
    try {
      await fn();
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy("");
    }
  }

  const approve = (approved: boolean) =>
    act(approved ? "approve" : "reject", () =>
      postJson("/api/send", {
        name: "workflow/approval",
        data: approved
          ? { requestId: run.requestId, approved: true }
          : { requestId: run.requestId, approved: false, reason: reason || "Rejected from the dashboard" },
      })
    );

  const label = statusLabel(run);

  return (
    <div className={`${styles.run} ${mine ? styles.mine : ""}`}>
      <div className={styles.runTop} onClick={() => setOpen(!open)}>
        <span className={`${styles.status} ${styles["s" + label]}`}>{label}</span>
        <span className={styles.runName}>{run.function}</span>
        <span className={styles.muted}>
          {run.cron ? "cron" : run.eventName}
          {" · "}
          {timeAgo(run.queuedAt)}
          {run.startedAt && ` · ${duration(run.startedAt, run.endedAt)}`}
        </span>
        <span className={styles.chev}>{open ? "▾" : "▸"}</span>
      </div>

      {run.steps.length > 0 && (
        <div className={styles.steps}>
          {run.steps.map((s, i) => (
            <span key={i} className={`${styles.step} ${styles["st" + s.status]}`} title={s.op ?? ""}>
              {s.name}
              {s.attempts > 0 && <em> retry {s.attempts}</em>}
            </span>
          ))}
        </div>
      )}

      {run.waiting && run.requestId && (
        <div className={styles.approval}>
          <span>
            Waiting for approval on <code>{run.requestId}</code>
          </span>
          <input placeholder="reason (if rejecting)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <button className={styles.approve} disabled={!!busy} onClick={() => approve(true)}>
            {busy === "approve" ? "..." : "Approve"}
          </button>
          <button className={styles.reject} disabled={!!busy} onClick={() => approve(false)}>
            {busy === "reject" ? "..." : "Reject"}
          </button>
        </div>
      )}

      <div className={styles.runActions}>
        {!finished && (
          <button className={styles.ghost} disabled={!!busy} onClick={() => act("cancel", () => postJson(`/api/runs/${run.id}/cancel`))}>
            {busy === "cancel" ? "Cancelling..." : "Cancel"}
          </button>
        )}
        {finished && !run.cron && (
          <button className={styles.ghost} disabled={!!busy} onClick={() => act("rerun", () => postJson(`/api/runs/${run.id}/rerun`))}>
            {busy === "rerun" ? "Starting..." : "Rerun"}
          </button>
        )}
        {error && <span className={styles.error}>{error}</span>}
      </div>

      {open && (
        <div className={styles.detail}>
          {!detail ? (
            <p className={styles.muted}>Loading...</p>
          ) : (
            <>
              <div>
                <div className={styles.label}>Input</div>
                <pre>{JSON.stringify(detail.input, null, 2)}</pre>
              </div>
              <div>
                <div className={styles.label}>Output</div>
                <pre>{detail.output == null ? (finished ? "(nothing)" : "(still running)") : JSON.stringify(detail.output, null, 2)}</pre>
              </div>
              <div className={styles.runId}>run {run.id}</div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
