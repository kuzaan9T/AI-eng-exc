import { NextResponse, connection } from "next/server";
import { getReports } from "@/lib/reports";

// reports saved by the daily-report cron job
export async function GET() {
  await connection();
  return NextResponse.json({ reports: getReports() });
}
