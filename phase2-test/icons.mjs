const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(tag, attrs = {}, children = []) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  for (const child of children) {
    if (child) node.appendChild(child);
  }
  return node;
}

/** Exact vector version of iOS `SimBridgeEmblem` from MashhadTheme.swift */
export function createEmblem(size = 52) {
  const svg = svgEl("svg", {
    width: size,
    height: size,
    viewBox: "0 0 100 100",
    "aria-hidden": "true",
    class: "emblem",
  }, [
    // Outer card frame
    svgEl("rect", {
      x: 1, y: 1, width: 98, height: 98, rx: 24,
      fill: "#FAF9F6", stroke: "#C7AA78", "stroke-width": 1.8,
    }),
    // Left phone (Android SIM host silhouette) offset (-17, -4) -> center (33, 46), size 28x48
    svgEl("rect", {
      x: 19, y: 22, width: 28, height: 48, rx: 7,
      fill: "#F4EFE8", stroke: "#1C1C1E", "stroke-width": 2.2,
    }),
    // Right phone (iPhone companion silhouette) offset (+17, +4) -> center (67, 54), size 28x48
    svgEl("rect", {
      x: 53, y: 30, width: 28, height: 48, rx: 7,
      fill: "#FFFFFF", stroke: "#1C1C1E", "stroke-width": 2.2,
    }),
    // Center bridge pill (26x11)
    svgEl("rect", {
      x: 37, y: 44.5, width: 26, height: 11, rx: 5.5,
      fill: "#FFFFFF", stroke: "#C7AA78", "stroke-width": 1.5,
    }),
    // Line-art Bezier wave
    svgEl("path", {
      d: "M 34 50 C 44 43, 56 57, 66 50",
      fill: "none", stroke: "#9B7336", "stroke-width": 2.5, "stroke-linecap": "round",
    }),
  ]);
  return svg;
}

const ICONS = {
  clock: () => [
    svgEl("circle", { cx: 12, cy: 12, r: 9 }),
    svgEl("polyline", { points: "12 7 12 12 15.5 14" }),
  ],
  contacts: () => [
    svgEl("circle", { cx: 12, cy: 12, r: 9 }),
    svgEl("circle", { cx: 12, cy: 9.5, r: 3 }),
    svgEl("path", { d: "M 6.8 18.4 C 8 15.8 16 15.8 17.2 18.4" }),
  ],
  keypad: () => [
    ...[6, 12, 18].flatMap(cy => [6, 12, 18].map(cx => svgEl("circle", { cx, cy, r: 1.5, fill: "currentColor", stroke: "none" }))),
  ],
  messages: () => [
    svgEl("path", { d: "M 4 11.5 C 4 7.3 7.6 4.5 12 4.5 C 16.4 4.5 20 7.3 20 11.5 C 20 15.7 16.4 18.5 12 18.5 C 10.7 18.5 9.4 18.2 8.2 17.7 L 4.3 19.3 L 5.4 15.7 C 4.5 14.5 4 13.1 4 11.5 Z" }),
  ],
  settings: () => [
    svgEl("circle", { cx: 12, cy: 12, r: 3 }),
    svgEl("path", { d: "M 19.4 15 a 1.65 1.65 0 0 0 .33 1.82 l .06 .06 a 2 2 0 1 1 -2.83 2.83 l -.06 -.06 a 1.65 1.65 0 0 0 -1.82 -.33 a 1.65 1.65 0 0 0 -1 1.51 V 21 a 2 2 0 0 1 -4 0 v -.09 a 1.65 1.65 0 0 0 -1 -1.51 a 1.65 1.65 0 0 0 -1.82 .33 l -.06 .06 a 2 2 0 1 1 -2.83 -2.83 l .06 -.06 a 1.65 1.65 0 0 0 .33 -1.82 a 1.65 1.65 0 0 0 -1.51 -1 H 3 a 2 2 0 0 1 0 -4 h .09 a 1.65 1.65 0 0 0 1.51 -1 a 1.65 1.65 0 0 0 -.33 -1.82 l -.06 -.06 a 2 2 0 1 1 2.83 -2.83 l .06 .06 a 1.65 1.65 0 0 0 1.82 .33 H 9 a 1.65 1.65 0 0 0 1 -1.51 V 3 a 2 2 0 0 1 4 0 v .09 a 1.65 1.65 0 0 0 1 1.51 a 1.65 1.65 0 0 0 1.82 -.33 l .06 -.06 a 2 2 0 1 1 2.83 2.83 l -.06 .06 a 1.65 1.65 0 0 0 -.33 1.82 V 9 a 1.65 1.65 0 0 0 1.51 1 H 21 a 2 2 0 0 1 0 4 h -.09 a 1.65 1.65 0 0 0 -1.51 1 Z" }),
  ],
  phone: () => [
    svgEl("path", { d: "M 6.5 4.2 L 9.4 4.2 L 10.6 7.8 L 8.6 9.4 C 9.8 11.8 12.2 14.2 14.6 15.4 L 16.2 13.4 L 19.8 14.6 L 19.8 17.5 C 19.8 18.8 18.7 19.8 17.4 19.7 C 10.1 19.1 4.9 13.9 4.3 6.6 C 4.2 5.3 5.2 4.2 6.5 4.2 Z" }),
  ],
  phoneFill: () => [
    svgEl("path", { fill: "currentColor", stroke: "none", d: "M 6.5 4.2 L 9.4 4.2 L 10.6 7.8 L 8.6 9.4 C 9.8 11.8 12.2 14.2 14.6 15.4 L 16.2 13.4 L 19.8 14.6 L 19.8 17.5 C 19.8 18.8 18.7 19.8 17.4 19.7 C 10.1 19.1 4.9 13.9 4.3 6.6 C 4.2 5.3 5.2 4.2 6.5 4.2 Z" }),
  ],
  phoneDown: () => [
    svgEl("path", { fill: "currentColor", stroke: "none", d: "M 3.2 14.3 C 8.3 9.7 15.7 9.7 20.8 14.3 L 21.8 15.3 C 22.3 15.8 22.3 16.7 21.7 17.2 L 19.7 18.7 C 19.1 19.1 18.3 19.0 17.8 18.5 L 16.3 16.6 C 14.9 15.9 9.1 15.9 7.7 16.6 L 6.2 18.5 C 5.7 19.0 4.9 19.1 4.3 18.7 L 2.3 17.2 C 1.7 16.7 1.7 15.8 2.2 15.3 Z" }),
  ],
  phoneIn: () => [
    svgEl("path", { d: "M 6.5 4.2 L 9.4 4.2 L 10.6 7.8 L 8.6 9.4 C 9.8 11.8 12.2 14.2 14.6 15.4 L 16.2 13.4 L 19.8 14.6 L 19.8 17.5 C 19.8 18.8 18.7 19.8 17.4 19.7 C 10.1 19.1 4.9 13.9 4.3 6.6 C 4.2 5.3 5.2 4.2 6.5 4.2 Z" }),
    svgEl("polyline", { points: "14 4 14 9 19 9" }),
    svgEl("line", { x1: 14, y1: 9, x2: 20, y2: 3 }),
  ],
  phoneOut: () => [
    svgEl("path", { d: "M 6.5 4.2 L 9.4 4.2 L 10.6 7.8 L 8.6 9.4 C 9.8 11.8 12.2 14.2 14.6 15.4 L 16.2 13.4 L 19.8 14.6 L 19.8 17.5 C 19.8 18.8 18.7 19.8 17.4 19.7 C 10.1 19.1 4.9 13.9 4.3 6.6 C 4.2 5.3 5.2 4.2 6.5 4.2 Z" }),
    svgEl("polyline", { points: "15 3 20 3 20 8" }),
    svgEl("line", { x1: 14, y1: 9, x2: 20, y2: 3 }),
  ],
  phoneMissed: () => [
    svgEl("path", { d: "M 3.5 14.5 C 8.5 10 15.5 10 20.5 14.5 L 18.5 17 L 15.5 15.4 C 13.3 14.7 10.7 14.7 8.5 15.4 L 5.5 17 Z" }),
    svgEl("polyline", { points: "14 4 14 8.5 18.5 8.5" }),
    svgEl("line", { x1: 14, y1: 8.5, x2: 19.5, y2: 3 }),
  ],
  mic: () => [
    svgEl("rect", { x: 9, y: 3, width: 6, height: 11, rx: 3 }),
    svgEl("path", { d: "M 5 11 A 7 7 0 0 0 19 11" }),
    svgEl("line", { x1: 12, y1: 18, x2: 12, y2: 21 }),
    svgEl("line", { x1: 9, y1: 21, x2: 15, y2: 21 }),
  ],
  micOff: () => [
    svgEl("rect", { x: 9, y: 3, width: 6, height: 11, rx: 3 }),
    svgEl("path", { d: "M 5 11 A 7 7 0 0 0 19 11" }),
    svgEl("line", { x1: 12, y1: 18, x2: 12, y2: 21 }),
    svgEl("line", { x1: 4, y1: 4, x2: 20, y2: 20 }),
  ],
  pause: () => [
    svgEl("line", { x1: 9, y1: 5, x2: 9, y2: 19, "stroke-width": 2.4 }),
    svgEl("line", { x1: 15, y1: 5, x2: 15, y2: 19, "stroke-width": 2.4 }),
  ],
  speaker: () => [
    svgEl("polygon", { points: "5 9 9 9 14 5 14 19 9 15 5 15" }),
    svgEl("path", { d: "M 17 8.5 A 5 5 0 0 1 17 15.5" }),
    svgEl("path", { d: "M 19.5 6 A 8.5 8.5 0 0 1 19.5 18" }),
  ],
  qr: () => [
    svgEl("rect", { x: 3.5, y: 3.5, width: 6.5, height: 6.5, rx: 1 }),
    svgEl("rect", { x: 14, y: 3.5, width: 6.5, height: 6.5, rx: 1 }),
    svgEl("rect", { x: 3.5, y: 14, width: 6.5, height: 6.5, rx: 1 }),
    svgEl("path", { d: "M 14 14 H 17 V 17 H 14 Z M 17.5 17.5 H 20.5 V 20.5 H 17.5 Z M 14 20.5 H 16" }),
  ],
  copy: () => [
    svgEl("rect", { x: 8, y: 8, width: 12, height: 12, rx: 2 }),
    svgEl("path", { d: "M 16 8 V 5 A 1.5 1.5 0 0 0 14.5 3.5 H 5 A 1.5 1.5 0 0 0 3.5 5 V 14.5 A 1.5 1.5 0 0 0 5 16 H 8" }),
  ],
  paste: () => [
    svgEl("rect", { x: 5, y: 5, width: 14, height: 16, rx: 2 }),
    svgEl("path", { d: "M 9 5 V 3.5 H 15 V 5" }),
  ],
  backspace: () => [
    svgEl("path", { d: "M 9 6 H 20 A 1.5 1.5 0 0 1 21.5 7.5 V 16.5 A 1.5 1.5 0 0 1 20 18 H 9 L 3.5 12 Z" }),
    svgEl("line", { x1: 11.5, y1: 9.5, x2: 16.5, y2: 14.5 }),
    svgEl("line", { x1: 16.5, y1: 9.5, x2: 11.5, y2: 14.5 }),
  ],
  chevronDown: () => [svgEl("polyline", { points: "6 9 12 15 18 9" })],
  chevronRight: () => [svgEl("polyline", { points: "9 6 15 12 9 18" })],
  chevronLeft: () => [svgEl("polyline", { points: "15 6 9 12 15 18" })],
  arrowUp: () => [
    svgEl("line", { x1: 12, y1: 18, x2: 12, y2: 6 }),
    svgEl("polyline", { points: "7 11 12 6 17 11" }),
  ],
  plus: () => [
    svgEl("line", { x1: 12, y1: 5, x2: 12, y2: 19 }),
    svgEl("line", { x1: 5, y1: 12, x2: 19, y2: 12 }),
  ],
  compose: () => [
    svgEl("path", { d: "M 12 4.5 H 6.5 A 2 2 0 0 0 4.5 6.5 V 17.5 A 2 2 0 0 0 6.5 19.5 H 17.5 A 2 2 0 0 0 19.5 17.5 V 12" }),
    svgEl("path", { d: "M 18.5 3.5 L 20.5 5.5 L 12.5 13.5 L 9.5 14.5 L 10.5 11.5 Z" }),
  ],
  search: () => [
    svgEl("circle", { cx: 10.5, cy: 10.5, r: 6.5 }),
    svgEl("line", { x1: 15.5, y1: 15.5, x2: 20, y2: 20 }),
  ],
  trash: () => [
    svgEl("polyline", { points: "4 7 20 7" }),
    svgEl("path", { d: "M 9 7 V 4.5 H 15 V 7" }),
    svgEl("path", { d: "M 6.5 7 L 7.5 19.5 H 16.5 L 17.5 7" }),
  ],
  star: () => [
    svgEl("polygon", { points: "12 3 14.8 8.7 21 9.6 16.5 14 17.6 20.2 12 17.3 6.4 20.2 7.5 14 3 9.6 9.2 8.7" }),
  ],
  starFill: () => [
    svgEl("polygon", { fill: "currentColor", points: "12 3 14.8 8.7 21 9.6 16.5 14 17.6 20.2 12 17.3 6.4 20.2 7.5 14 3 9.6 9.2 8.7" }),
  ],
  bell: () => [
    svgEl("path", { d: "M 18 16 V 11 A 6 6 0 0 0 6 11 V 16 L 4 18 H 20 Z" }),
    svgEl("path", { d: "M 10 20 A 2 2 0 0 0 14 20" }),
  ],
  bellOff: () => [
    svgEl("path", { d: "M 18 16 V 11 A 6 6 0 0 0 6 11 V 16 L 4 18 H 20 Z" }),
    svgEl("path", { d: "M 10 20 A 2 2 0 0 0 14 20" }),
    svgEl("line", { x1: 4, y1: 4, x2: 20, y2: 20 }),
  ],
  handRaised: () => [
    svgEl("path", { d: "M 7 13 V 7.5 A 1 1 0 0 1 9 7.5 V 11 M 9 11 V 5 A 1 1 0 0 1 11 5 V 11 M 11 11 V 4.5 A 1 1 0 0 1 13 4.5 V 11 M 13 11 V 6 A 1 1 0 0 1 15 6 V 13 L 17 11.5 A 1.2 1.2 0 0 1 18.8 13.2 L 15.5 18 A 4.5 4.5 0 0 1 7 15.8 Z" }),
  ],
  ellipsis: () => [
    svgEl("circle", { cx: 6, cy: 12, r: 1.5, fill: "currentColor", stroke: "none" }),
    svgEl("circle", { cx: 12, cy: 12, r: 1.5, fill: "currentColor", stroke: "none" }),
    svgEl("circle", { cx: 18, cy: 12, r: 1.5, fill: "currentColor", stroke: "none" }),
  ],
  simcard: () => [
    svgEl("path", { d: "M 6 3.5 H 14.5 L 18.5 7.5 V 19 A 1.5 1.5 0 0 1 17 20.5 H 6 A 1.5 1.5 0 0 1 4.5 19 V 5 A 1.5 1.5 0 0 1 6 3.5 Z" }),
    svgEl("rect", { x: 8, y: 11.5, width: 7, height: 5.5, rx: 1 }),
  ],
  battery: () => [
    svgEl("rect", { x: 3, y: 7, width: 16, height: 10, rx: 2 }),
    svgEl("line", { x1: 21, y1: 10, x2: 21, y2: 14, "stroke-width": 2.2 }),
  ],
  shield: () => [
    svgEl("path", { d: "M 12 3 L 19 6 V 11.5 C 19 16 15.8 19.4 12 21 C 8.2 19.4 5 16 5 11.5 V 6 Z" }),
  ],
  stethoscope: () => [
    svgEl("path", { d: "M 6 4 V 9 A 4 4 0 0 0 14 9 V 4" }),
    svgEl("path", { d: "M 10 13 V 16 A 4 4 0 0 0 18 16 V 12" }),
    svgEl("circle", { cx: 18, cy: 10.5, r: 1.5 }),
  ],
  info: () => [
    svgEl("circle", { cx: 12, cy: 12, r: 9 }),
    svgEl("line", { x1: 12, y1: 11, x2: 12, y2: 16 }),
    svgEl("circle", { cx: 12, cy: 8, r: 0.9, fill: "currentColor", stroke: "none" }),
  ],
  refresh: () => [
    svgEl("path", { d: "M 20 11 A 8 8 0 1 0 18.3 16.5" }),
    svgEl("polyline", { points: "20 5 20 11 14 11" }),
  ],
  xmark: () => [
    svgEl("line", { x1: 6, y1: 6, x2: 18, y2: 18 }),
    svgEl("line", { x1: 18, y1: 6, x2: 6, y2: 18 }),
  ],
  check: () => [
    svgEl("polyline", { points: "5 12.5 10 17 19 7" }),
  ],
  warning: () => [
    svgEl("path", { d: "M 12 4 L 21 19.5 H 3 Z" }),
    svgEl("line", { x1: 12, y1: 10, x2: 12, y2: 14 }),
    svgEl("circle", { cx: 12, cy: 17, r: 0.8, fill: "currentColor", stroke: "none" }),
  ],
  swap: () => [
    svgEl("polyline", { points: "7 16 3 12 7 8" }),
    svgEl("polyline", { points: "17 8 21 12 17 16" }),
    svgEl("line", { x1: 4, y1: 12, x2: 20, y2: 12 }),
  ],
  user: () => [
    svgEl("circle", { cx: 12, cy: 8.5, r: 3.5 }),
    svgEl("path", { d: "M 5 19.5 C 6.5 15.5 17.5 15.5 19 19.5" }),
  ],
};

export function icon(name, size = 18, className = "") {
  const fn = ICONS[name] ?? ICONS.info;
  return svgEl("svg", {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": 1.85,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
    class: `ico ${className}`.trim(),
  }, fn());
}

export function signalBars(level = 0, ariaLabel = "") {
  const wrap = document.createElement("span");
  wrap.className = "signal-bars";
  if (ariaLabel) wrap.setAttribute("aria-label", ariaLabel);
  for (let i = 0; i < 4; i++) {
    const bar = document.createElement("i");
    bar.className = i < level ? "on" : "off";
    bar.style.setProperty("--bar", String(i + 1));
    wrap.appendChild(bar);
  }
  return wrap;
}
