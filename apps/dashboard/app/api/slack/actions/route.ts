import { NextResponse } from "next/server";

// SLK-2: Slack calls this when Approve/Deny is clicked.
// TODO(SLK-2): verify signature with SLACK_SIGNING_SECRET, update `approvals`, update message (SLK-4).
export async function POST() {
  return NextResponse.json({ ok: true });
}
