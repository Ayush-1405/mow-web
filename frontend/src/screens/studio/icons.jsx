// Mood Design Studio — original line icons (24 x 24, stroke = currentColor).
import React from "react";

const P = {
  line: <path d="M4 19 L20 5" />,
  pline: <path d="M3 18 L9 8 L14 15 L21 5" />,
  circle: <circle cx="12" cy="12" r="7.5" />,
  arc: <path d="M4 17 A9 9 0 0 1 20 17" />,
  rect: <rect x="4" y="6" width="16" height="12" />,
  move: <path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3" />,
  copy: <><rect x="8" y="8" width="11" height="11" /><path d="M5 15V5h10" /></>,
  rotate: <><path d="M19 12a7 7 0 1 1-2.05-4.95" /><path d="M19 4v4h-4" /></>,
  scale: <><rect x="4" y="11" width="9" height="9" /><path d="M11 4h9v9M20 4l-8 8" /></>,
  mirror: <><path d="M12 3v18" strokeDasharray="2 2" /><path d="M9 7L4 17h5zM15 7l5 10h-5z" /></>,
  erase: <><path d="M4 16l8-8 7 7-5 5H8z" /><path d="M12 20h8" /></>,
  clip: <><rect x="6" y="5" width="12" height="15" rx="1" /><path d="M9 5V3h6v2" /></>,
  paste: <><rect x="6" y="5" width="12" height="15" rx="1" /><path d="M9 11h6M9 15h6" /></>,
  dist: <><path d="M4 16L20 8" /><path d="M4 12v8M20 4v8" /></>,
  area: <><path d="M4 18L7 6l10 2 3 10z" /><path d="M9 12h6M8 15h8" strokeDasharray="1.5 1.5" /></>,
  selall: <><rect x="3.5" y="3.5" width="17" height="17" strokeDasharray="3 2" /><path d="M8 12l3 3 5-6" /></>,
  zext: <><rect x="4" y="4" width="16" height="16" /><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></>,
  zwin: <><circle cx="10" cy="10" r="6" /><path d="M14.5 14.5L20 20" /><rect x="7.5" y="7.5" width="5" height="5" /></>,
  zin: <><circle cx="10" cy="10" r="6" /><path d="M14.5 14.5L20 20M10 7v6M7 10h6" /></>,
  zout: <><circle cx="10" cy="10" r="6" /><path d="M14.5 14.5L20 20M7 10h6" /></>,
  pan: <path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V12V5a1.5 1.5 0 0 1 3 0v7V6.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a5 5 0 0 1-4-2l-3-4a1.5 1.5 0 0 1 2.2-2z" />,
  layers: <><path d="M12 4l9 4.5-9 4.5-9-4.5z" /><path d="M3 13l9 4.5 9-4.5" /></>,
  units: <><path d="M3 15l12-12 6 6-12 12z" /><path d="M7 11l2 2M10 8l2 2M13 5l2 2" /></>,
  rev: <><path d="M5 4h10l4 4v12H5z" /><path d="M8 13h8M8 16h5M14 4v5h5" /></>,
  grid: <path d="M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16" />,
  lwt: <path d="M4 7h16M4 12h16M4 17h16" strokeWidth="0" />,
  dark: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  polygon: <path d="M12 3.5l7.8 5.7-3 9.3H7.2l-3-9.3z" />,
  trim: <><path d="M4 12h6M14 12h6" /><path d="M10 12h4" strokeDasharray="1.5 1.5" /><path d="M12 4v16" /></>,
  extend: <><path d="M4 12h9" /><path d="M13 12h5" strokeDasharray="1.5 1.5" /><path d="M19 4v16M15 9l3 3-3 3" /></>,
  offset: <><path d="M4 8h16" /><path d="M4 16h16" strokeDasharray="3 2" /><path d="M12 9v6M10 13l2 2 2-2" /></>,
  fillet: <path d="M5 4v8a7 7 0 0 0 7 7h8" />,
  array: <><rect x="4" y="4" width="5" height="5" /><rect x="15" y="4" width="5" height="5" /><rect x="4" y="15" width="5" height="5" /><rect x="15" y="15" width="5" height="5" /></>,
  explode: <><path d="M5 8l4-3M15 5l4 3M5 16l4 3M15 19l4-3" /><circle cx="12" cy="12" r="1.5" /></>,
  text: <path d="M5 6V4h14v2M12 4v16M9 20h6" />,
  dim: <><path d="M4 6v8M20 6v8M4 11h16" /><path d="M4 11l3-2v4zM20 11l-3-2v4z" /></>,
  dimal: <><path d="M4 18L18 4" /><path d="M7 21L21 7" strokeDasharray="0" /><path d="M7 21l1-3 2 2zM21 7l-3 1 2 2z" /></>,
  hatch: <><rect x="4" y="4" width="16" height="16" /><path d="M4 12l8-8M4 20L20 4M12 20l8-8" /></>,
  ellipse: <ellipse cx="12" cy="12" rx="9" ry="5.5" />,
  spline: <path d="M3 17c3-9 6-9 8-4s5 5 10-6" />,
  point: <><circle cx="12" cy="12" r="5" /><path d="M8 8l8 8M16 8l-8 8" /></>,
  xline: <><path d="M2 20L22 4" /><circle cx="12" cy="12" r="1.6" /></>,
  revcloud: <path d="M6 16a3 3 0 0 1 0-6a3 3 0 0 1 5-3a3 3 0 0 1 6 1a3 3 0 0 1 1 6a3 3 0 0 1-5 3a3 3 0 0 1-7-1z" />,
  pedit: <><path d="M4 18l5-9 5 6 6-10" /><circle cx="9" cy="9" r="1.6" /><circle cx="14" cy="15" r="1.6" /></>,
  align: <><path d="M4 18l6-6" strokeDasharray="2 2" /><path d="M10 12l8-8" /><path d="M4 20h16" /><path d="M14 4h4v4" /></>,
  matchprop: <><path d="M5 4h11v5H5z" /><path d="M16 6h3v5h-8v3" /><path d="M10 14h2v7h-2z" /></>,
  group: <><rect x="3" y="3" width="18" height="18" rx="2" strokeDasharray="3 2" /><rect x="6" y="6" width="6" height="6" /><circle cx="15.5" cy="15.5" r="3" /></>,
  ungroup: <><rect x="6" y="6" width="6" height="6" /><circle cx="15.5" cy="15.5" r="3" /><path d="M3 3l3 3M21 21l-2.5-2.5" /></>,
  table: <><rect x="3" y="4" width="18" height="16" /><path d="M3 9h18M3 14.5h18M9 9v11M15 9v11" /></>,
  tabledit: <><rect x="3" y="4" width="18" height="16" /><path d="M3 9h18M9 9v11" /><path d="M13 18l6-6 2 2-6 6h-2z" /></>,
  region: <><path d="M4 18V8l6-4 10 3v11z" fill="currentColor" fillOpacity="0.15" /></>,
  union: <><circle cx="9" cy="12" r="6" fill="currentColor" fillOpacity="0.15" /><circle cx="15" cy="12" r="6" fill="currentColor" fillOpacity="0.15" /></>,
  subtract: <><circle cx="9" cy="12" r="6" fill="currentColor" fillOpacity="0.15" /><circle cx="15" cy="12" r="6" strokeDasharray="2 2" /></>,
  intersect: <><circle cx="9" cy="12" r="6" strokeDasharray="2 2" /><circle cx="15" cy="12" r="6" strokeDasharray="2 2" /><path d="M12 7.2a6 6 0 0 1 0 9.6a6 6 0 0 1 0-9.6z" fill="currentColor" fillOpacity="0.35" /></>,
  wipeout: <><rect x="4" y="6" width="16" height="12" strokeDasharray="3 2" /><path d="M2 12h4M18 12h4" /></>,
  chamfer: <><path d="M4 20V10l6-6h10" /><path d="M4 10l6-6" strokeDasharray="2 2" /></>,
  lengthen: <><path d="M3 12h12" /><path d="M15 12h6" strokeDasharray="2 2" /><path d="M18 9l3 3-3 3" /></>,
  calc: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8 7h8M8 12h2M12 12h2M16 12h0M8 16h2M12 16h2" /></>,
  plot: <><path d="M7 9V3h10v6" /><rect x="3" y="9" width="18" height="8" rx="1" /><path d="M7 14h10v7H7z" /></>,
  publish: <><path d="M6 6h12v15H6z" /><path d="M9 3h12v15" /><path d="M9 11h6M9 14h6M9 17h4" /></>,
  layout: <><rect x="3" y="5" width="18" height="14" /><rect x="5" y="7" width="9" height="10" /><path d="M15.5 13h4M15.5 15.5h4" /></>,
  viewport: <><rect x="3" y="4" width="18" height="16" /><rect x="6" y="7" width="12" height="10" strokeDasharray="2 2" /><path d="M8 15l3-4 2 2 3-4" /></>,
  pagesetup: <><rect x="5" y="3" width="14" height="18" /><path d="M8 7h8M8 10h8M8 18h3" /><circle cx="15" cy="16" r="2" /></>,
  dxf: <><path d="M5 3h10l4 4v14H5z" /><path d="M15 3v4h4" /><path d="M8 16l2-3 2 2 3-4" /></>,
  stretch: <><path d="M4 6h8v12H4z" /><path d="M12 6h8v12h-8" strokeDasharray="2 2" /><path d="M14 12h5M17 10l2 2-2 2" /></>,
  leader: <><path d="M4 20l8-8h8" /><path d="M4 20l1-4 3 3z" /></>,
  mtext: <><rect x="3.5" y="4" width="17" height="16" strokeDasharray="2 2" /><path d="M7 8h10M7 12h10M7 16h6" /></>,
  dimang: <><path d="M4 20L20 20M4 20L16 6" /><path d="M13 20a9 9 0 0 0-2.5-6.5" /></>,
  dimrad: <><circle cx="12" cy="12" r="8" /><path d="M12 12l5.6-5.6" /></>,
  dimdia: <><circle cx="12" cy="12" r="8" /><path d="M6.4 17.6L17.6 6.4" /></>,
  insert: <><rect x="9" y="9" width="11" height="11" /><path d="M3 3l7 7M10 5v5H5" /></>,
  block: <><rect x="4" y="4" width="7" height="7" /><circle cx="16.5" cy="7.5" r="3.5" /><rect x="4" y="14" width="16" height="6" strokeDasharray="2 2" /></>,
  attdef: <><rect x="3.5" y="7" width="17" height="10" /><path d="M7 14l2-5 2 5M7.8 12.3h2.4M14 10h4M14 14h3" /></>,
  attedit: <><rect x="3.5" y="7" width="17" height="10" /><path d="M7 12h6M15 15l4-4-1.5-1.5-4 4z" /></>,
  dimstyle: <><path d="M4 6v7M20 6v7M4 10h16" /><path d="M7 18h10M9 15h6" /></>,
  gch: <><path d="M4 12h16" /><path d="M8 8v8M16 8v8" strokeDasharray="1.5 2" /></>,
  gcv: <><path d="M12 4v16" /><path d="M8 8h8M8 16h8" strokeDasharray="1.5 2" /></>,
  gcpa: <path d="M5 17L15 5M9 19L19 7" />,
  gcpe: <><path d="M5 19h14M8 19V5" /><path d="M8 15h4v4" /></>,
  gce: <><path d="M5 9h14M5 15h14" /></>,
  gcc: <><path d="M4 18L12 10l8 8" /><circle cx="12" cy="10" r="2" /></>,
  gcf: <><rect x="6" y="11" width="12" height="9" rx="1" /><path d="M9 11V8a3 3 0 0 1 6 0v3" /></>,
  planned: <><circle cx="12" cy="12" r="8" strokeDasharray="2.5 2.5" /><path d="M12 8v4l3 2" /></>,
};

export function Icon({ name, size = 18 }) {
  if (name === "lwt") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
        <path d="M4 7h16" strokeWidth="1" /><path d="M4 12h16" strokeWidth="2.2" /><path d="M4 17.5h16" strokeWidth="3.4" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {P[name] || P.planned}
    </svg>
  );
}
