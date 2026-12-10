import ICAL from "ical.js";

// ---------- Filtre du calendrier de l'unif ----------
// Renvoie "cours" (à suivre), "optionnel" (sans groupe, ex. Vragenuurtje) ou null (pas pour toi).
export function decide(text) {
  const t = unfold(text);
  if (/bouwstenen/i.test(t)) return null;                 // Wiskunde bouwstenen : jamais
  if (/examen|exam\b|toets/i.test(t)) return "cours";      // les examens : toujours
  if (/Hoorcollege/i.test(t)) return "cours";              // les hoorcolleges : toujours
  const cw2 = /CW\s*2(?!\d)/i.test(t) || /CW\s*1\s*\+\s*2(?!\d)/i.test(t);
  const cw1 = /CW\s*1(?!\d)/i.test(t);
  if (cw2) return "cours";                                // CW2 cité : j'y vais
  if (cw1) return null;                                   // seulement CW1 : pas pour moi
  return "optionnel";                                     // aucun groupe : facultatif
}

export function unfold(s) {
  return s.replace(/\r?\n[ \t]/g, "");
}

// Garde seulement les cours à suivre dans le fichier .ics brut (pour l'abonnement iPhone).
export function filterIcs(raw) {
  return raw.replace(/BEGIN:VEVENT[\s\S]*?END:VEVENT\r?\n?/g, (block) => (decide(block) ? block : ""));
}

// ---------- Lecture d'un .ics et dépliage des répétitions ----------
export function expand(text, from, to, cal, tz = "Europe/Brussels") {
  const comp = new ICAL.Component(ICAL.parse(text));
  for (const vtz of comp.getAllSubcomponents("vtimezone")) {
    try { ICAL.TimezoneService.register(vtz); } catch {}
  }
  const masters = [], recurring = new Map(), exceptions = [];
  for (const ve of comp.getAllSubcomponents("vevent")) {
    const ev = new ICAL.Event(ve);
    if (ev.isRecurrenceException()) exceptions.push(ev);
    else {
      masters.push(ev);
      if (ev.isRecurring()) recurring.set(ev.uid, ev);
    }
  }
  for (const ex of exceptions) {
    const m = recurring.get(ex.uid);
    if (m) m.relateException(ex); else masters.push(ex);
  }

  const out = [];
  const add = (item, s, e) => {
    if (!s) return;
    const allDay = s.isDate;
    let start, end;
    if (allDay) {
      start = s.toString().slice(0, 10);
      end = e ? e.toString().slice(0, 10) : addDays(start, 1);
      if (end <= start) end = addDays(start, 1);
      const sd = new Date(start + "T00:00:00Z"), ed = new Date(end + "T00:00:00Z");
      if (ed <= from || sd >= to) return;
    } else {
      const sd = toDate(s, tz), ed = e ? toDate(e, tz) : sd;
      if (ed < from || sd >= to) return;
      start = sd.toISOString(); end = ed.toISOString();
    }
    let kind = null, course = "", type = "";
    if (cal.filter) {
      const raw = item.component.toString();
      kind = decide(raw);
      if (!kind) return;
      const cn = item.component.getAllProperties("attendee").map((p) => p.getParameter("cn") || p.getFirstValue() || "").join(" ");
      const m = (cn + " " + raw).match(/course:\s*([^\r\n"(]+?)\s*\(\d{4}\)/i);
      if (m) course = m[1].trim();
      const lt = unfold(raw).match(/lestype:\s*([A-Za-zÀ-ÿ]+)/i);
      if (lt) type = lt[1];
    }
    out.push({
      id: `${cal.id}|${item.uid}|${start}`,
      cal: cal.id,
      title: course || item.summary || "(sans titre)",
      summary: item.summary || "",
      type,
      start, end, allDay,
      location: (item.location || "").replace(/^room:\s*/i, ""),
      description: item.description || "",
      optional: kind === "optionnel",
    });
  };

  for (const ev of masters) {
    if (ev.isRecurring()) {
      const it = ev.iterator();
      let next, n = 0;
      while ((next = it.next()) && n++ < 20000) {
        const t = next.isDate ? new Date(next.toString().slice(0, 10) + "T00:00:00Z") : toDate(next, tz);
        if (t >= to) break;
        const d = ev.getOccurrenceDetails(next);
        add(d.item, d.startDate, d.endDate);
      }
    } else {
      add(ev, ev.startDate, ev.endDate);
    }
  }
  return out;
}

// Une heure sans fuseau (« flottante ») est lue comme heure de Bruxelles.
function toDate(t, tz) {
  const z = t.zone;
  const floating = !z || z === ICAL.Timezone.localTimezone || z.tzid === "floating";
  if (!floating) return t.toJSDate();
  const guess = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second);
  return new Date(guess - tzOffset(guess, tz));
}

function tzOffset(utcMs, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - utcMs;
}

function addDays(ymd, n) {
  const d = new Date(ymd + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
