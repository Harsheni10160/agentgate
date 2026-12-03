import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { NO_STORE_HEADERS } from "@/lib/approvals";
import {
  createSession,
  getSessionCookieOptions,
  sanitizeNextPath,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";

export const runtime = "nodejs";

const MAX_LOGIN_BODY_BYTES = 4 * 1024;

function passwordMatches(given: string, expected: string): boolean {
  const givenDigest = createHash("sha256").update(given, "utf8").digest();
  const expectedDigest = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(givenDigest, expectedDigest);
}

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

/** DSH-7: verify dashboard password and issue an HTTP-only HMAC-signed session cookie. */
export async function POST(req: Request) {
  const expectedPassword = process.env.DASHBOARD_PASSWORD;
  const sessionSecret = process.env.DASHBOARD_SESSION_SECRET;
  if (!expectedPassword || !sessionSecret || sessionSecret.trim().length === 0) {
    return NextResponse.json(
      { error: "Dashboard authentication is not configured." },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  const bodyRead = await readBoundedText(req, MAX_LOGIN_BODY_BYTES);
  if (!bodyRead.ok) {
    return NextResponse.json(
      {
        error: bodyRead.status === 413 ? "Request body too large." : "Invalid request.",
      },
      { status: bodyRead.status, headers: NO_STORE_HEADERS },
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(bodyRead.text);
  } catch {
    return NextResponse.json(
      { error: "Invalid request." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json(
      { error: "Invalid request." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const record = body as Record<string, unknown>;
  if (typeof record.password !== "string" || record.password.length === 0) {
    return NextResponse.json(
      { error: "Password is required." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  if (!passwordMatches(record.password, expectedPassword)) {
    return NextResponse.json(
      { error: "Invalid password." },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const redirectTo = sanitizeNextPath(record.next);
    const token = await createSession();
    const res = NextResponse.json(
      { ok: true, redirectTo },
      { status: 200, headers: NO_STORE_HEADERS },
    );
    res.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    return res;
  } catch (e) {
    console.error("[api/auth/login] session creation failed:", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { error: "Failed to create session." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
