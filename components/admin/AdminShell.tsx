'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  ShoppingBag,
  Package,
  Users,
  Palette,
  Tag,
  BarChart3,
  Activity,
  Settings,
  Layers,
  LogOut,
  ExternalLink,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Overview', href: '/admin', icon: LayoutDashboard },
  { label: 'Orders', href: '/admin/orders', icon: ShoppingBag },
  { label: 'Products', href: '/admin/products', icon: Package },
  { label: 'Customers', href: '/admin/customers', icon: Users },
  { label: 'Enquiries', href: '/admin/enquiries', icon: Palette },
  { label: 'Reports', href: '/admin/reports', icon: BarChart3 },
  { label: 'Activity', href: '/admin/activity', icon: Activity },
  { label: 'Settings', href: '/admin/settings', icon: Settings },
];

export function AdminSidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onLogout,
}: {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onLogout: () => void;
}) {
  const pathname = usePathname();

  const renderLinks = (isMobile: boolean) => (
    <nav aria-label="Admin navigation" className="space-y-1">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive =
          item.href === '/admin'
            ? pathname === '/admin'
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={isMobile ? onCloseMobile : undefined}
            title={collapsed && !isMobile ? item.label : undefined}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium tracking-wide transition-colors ${
              isActive
                ? 'bg-[#0B0B0D] text-[#FAF8F3] border border-[#0B0B0D]'
                : 'text-neutral-600 hover:text-[#0B0B0D] hover:bg-[#FAF8F3]'
            } ${collapsed && !isMobile ? 'justify-center px-2' : ''}`}
          >
            <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#C9A45C]' : 'text-neutral-500'}`} />
            {(!collapsed || isMobile) && <span>{item.label}</span>}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex flex-col justify-between bg-white border-r border-neutral-200 shrink-0 transition-all duration-200 ${
          collapsed ? 'w-[76px] p-3' : 'w-64 p-5'
        }`}
      >
        <div>
          <div
            className={`flex items-center pb-5 border-b border-neutral-200 mb-5 ${
              collapsed ? 'justify-center' : 'justify-between gap-2'
            }`}
          >
            <Link href="/admin" className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#0B0B0D] text-[#FAF8F3] font-serif font-bold flex items-center justify-center text-sm border border-[#C9A45C]/40 shrink-0">
                L
              </div>
              {!collapsed && (
                <div>
                  <span className="font-serif font-semibold tracking-wider text-sm block text-[#0B0B0D]">
                    LYVEN
                  </span>
                  <span className="text-[10px] uppercase tracking-[0.2em] text-[#8E6F32]">
                    Admin 2.0
                  </span>
                </div>
              )}
            </Link>
            {!collapsed && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Collapse sidebar"
                className="p-1.5 rounded-lg text-neutral-400 hover:text-[#0B0B0D] hover:bg-[#FAF8F3]"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )}
          </div>

          {collapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
              className="w-full flex items-center justify-center p-2 mb-3 rounded-lg text-neutral-400 hover:text-[#0B0B0D] hover:bg-[#FAF8F3]"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          )}

          {renderLinks(false)}
        </div>

        <div className="pt-4 border-t border-neutral-200 space-y-1.5 mt-6">
          <Link
            href="/"
            target="_blank"
            title={collapsed ? 'View Public Store' : undefined}
            className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-neutral-600 hover:text-[#0B0B0D] hover:bg-[#FAF8F3] transition-colors ${
              collapsed ? 'justify-center' : 'justify-between'
            }`}
          >
            {!collapsed && <span>View Storefront</span>}
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </Link>

          <button
            type="button"
            onClick={onLogout}
            title={collapsed ? 'Sign Out' : undefined}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-red-700 hover:bg-red-50 transition-colors ${
              collapsed ? 'justify-center' : 'text-left'
            }`}
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-[#0B0B0D]/50 backdrop-blur-xs flex"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseMobile();
          }}
        >
          <aside
            aria-label="Mobile admin navigation"
            className="w-72 max-w-[85vw] bg-white h-full p-5 flex flex-col justify-between shadow-xl border-r border-neutral-200 overflow-y-auto"
          >
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-neutral-200 mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#0B0B0D] text-[#FAF8F3] font-serif font-bold flex items-center justify-center text-sm border border-[#C9A45C]/40">
                    L
                  </div>
                  <div>
                    <span className="font-serif font-semibold tracking-wider text-sm block text-[#0B0B0D]">
                      LYVEN
                    </span>
                    <span className="text-[10px] uppercase tracking-[0.2em] text-[#8E6F32]">
                      Admin 2.0
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onCloseMobile}
                  aria-label="Close navigation menu"
                  className="p-2 rounded-lg text-neutral-500 hover:text-[#0B0B0D] hover:bg-[#FAF8F3]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {renderLinks(true)}
            </div>

            <div className="pt-4 border-t border-neutral-200 space-y-1.5 mt-6">
              <Link
                href="/"
                target="_blank"
                className="flex items-center justify-between px-3 py-2.5 rounded-xl text-xs text-neutral-600 hover:bg-[#FAF8F3]"
              >
                <span>View Storefront</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
              <button
                type="button"
                onClick={onLogout}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-red-700 hover:bg-red-50 text-left"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}

export function AdminHeader({
  onOpenMobileMenu,
  onLogout,
}: {
  onOpenMobileMenu: () => void;
  onLogout: () => void;
}) {
  const pathname = usePathname();
  const activeItem =
    NAV_ITEMS.find((n) =>
      n.href === '/admin' ? pathname === '/admin' : pathname === n.href || pathname.startsWith(`${n.href}/`)
    ) || NAV_ITEMS[0];

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-neutral-200 px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="md:hidden p-2 rounded-lg border border-neutral-200 text-[#0B0B0D] hover:bg-[#FAF8F3]"
        >
          <Menu className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-2 text-xs">
          <span className="text-neutral-400 hidden sm:inline">LYVEN Admin</span>
          <span className="text-neutral-300 hidden sm:inline">/</span>
          <span className="font-medium text-[#0B0B0D]">{activeItem.label}</span>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FAF8F3] border border-[#C9A45C]/40 text-[10px] font-medium uppercase tracking-wider text-[#8E6F32]">
          Administrator
        </span>
        <button
          type="button"
          onClick={onLogout}
          className="md:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-neutral-200 text-xs text-red-700"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </header>
  );
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  if (pathname === '/admin/login') {
    return <>{children}</>;
  }

  const handleLogout = async () => {
    try {
      await fetch('/api/admin/logout', { method: 'POST' });
    } finally {
      router.push('/admin/login');
      router.refresh();
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F3] text-[#0B0B0D] flex">
      <AdminSidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((prev) => !prev)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        onLogout={handleLogout}
      />
      <div className="flex-1 min-w-0 flex flex-col">
        <AdminHeader
          onOpenMobileMenu={() => setMobileOpen(true)}
          onLogout={handleLogout}
        />
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
