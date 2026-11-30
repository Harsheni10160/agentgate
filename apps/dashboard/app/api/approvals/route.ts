import { NextResponse } from "next/server";

// API-3: hook creates a pending approval, then polls GET /api/approvals/:id.
// TODO(API-3): insert into `approvals`, send Slack message with buttons (SLK-1).
export async function POST() {
  return NextResponse.json({ id: "todo", status: "pending" }, { status: 201 });
}
