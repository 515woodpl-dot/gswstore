import { Suspense } from "react";
import Link from "next/link";
import {
  getStoreItems,
  getStoreCategories,
  getHeroItems,
  getNewArrivals,
} from "@/lib/inventory";
import ShopGrid from "@/components/ShopGrid";
import ProductRow from "@/components/ProductRow";
import NewsletterSignup from "@/components/NewsletterSignup";
import TradeHero from "@/components/TradeHero";

export const revalidate = 5;

interface Props {
  searchParams: Promise<{ q?: string; cat?: string; account?: string }>;
  basePath: "/" | "/shop";
}

export default async function StorefrontPage({ searchParams, basePath }: Props) {
  const { q, cat, account } = await searchParams;
  const isHome = basePath === "/";
  const [items, cats, heroItems, newArrivals] = await Promise.all([
    getStoreItems(),
    getStoreCategories(),
    isHome ? getHeroItems() : [],
    isHome ? getNewArrivals(8) : [],
  ]);

  const CatalogHeading = isHome ? "h2" : "h1";

  const buildUrl = (params: Record<string, string | undefined>) => {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value) search.set(key, value);
    });
    const query = search.toString();
    return `${query ? `${basePath}?${query}` : basePath}#catalog`;
  };

  return (
    <div>
      {account === "closed" && (
        <div className="border-b border-emerald-200 bg-emerald-50 px-4 py-3 text-center text-sm text-emerald-800">
          Your account has been closed. Thanks for shopping with us.
        </div>
      )}

      {isHome && <TradeHero items={heroItems} />}

      {isHome && cats.length > 0 && (
        <section aria-labelledby="shop-categories" className="border-y border-slate-200 bg-white">
          <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
            <h2 id="shop-categories" className="font-display text-xl font-black text-brand-navy">Shop by category</h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {cats.map((category) => (
                <li key={category.id}>
                  <Link href={`/shop?cat=${encodeURIComponent(category.name)}`} className="inline-flex min-h-11 items-center border border-slate-300 px-4 text-sm font-bold text-brand-navy hover:border-brand-blue hover:bg-slate-50">
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* New arrivals */}
      {newArrivals.length > 0 && <ProductRow title="Just In" subtitle="New Arrivals" items={newArrivals} accent="gold" />}

      {/* Catalog */}
      <section id="catalog" className={`scroll-mt-24 bg-brand-navy text-white ${isHome ? "py-20 sm:py-24" : "py-8 sm:py-12"}`}>
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-5 flex flex-col gap-4 border-b border-white/15 pb-4 sm:mb-8 sm:pb-7 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <CatalogHeading className="font-display text-4xl font-black uppercase leading-none tracking-[-0.05em] text-white sm:text-6xl">
                {q ? `Results for "${q}"` : cat ? cat : "All Products"}
              </CatalogHeading>
            </div>
            {q && (
              <Link
                href={cat ? buildUrl({ cat }) : `${basePath}#catalog`}
                className="inline-flex w-fit items-center gap-2 border border-white/25 px-4 py-2 text-xs font-bold text-white hover:border-white"
              >
                ✕ Clear search
              </Link>
            )}
          </div>

          <div className="-mx-4 mb-4 flex sm:mb-7 gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
            <Link
              href={q ? buildUrl({ q }) : `${basePath}#catalog`}
              className={`shrink-0 border px-3 py-2 text-[10px] font-bold uppercase tracking-wide transition ${
                !cat ? "border-brand-gold bg-brand-gold text-white" : "border-white/20 text-white/60 hover:border-white/60 hover:text-white"
              }`}
            >
              All
            </Link>
            {cats.map((c) => (
              <Link
                key={c.id}
                href={buildUrl({ cat: c.name, q })}
                className={`shrink-0 border px-3 py-2 text-[10px] font-bold uppercase tracking-wide transition ${
                  cat === c.name ? "border-brand-gold bg-brand-gold text-white" : "border-white/20 text-white/60 hover:border-white/60 hover:text-white"
                }`}
              >
                {c.name}
              </Link>
            ))}
          </div>

          <Suspense>
            <ShopGrid items={items} cat={cat} q={q} basePath={basePath} />
          </Suspense>
        </div>
      </section>

      {isHome && <NewsletterSignup />}
    </div>
  );
}
