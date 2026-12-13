import { ChatLauncher } from "@/components/chat/chat-launcher";
import { MobileTabBar } from "./mobile-tab-bar";
import { WhatsAppFab } from "./whatsapp-fab";

/**
 * Desktop: the floating chat / booking button. Phones and tablets: the bottom tab bar (Home, Call, Book, Cart,
 * Account) instead, which replaces the floating buttons there (see mobile-tab-bar.tsx). Every width: a floating
 * WhatsApp button in the bottom-right corner (see whatsapp-fab.tsx).
 */
export function FloatingActions() {
  return (
    <>
      <MobileTabBar />
      <ChatLauncher />
      <WhatsAppFab />
    </>
  );
}
