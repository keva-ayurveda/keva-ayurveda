"use client";

import Link from "next/link";
import { createContext, Suspense, useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowRight, ChevronDown, ChevronRight, Menu, Phone, Timer, X } from "lucide-react";
import { Logo } from "@/components/ui/logo";
import { NavIcon } from "@/components/ui/nav-icon";
import { CtaLink } from "@/components/ui/cta-link";
import { Container } from "@/components/ui/container";
import { cn } from "@/lib/cn";
import { SHOP_BEFORE_LABEL, bookingHref, ctaHref, navFor, site, tel } from "@/content/site";
import type { NavGroup, NavLink, NavSection } from "@/types";
import { STORE_ENABLED } from "@/lib/store";
import { CartButton } from "@/components/store/cart/cart-button";
import { AccountButton } from "@/components/store/account/account-button";
import { CartDrawer } from "@/components/store/cart/cart-drawer";
import { WhatsAppIcon } from "@/components/layout/whatsapp-fab";

/** The online shop's nav entry. Only shown while the shop is switched on (see lib/store). */
const shopNav: NavGroup = { label: "Shop", href: "/shop" };
/** The menu in order; with the shop on, "Shop" sits just before Our Locations. */
const withShop = (nav: NavGroup[]): NavGroup[] => {
  if (!STORE_ENABLED) return nav;
  const at = nav.findIndex((item) => item.label === SHOP_BEFORE_LABEL);
  return at < 0 ? [...nav, shopNav] : [...nav.slice(0, at), shopNav, ...nav.slice(at)];
};

/** The address of the page being shown, so every menu link can tell whether it is the current one. */
const PathContext = createContext("/");

/** True when `href` is the current page, or (with `deep`) a page under it. External links never are. */
function isHere(path: string, href: string, deep = false) {
  if (!href.startsWith("/")) return false;
  if (href === "/") return path === "/";
  return path === href || (deep && path.startsWith(`${href}/`));
}

const sectionIsHere = (path: string, g: NavSection) =>
  g.items.some((l) => isHere(path, l.href)) || (g.more ? isHere(path, g.more.href, true) : false);

/** Whether the current page is this menu entry's own page, a page under it, or one of the links in its panel. */
function groupIsHere(path: string, item: NavGroup) {
  return isHere(path, item.href, true) || (item.groups ?? []).some((g) => sectionIsHere(path, g));
}

/** The look of the current page's link in the phone menu. */
const HERE = "bg-sage-100 font-semibold text-forest-950";

/*
 * Desktop panel links, same as the menu bar: a line under the label grows from the middle in light green on hover
 * or focus, and stays, dark green, on the current page. The link carries `group/sub`; the label carries LINE.
 */
const LINE =
  "relative after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:origin-center after:rounded-full after:transition-transform after:duration-300 after:ease-out motion-reduce:after:transition-none";
const LINE_IDLE = "after:scale-x-0 after:bg-gold-500 group-hover/sub:after:scale-x-100 group-focus-visible/sub:after:scale-x-100";
const LINE_OPEN = "after:scale-x-100 after:bg-gold-500";
const LINE_HERE = "after:scale-x-100 after:bg-forest-900";
const SUB_HERE = "font-semibold text-forest-950";

const panelWidth = (n: number) => (n >= 4 ? "w-[66rem]" : n === 3 ? "w-[52rem]" : n === 2 ? "w-[34rem]" : "w-64");
const panelCols = (n: number) => (n >= 4 ? "grid-cols-4" : n === 3 ? "grid-cols-3" : n === 2 ? "grid-cols-2" : "grid-cols-1");

function NavAnchor({ item, className, onClick, current, children }: { item: NavLink; className?: string; onClick?: () => void; current?: boolean; children: React.ReactNode }) {
  return item.external ? (
    <a href={item.href} target="_blank" rel="noopener noreferrer" className={className} onClick={onClick}>{children}</a>
  ) : (
    <Link href={item.href} aria-current={current ? "page" : undefined} className={className} onClick={onClick}>{children}</Link>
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
  const path = useContext(PathContext);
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
              current={isHere(path, l.href)}
              className={cn(
                "group/link group/sub flex items-start gap-2.5 rounded-xl px-2.5 py-2 text-[14.5px] leading-snug text-ink-soft transition-colors duration-200 hover:text-forest-950 focus-visible:text-forest-950",
                isHere(path, l.href) && SUB_HERE,
              )}
            >
              <NavIcon label={l.label} group={section.title} className="mt-px size-4 shrink-0 text-gold-700 transition-transform duration-200 group-hover/link:scale-110" />
              <span className={cn(LINE, isHere(path, l.href) ? LINE_HERE : LINE_IDLE)}>{l.label}</span>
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
  const path = useContext(PathContext);
  const [active, setActive] = useState<number | null>(null);
  const current = active === null ? null : sections[active];
  const row = "group/sub flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 text-left text-[14.5px] font-medium text-forest-900 transition-colors duration-200 hover:text-forest-950";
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
                  className={cn(row, sectionIsHere(path, g) && SUB_HERE)}
                >
                  {icon}
                  <span className="flex-1">
                    <span className={cn(LINE, sectionIsHere(path, g) ? LINE_HERE : active === i ? LINE_OPEN : LINE_IDLE)}>{label}</span>
                  </span>
                  <ChevronRight aria-hidden className="size-4 text-gold-700" />
                </button>
              ) : (
                <NavAnchor item={g.items[0]} current={isHere(path, g.items[0].href)} className={cn(row, isHere(path, g.items[0].href) && SUB_HERE)}>
                  {icon}
                  <span className="flex-1">
                    <span className={cn(LINE, isHere(path, g.items[0].href) ? LINE_HERE : LINE_IDLE)}>{label}</span>
                  </span>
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
                  current={isHere(path, l.href)}
                  className={cn(
                    "group/sub flex min-h-10 items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-[14px] leading-snug text-ink-soft transition-colors duration-200 hover:text-forest-950 focus-visible:text-forest-950",
                    isHere(path, l.href) && SUB_HERE,
                  )}
                >
                  <NavIcon label={l.label} group={current.title} className="size-4 shrink-0 text-gold-700" />
                  <span className={cn(LINE, isHere(path, l.href) ? LINE_HERE : LINE_IDLE)}>{l.label}</span>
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
  const path = useContext(PathContext);
  const here = groupIsHere(path, item);
  const columns = toColumns(item.groups ?? []);
  const n = columns.length;
  // The panel opens on hover / focus alone, so a click on one of its links would leave it open over
  // the page just reached (the pointer is still inside). A click closes it until the pointer leaves.
  const [dismissed, setDismissed] = useState(false);
  // The line under the label: grows from the middle in mid green on hover or focus; stays, dark green, on the current page.
  const tab = cn(
    "relative flex cursor-pointer items-center gap-1 px-3.5 py-2 text-sm font-medium text-forest-900 transition-colors hover:text-gold-700",
    "after:absolute after:inset-x-3 after:bottom-0.5 after:h-0.5 after:origin-center after:rounded-full after:transition-transform after:duration-300 after:ease-out motion-reduce:after:transition-none",
    here
      ? "font-semibold text-forest-950 after:scale-x-100 after:bg-forest-900"
      : "after:scale-x-0 after:bg-gold-500 group-hover:after:scale-x-100 group-focus-within:after:scale-x-100",
  );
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
      {/* a tab with a menu has no page of its own, so it is a button, not a link. The menu opens on hover (and on keyboard focus);
          a click does nothing: preventDefault on mouse down stops the click from focusing the button, which would hold the menu open. */}
      {n > 0 ? (
        <button type="button" aria-haspopup="true" onMouseDown={(e) => e.preventDefault()} className={cn(tab, "cursor-default")}>
          {item.label}
          {n > 0 && <ChevronDown aria-hidden className={cn("size-3.5 transition-transform duration-300", !dismissed && "group-hover:rotate-180 group-focus-within:rotate-180")} />}
        </button>
      ) : (
        <NavAnchor item={item} current={isHere(path, item.href)} className={tab}>
          {item.label}
        </NavAnchor>
      )}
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
  const path = useContext(PathContext);
  const here = groupIsHere(path, item);
  const [open, setOpen] = useState(false);
  const groups = item.groups ?? [];
  const id = `m-${item.label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <li className="py-1">
      {/* tapping empty space in a closed row opens it */}
      <div
        className={cn("flex items-center justify-between", groups.length > 0 && "cursor-pointer")}
        onClick={(e) => {
          if (groups.length > 0 && !open && !(e.target as Element).closest("a, button")) setOpen(true);
        }}
      >
        {/* a row with sub-sections has no page of its own: its label opens and closes the section. A plain row is a link. */}
        {groups.length > 0 ? (
          <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)} className={cn("flex-1 cursor-pointer py-3 text-left font-display text-xl text-forest-900", here && "font-semibold text-gold-700")}>
            {item.label}
          </button>
        ) : (
          <NavAnchor item={item} onClick={onNavigate} current={isHere(path, item.href)} className={cn("flex-1 py-3 font-display text-xl text-forest-900", here && "font-semibold text-gold-700")}>{item.label}</NavAnchor>
        )}
        {groups.length > 0 && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={id}
            aria-hidden
            tabIndex={-1}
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
                        <NavAnchor item={l} onClick={onNavigate} current={isHere(path, l.href)} className={cn("flex items-start gap-2 rounded-lg px-1.5 py-1 text-[13px] leading-snug text-ink-soft active:bg-sage-100", isHere(path, l.href) && HERE)}>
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
  // usePathname() is request data on a route with params (e.g. /checkout/confirmation/[orderNumber]), and with Cache Components
  // that may only be read under <Suspense>, or the build fails. Such a page's static shell gets the header with no tab marked;
  // the marked one streams in. Every other page is prerendered with its tab already marked.
  return (
    <Suspense fallback={<HeaderView yogaEnabled={yogaEnabled} path="" />}>
      <HeaderWithPath yogaEnabled={yogaEnabled} />
    </Suspense>
  );
}

function HeaderWithPath({ yogaEnabled }: { yogaEnabled: boolean }) {
  return <HeaderView yogaEnabled={yogaEnabled} path={usePathname() ?? "/"} />;
}

/**
 * The site-wide nudge to book: "Book an appointment in just 60 sec", opening the booking form. It sits in the
 * announcement bar above the navbar (desktop: centre of the top bar; phones and tablets: a strip of its own).
 */
function AppointmentNudge({ className }: { className?: string }) {
  return (
    <Link
      href={`${bookingHref}?from=announcement-bar`}
      className={cn(
        "group/nudge inline-flex items-center gap-1.5 font-medium text-white transition-colors hover:text-sage focus-visible:text-sage",
        className,
      )}
    >
      <Timer aria-hidden className="size-3.5 text-gold-500" />
      <span>
        Book an appointment in <span className="font-semibold text-gold-500 group-hover/nudge:text-sage">just 60 sec</span>
      </span>
      <ArrowRight aria-hidden className="size-3.5 transition-transform duration-200 group-hover/nudge:translate-x-0.5 motion-reduce:transition-none" />
    </Link>
  );
}

/** `path` is the current pathname; "" marks no tab. */
function HeaderView({ yogaEnabled, path }: { yogaEnabled: boolean; path: string }) {
  const navItems = withShop(navFor(yogaEnabled));
  const [scrolled, setScrolled] = useState(false);
  // Desktop top bar (hours on the left, the phone number on the right): slides away while the page scrolls down, comes back on any scroll up.
  const [topBarHidden, setTopBarHidden] = useState(false);
  const [open, setOpen] = useState(false);
  // No nudge on the booking form itself.
  const nudge = path !== bookingHref;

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
    <PathContext.Provider value={path}>
    {/* Phones and tablets: the announcement strip scrolls away with the page (it is not part of the sticky header),
        so sticky bars that sit under the header keep their offsets. Desktop has the nudge in the top bar below.
        Same layer as the header, so the open menu (z-40, full screen) stays under both; following it closes the menu. */}
    {nudge && (
      <div className="relative z-50 border-b border-white/10 bg-forest-950 text-xs lg:hidden" onClick={() => setOpen(false)}>
        <Container className="flex h-8 items-center justify-center">
          <AppointmentNudge />
        </Container>
      </div>
    )}
    <header
      className={cn(
        // A hairline and a faint shadow from the start, so the header never runs into the page; a deeper shadow once scrolled.
        "load-drop sticky top-0 z-50 border-b border-forest-900/8 transition-all duration-500",
        scrolled
          ? "bg-ivory/80 shadow-soft backdrop-blur-xl"
          : "bg-ivory/70 shadow-[0_1px_10px_-2px_rgb(13_31_23/0.08)] backdrop-blur-lg",
        topBarHidden && "lg:translate-y-[calc(-2rem-1px)]",
      )}
    >
      {/* same dark forest green as the hero trust-stats bar. Tabbing into its links brings it back into view. */}
      <div className="hidden border-b border-white/10 bg-forest-950 text-xs text-white lg:block" onFocusCapture={() => setTopBarHidden(false)}>
        <Container className="relative flex h-8 items-center justify-between">
          <p>We are open on {site.hours}</p>
          {nudge && <AppointmentNudge className="absolute left-1/2 -translate-x-1/2" />}
          <a href={tel(site.phone.consult)} className="flex items-center gap-1.5 transition-colors hover:text-sage">
            <Phone aria-hidden className="size-3" /> <span className="hidden xl:inline">Have a question?</span> {site.phone.consult}
          </a>
        </Container>
      </div>

      <Container className={cn("flex items-center justify-between transition-all duration-500", scrolled ? "h-14" : "h-16")}>
        <Logo eager />
        {/* With the shop on, "Shop" and the cart button need ~120px more: tighten the item padding
            (store only) so nothing wraps. Without the store the header is exactly as before. */}
        <nav
          aria-label="Primary"
          className={cn("ml-auto hidden items-center gap-0.5 xl:mr-4 xl:flex", STORE_ENABLED && "[&>div>a]:px-2 [&>div>a]:whitespace-nowrap [&>div>a]:after:inset-x-2")}
        >
          {navItems.map((item) => (
            <DesktopItem key={item.label} item={item} />
          ))}
        </nav>
        <div className="flex items-center gap-3">
          {/* below desktop width these live in the bottom tab bar (components/layout/mobile-tab-bar.tsx) */}
          {STORE_ENABLED && <AccountButton className="max-lg:hidden" />}
          {STORE_ENABLED && <CartButton className="max-lg:hidden" />}
          {/* Phones and tablets: WhatsApp sits here, left of the menu button; desktop has the floating button instead. */}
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
          // The first row starts below the header, and below the bar above it while that shows (it scrolls away on phones).
          nudge && !scrolled ? "pt-28" : "pt-20 lg:pt-28",
          "fixed inset-x-0 bottom-0 top-0 z-40 overflow-y-auto bg-ivory px-5 pb-24 transition-all duration-500 xl:hidden",
          open ? "visible translate-y-0 opacity-100" : "invisible -translate-y-3 opacity-0",
        )}
      >
        <ul className="divide-y divide-forest-900/10">
          {navItems.map((item) => (
            <MobileItem key={item.label} item={item} onNavigate={() => setOpen(false)} />
          ))}
        </ul>
        <CtaLink href={`${bookingHref}?from=menu`} className="mt-8 w-full">Get an appointment</CtaLink>
      </div>
      {STORE_ENABLED && <CartDrawer />}
    </PathContext.Provider>
  );
}
