import { NextResponse } from "next/server";
import { inngest } from "@/app/inngest/client";
import { ALLOWED_EVENTS } from "@/lib/catalog";

// the frontend sends events through here (instead of the inngest dashboard)
export async function POST(req: Request) {
  let body: { name?: unknown; data?: unknown; count?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { name, data = {}, count = 1 } = body;

  if (typeof name !== "string" || !ALLOWED_EVENTS.has(name)) {
    return NextResponse.json({ error: `Unknown event "${name}"` }, { status: 400 });
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return NextResponse.json({ error: "data must be a JSON object" }, { status: 400 });
  }
  const times = Number(count);
  if (!Number.isInteger(times) || times < 1 || times > 20) {
    return NextResponse.json({ error: "count must be between 1 and 20" }, { status: 400 });
  }

  try {
    const events = Array.from({ length: times }, () => ({ name, data: data as Record<string, unknown> }));
    const { ids } = await inngest.send(events);
    return NextResponse.json({ ids });
  } catch (err) {
    console.error("send failed:", err);
    return NextResponse.json(
      { error: "Couldn't send the event. Is the Inngest dev server running? (npx inngest-cli@latest dev)" },
      { status: 502 }
    );
  }
}
