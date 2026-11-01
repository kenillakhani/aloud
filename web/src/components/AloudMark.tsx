import { MARK_DOT, MARK_PATHS, MARK_STROKE, MARK_VIEWBOX } from "./markGeometry";

/**
 * The Aloud mark: a thought (the dot) sending out ripples, the outer one
 * becoming a lowercase "a". Ink follows `currentColor`; the dot is the accent.
 */
export function AloudMark({ size = 32, className = "", title }: { size?: number; className?: string; title?: string }) {
  return (
    <svg viewBox={MARK_VIEWBOX} width={size} height={size} className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      {MARK_PATHS.map((d) => (
        <path key={d} d={d} fill="none" stroke="currentColor" strokeWidth={MARK_STROKE} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      <circle cx={MARK_DOT.cx} cy={MARK_DOT.cy} r={MARK_DOT.r} fill="var(--signal)" />
    </svg>
  );
}
