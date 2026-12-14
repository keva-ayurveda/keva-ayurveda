"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, ChevronDown, ChevronRight, Menu, Phone, X } from "lucide-react";
import { Logo } from "@/components/ui/logo";
import { NavIcon } from "@/components/ui/nav-icon";
import { CtaLink } from "@/components/ui/cta-link";
import { Container } from "@/components/ui/container";
import { cn } from "@/lib/cn";
import { ctaHref, navFor, site, tel } from "@/content/site";
import type { NavGroup, NavLink, NavSection } from "@/types";
import { STORE_ENABLED } from "@/lib/store";
import { CartButton } from "@/components/store/cart/cart-button";
import { AccountButton } from "@/components/store/account/account-button";
import { CartDrawer } from "@/components/store/cart/cart-drawer";
import { WhatsAppIcon } from "@/components/layout/whatsapp-fab";

/** The online shop's nav entry. Only shown while the shop is switched on (see lib/store). */
const shopNav: NavGroup = { label: "Shop", href: "/shop" };
/** The menu in order; with the shop on, "Shop" sits second, right after the first entry. */
const withShop = (nav: NavGroup[]): NavGroup[] => (STORE_ENABLED ? [nav[0], shopNav, ...nav.slice(1)] : nav);

const panelWidth = (n: number) => (n >= 4 ? "w-[66rem]" : n === 3 ? "w-[52rem]" : n === 2 ? "w-[34rem]" : "w-64");
const panelCols = (n: number) => (n >= 4 ? "grid-cols-4" : n === 3 ? "grid-cols-3" : n === 2 ? "grid-cols-2" : "grid-cols-1");

function NavAnchor({ item, className, onClick, children }: { item: NavLink; className?: string; onClick?: () => void; children: React.ReactNode }) {
  return item.external ? (
    <a href={item.href} target="_blank" rel="noopener noreferrer" className={className} onClick={onClick}>{children}</a>
  ) : (
    <Link href={item.href} className={className} onClick={onClick}>{children}</Link>
  );
}

/** Sections grouped into panel columns: a `stacked` section joins the column before it. */
function toColumns(sections: NavSection[]): NavSection[][] {
  const cols: NavSection[][] = [];
  for (const g of sections) {
    if (g.stacked && cols.length > 0) cols[cols.length - 1].push(g);
    else cols.push([g]);
  }
  return cols;
}

function DesktopSection({ section }: { section: NavSection }) {
  return (
    <div>
      {section.title && (
        <p className="mb-3 border-b border-forest-900/15 pb-3 text-[13px] font-bold uppercase tracking-[0.14em] text-forest-900">{section.title}</p>
      )}
      <ul className="space-y-0.5">
        {section.items.map((l) => (
          <li key={l.label}>
            <NavAnchor
              item={l}
              className="group/link flex items-start gap-2.5 rounded-xl px-2.5 py-2 text-[14.5px] leading-snug text-ink-soft transition-colors duration-200 hover:bg-sage-100 hover:text-forest-950 focus-visible:bg-sage-100 focus-visible:text-forest-950"
            >
              <NavIcon label={l.label} group={section.title} className="mt-px size-4 shrink-0 text-gold-700 transition-transform duration-200 group-hover/link:scale-110" />
              <span>{l.label}</span>
            </NavAnchor>
          </li>
        ))}
      </ul>
      {section.more && (
        <NavAnchor
          item={section.more}
          className="group/more mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold text-gold-700 transition-colors duration-200 hover:text-forest-950 focus-visible:text-forest-950"
        >
          {section.more.label}
          <span className="sr-only"> {section.title}</span>
          <ArrowRight aria-hidden className="size-4 transition-transform duration-200 group-hover/more:translate-x-0.5" />
        </NavAnchor>
      )}
    </div>
  );
}

/**
 * Sections as rows, with the pointed-at row's links in a second panel beside it. A row with one link is
 * that link; a row with more is a button, so the section name itself goes nowhere.
 */
function FlyoutPanel({ sections }: { sections: NavSection[] }) {
  const [active, setActive] = useState<number | null>(null);
  const current = active === null ? null : sections[active];
  const row = "flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 text-left text-[14.5px] font-medium text-forest-900 transition-colors duration-200 hover:bg-sage-100 focus-visible:bg-sage-100";
  return (
    <div className="flex rounded-3xl border border-forest-900/10 bg-ivory p-3 shadow-lift" onMouseLeave={() => setActive(null)}>
      <ul className="w-60 shrink-0 space-y-0.5 py-2">
        {sections.map((g, i) => {
          const label = g.title ?? g.items[0].label;
          const icon = <NavIcon label={label} group={g.title} className="size-4 shrink-0 text-gold-700" />;
          return (
            <li key={label} onMouseEnter={g.items.length > 1 ? undefined : () => setActive(null)}>
              {g.items.length > 1 ? (
                <button
                  type="button"
                  aria-expanded={active === i}
                  aria-controls="nav-flyout"
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onClick={() => setActive(i)}
                  className={cn(row, active === i && "bg-sage-100")}
                >
                  {icon}
                  <span className="flex-1">{label}</span>
                  <ChevronRight aria-hidden className="size-4 text-gold-700" />
                </button>
              ) : (
                <NavAnchor item={g.items[0]} className={row}>
                  {icon}
                  <span className="flex-1">{label}</span>
                </NavAnchor>
              )}
            </li>
          );
        })}
      </ul>
      {current && (
        <div id="nav-flyout" className="ml-3 w-[32rem] max-w-[calc(100vw-20rem)] border-l border-forest-900/10 pl-3">
          <ul
            data-lenis-prevent
            className="grid max-h-[min(60dvh,24rem)] grid-cols-2 content-start gap-x-2 gap-y-0.5 overflow-y-auto overscroll-contain py-2 pr-1 [scrollbar-color:var(--color-sage)_transparent] [scrollbar-width:thin]"
          >
            {current.items.map((l) => (
              <li key={l.label}>
                <NavAnchor
                  item={l}
                  className="flex min-h-10 items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-[14px] leading-snug text-ink-soft transition-colors duration-200 hover:bg-sage-100 hover:text-forest-950 focus-visible:bg-sage-100 focus-visible:text-forest-950"
                >
                  <NavIcon label={l.label} group={current.title} className="size-4 shrink-0 text-gold-700" />
                  <span>{l.label}</span>
                </NavAnchor>
              </li>
            ))}
          </ul>
          {current.more && (
            <NavAnchor
              item={current.more}
              className="group/more mt-1 inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold text-gold-700 transition-colors duration-200 hover:text-forest-950 focus-visible:text-forest-950"
            >
              {current.more.label}
              <ArrowRight aria-hidden className="size-4 transition-transform duration-200 group-hover/more:translate-x-0.5" />
            </NavAnchor>
          )}
        </div>
      )}
    </div>
  );
}

function DesktopItem({ item }: { item: NavGroup }) {
  const columns = toColumns(item.groups ?? []);
  const n = columns.length;
  // The panel opens on hover / focus alone, so a click on one of its links would leave it open over
  // the page just reached (the pointer is still inside). A click closes it until the pointer leaves.
  const [dismissed, setDismissed] = useState(false);
  return (
    <div
      className="group relative"
      onMouseLeave={() => setDismissed(false)}
      onFocus={() => setDismissed(false)}
      onClick={(e) => {
        if (!(e.target as Element).closest("a")) return;
        setDismissed(true);
        (document.activeElement as HTMLElement | null)?.blur();
      }}
    >
      <NavAnchor
        item={item}
        className="flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-2 text-sm font-medium text-forest-900 transition-colors hover:text-gold-700"
      >
        {item.label}
        {n > 0 && <ChevronDown aria-hidden className={cn("size-3.5 transition-transform duration-300", !dismissed && "group-hover:rotate-180 group-focus-within:rotate-180")} />}
      </NavAnchor>
      {n > 0 && (
        <div
          className={cn(
            "invisible absolute top-full z-50 max-w-[calc(100vw-2rem)] translate-y-2 pt-3 opacity-0 transition-all duration-300 group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:visible group-hover:translate-y-0 group-hover:opacity-100",
            dismissed && "!invisible !opacity-0",
            item.flyout ? "w-max" : panelWidth(n),
            n >= 4 ? "left-1/2 -translate-x-[38%]" : n >= 2 ? "left-0" : "right-0",
          )}
        >
          {item.flyout ? (
            <FlyoutPanel sections={item.groups ?? []} />
          ) : (
          <div className="rounded-3xl border border-forest-900/10 bg-ivory p-1.5 shadow-lift">
            <div data-lenis-prevent className={cn("grid max-h-[70dvh] gap-x-8 gap-y-8 overflow-y-auto overscroll-contain rounded-2xl p-2 [scrollbar-color:var(--color-sage)_transparent] [scrollbar-width:thin]", panelCols(n))}>
              {columns.map((col, ci) => (
                <div key={col[0].title ?? ci} className="space-y-8">
                  {col.map((g, gi) => (
                    <DesktopSection key={g.title ?? gi} section={g} />
                  ))}
                </div>
              ))}
            </div>
          </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Mobile menu entry: the label is a link; entries with groups get a chevron that opens them, and each group (category) folds too. */
function MobileItem({ item, onNavigate }: { item: NavGroup; onNavigate: () => void }) {
  const [open, setOpen] = useState(false);
  const groups = item.groups ?? [];
  const id = `m-${item.label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <li className="py-1">
      {/* tapping empty space in a closed row opens it; an open one stays open (use the chevron to close). The label still navigates. */}
      <div
        className={cn("flex items-center justify-between", groups.length > 0 && "cursor-pointer")}
        onClick={(e) => {
          if (groups.length > 0 && !open && !(e.target as Element).closest("a, button")) setOpen(true);
        }}
      >
        {/* with sub-sections the label only covers its text, so tapping empty space in the row opens the section instead of navigating */}
        <NavAnchor item={item} onClick={onNavigate} className={cn("py-3 font-display text-xl text-forest-900", groups.length === 0 && "flex-1")}>{item.label}</NavAnchor>
        {groups.length > 0 && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={id}
            aria-label={`${open ? "Collapse" : "Expand"} ${item.label}`}
            onClick={() => setOpen((v) => !v)}
            className="grid size-11 cursor-pointer place-items-center rounded-full text-forest-900 active:bg-sage-100"
          >
            <ChevronDown aria-hidden className={cn("size-5 transition-transform duration-300", open && "rotate-180")} />
          </button>
        )}
      </div>
      {groups.length > 0 && (
        <div id={id} className="grid transition-[grid-template-rows] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ gridTemplateRows: open ? "1fr" : "0fr" }} inert={!open}>
          <div className="overflow-hidden">
            <div className="space-y-1 pb-3">
              {groups.map((g, gi) => {
                const list = (
                  <ul className="grid grid-cols-2 gap-x-4 gap-y-1 pb-2 pt-1">
                    {g.items.map((l) => (
                      <li key={l.label}>
                        <NavAnchor item={l} onClick={onNavigate} className="flex items-start gap-2 rounded-lg px-1.5 py-1 text-[13px] leading-snug text-ink-soft active:bg-sage-100">
                          <NavIcon label={l.label} group={g.title} className="mt-0.5 size-3.5 shrink-0 text-gold-700" />
                          <span>{l.label}</span>
                        </NavAnchor>
                      </li>
                    ))}
                    {g.more && (
                      <li className="col-span-2">
                        <NavAnchor item={g.more} onClick={onNavigate} className="inline-flex min-h-10 items-center gap-1.5 px-1.5 text-[13px] font-semibold text-gold-700 active:text-forest-950">
                          {g.more.label}
                          <span className="sr-only"> {g.title}</span>
                          <ArrowRight aria-hidden className="size-3.5" />
                        </NavAnchor>
                      </li>
                    )}
                  </ul>
                );
                return g.title ? (
                  <details key={g.title} name={`${id}-groups`} className="group/cat rounded-xl bg-sage-100/50 px-3">
                    <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between text-xs font-bold uppercase tracking-[0.14em] text-forest-900 [&::-webkit-details-marker]:hidden">
                      {g.title}
                      <ChevronDown aria-hidden className="size-4 transition-transform duration-300 group-open/cat:rotate-180" />
                    </summary>
                    {list}
                  </details>
                ) : (
                  <div key={gi}>{list}</div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </li>
  );
}

/** `yogaEnabled` is read on the server (root layout) from the `yoga_courses` flag. */
export function Header({ yogaEnabled = false }: { yogaEnabled?: boolean }) {
  const navItems = withShop(navFor(yogaEnabled));
  const [scrolled, setScrolled] = useState(false);
  // Desktop top bar (hours, phones, email): slides away while the page scrolls down, comes back on any scroll up.
  const [topBarHidden, setTopBarHidden] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      // Hysteresis: the header is 8px shorter once scrolled, which moves the page by 8px. With a single threshold that
      // shift pushed scrollY back across it and the header flickered between sizes, so shrink past 48px and grow below 8px.
      setScrolled((was) => (was ? y > 8 : y > 48));
      // The top bar hides by sliding the whole header up by the bar (2rem + its 1px border; a transform, so the page never moves). Direction only
      // counts after 10px of travel, more than the 8px shift above, so that shift cannot read as a scroll up.
      if (y < 120) {
        setTopBarHidden(false);
        lastY = y;
      } else if (Math.abs(y - lastY) >= 10) {
        setTopBarHidden(y > lastY);
        lastY = y;
      }
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
    <header
      className={cn(
        "load-drop sticky top-0 z-50 transition-all duration-500",
        scrolled ? "bg-ivory/80 shadow-soft backdrop-blur-xl" : "bg-ivory/70 backdrop-blur-lg",
        topBarHidden && "lg:translate-y-[calc(-2rem-1px)]",
      )}
    >
      {/* same dark forest green as the hero trust-stats bar. Tabbing into its links brings it back into view. */}
      <div className="hidden border-b border-white/10 bg-forest-950 text-xs text-white lg:block" onFocusCapture={() => setTopBarHidden(false)}>
        <Container className="flex h-8 items-center justify-between">
          <p>We are open on {site.hours}</p>
          <div className="flex items-center gap-6">
            <a href={tel(site.phone.consult)} className="flex items-center gap-1.5 transition-colors hover:text-sage">
              <Phone aria-hidden className="size-3" /> Have a question? {site.phone.consult}
            </a>
            <a href={tel(site.phone.treatment)} className="transition-colors hover:text-sage">{site.phone.treatment}</a>
            <a href={`mailto:${site.email}`} className="transition-colors hover:text-sage">{site.email}</a>
          </div>
        </Container>
      </div>

      <Container className={cn("flex items-center justify-between transition-all duration-500", scrolled ? "h-14" : "h-16")}>
        <Logo eager />
        {/* With the shop on, "Shop" and the cart button need ~120px more: tighten the item padding
            (store only) so nothing wraps. Without the store the header is exactly as before. */}
        <nav
          aria-label="Primary"
          className={cn("hidden items-center gap-0.5 xl:flex", STORE_ENABLED && "[&>div>a]:px-2 [&>div>a]:whitespace-nowrap")}
        >
          {navItems.map((item) => (
            <DesktopItem key={item.label} item={item} />
          ))}
        </nav>
        <div className="flex items-center gap-3">
          {/* below desktop width these live in the bottom tab bar (components/layout/mobile-tab-bar.tsx) */}
          {STORE_ENABLED && <AccountButton className="max-lg:hidden" />}
          {STORE_ENABLED && <CartButton className="max-lg:hidden" />}
          {/* Phones and tablets: WhatsApp sits here, left of the menu button; desktop has the floating button instead.
              data-chat keeps the booking popup from catching the click (it opens for every other link to this URL). */}
          <a
            href={ctaHref}
            target="_blank"
            rel="noopener noreferrer"
            data-chat
            data-analytics-placement="header-whatsapp"
            aria-label="Chat with Keva Ayurveda on WhatsApp"
            title="Chat on WhatsApp"
            className="grid size-11 place-items-center rounded-full bg-[#25d366] text-white shadow-[0_6px_16px_-8px_rgb(13_31_23/0.5)] transition-transform duration-200 hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-950 active:scale-95 lg:hidden"
          >
            <WhatsAppIcon className="size-[1.375rem]" />
          </a>
          <button
            type="button"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen((v) => !v)}
            className="grid size-11 cursor-pointer place-items-center rounded-full border border-forest-900/15 text-forest-900 xl:hidden"
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </Container>

    </header>
      <div
        id="mobile-menu"
        data-lenis-prevent
       
        className={cn(
          "fixed inset-x-0 bottom-0 top-0 z-40 pt-20 overflow-y-auto bg-ivory px-5 pb-24 transition-all duration-500 xl:hidden",
          open ? "visible translate-y-0 opacity-100" : "invisible -translate-y-3 opacity-0",
        )}
      >
        <ul className="divide-y divide-forest-900/10">
          {navItems.map((item) => (
            <MobileItem key={item.label} item={item} onNavigate={() => setOpen(false)} />
          ))}
        </ul>
        <CtaLink href={ctaHref} external className="mt-8 w-full">Get an appointment</CtaLink>
      </div>
      {STORE_ENABLED && <CartDrawer />}
    </>
  );
}
