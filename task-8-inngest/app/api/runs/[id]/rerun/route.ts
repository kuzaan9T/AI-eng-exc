import { NextResponse } from "next/server";
import { devGql } from "@/lib/devserver";

// run the same function again with the same event
export async function POST(_req: Request, ctx: RouteContext<"/api/runs/[id]/rerun">) {
  const { id } = await ctx.params;

  try {
    const data = await devGql<{ rerun: string }>(`mutation R($id: ULID!) { rerun(runID: $id) }`, { id });
    return NextResponse.json({ newRunId: data.rerun });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}
