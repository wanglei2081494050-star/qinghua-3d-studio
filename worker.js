function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function sanitizeRoom(raw) {
  const cleaned = String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned || 'QH2026';
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname, searchParams } = url;

    if (pathname === '/api/health' && request.method === 'GET') {
      return jsonResponse({ ok: true, backend: 'cloudflare-d1' });
    }

    if (pathname === '/api/works') {
      if (!env.DB) {
        return jsonResponse({ ok: false, error: 'D1 binding missing' }, 500);
      }

      if (request.method === 'GET') {
        try {
          const room = sanitizeRoom(searchParams.get('room'));
          const { results } = await env.DB.prepare(
            'SELECT payload, starred FROM qinghua_works WHERE room = ? ORDER BY seat_no ASC LIMIT 200'
          )
            .bind(room)
            .all();

          const works = [];
          for (const row of results || []) {
            try {
              const parsed = JSON.parse(row.payload);
              if (parsed && parsed.id) {
                parsed.starred = Boolean(row.starred);
                works.push(parsed);
              }
            } catch {
              // Skip malformed row
            }
          }
          return jsonResponse({ ok: true, works });
        } catch (err) {
          return jsonResponse({ ok: false, error: err.message }, 500);
        }
      }

      if (request.method === 'POST') {
        try {
          const contentLen = Number(request.headers.get('content-length') || '0');
          if (contentLen > 2 * 1024 * 1024) {
            return jsonResponse({ ok: false, error: 'Payload exceeds 2MB limit' }, 413);
          }

          const rawText = await request.text();
          if (rawText.length > 2 * 1024 * 1024) {
            return jsonResponse({ ok: false, error: 'Payload exceeds 2MB limit' }, 413);
          }

          const work = JSON.parse(rawText);
          if (!work || !work.id || !work.room || !Number.isInteger(Number(work.seatNo))) {
            return jsonResponse({ ok: false, error: 'Missing required fields: id, room, seatNo' }, 400);
          }

          const room = sanitizeRoom(work.room);
          const seatNo = Number(work.seatNo);
          const id = `${room}__${seatNo}`;
          const updatedAt = Number(work.updatedAt) || Date.now();
          const normalized = {
            ...work,
            id,
            room,
            seatNo,
            updatedAt,
          };

          await env.DB.prepare(
            `INSERT INTO qinghua_works (
              id, room, seat_no, student_name, object_id, object_name, base_color, starred, updated_at, payload
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              student_name = excluded.student_name,
              object_id = excluded.object_id,
              object_name = excluded.object_name,
              base_color = excluded.base_color,
              starred = excluded.starred,
              updated_at = excluded.updated_at,
              payload = excluded.payload
            WHERE excluded.updated_at >= qinghua_works.updated_at`
          )
            .bind(
              id,
              room,
              seatNo,
              String(normalized.studentName || ''),
              String(normalized.objectId || 'vase'),
              String(normalized.objectName || '玉壶春瓶'),
              String(normalized.baseColor || 'white'),
              normalized.starred ? 1 : 0,
              updatedAt,
              JSON.stringify(normalized)
            )
            .run();

          return jsonResponse({ ok: true, id, updatedAt });
        } catch (err) {
          return jsonResponse({ ok: false, error: err.message }, 400);
        }
      }

      if (request.method === 'DELETE') {
        try {
          const room = sanitizeRoom(searchParams.get('room'));
          await env.DB.prepare('DELETE FROM qinghua_works WHERE room = ?').bind(room).run();
          return jsonResponse({ ok: true, room });
        } catch (err) {
          return jsonResponse({ ok: false, error: err.message }, 500);
        }
      }

      return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
    }

    return env.ASSETS.fetch(request);
  },
};
