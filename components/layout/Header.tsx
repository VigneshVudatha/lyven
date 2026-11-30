'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Palette, Heart, ShoppingBag, User, Package, Menu, X, Truck } from 'lucide-react';
import { useCartStore } from '@/lib/cart/store';
import { useWishlistStore } from '@/lib/wishlist/store';
import HeaderSearch from '@/components/layout/HeaderSearch';
import { cn } from '@/lib/utils';

const DESKTOP_NAV_LINKS = [
  { href: '/shop', label: 'Shop' },
  { href: '/custom-design', label: 'Custom Studio' },
  { href: '/track', label: 'Track Order' },
] as const;

function formatBadgeCount(count: number): string {
  return count > 99 ? '99+' : String(count);
}

export default function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  const cartCount = useCartStore((s) => s.getItemCount());
  const wishlistCount = useWishlistStore((s) => s.getItemCount());

  useEffect(() => {
    setMounted(true);
  }, []);

  // Close mobile drawer on route change
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  // Body scroll lock & Escape key handling for mobile drawer
  useEffect(() => {
    if (!menuOpen) {
      document.body.style.overflow = '';
      return;
    }

    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const isActiveRoute = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <>
      <header className="sticky top-0 z-50 w-full bg-[#0B0B0D]/95 backdrop-blur-md text-[#FAF8F3] border-b border-white/10 shadow-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-2 sm:gap-4 lg:gap-6 h-14 md:h-16 min-w-0">
            {/* Left: Brand Emblem + Wordmark + Primary Desktop Nav */}
            <div className="flex items-center gap-6 lg:gap-8 min-w-0 shrink-0">
              <Link
                href="/"
                className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A45C] rounded-lg p-0.5 flex items-center gap-2 sm:gap-2.5 group shrink-0"
                aria-label="LYVEN Homepage"
              >
                <div className="w-7 h-7 min-[380px]:w-8 min-[380px]:h-8 md:w-9 md:h-9 rounded-full border border-[#C9A45C]/85 bg-[#141418] flex items-center justify-center p-1 shadow-xs group-hover:scale-105 group-hover:border-[#C9A45C] transition-all duration-200 shrink-0">
                  <img
                    src="/brand/lyven-emblem-white.png"
                    alt="LYVEN Emblem"
                    className="w-full h-full object-contain"
                  />
                </div>
                <span className="font-serif-display text-lg min-[380px]:text-xl md:text-[22px] font-semibold tracking-[0.22em] uppercase text-[#FAF8F3] group-hover:text-[#C9A45C] transition-colors whitespace-nowrap leading-none">
                  LYVEN
                </span>
              </Link>

              {/* Desktop / Tablet Primary Navigation Links */}
              <nav aria-label="Primary Navigation" className="hidden md:flex items-center gap-5 lg:gap-7">
                {DESKTOP_NAV_LINKS.map((link) => {
                  const active = isActiveRoute(link.href);
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      className={cn(
                        'relative py-1.5 text-xs font-semibold uppercase tracking-[0.14em] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A45C] rounded-sm',
                        active
                          ? 'text-[#C9A45C]'
                          : 'text-[#FAF8F3]/80 hover:text-[#FAF8F3]'
                      )}
                    >
                      {link.label}
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 right-0 -bottom-0.5 h-[2px] rounded-full bg-gradient-to-r from-[#5C1124] via-[#C9A45C] to-[#5C1124]"
                        />
                      )}
                    </Link>
                  );
                })}
              </nav>
            </div>

            {/* Center: Search Bar (Aligned to md: so tablet & mobile share clean 2-row layout) */}
            <div className="hidden md:flex flex-1 justify-center max-w-xs lg:max-w-sm xl:max-w-md mx-2 min-w-0">
              <HeaderSearch />
            </div>

            {/* Right: Utility Icons (Custom Studio on mobile, Wishlist, Cart, My Orders, Account, Mobile Menu) */}
            <div className="flex items-center gap-0.5 min-[380px]:gap-1 sm:gap-1.5 shrink-0">
              {/* Custom Design Studio Shortcut (Mobile / Small Tablet) */}
              <Link
                href="/custom-design"
                title="Custom Design Studio"
                className={cn(
                  'md:hidden p-1.5 min-[380px]:p-2 rounded-full transition-colors relative flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A45C]',
                  isActiveRoute('/custom-design')
                    ? 'text-[#C9A45C] bg-[#C9A45C]/15 ring-1 ring-[#C9A45C]/30'
                    : 'text-neutral-300 hover:text-[#C9A45C] hover:bg-white/10'
                )}
                aria-label="Custom Design Studio"
              >
                <Palette className="w-[17px] h-[17px] min-[380px]:w-[18px] min-[380px]:h-[18px] stroke-[1.75]" />
              </Link>

              {/* Wishlist */}
              <Link
                href="/wishlist"
                title="Saved Wishlist"
                className={cn(
                  'p-1.5 min-[380px]:p-2 rounded-full transition-colors relative flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A45C]',
                  isActiveRoute('/wishlist')
                    ? 'text-[#C9A45C] bg-[#C9A45C]/15 ring-1 ring-[#C9A45C]/30'
                    : 'text-neutral-300 hover:text-[#C9A45C] hover:bg-white/10'
                )}
                aria-label={`Wishlist, ${mounted ? wishlistCount : 0} items`}
              >
                <Heart className="w-[17px] h-[17px] min-[380px]:w-[18px] min-[380px]:h-[18px] md:w-5 md:h-5 stroke-[1.75]" />
                {mounted && wishlistCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-[#C9A45C] text-[#0B0B0D] text-[9px] font-mono font-bold flex items-center justify-center pointer-events-none">
                    {formatBadgeCount(wishlistCount)}
                  </span>
                )}
              </Link>

              {/* Shopping Bag */}
              <Link
                href="/cart"
                title="Shopping Bag"
                className={cn(
                  'p-1.5 min-[380px]:p-2 rounded-full transition-colors relative flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A45C]',
                  isActiveRoute('/cart')
                    ? 'text-[#C9A45C] bg-[#C9A45C]/15 ring-1 ring-[#C9A45C]/30'
                    : 'text-neutral-300 hover:text-[#C9A45C] hover:bg-white/10'
                )}
                aria-label={`Shopping bag, ${mounted ? cartCount : 0} items`}
              >
                <ShoppingBag className="w-[17px] h-[17px] min-[380px]:w-[18px] min-[380px]:h-[18px] md:w-5 md:h-5 stroke-[1.75]" />
                {mounted && cartCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-[#C9A45C] text-[#0B0B0D] text-[9px] font-mono font-bold flex items-center justify-center pointer-events-none">
                    {formatBadgeCount(cartCount)}
                  </span>
                )}
              </Link>

              {/* My Orders */}
              <Link
                href="/my-orders"
                title="My Orders"
                className={cn(
                  'hidden min-[380px]:flex p-1.5 min-[380px]:p-2 rounded-full transition-colors relative items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A45C]',
                  isActiveRoute('/my-orders')
                    ? 'text-[#C9A45C] bg-[#C9A45C]/15 ring-1 ring-[#C9A45C]/30'
                    : 'text-neutral-300 hover:text-[#C9A45C] hover:bg-white/10'
                )}
                aria-label="My Orders"
              >
                <Package className="w-[17px] h-[17px] min-[380px]:w-[18px] min-[380px]:h-[18px] md:w-5 md:h-5 stroke-[1.75]" />
              </Link>

              {/* Account */}
              <Link
                href="/account"
                title="Account"
                className={cn(
                  'p-1.5 min-[380px]:p-2 rounded-full transition-colors relative flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A45C]',
                  isActiveRoute('/account')
                    ? 'text-[#C9A45C] bg-[#C9A45C]/15 ring-1 ring-[#C9A45C]/30'
                    : 'text-neutral-300 hover:text-[#C9A45C] hover:bg-white/10'
                )}
                aria-label="Account"
              >
                <User className="w-[17px] h-[17px] min-[380px]:w-[18px] min-[380px]:h-[18px] md:w-5 md:h-5 stroke-[1.75]" />
              </Link>

              {/* Mobile / Small-Tablet Menu Trigger */}
              <button
                ref={menuButtonRef}
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                className={cn(
                  'md:hidden p-1.5 min-[380px]:p-2 rounded-full transition-colors relative flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A45C] cursor-pointer',
                  menuOpen
                    ? 'text-[#C9A45C] bg-[#5C1124]/40 ring-1 ring-[#C9A45C]/30'
                    : 'text-neutral-300 hover:text-[#FAF8F3] hover:bg-white/10'
                )}
                aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={menuOpen}
                aria-controls="mobile-nav-drawer"
              >
                {menuOpen ? (
                  <X className="w-5 h-5" />
                ) : (
                  <Menu className="w-5 h-5" />
                )}
              </button>
            </div>
          </div>

          {/* Mobile & Small-Tablet Search Input Row (< md) */}
          <div className="md:hidden pb-2.5">
            <HeaderSearch />
          </div>
        </div>

        {/* Mobile / Small-Tablet Navigation Drawer */}
        {menuOpen && (
          <nav
            id="mobile-nav-drawer"
            className="md:hidden border-t border-white/10 bg-[#0B0B0D] py-5 px-4 max-h-[calc(100dvh-116px)] overflow-y-auto shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Navigation"
          >
            <div className="space-y-4">
              {/* Primary Storefront Links */}
              <div>
                <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#C9A45C] mb-2 px-1">
                  Explore LYVEN
                </p>
                <div className="grid grid-cols-2 gap-2.5 text-xs font-semibold uppercase tracking-wider">
                  <Link
                    href="/"
                    onClick={() => setMenuOpen(false)}
                    className={cn(
                      'min-h-[46px] px-3.5 py-3 rounded-xl border flex items-center justify-center transition-all',
                      isActiveRoute('/')
                        ? 'bg-[#C9A45C]/15 border-[#C9A45C]/50 text-[#C9A45C]'
                        : 'bg-white/[0.05] border-white/10 text-[#FAF8F3] hover:bg-white/10'
                    )}
                  >
                    Home
                  </Link>
                  <Link
                    href="/shop"
                    onClick={() => setMenuOpen(false)}
                    className={cn(
                      'min-h-[46px] px-3.5 py-3 rounded-xl border flex items-center justify-center transition-all',
                      isActiveRoute('/shop')
                        ? 'bg-[#C9A45C]/15 border-[#C9A45C]/50 text-[#C9A45C]'
                        : 'bg-white/[0.05] border-white/10 text-[#FAF8F3] hover:bg-white/10'
                    )}
                  >
                    Shop
                  </Link>
                  <Link
                    href="/custom-design"
                    onClick={() => setMenuOpen(false)}
                    className={cn(
                      'col-span-2 min-h-[48px] px-4 py-3 rounded-xl border font-bold flex items-center justify-center gap-2 transition-all',
                      isActiveRoute('/custom-design')
                        ? 'bg-[#5C1124] border-[#C9A45C] text-[#FAF8F3]'
                        : 'bg-[#5C1124]/60 border-[#C9A45C]/40 text-[#FAF8F3] hover:bg-[#5C1124]/80'
                    )}
                  >
                    <Palette className="w-4 h-4 text-[#C9A45C]" />
                    <span>Custom Studio</span>
                  </Link>
                  <Link
                    href="/track"
                    onClick={() => setMenuOpen(false)}
                    className={cn(
                      'col-span-2 min-h-[46px] px-4 py-3 rounded-xl border flex items-center justify-center gap-2 transition-all',
                      isActiveRoute('/track')
                        ? 'bg-[#C9A45C]/15 border-[#C9A45C]/50 text-[#C9A45C]'
                        : 'bg-white/[0.05] border-white/10 text-[#FAF8F3] hover:bg-white/10'
                    )}
                  >
                    <Truck className="w-4 h-4 text-[#C9A45C]" />
                    <span>Track Order</span>
                  </Link>
                </div>
              </div>

              {/* Account & Bag Links */}
              <div>
                <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-neutral-400 mb-2 px-1">
                  Your Bag &amp; Account
                </p>
                <div className="grid grid-cols-2 gap-2.5 text-xs font-semibold uppercase tracking-wider">
                  <Link
                    href="/wishlist"
                    onClick={() => setMenuOpen(false)}
                    className={cn(
                      'min-h-[46px] px-3.5 py-3 rounded-xl border flex items-center justify-center gap-1.5 transition-all',
                      isActiveRoute('/wishlist')
                        ? 'bg-[#C9A45C]/15 border-[#C9A45C]/50 text-[#C9A45C]'
                        : 'bg-white/[0.05] border-white/10 text-[#FAF8F3] hover:bg-white/10'
                    )}
                  >
                    <Heart className="w-4 h-4 text-[#C9A45C]" />
                    <span>Wishlist ({mounted ? wishlistCount : 0})</span>
                  </Link>
                  <Link
                    href="/cart"
                    onClick={() => setMenuOpen(false)}
                    className={cn(
                      'min-h-[46px] px-3.5 py-3 rounded-xl border flex items-center justify-center gap-1.5 transition-all',
                      isActiveRoute('/cart')
                        ? 'bg-[#C9A45C]/15 border-[#C9A45C]/50 text-[#C9A45C]'
                        : 'bg-white/[0.05] border-white/10 text-[#FAF8F3] hover:bg-white/10'
                    )}
                  >
                    <ShoppingBag className="w-4 h-4 text-[#C9A45C]" />
                    <span>Bag ({mounted ? cartCount : 0})</span>
                  </Link>
                  <Link
                    href="/my-orders"
                    onClick={() => setMenuOpen(false)}
                    className={cn(
                      'min-h-[46px] px-3.5 py-3 rounded-xl border flex items-center justify-center gap-1.5 transition-all',
                      isActiveRoute('/my-orders')
                        ? 'bg-[#C9A45C]/15 border-[#C9A45C]/50 text-[#C9A45C]'
                        : 'bg-white/[0.05] border-white/10 text-[#FAF8F3] hover:bg-white/10'
                    )}
                  >
                    <Package className="w-4 h-4 text-[#C9A45C]" />
                    <span>My Orders</span>
                  </Link>
                  <Link
                    href="/account"
                    onClick={() => setMenuOpen(false)}
                    className={cn(
                      'min-h-[46px] px-3.5 py-3 rounded-xl border flex items-center justify-center gap-1.5 transition-all',
                      isActiveRoute('/account')
                        ? 'bg-[#C9A45C]/15 border-[#C9A45C]/50 text-[#C9A45C]'
                        : 'bg-white/[0.05] border-white/10 text-[#FAF8F3] hover:bg-white/10'
                    )}
                  >
                    <User className="w-4 h-4 text-[#C9A45C]" />
                    <span>Account</span>
                  </Link>
                </div>
              </div>
            </div>
          </nav>
        )}
      </header>

      {/* Backdrop for Mobile Drawer */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs md:hidden"
          onClick={() => setMenuOpen(false)}
          aria-hidden="true"
        />
      )}
    </>
  );
}
