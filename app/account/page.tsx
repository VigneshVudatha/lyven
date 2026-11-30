'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  MessageCircle,
  ShieldCheck,
  User,
  ShoppingBag,
  LogOut,
  Package,
  AlertCircle,
  CheckCircle2,
  Lock,
  Mail,
  ArrowRight,
  Palette,
  Eye,
  EyeOff,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { isSafeRedirectPath, setCustomerAuthState } from '@/lib/auth/customer-auth';
import { executePendingAuthActionIfPresent } from '@/components/auth/CustomerAuthSync';
import type { User as SupabaseUser } from '@supabase/supabase-js';

function formatAuthError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const msg = raw.toLowerCase();
  if (msg.includes('invalid login credentials') || msg.includes('invalid_credentials')) {
    return 'The email or password you entered is incorrect. Please try again.';
  }
  if (msg.includes('email not confirmed')) {
    return 'Please verify your email address using the confirmation link sent to your inbox before signing in.';
  }
  if (msg.includes('already registered') || msg.includes('user_already_exists')) {
    return 'An account with this email already exists. Try logging in or resetting your password.';
  }
  if (msg.includes('rate limit') || msg.includes('too many requests')) {
    return 'Too many attempts. Please wait a few minutes before trying again.';
  }
  if (msg.includes('network') || msg.includes('failed to fetch')) {
    return 'Unable to connect right now. Please check your internet connection and try again.';
  }
  return fallback;
}

function isValidEmailFormat(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

const SHOW_GOOGLE_OAUTH = false;

function AccountContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTarget = isSafeRedirectPath(
    searchParams.get('redirect') || searchParams.get('next'),
    '/account'
  );

  const [currentUser, setCurrentUser] = useState<SupabaseUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'login' | 'signup' | 'forgot'>('login');

  // Form states
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  // Surface OAuth callback errors cleanly
  useEffect(() => {
    const errParam = searchParams.get('error');
    if (errParam === 'oauth_cancelled') {
      setErrorMessage('Google sign-in was cancelled. You can try again or sign in with email.');
    } else if (errParam === 'auth_exchange_failed') {
      setErrorMessage('Google authentication could not be completed. Please try again.');
    }
  }, [searchParams]);

  // Initialize and check current Supabase session
  useEffect(() => {
    async function checkAuth() {
      try {
        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (session?.user) {
          setCurrentUser(session.user);
        } else {
          setCurrentUser(null);
        }
      } catch (err) {
        console.error('Session check failed:', err);
      } finally {
        setLoading(false);
      }
    }

    checkAuth();
  }, []);

  // Handle Login
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    if (!isValidEmailFormat(email)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setErrorMessage('Please enter your password.');
      return;
    }

    setSubmitting(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        throw error;
      }

      if (data.user) {
        setCustomerAuthState(true);
        setCurrentUser(data.user);
        setPassword('');
        setShowPassword(false);
        setSuccessMessage('Successfully signed in! Welcome back to LYVEN.');
        const resumedTarget = executePendingAuthActionIfPresent();
        if (resumedTarget) {
          router.push(resumedTarget);
        } else if (redirectTarget && redirectTarget !== '/account') {
          router.push(redirectTarget);
        }
      }
    } catch (err: unknown) {
      setErrorMessage(formatAuthError(err, 'Unable to sign in. Please check your credentials and try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Google OAuth (Login & Sign Up)
  const handleGoogleAuth = async () => {
    if (submitting || googleLoading) return;
    setErrorMessage('');
    setSuccessMessage('');
    setGoogleLoading(true);

    try {
      const supabase = createClient();
      const nextPath =
        redirectTarget && redirectTarget !== '/account' ? redirectTarget : '/account';

      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
        },
      });

      if (error) {
        throw error;
      }
    } catch (err: unknown) {
      setErrorMessage(
        formatAuthError(err, 'Unable to continue with Google. Please try again.')
      );
      setGoogleLoading(false);
    }
  };

  // Handle Sign Up
  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    if (fullName.trim().length < 2) {
      setErrorMessage('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!isValidEmailFormat(email)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setErrorMessage('Password must be at least 6 characters long.');
      return;
    }

    setSubmitting(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim() || undefined,
          },
        },
      });

      if (error) {
        throw error;
      }

      if (data.user) {
        setPassword('');
        setShowPassword(false);
        if (data.session) {
          // Automatic session created
          setCustomerAuthState(true);
          setCurrentUser(data.user);
          setSuccessMessage('Account created successfully! Welcome to LYVEN.');
          const resumedTarget = executePendingAuthActionIfPresent();
          if (resumedTarget) {
            router.push(resumedTarget);
          } else if (redirectTarget && redirectTarget !== '/account') {
            router.push(redirectTarget);
          }
        } else {
          // Email confirmation is required by Supabase Auth settings
          setSuccessMessage(
            'Account registration initiated! If email confirmation is enabled, please verify your email to log in.'
          );
          setActiveTab('login');
        }
      }
    } catch (err: unknown) {
      setErrorMessage(formatAuthError(err, 'Registration failed. Please check your details and try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Password Reset
  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    if (!isValidEmailFormat(email)) {
      setErrorMessage('Please enter a valid registered email address.');
      return;
    }

    setSubmitting(true);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/callback?next=/account`,
      });

      if (error) {
        throw error;
      }

      setSuccessMessage('Password reset instructions have been sent to your email.');
    } catch (err: unknown) {
      setErrorMessage(formatAuthError(err, 'Unable to send reset link. Please check the email address.'));
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Logout
  const handleLogout = async () => {
    setLoggingOut(true);
    setErrorMessage('');
    setSuccessMessage('');
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      setCurrentUser(null);
      setPassword('');
      setShowPassword(false);
      setSuccessMessage('You have logged out successfully.');
      setActiveTab('login');
    } catch {
      setErrorMessage('Unable to log out right now. Please try again.');
    } finally {
      setLoggingOut(false);
    }
  };

  // 1. Initial Loading State
  if (loading) {
    return (
      <div className="bg-white text-[#0B0B0D] min-h-[75vh] flex flex-col justify-center items-center font-sans">
        <div className="w-8 h-8 border-2 border-[#C9A45C] border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-xs font-mono uppercase tracking-widest text-neutral-500">Loading Account...</p>
      </div>
    );
  }

  // 2. Authenticated Customer Dashboard View
  if (currentUser) {
    const displayName =
      currentUser.user_metadata?.full_name ||
      currentUser.email?.split('@')[0] ||
      'LYVEN Member';

    return (
      <div className="bg-white text-[#0B0B0D] min-h-[80vh] py-8 sm:py-14 px-4 sm:px-6 lg:px-8 font-sans">
        <div className="max-w-3xl mx-auto space-y-6 sm:space-y-8">
          {/* Top Profile Summary Card */}
          <div className="bg-white border border-neutral-200 rounded-2xl p-6 sm:p-8 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-full bg-[#0B0B0D] text-[#C9A45C] border-2 border-[#C9A45C] flex items-center justify-center font-bold text-lg font-mono shadow-xs">
                {displayName.charAt(0).toUpperCase()}
              </div>
              <div>
                <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#C9A45C] font-bold block mb-0.5">
                  LYVEN MEMBER
                </span>
                <h1 className="text-2xl font-extrabold text-[#0B0B0D] tracking-tight">
                  {displayName}
                </h1>
                <p className="text-xs text-neutral-500 font-mono mt-0.5">{currentUser.email}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-neutral-200 hover:border-[#0B0B0D] hover:bg-neutral-50 text-xs font-bold uppercase tracking-wider text-[#0B0B0D] transition-colors cursor-pointer disabled:opacity-60"
            >
              {loggingOut ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-[#C9A45C] border-t-transparent rounded-full animate-spin" />
                  <span>Signing out...</span>
                </>
              ) : (
                <>
                  <LogOut className="w-3.5 h-3.5 text-neutral-500" />
                  <span>Log Out</span>
                </>
              )}
            </button>
          </div>

          {/* Quick Navigation Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* My Orders Card (Prominent) */}
            <Link
              href="/my-orders"
              className="bg-white border border-neutral-200 hover:border-[#C9A45C] rounded-2xl p-6 shadow-xs group transition-all"
            >
              <div className="w-10 h-10 rounded-xl bg-white border border-neutral-200 flex items-center justify-center text-[#C9A45C] mb-4 group-hover:scale-105 transition-transform">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#0B0B0D]">My Orders</h3>
                <ArrowRight className="w-4 h-4 text-[#C9A45C] group-hover:translate-x-1 transition-transform" />
              </div>
              <p className="text-xs text-neutral-500 mt-1.5 leading-relaxed">
                View your order history, live courier dispatch, and GST tax invoices.
              </p>
            </Link>

            {/* Track Shipment by Ref Card */}
            <Link
              href="/track"
              className="bg-white border border-neutral-200 hover:border-[#C9A45C] rounded-2xl p-6 shadow-xs group transition-all"
            >
              <div className="w-10 h-10 rounded-xl bg-white border border-neutral-200 flex items-center justify-center text-[#C9A45C] mb-4 group-hover:scale-105 transition-transform">
                <Package className="w-5 h-5" />
              </div>
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#0B0B0D]">Track Shipment</h3>
                <ArrowRight className="w-4 h-4 text-[#C9A45C] group-hover:translate-x-1 transition-transform" />
              </div>
              <p className="text-xs text-neutral-500 mt-1.5 leading-relaxed">
                Lookup live courier status using your unique LYVEN order reference.
              </p>
            </Link>

            {/* Custom Design Studio */}
            <Link
              href="/custom-design"
              className="bg-white border border-neutral-200 hover:border-[#C9A45C] rounded-2xl p-6 shadow-xs group transition-all"
            >
              <div className="w-10 h-10 rounded-xl bg-white border border-neutral-200 flex items-center justify-center text-[#C9A45C] mb-4 group-hover:scale-105 transition-transform">
                <Palette className="w-5 h-5" />
              </div>
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#0B0B0D]">Custom Design Studio</h3>
                <ArrowRight className="w-4 h-4 text-[#C9A45C] group-hover:translate-x-1 transition-transform" />
              </div>
              <p className="text-xs text-neutral-500 mt-1.5 leading-relaxed">
                Upload your custom artwork for custom heavyweight tees printed on-demand.
              </p>
            </Link>

            {/* Explore Drops */}
            <Link
              href="/shop"
              className="bg-white border border-neutral-200 hover:border-[#C9A45C] rounded-2xl p-6 shadow-xs group transition-all"
            >
              <div className="w-10 h-10 rounded-xl bg-white border border-neutral-200 flex items-center justify-center text-[#C9A45C] mb-4 group-hover:scale-105 transition-transform">
                <User className="w-5 h-5" />
              </div>
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#0B0B0D]">Browse Catalog</h3>
                <ArrowRight className="w-4 h-4 text-[#C9A45C] group-hover:translate-x-1 transition-transform" />
              </div>
              <p className="text-xs text-neutral-500 mt-1.5 leading-relaxed">
                Discover the latest oversized graphic tees and signature Indian streetwear.
              </p>
            </Link>
          </div>

          {/* Concierge Assistance */}
          <div className="bg-white border border-neutral-200 rounded-2xl p-6 text-center shadow-xs">
            <span className="text-xs text-neutral-500 block mb-3 font-sans">
              Have questions regarding sizing, custom prints, or an existing order?
            </span>
            <a
              href="https://wa.me/916300107759?text=Hi%20LYVEN!%20I%20need%20assistance%20with%20my%20account."
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-white border border-neutral-200 hover:border-[#C9A45C] text-[#0B0B0D] text-xs font-bold uppercase tracking-wider transition-colors shadow-xs"
            >
              <MessageCircle size={15} className="text-[#C9A45C]" />
              <span>Contact LYVEN Concierge on WhatsApp</span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  // 3. Guest / Visitor Auth Form View
  return (
    <div className="bg-white text-[#0B0B0D] min-h-[80vh] flex flex-col justify-center py-8 sm:py-14 px-4 sm:px-6 lg:px-8 pb-28 sm:pb-14 font-sans">
      <div className="max-w-md w-full mx-auto">
        {/* Title and Subtitle */}
        <div className="text-center sm:text-left space-y-2">
          <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#C9A45C] font-bold block">
            CUSTOMER ACCESS
          </span>
          <h1 className="text-3xl font-extrabold text-[#0B0B0D] tracking-tight">
            Account
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 leading-relaxed">
            Sign in or create an account to add items to your cart, save your wishlist, complete checkout, and track your orders.
          </p>
        </div>

        {/* Tab Switcher */}
        <div
          role="tablist"
          aria-label="Account authentication mode"
          className="mt-6 flex rounded-2xl border border-neutral-200 p-1.5 bg-white shadow-xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'login'}
            onClick={() => {
              setActiveTab('login');
              setErrorMessage('');
              setSuccessMessage('');
              setShowPassword(false);
            }}
            className={`flex-1 py-2.5 text-xs font-bold uppercase tracking-wider rounded-xl transition-all cursor-pointer ${
              activeTab === 'login'
                ? 'bg-[#0B0B0D] text-white shadow-xs'
                : 'text-neutral-500 hover:text-[#0B0B0D]'
            }`}
          >
            Log in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'signup'}
            onClick={() => {
              setActiveTab('signup');
              setErrorMessage('');
              setSuccessMessage('');
              setShowPassword(false);
            }}
            className={`flex-1 py-2.5 text-xs font-bold uppercase tracking-wider rounded-xl transition-all cursor-pointer ${
              activeTab === 'signup'
                ? 'bg-[#0B0B0D] text-white shadow-xs'
                : 'text-neutral-500 hover:text-[#0B0B0D]'
            }`}
          >
            Sign up
          </button>
        </div>

        {/* Form Container */}
        <div className="mt-6 bg-white border border-neutral-200 rounded-2xl p-5 sm:p-8 shadow-xs">
          {/* Error Message Alert */}
          {errorMessage && (
            <div
              role="alert"
              className="mb-4 p-3.5 bg-white border border-red-300 rounded-xl text-xs text-red-700 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Success Message Alert */}
          {successMessage && (
            <div
              role="status"
              aria-live="polite"
              className="mb-4 p-3.5 bg-white border border-[#C9A45C] rounded-xl text-xs font-medium text-[#0B0B0D] flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-[#C9A45C] shrink-0 mt-0.5" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* Login Form */}
          {activeTab === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label
                  htmlFor="account-email"
                  className="block text-xs font-bold text-[#0B0B0D] mb-1.5"
                >
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="account-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full pl-10 pr-4 py-3 bg-white border border-neutral-200 focus:border-[#C9A45C] focus:ring-1 focus:ring-[#C9A45C] rounded-xl text-xs sm:text-sm text-[#0B0B0D] placeholder-neutral-400 focus:outline-none transition-colors"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="account-password"
                    className="block text-xs font-bold text-[#0B0B0D]"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('forgot');
                      setErrorMessage('');
                      setSuccessMessage('');
                      setShowPassword(false);
                    }}
                    className="text-[11px] text-[#C9A45C] hover:underline font-semibold transition-colors cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="account-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full pl-10 pr-11 py-3 bg-white border border-neutral-200 focus:border-[#C9A45C] focus:ring-1 focus:ring-[#C9A45C] rounded-xl text-xs sm:text-sm text-[#0B0B0D] placeholder-neutral-400 focus:outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-neutral-500 hover:text-[#0B0B0D] transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || googleLoading}
                className="w-full mt-2 py-3.5 px-4 rounded-xl bg-[#0B0B0D] text-white font-bold text-xs uppercase tracking-wider hover:bg-neutral-800 transition-colors shadow-xs cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                {submitting && (
                  <span className="w-3.5 h-3.5 border-2 border-[#C9A45C] border-t-transparent rounded-full animate-spin" />
                )}
                <span>{submitting ? 'Signing In...' : 'Log In'}</span>
              </button>

              {SHOW_GOOGLE_OAUTH && (
                <>
                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-neutral-200" />
                    <span className="mx-3 shrink-0 text-[10px] font-mono uppercase tracking-widest text-neutral-400">
                      OR
                    </span>
                    <div className="flex-grow border-t border-neutral-200" />
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleAuth}
                    disabled={submitting || googleLoading}
                    className="w-full py-3.5 px-4 rounded-xl bg-white border border-neutral-200 hover:border-neutral-300 hover:bg-neutral-50 active:bg-neutral-100 text-[#0B0B0D] font-semibold text-xs sm:text-sm transition-colors cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A45C]"
                  >
                    {googleLoading ? (
                      <span className="w-4 h-4 border-2 border-[#C9A45C] border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        />
                      </svg>
                    )}
                    <span>{googleLoading ? 'Redirecting to Google...' : 'Continue with Google'}</span>
                  </button>
                </>
              )}
            </form>
          )}

          {/* Sign Up Form */}
          {activeTab === 'signup' && (
            <form onSubmit={handleSignUp} className="space-y-4">
              <div>
                <label
                  htmlFor="signup-name"
                  className="block text-xs font-bold text-[#0B0B0D] mb-1.5"
                >
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="signup-name"
                    type="text"
                    autoComplete="name"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Aarav Sharma"
                    className="w-full pl-10 pr-4 py-3 bg-white border border-neutral-200 focus:border-[#C9A45C] focus:ring-1 focus:ring-[#C9A45C] rounded-xl text-xs sm:text-sm text-[#0B0B0D] placeholder-neutral-400 focus:outline-none transition-colors"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="signup-email"
                  className="block text-xs font-bold text-[#0B0B0D] mb-1.5"
                >
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="signup-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full pl-10 pr-4 py-3 bg-white border border-neutral-200 focus:border-[#C9A45C] focus:ring-1 focus:ring-[#C9A45C] rounded-xl text-xs sm:text-sm text-[#0B0B0D] placeholder-neutral-400 focus:outline-none transition-colors"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="signup-password"
                  className="block text-xs font-bold text-[#0B0B0D] mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="signup-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a secure password"
                    className="w-full pl-10 pr-11 py-3 bg-white border border-neutral-200 focus:border-[#C9A45C] focus:ring-1 focus:ring-[#C9A45C] rounded-xl text-xs sm:text-sm text-[#0B0B0D] placeholder-neutral-400 focus:outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-neutral-500 hover:text-[#0B0B0D] transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-neutral-500 font-sans">
                  Password requirement: minimum 6 characters.
                </p>
              </div>

              <button
                type="submit"
                disabled={submitting || googleLoading}
                className="w-full mt-2 py-3.5 px-4 rounded-xl bg-[#0B0B0D] text-white font-bold text-xs uppercase tracking-wider hover:bg-neutral-800 transition-colors shadow-xs cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                {submitting && (
                  <span className="w-3.5 h-3.5 border-2 border-[#C9A45C] border-t-transparent rounded-full animate-spin" />
                )}
                <span>{submitting ? 'Creating Account...' : 'Create Account'}</span>
              </button>

              {SHOW_GOOGLE_OAUTH && (
                <>
                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-neutral-200" />
                    <span className="mx-3 shrink-0 text-[10px] font-mono uppercase tracking-widest text-neutral-400">
                      OR
                    </span>
                    <div className="flex-grow border-t border-neutral-200" />
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleAuth}
                    disabled={submitting || googleLoading}
                    className="w-full py-3.5 px-4 rounded-xl bg-white border border-neutral-200 hover:border-neutral-300 hover:bg-neutral-50 active:bg-neutral-100 text-[#0B0B0D] font-semibold text-xs sm:text-sm transition-colors cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A45C]"
                  >
                    {googleLoading ? (
                      <span className="w-4 h-4 border-2 border-[#C9A45C] border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        />
                      </svg>
                    )}
                    <span>{googleLoading ? 'Redirecting to Google...' : 'Continue with Google'}</span>
                  </button>
                </>
              )}
            </form>
          )}

          {/* Forgot Password Form */}
          {activeTab === 'forgot' && (
            <form onSubmit={handlePasswordReset} className="space-y-4">
              <div>
                <label
                  htmlFor="reset-email"
                  className="block text-xs font-bold text-[#0B0B0D] mb-1.5"
                >
                  Registered Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="reset-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full pl-10 pr-4 py-3 bg-white border border-neutral-200 focus:border-[#C9A45C] focus:ring-1 focus:ring-[#C9A45C] rounded-xl text-xs sm:text-sm text-[#0B0B0D] placeholder-neutral-400 focus:outline-none transition-colors"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-2 py-3.5 px-4 rounded-xl bg-[#0B0B0D] text-white font-bold text-xs uppercase tracking-wider hover:bg-neutral-800 transition-colors shadow-xs cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                {submitting && (
                  <span className="w-3.5 h-3.5 border-2 border-[#C9A45C] border-t-transparent rounded-full animate-spin" />
                )}
                <span>{submitting ? 'Sending Link...' : 'Send Password Reset Link'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('login');
                  setErrorMessage('');
                  setSuccessMessage('');
                }}
                className="w-full text-center text-xs text-neutral-500 hover:text-[#0B0B0D] font-medium pt-2 block cursor-pointer"
              >
                &larr; Back to Log in
              </button>
            </form>
          )}

          {/* Secondary WhatsApp order notice */}
          <div className="mt-7 pt-6 border-t border-neutral-200 text-center">
            <span className="text-xs text-neutral-500 block mb-3 font-sans">
              Want to place an order or ask a sizing question right now?
            </span>
            <a
              href="https://wa.me/916300107759?text=Hi%20LYVEN!%20I'd%20like%20to%20order%20directly%20over%20WhatsApp."
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl bg-white border border-neutral-200 hover:border-[#C9A45C] text-[#0B0B0D] text-xs font-semibold uppercase tracking-wider transition-colors"
            >
              <MessageCircle size={15} className="text-[#C9A45C]" />
              <span>Order Directly via WhatsApp</span>
            </a>
          </div>

          <div className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-neutral-400 font-mono">
            <ShieldCheck size={13} className="text-[#C9A45C]" />
            <span>Secure Shopper Access</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AccountPage() {
  return (
    <Suspense
      fallback={
        <div className="bg-white text-[#0B0B0D] min-h-[75vh] flex flex-col justify-center items-center font-sans">
          <div className="w-8 h-8 border-2 border-[#C9A45C] border-t-transparent rounded-full animate-spin mb-3" />
          <p className="text-xs font-mono uppercase tracking-widest text-neutral-500">Loading Account...</p>
        </div>
      }
    >
      <AccountContent />
    </Suspense>
  );
}

