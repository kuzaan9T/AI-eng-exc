import { NextResponse, connection } from "next/server";
import { devGql, shortSlug, cleanSteps, type Span } from "@/lib/devserver";

type RunNode = {
  id: string;
  status: string;
  queuedAt: string;
  startedAt: string | null;
  endedAt: string | null;
  triggerIDs: string[] | null;
  eventName: string | null;
  cronSchedule: string | null;
  function: { slug: string };
  trace: { childrenSpans: Span[] } | null;
};

const RUNS_QUERY = `
  query Runs($from: Time!) {
    runs(first: 40, filter: { from: $from }, orderBy: [{ field: QUEUED_AT, direction: DESC }]) {
      edges {
        node {
          id status queuedAt startedAt endedAt triggerIDs eventName cronSchedule
          function { slug }
          trace { childrenSpans { name status attempts stepOp } }
        }
      }
    }
  }
`;

// recent runs (last hour) + whether the dev server is up
export async function GET() {
  await connection();

  const from = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  try {
    const data = await devGql<{ runs: { edges: { node: RunNode }[] } }>(RUNS_QUERY, { from });

    const runs = await Promise.all(
      data.runs.edges.map(async ({ node }) => {
        const steps = cleanSteps(node.trace?.childrenSpans);
        const waiting = node.status === "RUNNING" && steps.some((s) => s.status === "WAITING" && s.op === "WAIT_FOR_EVENT");
        const fn = shortSlug(node.function.slug);

        // approval runs need the requestId so the approve/reject buttons can match it
        let requestId: string | null = null;
        if (waiting && fn === "approval-workflow") {
          requestId = await getRequestId(node.id);
        }

        return {
          id: node.id,
          function: fn,
          status: node.status,
          eventId: node.triggerIDs?.[0] ?? null,
          eventName: node.eventName,
          cron: node.cronSchedule,
          queuedAt: node.queuedAt,
          startedAt: node.startedAt,
          endedAt: node.endedAt,
          steps,
          waiting,
          requestId,
        };
      })
    );

    return NextResponse.json({ connected: true, runs });
  } catch (err) {
    return NextResponse.json({ connected: false, runs: [], error: (err as Error).message });
  }
}

async function getRequestId(runId: string) {
  try {
    const data = await devGql<{ runTrigger: { payloads: string[] } }>(`query T($id: String!) { runTrigger(runID: $id) { payloads } }`, { id: runId });
    const payload = JSON.parse(data.runTrigger.payloads[0]);
    return payload.data?.requestId ?? null;
  } catch {
    return null;
  }
}
