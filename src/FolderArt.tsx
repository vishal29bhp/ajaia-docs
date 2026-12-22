import { useId } from "react";

const PALETTES = {
  forest: { back: "#23352f", top: "#7f9c93", bottom: "#2c443c", mark: "#d9f29a" },
  sky: { back: "#8fc0f5", top: "#dcedff", bottom: "#a9d0fa", mark: "#2f6db5" },
  coral: { back: "#f09a63", top: "#ffc7a1", bottom: "#fb8a4c", mark: "#ffffff" },
};

interface Props {
  palette: keyof typeof PALETTES;
  /** An icon drawn on the front of the folder, as an SVG path on a 24 by 24 grid. */
  mark: string;
}

/** A folder with two sheets showing. Decoration for the quick actions. */
export function FolderArt({ palette, mark }: Props) {
  const colors = PALETTES[palette];
  const gradient = useId();
  return (
    <svg className="folder-art" viewBox="0 0 160 116" aria-hidden="true">
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={colors.top} />
          <stop offset="1" stopColor={colors.bottom} />
        </linearGradient>
      </defs>
      <path d="M16 28q0-8 8-8h28l8 8h76q8 0 8 8v64H16z" fill={colors.back} />
      <Sheet x={44} rotate={-7} />
      <Sheet x={74} rotate={6} />
      <path
        d="M10 58q0-8 8-8h40q5 0 8 4l3 4q3 4 8 4h65q8 0 8 8v32q0 8-8 8H18q-8 0-8-8z"
        fill={`url(#${gradient})`}
      />
      <path
        d={mark}
        transform="translate(68 72)"
        fill="none"
        stroke={colors.mark}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Sheet({ x, rotate }: { x: number; rotate: number }) {
  return (
    <g transform={`rotate(${rotate} ${x + 22} 40)`}>
      <rect x={x} y="6" width="46" height="62" rx="5" fill="#fff" stroke="#e4e5df" />
      <path
        d={`M${x + 8} 17h18M${x + 8} 25h30M${x + 8} 32h30M${x + 8} 39h22`}
        stroke="#c6c9bf"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </g>
  );
}
