import { NextResponse } from "next/server";

// API-1: npm package posts every decision here.
// TODO(API-1): validate body, check x-agentgate-key, insert into Supabase `events`.
// TODO(SLK-3): if decision === "block", post Slack alert.
export async function POST(req: Request) {
  const body = await req.json();
  return NextResponse.json({ ok: true, received: body.rule ?? null }, { status: 202 });
}
