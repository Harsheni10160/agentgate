import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { decideApproval, isValidUuid, NO_STORE_HEADERS } from "@/lib/approvals";
import { SESSION_COOKIE_NAME, verifySession } from "@/lib/auth";

// DSH-4: dashboard-authenticated human approval decision endpoint.
export const runtime = "nodejs";

const MAX_BODY_BYTES = 4 * 1024;

async function readBoundedText(
  req: Request,
  maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false; status: 400 | 413 }> {
  const contentLength = Number(req.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return { ok: false, status: 413 };
  }

  if (!req.body) {
    return { ok: false, status: 400 };
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, status: 413 };
      }
      chunks.push(value);
    }
  } catch {
    await reader.cancel().catch(() => undefined);
    return { ok: false, status: 400 };
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) {
    return { ok: false, status: 400 };
  }

  return { ok: true, text: Buffer.concat(chunks, totalBytes).toString("utf8") };
}

function jsonResponse(body: object, status: number): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!(await verifySession(token))) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  const { id } = await params;
  if (!isValidUuid(id)) {
    return jsonResponse({ error: "Invalid approval id" }, 400);
  }

  const bodyRead = await readBoundedText(req, MAX_BODY_BYTES);
  if (!bodyRead.ok) {
    return jsonResponse(
      { error: bodyRead.status === 413 ? "Request body too large" : "Invalid JSON body" },
      bodyRead.status,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(bodyRead.text);
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const action = (parsed as Record<string, unknown>).action;
  if (action !== "approve" && action !== "deny") {
    return jsonResponse({ error: 'action must be "approve" or "deny"' }, 400);
  }

  try {
    const result = await decideApproval(id, action, "dashboard");
    if (!result.ok) {
      if (result.reason === "not_found") {
        return jsonResponse({ error: "Approval not found" }, 404);
      }
      if (result.reason === "expired") {
        return jsonResponse({ error: "Approval has expired" }, 409);
      }
      if (result.reason === "already_decided") {
        return jsonResponse({ error: "Approval already decided" }, 409);
      }
      return jsonResponse({ error: "Invalid approval request" }, 400);
    }

    return jsonResponse({ ok: true, approval: result.approval }, 200);
  } catch (e) {
    console.error("[api/approvals/decide] decision failed:", e instanceof Error ? e.message : e);
    return jsonResponse({ error: "Failed to record decision" }, 500);
  }
}
