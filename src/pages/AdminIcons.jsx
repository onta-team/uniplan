// Biểu tượng nét mảnh cho ONTA Admin (SVG nội tuyến, không tải thư viện ngoài).
const C = (cx, cy, r) => ({ c: [cx, cy, r] });
const R = (x, y, w, h, rx = 2) => ({ r: [x, y, w, h, rx] });
const I = {
  home: ["M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"],
  grid: [R(3, 3, 7, 7), R(14, 3, 7, 7), R(3, 14, 7, 7), R(14, 14, 7, 7)],
  activity: ["M3 12h4l3-8 4 16 3-8h4"],
  bell: ["M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9", "M10 21h4"],
  users: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", C(9, 7, 4), "M22 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75"],
  user: [C(12, 8, 4), "M4 21v-1a6 6 0 0 1 12 0v1"],
  userx: [C(9, 8, 4), "M2 21v-1a6 6 0 0 1 12 0v1", "M17 8l5 5", "M22 8l-5 5"],
  eye: ["M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z", C(12, 12, 3)],
  layers: ["M12 2 2 7l10 5 10-5-10-5z", "M2 17l10 5 10-5", "M2 12l10 5 10-5"],
  alert: ["M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z", "M12 9v4", "M12 17h.01"],
  file: ["M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z", "M14 2v6h6", "M8 13h8", "M8 17h5"],
  image: [R(3, 3, 18, 18), C(8.5, 8.5, 1.5), "M21 15l-5-5L5 21"],
  help: [C(12, 12, 10), "M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3", "M12 17h.01"],
  chart: ["M3 3v18h18", "M7 16v-4", "M12 16V8", "M17 16v-7"],
  funnel: ["M22 3H2l8 9.46V19l4 2v-8.54z"],
  refresh: ["M21 12a9 9 0 1 1-3-6.7L21 8", "M21 3v5h-5"],
  server: [R(2, 3, 20, 7), R(2, 14, 20, 7), "M6 6.5h.01", "M6 17.5h.01"],
  bug: ["M8 9h8v7a4 4 0 0 1-8 0z", "M12 9V6", "M9 4l1.5 2", "M15 4l-1.5 2", "M4 13h4", "M16 13h4", "M5 19l3-2", "M19 19l-3-2"],
  mail: [R(2, 4, 20, 16), "M22 6l-10 7L2 6"],
  rocket: ["M5 15c-1 1-1.5 4-1.5 4s3-.5 4-1.5", "M9 12a12 12 0 0 1 11-9 12 12 0 0 1-9 11z", "M9 12H5l2-4h4", "M12 15v4l4-2v-4"],
  db: ["M3 5c0 1.7 4 3 9 3s9-1.3 9-3-4-3-9-3-9 1.3-9 3z", "M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5", "M3 12c0 1.7 4 3 9 3s9-1.3 9-3"],
  shield: ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"],
  shieldok: ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z", "M9 12l2 2 4-4"],
  key: [C(7.5, 15.5, 5.5), "M11.5 11.5 21 2", "M15.5 7.5l3 3", "M18 5l2 2"],
  list: ["M8 6h13", "M8 12h13", "M8 18h13", "M3 6h.01", "M3 12h.01", "M3 18h.01"],
  gear: [C(12, 12, 3), "M12 2v3", "M12 19v3", "M4.2 4.2l2.1 2.1", "M17.7 17.7l2.1 2.1", "M2 12h3", "M19 12h3", "M4.2 19.8l2.1-2.1", "M17.7 6.3l2.1-2.1"],
  info: [C(12, 12, 10), "M12 16v-4", "M12 8h.01"],
  link: ["M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7", "M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"],
  sliders: ["M4 21v-7", "M4 10V3", "M12 21v-9", "M12 8V3", "M20 21v-5", "M20 12V3", "M1 14h6", "M9 8h6", "M17 16h6"],
  tool: ["M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"],
  palette: ["M12 22a10 10 0 1 1 10-10c0 2-2 3-4 3h-2a2 2 0 0 0-1 3.7A2 2 0 0 1 12 22z", C(7.5, 10.5, 1), C(12, 7, 1), C(16.5, 10.5, 1)],
  card: [R(2, 5, 20, 14), "M2 10h20"],
  headset: ["M3 18v-6a9 9 0 0 1 18 0v6", "M21 19a2 2 0 0 1-2 2h-1v-6h3z", "M3 19a2 2 0 0 0 2 2h1v-6H3z"],
  clock: [C(12, 12, 10), "M12 6v6l4 2"],
  globe: [C(12, 12, 10), "M2 12h20", "M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20z"],
  pie: ["M21.2 15.9A10 10 0 1 1 8 2.8", "M22 12A10 10 0 0 0 12 2v10z"],
  trend: ["M23 6l-9.5 9.5-5-5L1 18", "M17 6h6v6"],
  building: ["M3 21h18", "M5 21V7l8-4v18", "M19 21V11l-6-4", "M9 9h.01", "M9 13h.01", "M9 17h.01"],
  coins: [C(8, 8, 6), "M18.1 10.4A6 6 0 1 1 10.3 18", "M7 6h1v4", "M16.7 13.9l.7.7-2.8 2.8"],
  search: [C(11, 11, 8), "M21 21l-4.3-4.3"],
  chevron: ["M6 9l6 6 6-6"],
  chevronR: ["M9 6l6 6-6 6"],
  check: [C(12, 12, 10), "M8 12l3 3 5-6"],
  heart: ["M3 12h4l2-5 4 10 2-5h6"],
  megaphone: ["M3 11v2a1 1 0 0 0 1 1h3l5 4V6L7 10H4a1 1 0 0 0-1 1z", "M16 9a4 4 0 0 1 0 6", "M19 6a8 8 0 0 1 0 12"],
  usercheck: [C(9, 8, 4), "M2 21v-1a6 6 0 0 1 12 0v1", "M16 11l2 2 4-4"],
  lock: [R(4, 11, 16, 10), "M8 11V7a4 4 0 0 1 8 0v4"]
};
export function Ic({ n, size = 18, className = "", stroke = 1.8 }) {
  const parts = I[n] || I.info;
  return (
    <svg className={`aic ${className}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {parts.map((p, i) => (typeof p === "string" ? <path key={i} d={p} /> : p.c ? <circle key={i} cx={p.c[0]} cy={p.c[1]} r={p.c[2]} /> : <rect key={i} x={p.r[0]} y={p.r[1]} width={p.r[2]} height={p.r[3]} rx={p.r[4]} />))}
    </svg>
  );
}
/** Biểu tượng cho từng mục menu Admin. */
export const NAV_ICON = {
  overview: "home", live: "activity", actions: "bell",
  users: "user", sessions: "clock", spaces: "building", billing: "card", support: "headset", educators: "usercheck",
  cms_pages: "file", cms_faq: "help", cms_notices: "megaphone", media: "image",
  growth: "trend", behavior: "globe", journey: "funnel", features: "pie", retention: "refresh", ws_analytics: "layers", reports: "coins",
  monitor: "server", errors: "bug", notify: "mail", releases: "rocket", resources: "db",
  roles: "key", security: "shield", audit: "list", data: "shieldok",
  set_brand: "palette", set_seo: "globe", set_auth: "link", set_plans: "sliders", set_ops: "tool"
};
export const GROUP_ICON = ["grid", "users", "file", "chart", "server", "shield", "gear"];
