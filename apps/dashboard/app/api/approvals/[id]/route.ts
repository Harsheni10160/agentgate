import { NextResponse } from "next/server";

// API-3: hook polls this until approved / denied / expired.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return NextResponse.json({ id, status: "pending" });
}
