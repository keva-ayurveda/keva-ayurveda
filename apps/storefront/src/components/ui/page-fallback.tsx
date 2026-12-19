/**
 * What a page shows for the moment its content is still arriving: a screen-high blank. Without it the page is
 * empty for that moment, so the footer jumps up under the header and the visitor sees the footer first.
 */
export function PageFallback() {
  return <div aria-hidden className="min-h-dvh" />;
}
