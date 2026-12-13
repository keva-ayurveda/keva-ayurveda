import { ChatLauncher } from "@/components/chat/chat-launcher";
import { MobileTabBar } from "./mobile-tab-bar";

/**
 * Desktop: the floating chat / booking button. Phones and tablets: the bottom tab bar (Call, Book, Cart,
 * Account) instead, which replaces the floating buttons there (see mobile-tab-bar.tsx).
 */
export function FloatingActions() {
  return (
    <>
      <MobileTabBar />
      <ChatLauncher />
    </>
  );
}
