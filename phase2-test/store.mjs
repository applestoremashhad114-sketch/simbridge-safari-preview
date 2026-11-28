import { fmt } from "./strings.mjs";

export function normalizeDigits(s) {
  return String(s ?? "").replace(/[۰-۹٠-٩]/g, ch => String(ch.charCodeAt(0) & 15));
}

export const PhoneNumber = {
  digits(s) {
    return normalizeDigits(s).replace(/[^0-9+]/g, "");
  },
  matchKey(s) {
    const d = this.digits(s).replace(/\+/g, "");
    return d.slice(-9);
  },
};

const PHONE_ALLOWED = /^[0-9+\- ().\u00A0]+$/;
const REGION_CODES = {
  us: "1", ca: "1", pr: "1", ir: "98", gb: "44", de: "49", fr: "33", tr: "90",
  ae: "971", in: "91", ru: "7", kz: "7", it: "39", es: "34", nl: "31", au: "61",
};
const TWO_DIGIT_CC = new Set([
  "20", "27", "30", "31", "32", "33", "34", "36", "39", "40", "41", "43", "44", "45", "46", "47", "48", "49",
  "51", "52", "53", "54", "55", "56", "57", "58", "60", "61", "62", "63", "64", "65", "66", "81", "82", "84",
  "86", "90", "91", "92", "93", "94", "95", "98",
]);

function splitSizes(n, sizes) {
  const out = [];
  let rest = n;
  for (const size of sizes) {
    if (!rest) break;
    out.push(rest.slice(0, size));
    rest = rest.slice(size);
  }
  return out;
}

function groupNsn(n, cc) {
  let sizes;
  switch (cc) {
    case "1": {
      if (n.length > 10) return null;
      const g = splitSizes(n, [3, 3, 4]);
      if (g.length === 1) return g[0];
      return `(${g[0]}) ${g[1]}${g.length > 2 ? "-" + g[2] : ""}`;
    }
    case "98":
      sizes = n.startsWith("9") ? [3, 3, 4] : [2, 4, 4];
      break;
    case "44":
      if (n.startsWith("7")) sizes = [4, 6];
      else if (["20", "23", "24", "28", "29"].some(p => n.startsWith(p))) sizes = [2, 4, 4];
      else if (n.length >= 3 && (n[1] === "1" || n[2] === "1")) sizes = [3, 3, 4];
      else sizes = [4, 6];
      break;
    case "49":
      if (["15", "16", "17"].some(p => n.startsWith(p))) sizes = [3, 8];
      else if (["30", "40", "69", "89"].some(p => n.startsWith(p))) sizes = [2, 9];
      else sizes = [3, 9];
      break;
    case "33": sizes = [1, 2, 2, 2, 2]; break;
    case "90":
    case "7": sizes = [3, 3, 2, 2]; break;
    case "91": sizes = [5, 5]; break;
    case "971": sizes = n.startsWith("5") ? [2, 3, 4] : [1, 3, 4]; break;
    default: {
      if (n.length > 14) return null;
      sizes = [];
      let left = n.length;
      while (left > 4) { sizes.push(3); left -= 3; }
      sizes.push(left);
      break;
    }
  }
  if (n.length > sizes.reduce((a, b) => a + b, 0)) return null;
  return splitSizes(n, sizes).join(" ");
}

export const PhoneFormat = {
  countryCode(d) {
    if (!d || d[0] === "0") return null;
    if (d[0] === "1" || d[0] === "7") return d[0];
    if (d.length >= 2 && TWO_DIGIT_CC.has(d.slice(0, 2))) return d.slice(0, 2);
    return d.length >= 3 ? d.slice(0, 3) : null;
  },
  format(s, region = null) {
    const str = String(s ?? "");
    const t = str.trim();
    if (!t || !PHONE_ALLOWED.test(t)) return str;
    const raw = normalizeDigits(t).replace(/[^0-9+]/g, "");
    if (raw.slice(1).includes("+")) return str;
    let digits = raw.replace(/\+/g, "");
    if (raw.startsWith("+") || (digits.startsWith("00") && digits.length > 4)) {
      if (!raw.startsWith("+")) digits = digits.slice(2);
      const cc = this.countryCode(digits);
      if (!cc) return str;
      const nsn = digits.slice(cc.length);
      if (!nsn) return "+" + cc;
      const g = groupNsn(nsn, cc);
      return g ? `+${cc} ${g}` : `+${cc} ${nsn}`;
    }
    const cc = region ? REGION_CODES[String(region).toLowerCase()] : null;
    if (!cc) return str;
    if (cc === "1") {
      const one = digits.startsWith("1");
      const area = one ? digits.slice(1) : digits;
      if (area.length < 8 || area[0] < "2" || area[0] > "9") return str;
      const g = groupNsn(area, cc);
      return g ? (one ? "1 " + g : g) : str;
    }
    if (digits.length < 6 || !digits.startsWith("0") || digits.startsWith("00")) return str;
    const g = groupNsn(digits.slice(1), cc);
    return g ? "0" + g : str;
  },
};

export const SearchText = {
  fold(s) {
    return String(s ?? "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u200c\u200f]/g, "")
      .toLowerCase()
      .replace(/[يى]/g, "ی")
      .replace(/ك/g, "ک")
      .replace(/ة/g, "ه")
      .replace(/[أإآ]/g, "ا");
  },
  numberCore(s) {
    let d = PhoneNumber.digits(s).replace(/\+/g, "");
    if (d.startsWith("0098")) d = d.slice(4);
    else if (d.startsWith("98") && d.length > 10) d = d.slice(2);
    while (d.startsWith("0")) d = d.slice(1);
    return d;
  },
  matches(query, names = [], numbers = []) {
    const qRaw = String(query ?? "").trim();
    const q = this.fold(qRaw);
    if (!q) return true;
    if (names.some(n => this.fold(n).includes(q))) return true;
    if (!/[0-9۰-۹٠-٩]/.test(qRaw)) return false;
    const qd = this.numberCore(qRaw);
    if (qd.length < 2) return false;
    return numbers.some(num => this.numberCore(num).includes(qd));
  },
};

export const UssdCode = {
  isValid(s) {
    const t = String(s ?? "").trim();
    return /^[*#][0-9*#]{1,30}#$/.test(t);
  },
};

const OTP_KEYWORDS = [
  "code", "otp", "pin", "password", "passcode", "verification", "one-time", "one time", "security code",
  "کد", "رمز", "تایید", "تأیید", "پویا", "یکبار", "یک بار", "یک\u200cبار", "کلمه عبور", "گذرواژه",
];
const OTP_NOT_CODE = [
  "ریال", "تومان", "مبلغ", "مانده", "موجودی", "برداشت", "واریز", "rial", "toman", "irr", "amount",
  "balance", "usd", "$", "€", "کارت", "card", "حساب", "account", "تاریخ", "date", "ساعت", "time", "ثانیه",
  "دقیقه", "seconds", "minutes", "sec", "min", "تلفن", "phone", "tel",
];
const OTP_UNITS = ["ریال", "تومان", "rial", "toman", "irr", "usd", "$", "€", "ثانیه", "دقیقه", "sec", "min"];
const OTP_CANDIDATE = /(?<![\d*/:.,،٫٬])(?<!\d[-\s])(?:\d{3}[-\s]\d{3}|\d{4,8})(?![\d*/:٫٬])(?![.,،]\d)(?![-\s]\d)/g;

export const OTPExtractor = {
  normalizeDigits,
  extract(text) {
    return this.find(text)?.code ?? null;
  },
  find(text) {
    const normalized = normalizeDigits(text);
    const lower = normalized.toLowerCase();
    const keywordEnds = [];
    const keywordStarts = [];
    for (const k of OTP_KEYWORDS) {
      let idx = 0;
      while (true) {
        const at = lower.indexOf(k, idx);
        if (at < 0) break;
        keywordStarts.push(at);
        keywordEnds.push(at + k.length);
        idx = at + k.length;
      }
    }
    if (!keywordEnds.length) return null;
    let best = null;
    OTP_CANDIDATE.lastIndex = 0;
    let m;
    while ((m = OTP_CANDIDATE.exec(normalized)) !== null) {
      const start = m.index;
      const len = m[0].length;
      const end = start + len;
      const code = m[0].replace(/\D/g, "");
      if (code.length < 4 || code.length > 8) continue;
      const before = lower.slice(Math.max(0, start - 14), start);
      const after = lower.slice(end, Math.min(lower.length, end + 14));
      const nearBefore = before.slice(-9).split("\n").pop() ?? "";
      const nearAfter = after.slice(0, 9).split("\n")[0] ?? "";
      if (OTP_NOT_CODE.some(w => nearBefore.includes(w)) || OTP_UNITS.some(w => nearAfter.includes(w))) {
        if (!keywordEnds.some(ke => start - ke >= 0 && start - ke <= 4)) continue;
      }
      let score = code.length >= 5 && code.length <= 6 ? 3 : 1;
      const afterDists = keywordEnds.map(ke => start - ke).filter(d => d >= 0);
      if (afterDists.length) {
        const d = Math.min(...afterDists);
        score += d <= 3 ? 6 : d <= 30 ? 4 : 1;
      }
      const beforeDists = keywordStarts.map(ks => ks - end).filter(d => d >= 0);
      if (beforeDists.length && Math.min(...beforeDists) <= 30) score += 2;
      if (!best || score > best.score) best = { score, code, start, length: len };
    }
    return best ? { code: best.code, start: best.start, length: best.length } : null;
  },
};

export const NumberShape = {
  isNotAPhoneNumber(raw) {
    const s = normalizeDigits(raw).trim();
    if (s.startsWith("+")) return false;
    if (s.includes(":")) return true;
    const groups = s.split(/[^0-9]+/).filter(Boolean);
    const seps = new Set([...s].filter(c => c < "0" || c > "9"));
    if (groups.length === 3 && seps.size === 1) {
      const [sep] = seps;
      if ("-/.".includes(sep) && this.isDate(groups)) return true;
    }
    if (groups.length >= 3 && seps.size === 1 && seps.has(".") && groups.every(g => g.length <= 3)) return true;
    if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) return true;
    if (/^\d+\.\d{1,2}$/.test(s)) return true;
    return false;
  },
  isDate(g) {
    const a = Number.parseInt(g[0], 10);
    const b = Number.parseInt(g[1], 10);
    const c = Number.parseInt(g[2], 10);
    if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) return false;
    const md = (m, d) => m >= 1 && m <= 12 && d >= 1 && d <= 31;
    if (g[0].length === 4) return md(b, c);
    if (g[2].length === 4 || (g[2].length === 2 && g[0].length <= 2 && g[1].length <= 2)) return md(b, a) || md(a, b);
    return false;
  },
};

function dialable(s) {
  const digits = normalizeDigits(s).replace(/\D/g, "");
  const plus = String(s).trim().startsWith("+");
  if (digits.length < 7 || digits.length > 15 || NumberShape.isNotAPhoneNumber(s)) return null;
  const first = digits[0];
  if (!(plus || first === "0" || /[(\- .]/.test(s))) return null;
  if (s.includes("*")) return null;
  return (plus ? "+" : "") + digits;
}

const PORTABLE_LINK = /\b(?:https?:\/\/|www\.)[^\s<>"]+|(?<![@\w.-])(?:[a-z0-9-]+\.)+(?:com|org|net|edu|gov|io|ir|co|me|app|dev|info|biz|us|uk|de|fr|ru|in|tv|ai|xyz)\b(?![@.\w-]*@)(?:\/[^\s<>"]*)?/gi;
const PORTABLE_EMAIL = /(?<![\w.+-])[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?![\w-])/gi;
const PORTABLE_PHONE = /(?<![\w+*/.])(?:\+|\()?\d[\d\s().-]{5,}\d(?![\w*/])/g;
const IRAN_PHONE = /(?<![\d*])(?:(?:\+|00)98[\s-]?9\d{2}|09\d{2})[\s-]?\d{3}[\s-]?\d{4}(?![\d*])|(?<![\d*])0\d{2,3}-\d{7,8}(?![\d*])/g;
const MASKED_NUMBER = /[0-9۰-۹*]*[0-9۰-۹][0-9۰-۹*-]*\*[0-9۰-۹*-]*[0-9۰-۹*]|\*{2,}[0-9۰-۹]+/g;

function rangesOverlap(a, b) {
  return Math.max(a.start, b.start) < Math.min(a.start + a.length, b.start + b.length);
}

const ENTITY_RANK = { code: 0, link: 1, email: 2, phone: 3, address: 4 };

export const MessageText = {
  isRightToLeft(s) {
    for (const ch of String(s ?? "")) {
      const cp = ch.codePointAt(0);
      if ((cp >= 0x0590 && cp <= 0x08ff) || (cp >= 0xfb1d && cp <= 0xfdff) || (cp >= 0xfe70 && cp <= 0xfeff)) {
        return true;
      }
      if (/\p{L}/u.test(ch)) return false;
    }
    return false;
  },
  plain(raw) {
    return this.parse(raw, false).text;
  },
  detectEntities(raw) {
    const norm = normalizeDigits(raw);
    const found = [];
    const otp = OTPExtractor.find(raw);
    if (otp) found.push({ start: otp.start, length: otp.length, kind: "code", value: otp.code });

    let m;
    PORTABLE_LINK.lastIndex = 0;
    while ((m = PORTABLE_LINK.exec(norm)) !== null) {
      let s = m[0];
      while (s.length > 0 && ".,;:!?)]}'\"".includes(s[s.length - 1])) s = s.slice(0, -1);
      if (!s) continue;
      const href = /^https?:\/\//i.test(s) ? s : "https://" + s;
      try {
        const u = new URL(href);
        if (u.hostname) found.push({ start: m.index, length: s.length, kind: "link", value: u.href });
      } catch { /* ignore invalid */ }
    }

    PORTABLE_EMAIL.lastIndex = 0;
    while ((m = PORTABLE_EMAIL.exec(norm)) !== null) {
      found.push({ start: m.index, length: m[0].length, kind: "email", value: m[0] });
    }

    PORTABLE_PHONE.lastIndex = 0;
    while ((m = PORTABLE_PHONE.exec(norm)) !== null) {
      const dial = dialable(m[0]);
      if (dial) found.push({ start: m.index, length: m[0].length, kind: "phone", value: dial });
    }

    IRAN_PHONE.lastIndex = 0;
    while ((m = IRAN_PHONE.exec(norm)) !== null) {
      const dial = dialable(m[0]);
      if (dial) found.push({ start: m.index, length: m[0].length, kind: "phone", value: dial });
    }

    found.sort((a, b) => (ENTITY_RANK[a.kind] - ENTITY_RANK[b.kind]) || (b.length - a.length));
    const out = [];
    for (const e of found) {
      if (!out.some(prev => rangesOverlap(prev, e))) out.push(e);
    }
    return out.sort((a, b) => a.start - b.start);
  },
  parse(rawInput, detect = true) {
    const raw = String(rawInput ?? "");
    const entities = detect ? this.detectEntities(raw) : [];
    const styled = [];
    for (const [marker, style] of [["*", "bold"], ["_", "italic"], ["~", "strike"], ["`", "mono"]]) {
      const esc = marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(?<![\\p{L}\\p{N}${esc}])${esc}(?=[^\\s${esc}])([^\\n${esc}]*?[^\\s${esc}])${esc}(?![\\p{L}\\p{N}${esc}])`, "gu");
      let m;
      while ((m = re.exec(raw)) !== null) {
        const outer = { start: m.index, length: m[0].length };
        const innerStart = m.index + 1;
        const innerLen = m[1].length;
        const inner = { start: innerStart, length: innerLen };
        if (entities.some(p => rangesOverlap(p, outer))) continue;
        if (style !== "mono" && !/\p{L}/u.test(m[1])) continue;
        if (styled.some(prev => rangesOverlap(prev.outer, outer) && !(outer.start >= prev.inner.start && outer.start + outer.length <= prev.inner.start + prev.inner.length))) {
          continue;
        }
        styled.push({ outer, inner, markers: [outer.start, outer.start + outer.length - 1], style });
      }
    }
    const markerPositions = styled.flatMap(s => s.markers).sort((a, b) => a - b);
    const mapIdx = i => {
      let removed = 0;
      for (const pos of markerPositions) {
        if (pos < i) removed++;
        else break;
      }
      return i - removed;
    };
    const mapRange = r => {
      const a = mapIdx(r.start);
      const b = mapIdx(r.start + r.length);
      return { start: a, length: Math.max(0, b - a) };
    };
    let text = raw;
    if (markerPositions.length) {
      const chars = [...raw];
      // Marker indices are UTF-16 code units; build via slice for exact UTF-16 alignment.
      let out = "";
      let cursor = 0;
      for (const pos of markerPositions) {
        out += raw.slice(cursor, pos);
        cursor = pos + 1;
      }
      out += raw.slice(cursor);
      text = out;
    }
    const mappedEntities = entities.map(e => ({ ...mapRange(e), kind: e.kind, value: e.value }));
    const mappedStyles = styled.map(s => ({ ...mapRange(s.inner), style: s.style }));
    const rightToLeft = this.isRightToLeft(text);
    const isolates = [];
    if (rightToLeft && detect) {
      for (const e of mappedEntities) {
        if (e.kind !== "address") isolates.push({ start: e.start, length: e.length });
      }
      MASKED_NUMBER.lastIndex = 0;
      let m;
      while ((m = MASKED_NUMBER.exec(text)) !== null) {
        const mr = { start: m.index, length: m[0].length };
        if (!isolates.some(i => rangesOverlap(i, mr))) isolates.push(mr);
      }
      isolates.sort((a, b) => a.start - b.start);
    }
    const code = mappedEntities.find(e => e.kind === "code")?.value ?? null;
    return { text, entities: mappedEntities, styles: mappedStyles, rightToLeft, isolates, code };
  },
};

export function syncIdsContains(ranges, id) {
  let lo = 0;
  let hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const r = ranges[mid];
    if (!Array.isArray(r) || r.length !== 2) return true;
    if (id < r[0]) hi = mid - 1;
    else if (id > r[1]) lo = mid + 1;
    else return true;
  }
  return false;
}

export function safePhotoDataUrl(photo) {
  if (typeof photo !== "string" || photo.length < 16 || photo.length > 2_000_000) return null;
  const cleaned = photo.replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/=]+$/.test(cleaned)) return null;
  return `data:image/jpeg;base64,${cleaned}`;
}

export function avatarInitials(name) {
  const parts = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "";
  const first = [...parts[0]][0] ?? "";
  const second = parts.length > 1 ? ([...parts[parts.length - 1]][0] ?? "") : "";
  return (first + second).toUpperCase();
}

const CALL_STATES = new Set(["ringing", "dialing", "connecting", "active", "holding"]);

export class SimBridgeStore {
  sms = [];
  contacts = [];
  recents = [];
  contactsVersion = "";
  status = null;
  lists = { blocked: [], muted: [], system: false, err: null };
  net = null;
  netPending = null;
  ussdResult = null;
  ussdPending = false;
  finding = false;
  phoneToolError = null;
  selftest = null;
  selftestPending = false;
  syncing = false;
  lastSync = null;

  readUpTo = new Map();
  recentsSeenUpTo = null;
  drafts = new Map();
  threadSim = new Map();
  pendingRead = new Map();
  pendingSms = new Map();
  outbox = [];

  activeCalls = new Map();
  remoteCalls = [];
  callConnectedAt = new Map();
  callMuted = new Map();

  lastAudioStats = null;
  lastHostRoute = "notStarted";
  lastHostHelperRoute = "";
  linkLog = [];

  #smsIndex = new Map();
  #nameIndex = new Map();
  #photoIndex = new Map();
  #incomingContacts = [];
  #contactsPageStart = true;
  #pendingIds = { sms: [], calls: [] };

  log(event) {
    const now = new Date();
    const pad = (n, w = 2) => String(n).padStart(w, "0");
    const ts = `${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}.${pad(now.getMilliseconds(), 3)}`;
    this.linkLog.unshift(`${ts} ${event}`);
    if (this.linkLog.length > 400) this.linkLog.length = 400;
  }

  clear() {
    this.sms = [];
    this.contacts = [];
    this.recents = [];
    this.contactsVersion = "";
    this.status = null;
    this.lists = { blocked: [], muted: [], system: false, err: null };
    this.net = null;
    this.netPending = null;
    this.ussdResult = null;
    this.ussdPending = false;
    this.finding = false;
    this.phoneToolError = null;
    this.selftest = null;
    this.selftestPending = false;
    this.syncing = false;
    this.lastSync = null;
    this.readUpTo.clear();
    this.recentsSeenUpTo = null;
    this.drafts.clear();
    this.threadSim.clear();
    this.pendingRead.clear();
    this.pendingSms.clear();
    this.outbox = [];
    this.activeCalls.clear();
    this.remoteCalls = [];
    this.callConnectedAt.clear();
    this.callMuted.clear();
    this.lastAudioStats = null;
    this.lastHostRoute = "notStarted";
    this.lastHostHelperRoute = "";
    this.linkLog = [];
    this.#smsIndex.clear();
    this.#nameIndex.clear();
    this.#photoIndex.clear();
    this.#incomingContacts = [];
    this.#contactsPageStart = true;
    this.#pendingIds = { sms: [], calls: [] };
  }

  onLinkLost() {
    this.activeCalls.clear();
    this.remoteCalls = [];
    this.callConnectedAt.clear();
    this.callMuted.clear();
    this.#contactsPageStart = true;
    this.#incomingContacts = [];
    this.#pendingIds = { sms: [], calls: [] };
    this.pendingSms.clear();
    this.syncing = false;
    this.netPending = null;
    this.ussdPending = false;
    this.selftestPending = false;
  }

  syncPayload(full = false) {
    let maxSms = 0;
    for (const m of this.sms) if (m.id > 0 && m.id > maxSms) maxSms = m.id;
    let maxCalls = 0;
    for (const c of this.recents) if (c.id > maxCalls) maxCalls = c.id;
    return {
      sms: full ? 0 : maxSms,
      calls: full ? 0 : maxCalls,
      contacts: full ? "" : this.contactsVersion,
      codecs: ["pcm16"],
      client: { kind: "iphone-web", name: "iPhone Safari" },
    };
  }

  get sims() {
    return Array.isArray(this.status?.sims) ? this.status.sims : [];
  }

  get numberRegion() {
    const sims = this.sims;
    const def = sims.find(s => s.sub === this.status?.defaultSub && s.country) ?? sims.find(s => s.country);
    if (def?.country) return def.country;
    const loc = (navigator.language || "").split(/[-_]/)[1];
    return loc || "ir";
  }

  formatted(number) {
    return PhoneFormat.format(number, this.numberRegion);
  }

  nameFor(number) {
    const k = PhoneNumber.matchKey(number);
    return k ? (this.#nameIndex.get(k) ?? null) : null;
  }

  photoFor(number) {
    const k = PhoneNumber.matchKey(number);
    return k ? (this.#photoIndex.get(k) ?? null) : null;
  }

  displayName(number, unknownLabel = "Unknown") {
    const name = this.nameFor(number);
    if (name) return name;
    if (!number) return unknownLabel;
    return `\u2066${this.formatted(number)}\u2069`;
  }

  simName(sub, translate) {
    const sims = this.sims;
    if (sims.length <= 1 || sub == null) return null;
    const sim = sims.find(s => s.sub === sub);
    if (!sim) return null;
    return sim.name?.trim() ? sim.name : fmt(translate("simN"), sim.slot + 1);
  }

  isMuted(thread) {
    return Array.isArray(this.lists.muted) && this.lists.muted.includes(thread);
  }

  isBlocked(number) {
    const k = PhoneNumber.matchKey(number);
    return Boolean(k && Array.isArray(this.lists.blocked) && this.lists.blocked.some(n => PhoneNumber.matchKey(n) === k));
  }

  favourites() {
    return this.contacts.filter(c => c.starred);
  }

  conversations() {
    const byThread = new Map();
    for (const m of this.sms) {
      let arr = byThread.get(m.thread);
      if (!arr) { arr = []; byThread.set(m.thread, arr); }
      arr.push(m);
    }
    const out = [];
    for (const [thread, msgs] of byThread.entries()) {
      let last = msgs[0];
      for (const m of msgs) if (m.date >= last.date) last = m;
      const seen = this.readUpTo.get(thread) ?? 0;
      let unread = 0;
      for (const m of msgs) {
        if (m.box === 1 && !m.read && m.id > seen) unread++;
      }
      out.push({ thread, address: last.addr, last, unread });
    }
    return out.sort((a, b) => b.last.date - a.last.date);
  }

  unreadTotal() {
    return this.conversations().reduce((sum, c) => sum + c.unread, 0);
  }

  missedCount() {
    if (!this.recents.length) return 0;
    const seen = this.recentsSeenUpTo ?? this.recents.reduce((mx, r) => Math.max(mx, r.id), 0);
    if (seen === Number.MAX_SAFE_INTEGER) return 0;
    let count = 0;
    for (const r of this.recents) {
      if (r.type === 3 && r.id > seen && !this.isBlocked(r.num)) count++;
    }
    return count;
  }

  markRecentsSeen() {
    if (!this.recents.length) return false;
    const top = this.recents.reduce((mx, r) => Math.max(mx, r.id), 0);
    if ((this.recentsSeenUpTo ?? -1) < top) {
      this.recentsSeenUpTo = top;
      return true;
    }
    return false;
  }

  messages(thread) {
    return this.sms
      .filter(m => m.thread === thread)
      .sort((a, b) => (a.date - b.date) || (a.id - b.id));
  }

  threadFor(address) {
    const key = PhoneNumber.matchKey(address);
    if (!key) return null;
    for (let i = this.sms.length - 1; i >= 0; i--) {
      if (PhoneNumber.matchKey(this.sms[i].addr) === key) return this.sms[i].thread;
    }
    return null;
  }

  draft(address) {
    return this.drafts.get(PhoneNumber.matchKey(address)) ?? "";
  }

  setDraft(text, address) {
    const k = PhoneNumber.matchKey(address);
    if (!k) return;
    if (text) this.drafts.set(k, text);
    else this.drafts.delete(k);
  }

  preferredSim(address) {
    const k = PhoneNumber.matchKey(address);
    return (k && this.threadSim.get(k)) ?? this.status?.defaultSub ?? this.sims[0]?.sub ?? null;
  }

  setPreferredSim(sub, address) {
    const k = PhoneNumber.matchKey(address);
    if (k) this.threadSim.set(k, sub);
  }

  addLocalSmsPlaceholder(to, body, sub) {
    const now = Date.now();
    let minNeg = 0;
    for (const m of this.sms) if (m.id < minNeg) minNeg = m.id;
    const localId = -Math.max(now, (-minNeg) + 1);
    const existingThread = this.threadFor(to);
    const key = PhoneNumber.matchKey(to);
    let hash = 0;
    for (let i = 0; i < key.length; i++) hash = ((hash * 31) + key.charCodeAt(i)) | 0;
    const thread = existingThread ?? -(Math.abs(hash % 900_000) + 1);
    const placeholder = { id: localId, thread, addr: to, body, date: now, box: 4, read: true, sub };
    this.sms.push(placeholder);
    this.#smsIndex.set(localId, this.sms.length - 1);
    this.setDraft("", to);
    return placeholder;
  }

  applyDeletedSms(ids, thread) {
    const gone = new Set(ids ?? []);
    this.sms = this.sms.filter(m => !gone.has(m.id) && (thread == null || m.thread !== thread));
    this.#rebuildSmsIndex();
    if (thread != null) this.readUpTo.delete(thread);
  }

  #rebuildSmsIndex() {
    this.#smsIndex.clear();
    for (let i = 0; i < this.sms.length; i++) this.#smsIndex.set(this.sms[i].id, i);
  }

  #rebuildContactIndex() {
    this.#nameIndex.clear();
    this.#photoIndex.clear();
    for (const c of this.contacts) {
      const safePhoto = safePhotoDataUrl(c.photo);
      for (const p of c.phones ?? []) {
        const k = PhoneNumber.matchKey(p.n);
        if (!k) continue;
        this.#nameIndex.set(k, c.name);
        if (safePhoto) this.#photoIndex.set(k, safePhoto);
      }
    }
  }

  #mergeSms(items) {
    if (!Array.isArray(items) || !items.length) return {};
    if (this.#smsIndex.size !== this.sms.length) this.#rebuildSmsIndex();
    let replacedThread = null;
    for (const m of items) {
      const idx = this.#smsIndex.get(m.id);
      if (idx !== undefined) this.sms[idx] = m;
      else {
        this.#smsIndex.set(m.id, this.sms.length);
        this.sms.push(m);
      }
    }
    if (this.sms.some(m => m.id < 0)) {
      const outgoing = items.filter(m => m.box !== 1);
      if (outgoing.length) {
        this.sms = this.sms.filter(p => {
          if (p.id >= 0) return true;
          const real = outgoing.find(r =>
            r.date >= p.date - 120_000 &&
            PhoneNumber.matchKey(r.addr) === PhoneNumber.matchKey(p.addr) &&
            r.body === p.body,
          );
          if (!real) return true;
          if (p.thread !== real.thread) replacedThread = { from: p.thread, to: real.thread };
          return false;
        });
        this.#rebuildSmsIndex();
      }
    }
    return { replacedThread };
  }

  #updateCall(info) {
    if (typeof info?.cid !== "string" || !info.cid) return;
    if (CALL_STATES.has(info.state)) {
      const prev = this.activeCalls.get(info.cid);
      this.activeCalls.set(info.cid, {
        cid: info.cid,
        num: info.num ?? prev?.num ?? "",
        name: info.name ?? prev?.name ?? null,
        state: info.state,
        dir: info.dir ?? prev?.dir ?? "out",
        sub: info.sub ?? prev?.sub ?? null,
        hold: Boolean(info.hold),
        elsewhere: info.elsewhere === true,
        at: info.where ?? info.at ?? prev?.at ?? null,
      });
      if (info.state === "active" && !this.callConnectedAt.has(info.cid)) {
        this.callConnectedAt.set(info.cid, Date.now());
      }
    } else if (info.state === "ended") {
      this.activeCalls.delete(info.cid);
      this.callConnectedAt.delete(info.cid);
      this.callMuted.delete(info.cid);
    }
    this.remoteCalls = [...this.activeCalls.values()].filter(c => c.elsewhere);
  }

  handleControl(msg) {
    const { t, b, re } = msg ?? {};
    const events = { type: t };
    switch (t) {
      case "status":
        this.status = b ?? null;
        if (typeof b?.ringer === "string") this.status.ringer = b.ringer;
        break;
      case "sms.batch": {
        const res = this.#mergeSms(b?.items ?? []);
        events.replacedThread = res.replacedThread ?? null;
        if (!b?.more) {
          this.syncing = false;
          this.lastSync = new Date();
          const old = Date.now() - 120_000;
          const waiting = new Set([...this.pendingSms.values()].map(p => p.id));
          for (const m of this.sms) {
            if (m.id < 0 && m.box === 4 && m.date < old && !waiting.has(m.id)) m.box = 5;
          }
        }
        break;
      }
      case "sms.new":
        if (b?.item) {
          const res = this.#mergeSms([b.item]);
          events.replacedThread = res.replacedThread ?? null;
          events.newSms = b.item;
        }
        break;
      case "sms.read":
        if (typeof b?.thread === "number" && typeof b?.upTo === "number") {
          if ((this.readUpTo.get(b.thread) ?? 0) < b.upTo) this.readUpTo.set(b.thread, b.upTo);
        }
        break;
      case "sms.unread": {
        const ids = Array.isArray(b?.ids) ? b.ids : [];
        const all = b?.all !== false;
        const unreadSet = new Set(ids);
        let minId = Infinity;
        for (const id of ids) if (id < minId) minId = id;
        for (const m of this.sms) {
          if (m.box === 1 && !m.read && m.id > 0) {
            if (!unreadSet.has(m.id) && (all || m.id >= minId)) m.read = true;
          }
        }
        break;
      }
      case "sms.result": {
        const p = re != null ? this.pendingSms.get(re) : null;
        if (p) {
          const idx = this.#smsIndex.get(p.id);
          if (idx !== undefined && this.sms[idx]) this.sms[idx].box = b?.ok ? 2 : 5;
          if (b?.state !== "sent") this.pendingSms.delete(re);
          if (!b?.ok) events.error = b?.err || "messageNotSent";
        }
        break;
      }
      case "sms.deleted":
        if (b?.ok) this.applyDeletedSms(b.ids ?? [], b.thread ?? null);
        else { events.error = b?.err || "notDeleted"; events.resync = true; }
        break;
      case "calls.deleted":
        if (b?.ok) {
          if (b.all) this.recents = [];
          else {
            const gone = new Set(b.ids ?? []);
            this.recents = this.recents.filter(r => !gone.has(r.id));
          }
        } else { events.error = b?.err || "notDeleted"; events.resync = true; }
        break;
      case "lists":
        if (b?.err) events.rawError = b.err;
        this.lists = {
          blocked: Array.isArray(b?.blocked) ? b.blocked : [],
          muted: Array.isArray(b?.muted) ? b.muted : [],
          system: Boolean(b?.system),
          err: b?.err ?? null,
        };
        break;
      case "sync.ids": {
        if (Array.isArray(b?.sms)) this.#pendingIds.sms.push(...b.sms);
        if (Array.isArray(b?.calls)) this.#pendingIds.calls.push(...b.calls);
        if (b?.more) break;
        const { sms: smsRanges, calls: callRanges } = this.#pendingIds;
        this.#pendingIds = { sms: [], calls: [] };
        this.sms = this.sms.filter(m => m.id <= 0 || syncIdsContains(smsRanges, m.id));
        this.#rebuildSmsIndex();
        this.recents = this.recents.filter(r => syncIdsContains(callRanges, r.id));
        break;
      }
      case "contacts.batch": {
        if (b?.full && this.#contactsPageStart) this.#incomingContacts = [];
        this.#contactsPageStart = !b?.more;
        if (Array.isArray(b?.items)) this.#incomingContacts.push(...b.items);
        if (!b?.more) {
          this.contacts = this.#incomingContacts.sort((a, b2) => String(a.name ?? "").localeCompare(String(b2.name ?? "")));
          this.contactsVersion = typeof b?.version === "string" ? b.version : "";
          this.#incomingContacts = [];
          this.#rebuildContactIndex();
        }
        break;
      }
      case "contact.result":
        if (!b?.ok) events.error = b?.err || "contactNotSaved";
        events.resync = true;
        break;
      case "calls.batch": {
        if (this.recentsSeenUpTo == null) {
          this.recentsSeenUpTo = this.recents.length
            ? this.recents.reduce((mx, r) => Math.max(mx, r.id), 0)
            : Number.MAX_SAFE_INTEGER;
        }
        const byId = new Map(this.recents.map(r => [r.id, r]));
        for (const c of b?.items ?? []) byId.set(c.id, c);
        this.recents = [...byId.values()].sort((a, b2) => b2.date - a.date).slice(0, 3000);
        if (this.recentsSeenUpTo === Number.MAX_SAFE_INTEGER && !b?.more) {
          this.recentsSeenUpTo = this.recents.reduce((mx, r) => Math.max(mx, r.id), 0);
        }
        break;
      }
      case "call.list": {
        const incomingIds = new Set();
        const oldCount = this.activeCalls.size;
        this.activeCalls.clear();
        for (const c of b?.calls ?? []) {
          this.#updateCall(c);
          if (c?.cid) incomingIds.add(c.cid);
        }
        for (const cid of [...this.callConnectedAt.keys()]) if (!incomingIds.has(cid)) this.callConnectedAt.delete(cid);
        for (const cid of [...this.callMuted.keys()]) if (!incomingIds.has(cid)) this.callMuted.delete(cid);
        this.remoteCalls = [...this.activeCalls.values()].filter(c => c.elsewhere);
        events.callsChanged = true;
        events.hadCalls = oldCount > 0;
        break;
      }
      case "call.state":
        this.#updateCall(b);
        events.callsChanged = true;
        break;
      case "call.dialed":
        events.dialed = b;
        break;
      case "net.state":
        if (b?.data == null && this.net) {
          this.net = { ...this.net, err: b?.err ?? null };
          if (typeof b?.share === "boolean") this.net.share = b.share;
          if (b?.proxy) this.net.proxy = b.proxy;
        } else {
          this.net = b ?? null;
        }
        if (re != null) this.netPending = null;
        break;
      case "ussd.result":
        this.ussdResult = b ?? null;
        this.ussdPending = false;
        break;
      case "phone.finding":
        this.finding = Boolean(b?.on);
        this.phoneToolError = b?.err ?? null;
        break;
      case "ringer.result":
        if (b?.mode && this.status) this.status.ringer = b.mode;
        this.phoneToolError = b?.err ?? null;
        break;
      case "selftest.result":
        this.selftest = b ?? null;
        this.selftestPending = false;
        break;
      case "audio.stats":
        this.lastAudioStats = b ?? null;
        if (typeof b?.summary === "string") this.log(`call audio: ${b.summary}`);
        events.audioStats = b;
        break;
      default:
        events.handled = false;
        return events;
    }
    events.handled = true;
    return events;
  }
}
