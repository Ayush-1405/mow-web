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
