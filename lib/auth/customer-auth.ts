import type { CartItem, Product } from '@/types';

export const PENDING_AUTH_ACTION_KEY = 'lyven_pending_auth_action';

export type PendingAuthActionInput =
  | {
      type: 'ADD_TO_CART';
      returnUrl: string;
      item: CartItem;
    }
  | {
      type: 'BUY_NOW';
      returnUrl: string;
      item: CartItem;
    }
  | {
      type: 'ADD_TO_WISHLIST';
      returnUrl: string;
      product: Product;
    }
  | {
      type: 'CHECKOUT';
      returnUrl: string;
    };

export type PendingAuthAction = PendingAuthActionInput & {
  id: string;
  createdAt: number;
};

let _customerAuthenticated = false;

export function setCustomerAuthState(authenticated: boolean): void {
  _customerAuthenticated = Boolean(authenticated);
}

export function isCustomerAuthenticated(): boolean {
  return _customerAuthenticated;
}

export function isSafeRedirectPath(raw: unknown, fallback: string = '/account'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return fallback;
  }
  return trimmed;
}

export function savePendingAuthAction(action: PendingAuthActionInput): void {
  if (typeof window === 'undefined') return;
  const serialized = JSON.stringify({
    ...action,
    id: `pa_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
  });
  try {
    window.sessionStorage.setItem(PENDING_AUTH_ACTION_KEY, serialized);
  } catch {
    // Ignore storage quota / private mode errors
  }
  try {
    window.localStorage.setItem(PENDING_AUTH_ACTION_KEY, serialized);
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function consumePendingAuthAction(): PendingAuthAction | null {
  if (typeof window === 'undefined') return null;
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(PENDING_AUTH_ACTION_KEY);
    window.sessionStorage.removeItem(PENDING_AUTH_ACTION_KEY);
  } catch {
    // Ignore
  }
  try {
    if (!raw) {
      raw = window.localStorage.getItem(PENDING_AUTH_ACTION_KEY);
    }
    window.localStorage.removeItem(PENDING_AUTH_ACTION_KEY);
  } catch {
    // Ignore
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as PendingAuthAction;
    if (!parsed || typeof parsed !== 'object' || !parsed.type) return null;
    // Expire stale pending intents after 30 minutes
    if (typeof parsed.createdAt === 'number' && Date.now() - parsed.createdAt > 30 * 60 * 1000) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingAuthAction(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(PENDING_AUTH_ACTION_KEY);
  } catch {
    // Ignore
  }
  try {
    window.localStorage.removeItem(PENDING_AUTH_ACTION_KEY);
  } catch {
    // Ignore
  }
}
