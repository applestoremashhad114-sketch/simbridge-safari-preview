import { icon } from "./icons.mjs";
import { avatarInitials, safePhotoDataUrl } from "./store.mjs";

export function clearNode(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

export function h(tag, props = null, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class" || k === "className") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k === "dataset" && typeof v === "object") Object.assign(el.dataset, v);
      else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v === true) el.setAttribute(k, "");
      else if (k in el && k !== "list" && k !== "type" && k !== "role" && !k.includes("-")) {
        try { el[k] = v; } catch { el.setAttribute(k, String(v)); }
      } else el.setAttribute(k, String(v));
    }
  }
  const append = item => {
    if (item === null || item === undefined || item === false) return;
    if (Array.isArray(item)) item.forEach(append);
    else if (item instanceof Node) el.appendChild(item);
    else el.appendChild(document.createTextNode(String(item)));
  };
  append(children);
  return el;
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function shortTime(ms, lang, tr) {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const d = new Date(ms);
  const now = new Date();
  const locale = lang === "fa" ? "fa-IR" : "en-US";
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(d, now)) {
    return d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return tr("yesterday");
  return d.toLocaleDateString(locale, { month: "short", day: "numeric" });
}

export function transcriptTime(ms, lang, tr) {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const d = new Date(ms);
  const now = new Date();
  const locale = lang === "fa" ? "fa-IR" : "en-US";
  const time = d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(d, now)) return `${tr("today")} ${time}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return `${tr("yesterday")} ${time}`;
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startToday - startTarget) / 86_400_000);
  if (diffDays >= 0 && diffDays < 7) {
    return `${d.toLocaleDateString(locale, { weekday: "short" })} ${time}`;
  }
  return `${d.toLocaleDateString(locale, { year: "numeric", month: "short", day: "numeric" })} ${time}`;
}

export function avatarEl(name, photoUrl, size = 40) {
  const wrap = h("span", { class: "avatar", style: { width: `${size}px`, height: `${size}px` } });
  const safe = safePhotoDataUrl(photoUrl) || (typeof photoUrl === "string" && photoUrl.startsWith("data:image/jpeg;base64,") ? photoUrl : null);
  if (safe) {
    wrap.appendChild(h("img", { src: safe, alt: "", decoding: "async" }));
    return wrap;
  }
  const initials = avatarInitials(name);
  if (initials) {
    wrap.appendChild(h("span", { class: "avatar-initials", style: { fontSize: `${Math.round(size * 0.4)}px` } }, initials));
  } else {
    wrap.appendChild(icon("user", Math.round(size * 0.5)));
  }
  return wrap;
}

export function simPickerEl(store, selectedSub, onChange, tr) {
  const sims = store.sims;
  if (sims.length <= 1) return null;
  const active = sims.find(s => s.sub === selectedSub) ?? sims[0];
  const select = h("select", {
    class: "sim-select",
    "aria-label": tr("sim"),
    onchange: e => onChange(Number(e.target.value)),
  }, ...sims.map(sim => {
    const title = sim.name?.trim() ? `${sim.name} · ${sim.carrier || ""}`.replace(/ · $/, "") : tr("simN", sim.slot + 1);
    return h("option", { value: String(sim.sub), selected: sim.sub === active?.sub }, title);
  }));
  return h("label", { class: "sim-pill-picker" },
    icon("simcard", 14),
    h("span", { class: "sim-pill-label" }, active?.name?.trim() || tr("simN", (active?.slot ?? 0) + 1)),
    select,
  );
}

export function emptyStateEl(iconName, title, description = "") {
  return h("div", { class: "empty-state" },
    h("div", { class: "empty-icon" }, icon(iconName, 36)),
    h("h3", null, title),
    description ? h("p", null, description) : null,
  );
}

function isSafeExternalUrl(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

export function renderRichText(parsed, { mine = false, onCode, onPhone }) {
  const { text, entities, styles, rightToLeft, isolates } = parsed;
  const bounds = new Set([0, text.length]);
  for (const e of entities) { bounds.add(e.start); bounds.add(e.start + e.length); }
  for (const s of styles) { bounds.add(s.start); bounds.add(s.start + s.length); }
  for (const iso of isolates) { bounds.add(iso.start); bounds.add(iso.start + iso.length); }
  const pts = [...bounds].sort((a, b) => a - b);

  const root = h("span", {
    class: "bubble-text",
    dir: rightToLeft ? "rtl" : "ltr",
  });

  for (let i = 0; i < pts.length - 1; i++) {
    const start = pts[i];
    const end = pts[i + 1];
    if (start >= end) continue;
    const chunk = text.slice(start, end);
    const activeIso = rightToLeft && isolates.some(iso => start >= iso.start && end <= iso.start + iso.length);
    const entity = entities.find(e => start >= e.start && end <= e.start + e.length);
    const activeStyles = styles.filter(s => start >= s.start && end <= s.start + s.length).map(s => s.style);

    let node;
    if (entity) {
      if (entity.kind === "link" && isSafeExternalUrl(entity.value)) {
        node = h("a", {
          href: entity.value,
          target: "_blank",
          rel: "noopener noreferrer",
          class: mine ? "msg-link mine" : "msg-link",
        }, chunk);
      } else if (entity.kind === "email") {
        node = h("a", {
          href: `mailto:${entity.value}`,
          class: mine ? "msg-link mine" : "msg-link",
        }, chunk);
      } else if (entity.kind === "phone") {
        node = h("button", {
          type: "button",
          class: mine ? "msg-inline-btn mine" : "msg-inline-btn",
          onclick: ev => { ev.stopPropagation(); onPhone?.(entity.value); },
        }, chunk);
      } else if (entity.kind === "code") {
        node = h("button", {
          type: "button",
          class: mine ? "msg-code-pill mine" : "msg-code-pill",
          onclick: ev => { ev.stopPropagation(); onCode?.(entity.value); },
        }, chunk);
      } else {
        node = document.createTextNode(chunk);
      }
    } else {
      node = document.createTextNode(chunk);
    }

    for (const st of activeStyles) {
      if (st === "bold") node = h("strong", null, node);
      else if (st === "italic") node = h("em", null, node);
      else if (st === "strike") node = h("s", null, node);
      else if (st === "mono") node = h("code", null, node);
    }

    if (activeIso) {
      root.appendChild(document.createTextNode("\u2066"));
      root.appendChild(node);
      root.appendChild(document.createTextNode("\u2069"));
    } else {
      root.appendChild(node);
    }
  }
  return root;
}
