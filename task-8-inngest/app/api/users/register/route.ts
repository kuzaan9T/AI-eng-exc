import { NextResponse } from "next/server";
import { inngest } from "@/app/inngest/client";

// 6.1 normal api route: create the user, then fire "user/registered"
// the welcome emails happen in the background, the user gets a response right away
export async function POST(req: Request) {
  const { name, email } = await req.json().catch(() => ({}));

  if (!name || !email) {
    return NextResponse.json({ error: "name and email are required" }, { status: 400 });
  }

  // pretend db insert
  const user = { id: `user-${Date.now()}`, name, email, createdAt: new Date().toISOString() };

  try {
    const { ids } = await inngest.send({ name: "user/registered", data: { userId: user.id, name, email } });
    return NextResponse.json({ user, ids });
  } catch (err) {
    console.error("send failed:", err);
    return NextResponse.json({ error: "User created but the event couldn't be sent. Is the dev server running?" }, { status: 502 });
  }
}
