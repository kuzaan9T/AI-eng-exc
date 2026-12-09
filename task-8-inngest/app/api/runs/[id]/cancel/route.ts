import { NextResponse } from "next/server";
import { devGql } from "@/lib/devserver";

// stop a run that's still going (sleeping, waiting for approval, retrying...)
export async function POST(_req: Request, ctx: RouteContext<"/api/runs/[id]/cancel">) {
  const { id } = await ctx.params;

  try {
    const data = await devGql<{ cancelRun: { id: string; status: string } }>(`mutation C($id: ULID!) { cancelRun(runID: $id) { id status } }`, { id });
    return NextResponse.json(data.cancelRun);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}
