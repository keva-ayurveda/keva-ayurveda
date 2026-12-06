/*
 * The booking popup and the chat widget open in the same corner. Whichever opens tells the other,
 * which then closes, so the two never sit on top of each other.
 */

export type PanelName = "booking" | "chat";

const EVENT = "keva:panel-open";

export function announcePanelOpen(name: PanelName): void {
  window.dispatchEvent(new CustomEvent<PanelName>(EVENT, { detail: name }));
}

/** Calls `onOpen` when a panel other than `self` opens. Returns the unsubscribe function. */
export function onOtherPanelOpen(self: PanelName, onOpen: () => void): () => void {
  const handler = (event: Event) => {
    if ((event as CustomEvent<PanelName>).detail !== self) onOpen();
  };
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
