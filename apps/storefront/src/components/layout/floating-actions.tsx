import { ChatLauncher } from "@/components/chat/chat-launcher";
import { MobileTabBar } from "./mobile-tab-bar";
import { WhatsAppFab } from "./whatsapp-fab";

/**
 * Every width: the floating chat button in the bottom-right corner and the WhatsApp button in the bottom-left one
 * (see chat-launcher.tsx and whatsapp-fab.tsx); on phones and tablets both sit above the bottom tab bar (Home, Call,
 * Book, Cart, Account; see mobile-tab-bar.tsx).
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
