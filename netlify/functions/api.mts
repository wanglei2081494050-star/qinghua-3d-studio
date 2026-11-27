import { getStore } from "@netlify/blobs";
import type { Config } from "@netlify/functions";

function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

function sanitizeRoom(raw: string | null): string {
  const cleaned = String(raw || "").trim().replace(/[^a-zA-Z0-9_-]/g, "");
  return cleaned || "QH2026";
}

export default async (req: Request): Promise<Response> => {
  const url = new URL(req.url);
  const { pathname, searchParams } = url;

  if (pathname === "/api/health" && req.method === "GET") {
    return json({ ok: true, backend: "netlify-blobs" });
  }

  if (pathname === "/api/works") {
    const store = getStore({ name: "qinghua-works", consistency: "strong" });

    if (req.method === "GET") {
      try {
        const room = sanitizeRoom(searchParams.get("room"));
        const { blobs } = await store.list({ prefix: `${room}/` });
        const entries = await Promise.all(
          blobs.map((b) => store.get(b.key, { type: "json" }).catch(() => null))
        );
        const works = entries
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && (item as Record<string, unknown>).id))
          .sort((a, b) => Number(a.seatNo || 0) - Number(b.seatNo || 0));
        return json({ ok: true, works });
      } catch (err) {
        return json({ ok: false, error: err instanceof Error ? err.message : "Read failed" }, 500);
      }
    }

    if (req.method === "POST") {
      try {
        const contentLen = Number(req.headers.get("content-length") || "0");
        if (contentLen > 2 * 1024 * 1024) {
          return json({ ok: false, error: "Payload exceeds 2MB limit" }, 413);
        }
        const rawText = await req.text();
        if (rawText.length > 2 * 1024 * 1024) {
          return json({ ok: false, error: "Payload exceeds 2MB limit" }, 413);
        }

        const work = JSON.parse(rawText) as Record<string, unknown>;
        if (!work || !work.id || !work.room || !Number.isInteger(Number(work.seatNo))) {
          return json({ ok: false, error: "Missing required fields: id, room, seatNo" }, 400);
        }

        const room = sanitizeRoom(String(work.room));
        const seatNo = Number(work.seatNo);
        const id = `${room}__${seatNo}`;
        const updatedAt = Number(work.updatedAt) || Date.now();
        const key = `${room}/${seatNo}`;

        const existing = await store.get(key, { type: "json" }).catch(() => null) as Record<string, unknown> | null;
        if (existing && Number(existing.updatedAt || 0) > updatedAt) {
          return json({ ok: true, id, updatedAt: Number(existing.updatedAt) });
        }

        const normalized = {
          ...work,
          id,
          room,
          seatNo,
          updatedAt,
        };
        await store.setJSON(key, normalized);
        return json({ ok: true, id, updatedAt });
      } catch (err) {
        return json({ ok: false, error: err instanceof Error ? err.message : "Invalid payload" }, 400);
      }
    }

    if (req.method === "DELETE") {
      try {
        const room = sanitizeRoom(searchParams.get("room"));
        const { blobs } = await store.list({ prefix: `${room}/` });
        await Promise.all(blobs.map((b) => store.delete(b.key)));
        return json({ ok: true, room, deleted: blobs.length });
      } catch (err) {
        return json({ ok: false, error: err instanceof Error ? err.message : "Delete failed" }, 500);
      }
    }

    return json({ ok: false, error: "Method not allowed" }, 405);
  }

  return json({ ok: false, error: "Not found" }, 404);
};

export const config: Config = {
  path: ["/api/health", "/api/works"],
};
