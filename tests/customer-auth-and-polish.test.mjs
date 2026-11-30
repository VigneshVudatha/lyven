import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('Mandatory Customer Authentication & Intent Resumption', () => {
  it('enforces server-side customer authentication on POST /api/orders/create and POST /api/payments/verify', () => {
    const createRoute = read('app/api/orders/create/route.ts');
    assert.ok(createRoute.includes("code: 'AUTH_REQUIRED'"));
    assert.ok(createRoute.includes('{ status: 401 }'));
    assert.ok(createRoute.includes('userId: authUser.id'));

    const verifyRoute = read('app/api/payments/verify/route.ts');
    assert.ok(verifyRoute.includes("code: 'AUTH_REQUIRED'"));
    assert.ok(verifyRoute.includes('{ status: 401 }'));
    assert.ok(verifyRoute.includes('order.userId !== authUser.id'));
    assert.ok(verifyRoute.includes('{ status: 403 }'));

    const proxy = read('proxy.ts');
    assert.ok(proxy.includes("pathname.startsWith('/checkout') && !user"));
    assert.ok(proxy.includes("loginUrl.searchParams.set('redirect', '/checkout')"));
  });

  it('prevents guest mutations in Zustand cart and wishlist stores', () => {
    const cartStore = read('lib/cart/store.ts');
    assert.ok(cartStore.includes('if (!isCustomerAuthenticated()) return;'));

    const wishlistStore = read('lib/wishlist/store.ts');
    assert.ok(wishlistStore.includes('if (!isCustomerAuthenticated()) return;'));
  });

  it('saves and atomically consumes pending auth intent across ProductCard, ProductDetailClient, Cart, and Account', () => {
    const authHelper = read('lib/auth/customer-auth.ts');
    assert.ok(authHelper.includes('savePendingAuthAction'));
    assert.ok(authHelper.includes('consumePendingAuthAction'));
    assert.ok(authHelper.includes("window.sessionStorage.removeItem(PENDING_AUTH_ACTION_KEY)"));
    assert.ok(authHelper.includes('isSafeRedirectPath'));

    const productCard = read('components/products/ProductCard.tsx');
    assert.ok(productCard.includes('!isCustomerAuthenticated()'));
    assert.ok(productCard.includes("type: 'ADD_TO_WISHLIST'"));

    const productDetail = read('app/products/[slug]/ProductDetailClient.tsx');
    assert.ok(productDetail.includes('!isCustomerAuthenticated()'));
    assert.ok(productDetail.includes("type: 'ADD_TO_CART'"));
    assert.ok(productDetail.includes("type: 'BUY_NOW'"));

    const cartPage = read('app/cart/page.tsx');
    assert.ok(cartPage.includes('!isCustomerAuthenticated()'));
    assert.ok(cartPage.includes("type: 'CHECKOUT'"));

    const accountPage = read('app/account/page.tsx');
    assert.ok(accountPage.includes('executePendingAuthActionIfPresent'));
    assert.ok(accountPage.includes('isSafeRedirectPath'));
  });
});

describe('Tracking Auto-Refresh & Storefront Copy Updates', () => {
  it('auto-refreshes /track on tab visibility/focus and 30s active polling without fabricated GPS', () => {
    const trackPage = read('app/track/page.tsx');
    assert.ok(trackPage.includes("document.addEventListener('visibilitychange'"));
    assert.ok(trackPage.includes("window.addEventListener('focus'"));
    assert.ok(trackPage.includes('setInterval(silentRefresh, 30000)'));
    assert.equal(trackPage.toLowerCase().includes('live gps'), false);
  });

  it('replaces Flat ₹400 with 100% COTTON on homepage and WhatsApp Concierge with WhatsApp in Footer', () => {
    const homePage = read('app/page.tsx');
    assert.ok(homePage.includes('100% COTTON'));
    assert.equal(homePage.includes('Flat ₹400'), false);

    const footer = read('components/layout/Footer.tsx');
    assert.ok(footer.includes('<span>WhatsApp</span>'));
    assert.equal(footer.includes('WhatsApp Concierge'), false);
  });
});

describe('Google OAuth & Wishlist Responsiveness', () => {
  it('preserves Google OAuth code while temporarily hiding the button and updates account messaging', () => {
    const accountPage = read('app/account/page.tsx');
    assert.ok(accountPage.includes('const SHOW_GOOGLE_OAUTH = false;'));
    assert.ok(accountPage.includes("provider: 'google'"));
    assert.ok(accountPage.includes('signInWithOAuth'));
    assert.ok(accountPage.includes('/auth/callback?next='));
    assert.ok(accountPage.includes('Continue with Google'));
    assert.ok(accountPage.includes('googleLoading'));
    // Must not advertise guest checkout
    assert.equal(accountPage.toLowerCase().includes('guest checkout'), false);
    // Must not expose OAuth client secret in client bundle
    assert.equal(accountPage.includes('CLIENT_SECRET'), false);
  });

  it('handles OAuth callback code exchange, cancellation, failure, and safe redirects', () => {
    const callback = read('app/auth/callback/route.ts');
    assert.ok(callback.includes('exchangeCodeForSession'));
    assert.ok(callback.includes('isSafeRedirectPath'));
    assert.ok(callback.includes('oauth_cancelled'));
    assert.ok(callback.includes('auth_exchange_failed'));

    const authHelper = read('lib/auth/customer-auth.ts');
    assert.ok(authHelper.includes('window.sessionStorage.setItem'));
    assert.ok(authHelper.includes('window.localStorage.setItem'));
    assert.ok(authHelper.includes('window.localStorage.removeItem'));
  });

  it('uses a responsive 2-col mobile / 3-col tablet / 4-col desktop wishlist grid with overflow protection', () => {
    const wishlistPage = read('app/wishlist/page.tsx');
    assert.ok(wishlistPage.includes('grid-cols-2 md:grid-cols-3 xl:grid-cols-4'));
    assert.ok(wishlistPage.includes('min-w-0'));
    assert.ok(wishlistPage.includes('overflow-x-hidden'));
    assert.ok(wishlistPage.includes('!isCustomerAuthenticated()'));
  });
});
