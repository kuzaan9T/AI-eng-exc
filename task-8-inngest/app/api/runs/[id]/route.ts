import { NextResponse } from "next/server";
import { devGql, shortSlug, cleanSteps, parseOutput, type Span } from "@/lib/devserver";

type RunData = {
  run: {
    id: string;
    status: string;
    output: string | null;
    queuedAt: string;
    startedAt: string | null;
    endedAt: string | null;
    function: { slug: string };
    trace: { childrenSpans: Span[] } | null;
  } | null;
  runTrigger: { payloads: string[] };
};

const RUN_QUERY = `
  query Run($id: String!) {
    run(runID: $id) {
      id status output queuedAt startedAt endedAt
      function { slug }
      trace { childrenSpans { name status attempts stepOp } }
    }
    runTrigger(runID: $id) { payloads }
  }
`;

// one run with its output and the event data that started it
export async function GET(_req: Request, ctx: RouteContext<"/api/runs/[id]">) {
  const { id } = await ctx.params;

  try {
    const data = await devGql<RunData>(RUN_QUERY, { id });
    if (!data.run) return NextResponse.json({ error: "Run not found" }, { status: 404 });

    let input = null;
    try {
      input = JSON.parse(data.runTrigger.payloads[0]).data ?? null;
    } catch {}

    return NextResponse.json({
      id: data.run.id,
      function: shortSlug(data.run.function.slug),
      status: data.run.status,
      queuedAt: data.run.queuedAt,
      startedAt: data.run.startedAt,
      endedAt: data.run.endedAt,
      steps: cleanSteps(data.run.trace?.childrenSpans),
      input,
      output: parseOutput(data.run.output),
    });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}
