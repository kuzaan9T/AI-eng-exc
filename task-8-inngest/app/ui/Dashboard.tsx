"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { CATALOG } from "@/lib/catalog";
import FunctionCard, { SentHistory } from "./FunctionCard";
import RunRow from "./RunRow";
import type { Report, Run, SentEvent } from "./types";
import styles from "./dashboard.module.css";

const DEV_SERVER = "http://localhost:8288";

// sent history lives in localStorage so it stays after a refresh
const HISTORY_KEY = "sent-history";
const listeners = new Set<() => void>();

function subscribeHistory(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function readHistory() {
  return localStorage.getItem(HISTORY_KEY) || "[]";
}

function writeHistory(value: string) {
  localStorage.setItem(HISTORY_KEY, value);
  listeners.forEach((cb) => cb());
}

export default function Dashboard() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const historyRaw = useSyncExternalStore(subscribeHistory, readHistory, () => "[]");
  const history = useMemo<SentEvent[]>(() => {
    try {
      return JSON.parse(historyRaw);
    } catch {
      return [];
    }
  }, [historyRaw]);
  const [filter, setFilter] = useState("all");
  const [onlyMine, setOnlyMine] = useState(false);

  const loadRuns = useCallback(
    () =>
      fetch("/api/runs")
        .then((r) => r.json())
        .then((data) => {
          setConnected(data.connected);
          setRuns(data.runs);
        })
        .catch(() => setConnected(false)),
    []
  );

  // poll runs every 1.5s, reports every 5s
  useEffect(() => {
    const first = setTimeout(loadRuns, 0);
    const t = setInterval(loadRuns, 1500);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [loadRuns]);

  useEffect(() => {
    const load = () =>
      fetch("/api/reports")
        .then((r) => r.json())
        .then((d) => setReports(d.reports))
        .catch(() => {});
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);

  function addHistory(sent: SentEvent) {
    writeHistory(JSON.stringify([sent, ...history].slice(0, 30)));
    setTimeout(loadRuns, 400);
  }

  function clearHistory() {
    writeHistory("[]");
  }

  const myEventIds = useMemo(() => new Set(history.flatMap((h) => h.ids)), [history]);

  const visibleRuns = runs.filter(
    (r) => (filter === "all" || r.function === filter) && (!onlyMine || (r.eventId && myEventIds.has(r.eventId)))
  );

  const counts = useMemo(() => {
    const c = { running: 0, waiting: 0, failed: 0, completed: 0 };
    for (const r of runs) {
      if (r.waiting) c.waiting++;
      else if (r.status === "RUNNING" || r.status === "QUEUED") c.running++;
      else if (r.status === "FAILED") c.failed++;
      else if (r.status === "COMPLETED") c.completed++;
    }
    return c;
  }, [runs]);

  function showRuns(fn: string) {
    setFilter(fn);
    document.getElementById("runs")?.scrollIntoView({ behavior: "smooth" });
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>Inngest Control Panel</h1>
          <p className={styles.muted}>Send events, watch runs, approve, cancel and rerun, all from here.</p>
        </div>
        <div className={styles.headerRight}>
          <span className={`${styles.conn} ${connected ? styles.connOn : connected === false ? styles.connOff : ""}`}>
            {connected === null ? "Checking..." : connected ? "Dev server connected" : "Dev server offline"}
          </span>
          <a href={DEV_SERVER} target="_blank" rel="noreferrer" className={styles.ghost}>
            Open Inngest UI ↗
          </a>
        </div>
      </header>

      {connected === false && (
        <div className={styles.banner}>
          Can&apos;t reach the Inngest dev server. Start it in another terminal:{" "}
          <code>npx inngest-cli@latest dev -u http://localhost:3000/api/inngest</code>
        </div>
      )}

      <div className={styles.stats}>
        <div><b>{counts.running}</b> running</div>
        <div><b>{counts.waiting}</b> waiting</div>
        <div><b>{counts.completed}</b> completed</div>
        <div><b>{counts.failed}</b> failed</div>
        <span className={styles.muted}>last hour</span>
      </div>

      <div className={styles.layout}>
        <section>
          <h2>Functions</h2>
          <div className={styles.grid}>
            {CATALOG.map((item) => {
              const fnRuns = runs.filter((r) => r.function === item.id);
              return (
                <FunctionCard
                  key={item.id}
                  item={item}
                  runCount={fnRuns.length}
                  waitingCount={fnRuns.filter((r) => r.waiting).length}
                  reports={reports}
                  onSent={addHistory}
                  onShowRuns={() => showRuns(item.id)}
                />
              );
            })}
          </div>
        </section>

        <aside className={styles.side}>
          <div id="runs" className={styles.panel}>
            <div className={styles.panelHead}>
              <h2>Runs</h2>
              <select value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="all">All functions</option>
                {CATALOG.map((c) => (
                  <option key={c.id} value={c.id}>{c.id}</option>
                ))}
              </select>
            </div>
            <label className={styles.check}>
              <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />
              only events sent from this page
            </label>

            <div className={styles.runList}>
              {visibleRuns.length === 0 && <p className={styles.muted}>No runs yet. Send an event to see it here.</p>}
              {visibleRuns.map((run) => (
                <RunRow key={run.id} run={run} mine={!!run.eventId && myEventIds.has(run.eventId)} onChanged={loadRuns} />
              ))}
            </div>
          </div>

          <div className={styles.panel}>
            <h2>Sent from here</h2>
            <SentHistory history={history} onClear={clearHistory} />
          </div>
        </aside>
      </div>
    </div>
  );
}
