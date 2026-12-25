import { BlockSkeleton, Skel } from './Skeleton';

/**
 * Shown inside the Layout shell while a route's code chunk downloads (the Suspense boundary lives
 * in App.tsx's `Protected`). Mirrors the page shape every screen uses, a `.topbar` title then a
 * `.card`, so the real page drops into the same boxes instead of shunting the layout on arrival.
 */
export default function PageFallback() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="topbar">
        <Skel w={160} h={22} />
      </div>
      <BlockSkeleton lines={6} />
    </div>
  );
}
