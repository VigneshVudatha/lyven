'use client';

import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Search, X, ArrowRight, Sparkles } from 'lucide-react';
import { SEED_PRODUCTS } from '@/lib/products/data';
import { formatPriceINR, cn } from '@/lib/utils';
import type { Product } from '@/types';

export default function HeaderSearch() {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [results, setResults] = useState<Product[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      setActiveIndex(-1);
      return;
    }

    const q = query.toLowerCase().trim();
    const filtered = SEED_PRODUCTS.filter((product) => {
      return (
        product.name.toLowerCase().includes(q) ||
        product.slug.toLowerCase().includes(q) ||
        product.category.toLowerCase().includes(q) ||
        product.description.toLowerCase().includes(q)
      );
    });
    setResults(filtered);
    setActiveIndex(-1);
  }, [query]);

  // Click outside listener
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isOpen && activeIndex >= 0 && results[activeIndex]) {
      const selected = results[activeIndex];
      setIsOpen(false);
      setActiveIndex(-1);
      router.push(`/products/${selected.slug}`);
      return;
    }

    if (query.trim()) {
      setIsOpen(false);
      setActiveIndex(-1);
      router.push(`/search?q=${encodeURIComponent(query.trim())}`);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setIsOpen(false);
      setActiveIndex(-1);
      return;
    }

    if (!isOpen || results.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev < results.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev > 0 ? prev - 1 : results.length - 1));
    }
  };

  const showDropdown = isOpen && query.trim().length > 0;

  return (
    <div ref={containerRef} className="relative w-full">
      <form onSubmit={handleSubmit} className="relative flex items-center" role="search">
        <Search className="absolute left-3.5 w-3.5 h-3.5 text-neutral-400 pointer-events-none" aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder="Search drops, tees..."
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showDropdown}
          aria-controls="header-search-results"
          aria-activedescendant={
            activeIndex >= 0 && results[activeIndex]
              ? `header-search-option-${results[activeIndex].id}`
              : undefined
          }
          aria-label="Search LYVEN products"
          className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm bg-white/[0.07] hover:bg-white/[0.11] focus:bg-white/[0.14] text-[#FAF8F3] placeholder-neutral-400 rounded-full border border-white/12 focus:border-[#C9A45C] focus:ring-1 focus:ring-[#C9A45C]/60 focus:outline-none transition-all duration-200"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults([]);
              setActiveIndex(-1);
              inputRef.current?.focus();
            }}
            className="absolute right-2.5 p-1 rounded-full text-neutral-400 hover:text-[#FAF8F3] hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Clear search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </form>

      {/* Live Dropdown Results */}
      {showDropdown && (
        <div
          id="header-search-results"
          role="listbox"
          aria-label="Search suggestions"
          className="absolute top-full mt-2 left-0 right-0 z-50 bg-[#0B0B0D] border border-[#C9A45C]/30 rounded-2xl shadow-2xl overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150"
        >
          <div className="px-3.5 py-2.5 bg-white/[0.04] border-b border-white/10 flex items-center justify-between text-[11px] text-neutral-400 font-mono">
            <span className="truncate pr-2">Results for &ldquo;{query}&rdquo;</span>
            <Link
              href={`/search?q=${encodeURIComponent(query.trim())}`}
              onClick={() => {
                setIsOpen(false);
                setActiveIndex(-1);
              }}
              className="text-[#C9A45C] hover:underline flex items-center gap-1 font-semibold shrink-0"
            >
              View all <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-white/[0.06]">
            {results.length > 0 ? (
              results.map((product, index) => {
                const isSelected = index === activeIndex;
                return (
                  <Link
                    key={product.id}
                    id={`header-search-option-${product.id}`}
                    role="option"
                    aria-selected={isSelected}
                    href={`/products/${product.slug}`}
                    onClick={() => {
                      setIsOpen(false);
                      setActiveIndex(-1);
                    }}
                    onMouseEnter={() => setActiveIndex(index)}
                    className={cn(
                      'flex items-center gap-3.5 p-3 transition-colors group border-l-2',
                      isSelected
                        ? 'bg-[#5C1124]/35 border-[#C9A45C]'
                        : 'border-transparent hover:bg-white/[0.06]'
                    )}
                  >
                    <div className="w-12 h-12 rounded-lg bg-[#161720] border border-white/10 overflow-hidden shrink-0 flex items-center justify-center p-1">
                      <img
                        src={
                          product.images?.find((i) => i.isPrimary)?.url ||
                          product.images?.[0]?.url ||
                          '/products/virat-kohli-front.svg'
                        }
                        alt={product.name}
                        className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-xs font-semibold text-[#FAF8F3] truncate group-hover:text-[#C9A45C] transition-colors">
                        {product.name}
                      </h4>
                      <p className="text-[11px] text-neutral-400 truncate mt-0.5 font-mono">
                        {product.fit} · 240 GSM
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-mono font-bold text-[#C9A45C]">
                        {formatPriceINR(product.pricePaise)}
                      </div>
                      <span className="text-[9px] font-mono text-[#15803D] uppercase font-semibold">
                        In Stock
                      </span>
                    </div>
                  </Link>
                );
              })
            ) : (
              <div className="p-6 text-center">
                <Sparkles className="w-5 h-5 text-[#C9A45C] mx-auto mb-2" />
                <p className="text-xs text-[#FAF8F3] font-medium">No ready drops found</p>
                <p className="text-[11px] text-neutral-400 mt-1">
                  Want something custom? Print your artwork in our Studio.
                </p>
                <Link
                  href="/custom-design"
                  onClick={() => {
                    setIsOpen(false);
                    setActiveIndex(-1);
                  }}
                  className="inline-flex items-center gap-1.5 mt-3 px-4 py-2 rounded-full bg-[#5C1124] border border-[#C9A45C]/50 text-[#FAF8F3] text-xs font-mono font-semibold hover:bg-[#4A0D1D] transition-all"
                >
                  Open Custom Studio <ArrowRight className="w-3 h-3 text-[#C9A45C]" />
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
