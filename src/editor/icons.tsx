import type { ReactElement } from "react";

const paths: Record<string, ReactElement> = {
  select: <path d="M5 3l12 8-5.5 1.2L14.5 18l-2.3 1.1-3-5.8L5 17z" />,
  rect: <rect x="3.5" y="5" width="15" height="12" rx="1" />,
  ellipse: <ellipse cx="11" cy="11" rx="8" ry="6" />,
  arrow: (
    <>
      <path d="M4 18L17 5" />
      <path d="M9 5h8v8" />
    </>
  ),
  line: <path d="M4 18L18 4" />,
  pen: <path d="M3 16c3-6 5 2 8-3s4-7 8-6" />,
  highlighter: (
    <>
      <path d="M13.5 3.5l5 5-8 8H5.5v-5z" />
      <path d="M3 19h16" />
    </>
  ),
  text: (
    <>
      <path d="M5 5h12" />
      <path d="M11 5v13" />
    </>
  ),
  region: (
    <>
      <path d="M3 7V3h4M15 3h4v4M19 15v4h-4M7 19H3v-4" />
      <path d="M8 11h6M11 8v6" />
    </>
  ),
  screen: (
    <>
      <rect x="2.5" y="3.5" width="17" height="11.5" rx="1.5" />
      <path d="M7.5 19h7M11 15v4" />
    </>
  ),
  open: <path d="M3 6.5V17a1 1 0 001 1h14a1 1 0 001-1V8.5a1 1 0 00-1-1h-7.5L8.5 5H4a1 1 0 00-1 1.5z" />,
  paste: (
    <>
      <rect x="5" y="4.5" width="12" height="15" rx="1.5" />
      <path d="M8.5 3h5v3h-5z" />
    </>
  ),
  undo: (
    <>
      <path d="M7 8H14a5 5 0 010 10H9" />
      <path d="M10 4.5L6.5 8 10 11.5" />
    </>
  ),
  redo: (
    <>
      <path d="M15 8H8a5 5 0 000 10h5" />
      <path d="M12 4.5L15.5 8 12 11.5" />
    </>
  ),
  copy: (
    <>
      <rect x="7.5" y="7.5" width="11" height="11" rx="1.5" />
      <path d="M14.5 7.5V5a1.5 1.5 0 00-1.5-1.5H5A1.5 1.5 0 003.5 5v8A1.5 1.5 0 005 14.5h2.5" />
    </>
  ),
  save: (
    <>
      <path d="M11 3.5v10M6.5 9.5l4.5 4.5 4.5-4.5" />
      <path d="M4 15.5v2a1 1 0 001 1h12a1 1 0 001-1v-2" />
    </>
  ),
  trash: (
    <>
      <path d="M4 6h14M9 6V4h4v2M6 6l1 13h8l1-13" />
    </>
  ),
};

export function Icon({ name, size = 20 }: { name: keyof typeof paths | string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 22 22"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}
