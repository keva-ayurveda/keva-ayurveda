import { ChatLauncher } from "@/components/chat/chat-launcher";
import { MobileTabBar } from "./mobile-tab-bar";
import { WhatsAppFab } from "./whatsapp-fab";

/**
 * Every width: the floating chat button in the bottom-right corner (chat-launcher.tsx). Desktop adds the WhatsApp button
 * in the bottom-left one (whatsapp-fab.tsx); phones and tablets have the bottom tab bar (Home, Call, Book, Cart, Account;
 * see mobile-tab-bar.tsx) under the chat button, and WhatsApp in the header.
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
