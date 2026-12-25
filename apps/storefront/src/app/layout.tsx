import type { Metadata, Viewport } from "next";
import { Outfit, Work_Sans } from "next/font/google";
import "./globals.css";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { FloatingActions } from "@/components/layout/floating-actions";
import { ChatProvider } from "@/components/chat/chat-provider";
import { EnquiryPopup } from "@/components/enquiry/enquiry-popup";
import { BookingPanel } from "@/components/consultation/booking-panel";
import { StoreProviders } from "@/components/store/store-providers";
import { SiteAnalytics } from "@/components/analytics/site-analytics";
import { site } from "@/content/site";
import { getYogaEnabled } from "@/lib/yoga";

const display = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const sans = Work_Sans({
  variable: "--font-work",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: `${site.name} — Authentic Ayurveda Clinic in Bangalore`, template: `%s | ${site.name}` },
  description: site.description,
  openGraph: { title: site.name, description: site.description, type: "website", locale: "en_IN" },
};

export const viewport: Viewport = { themeColor: "#12281e" };

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const yogaEnabled = await getYogaEnabled();
  return (
    <html lang="en" className={`${display.variable} ${sans.variable}`}>
      {/* --tabbar-h: height of the phone / tablet bottom tab bar (components/layout/mobile-tab-bar.tsx); bottom
          sheets (chat, sign-in) sit on its top edge. 0 on desktop and where the bar is hidden (cart, checkout). */}
      <body className="min-h-dvh max-lg:[--tabbar-h:calc(3.5rem+env(safe-area-inset-bottom))] max-lg:has-[[data-hide-floating-actions]]:[--tabbar-h:0px]">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-forest-900 focus:px-5 focus:py-3 focus:text-ivory"
        >
          Skip to content
        </a>
        <StoreProviders>
          <ChatProvider>
            <Header yogaEnabled={yogaEnabled} />
            <main id="main">{children}</main>
            <Footer />
            <FloatingActions />
            <EnquiryPopup />
            {/* "Book" links open the booking form in a side panel (components/consultation/booking-panel.tsx). */}
            <BookingPanel />
          </ChatProvider>
        </StoreProviders>
        {/* Keep after the page: /book-consultation removes a payment link's #pay= token in its first effect, which
            must run before analytics reads the address for the page view. */}
        <SiteAnalytics />
      </body>
    </html>
  );
}
