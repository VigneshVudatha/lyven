'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import {
  consumePendingAuthAction,
  isSafeRedirectPath,
  setCustomerAuthState,
} from '@/lib/auth/customer-auth';
import { useCartStore } from '@/lib/cart/store';
import { useWishlistStore } from '@/lib/wishlist/store';

export function executePendingAuthActionIfPresent(): string | null {
  const action = consumePendingAuthAction();
  if (!action) return null;

  if (action.type === 'ADD_TO_CART') {
    useCartStore.getState().addItem(action.item);
    return isSafeRedirectPath(action.returnUrl, '/cart');
  }
  if (action.type === 'BUY_NOW') {
    useCartStore.getState().addItem(action.item);
    return '/checkout';
  }
  if (action.type === 'ADD_TO_WISHLIST') {
    useWishlistStore.getState().addItem(action.product);
    return isSafeRedirectPath(action.returnUrl, '/wishlist');
  }
  if (action.type === 'CHECKOUT') {
    return '/checkout';
  }
  return null;
}

export default function CustomerAuthSync() {
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();

    const syncUser = async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        const authed = Boolean(user);
        setCustomerAuthState(authed);

        if (authed) {
          const target = executePendingAuthActionIfPresent();
          if (target) {
            router.push(target);
          }
        }
      } catch {
        setCustomerAuthState(false);
      }
    };

    syncUser();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const authed = Boolean(session?.user);
      setCustomerAuthState(authed);
      if (authed) {
        const target = executePendingAuthActionIfPresent();
        if (target) {
          router.push(target);
        }
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [router]);

  return null;
}
