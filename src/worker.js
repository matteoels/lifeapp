import { expand, filterIcs } from "./calendar.js";

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;

    if (p === "/uni.ics" || p.startsWith("/api/")) {
      const key = url.searchParams.get("k") || req.headers.get("x-key");
      if (!env.ACCESS_KEY || key !== env.ACCESS_KEY) return json({ error: "Clé d'accès manquante ou fausse" }, 401);
    }

    try {
      // Flux .ics filtré, à ajouter comme abonnement sur l'iPhone
      if (p === "/uni.ics") {
        const raw = await getText(env.TIMEEDIT_URL);
        return new Response(filterIcs(raw), {
          headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "max-age=300" },
        });
      }

      // ---- Suivi des progrès (checklist + tests physiques), stocké dans Cloudflare KV ----
      if (p === "/api/progress" || p.startsWith("/api/day/") || p === "/api/tests") {
        if (!env.DATA) return json({ error: "Stockage KV pas configuré (voir LISEZMOI.md, étape 3)" }, 500);
        const doc = await loadProgress(env);
        if (p === "/api/progress" && req.method === "GET") return json(doc);
        if (p.startsWith("/api/day/") && req.method === "PUT") {
          const d = p.slice("/api/day/".length);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return json({ error: "Date invalide" }, 400);
          const day = cleanDay(await req.json());
          if (day) doc.days[d] = day; else delete doc.days[d];
          await env.DATA.put("progress", JSON.stringify(doc));
          return json({ ok: true });
        }
        if (p === "/api/tests" && req.method === "PUT") {
          doc.tests = cleanTests(await req.json());
          await env.DATA.put("progress", JSON.stringify(doc));
          return json(doc.tests);
        }
        return json({ error: "Méthode non permise" }, 405);
      }

      if (p === "/api/calendars") {
        return json(calendars(env).map(({ id, name, color }) => ({ id, name, color })));
      }

      if (p === "/api/events") {
        const from = new Date(url.searchParams.get("from"));
        const to = new Date(url.searchParams.get("to"));
        if (isNaN(from) || isNaN(to) || to <= from || to - from > 100 * 864e5) {
          return json({ error: "Plage de dates invalide" }, 400);
        }
        const cals = calendars(env);
        const res = await Promise.allSettled(
          cals.map(async (c) => expand(await getText(c.url), from, to, c, env.TZ || "Europe/Brussels"))
        );
        const events = [], errors = [];
        res.forEach((r, i) =>
          r.status === "fulfilled"
            ? events.push(...r.value)
            : errors.push({ calendar: cals[i].name, message: String(r.reason?.message || r.reason) })
        );
        events.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
        return json({ events, errors });
      }
    } catch (e) {
      return json({ error: String(e.message || e) }, 500);
    }

    return env.ASSETS.fetch(req);
  },
};

const HABITS = ["lever", "dentsM", "douche", "repas", "eau", "cours", "sport", "dentsS", "coucher"];

async function loadProgress(env) {
  let doc = null;
  try { doc = JSON.parse((await env.DATA.get("progress")) || "null"); } catch {}
  if (!doc || typeof doc !== "object") doc = {};
  return { days: doc.days || {}, tests: doc.tests || [] };
}

const int = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));

function cleanDay(b) {
  if (!b || typeof b !== "object") return null;
  const checks = {};
  for (const h of HABITS) if (b.checks?.[h] === true) checks[h] = true;
  const mood = {};
  for (const k of ["humeur", "energie", "stress", "motivation"]) {
    const v = int(b.mood?.[k], 5);
    if (v >= 1) mood[k] = v;
  }
  const fun = Array.isArray(b.fun)
    ? [...new Set(b.fun.map((x) => String(x).trim().slice(0, 40)).filter(Boolean))].slice(0, 15)
    : [];
  const day = {
    checks, study: int(b.study, 12), puffs: int(b.puffs, 300), mood, fun,
    note: String(b.note || "").slice(0, 2000), reflect: String(b.reflect || "").slice(0, 2000),
  };
  const empty = !Object.keys(checks).length && !day.study && !day.puffs && !day.note
    && !day.reflect && !Object.keys(mood).length && !fun.length;
  return empty ? null : day;
}

function cleanTests(arr) {
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((t) => t && /^\d{4}-\d{2}-\d{2}$/.test(t.date))
    .map((t) => ({ date: t.date, pushups: int(t.pushups, 500), plank: int(t.plank, 3600), run: int(t.run, 600) }))
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .slice(-500);
}

function calendars(env) {
  const list = [{ id: "uni", name: "🎓 Cours (unif)", color: "#8b5cf6", url: env.TIMEEDIT_URL, filter: true }];
  let feeds = [];
  try { feeds = JSON.parse(env.ICLOUD_FEEDS || "[]"); } catch {}
  for (const f of feeds) {
    if (!f || !/^(webcal|https?):\/\//i.test(f.url || "")) continue; // lien pas encore collé
    list.push({ id: slug(f.name), name: f.name, color: f.color || "#888888", url: f.url, filter: false });
  }
  return list;
}

async function getText(u) {
  const r = await fetch(u.replace(/^webcal:/i, "https:"), { cf: { cacheTtl: 300, cacheEverything: true } });
  if (!r.ok) throw new Error(`Le calendrier a répondu ${r.status}`);
  return r.text();
}

function slug(s) {
  return String(s).normalize("NFD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "cal";
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}
