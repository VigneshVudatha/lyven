'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, ArrowRight, AlertCircle, Eye, EyeOff } from 'lucide-react';

export default function AdminLoginPage() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;

    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Authentication failed');
      }

      router.push('/admin');
      router.refresh();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Invalid credentials';
      setError(msg || 'Invalid credentials');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F3] text-[#0B0B0D] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-neutral-200 rounded-2xl p-8 shadow-sm">
        <div className="text-center mb-8">
          <div className="w-12 h-12 rounded-xl bg-[#0B0B0D] text-[#FAF8F3] flex items-center justify-center mx-auto mb-4 font-serif font-bold text-xl border border-[#C9A45C]/40">
            L
          </div>
          <span className="inline-block text-[10px] font-medium uppercase tracking-[0.22em] text-[#8E6F32] bg-[#FAF8F3] px-3 py-1 rounded-full border border-[#C9A45C]/40">
            Internal Operations
          </span>
          <h1 className="text-2xl font-serif font-semibold tracking-tight text-[#0B0B0D] mt-3">
            LYVEN Admin Portal
          </h1>
          <p className="text-xs text-neutral-500 mt-1.5">
            Sign in to manage orders, catalogue, enquiries, and store operations
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-xl p-3.5 mb-6 flex items-center gap-2.5 text-xs text-red-700"
          >
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label
              htmlFor="admin-password"
              className="block text-[11px] font-medium uppercase tracking-wider text-neutral-600 mb-2"
            >
              Administrator Access Key
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter administrator password"
                className="w-full bg-[#FAF8F3] border border-neutral-200 rounded-xl pl-10 pr-11 py-3 text-sm text-[#0B0B0D] placeholder-neutral-400 focus:outline-none focus:border-[#0B0B0D] focus:bg-white transition-colors"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-[#0B0B0D] p-1"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !password}
            className="w-full py-3.5 bg-[#0B0B0D] text-[#FAF8F3] font-medium text-xs uppercase tracking-[0.18em] rounded-xl hover:bg-neutral-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loading ? (
              'Verifying...'
            ) : (
              <>
                Unlock Admin Portal
                <ArrowRight className="w-4 h-4 text-[#C9A45C]" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
