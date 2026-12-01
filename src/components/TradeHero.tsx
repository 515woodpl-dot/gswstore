"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatPrice } from "@/lib/utils";
import type { InventoryItem } from "@/types";

const FALLBACK_IMAGE = "/brand/sps-logo-square.png";

export default function TradeHero({ items }: { items: InventoryItem[] }) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const activeIndex = selectedIndex < items.length ? selectedIndex : 0;

  useEffect(() => {
    if (items.length < 2 || paused || hovered || focused) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const timer = window.setTimeout(() => {
      if (!reducedMotion.matches) setSelectedIndex((activeIndex + 1) % items.length);
    }, 5500);
    return () => window.clearTimeout(timer);
  }, [activeIndex, focused, hovered, items.length, paused]);

  if (items.length === 0) return null;

  return (
    <section
      className="sps-grid-texture bg-[#fbfaf7]"
      aria-roledescription="carousel"
      aria-label="Featured products"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-brand-gold">Featured products</p>
          {items.length > 1 && (
            <div className="flex items-center gap-2" role="group" aria-label="Featured product controls">
              {items.map((item, index) => (
                <button key={item.id} type="button" onClick={() => setSelectedIndex(index)}
                  aria-label={`Show ${item.name}`} aria-current={index === activeIndex}
                  className="group grid h-8 min-w-6 place-items-center">
                  <span className={`h-2 rounded-full transition-all ${index === activeIndex ? "w-6 bg-brand-gold" : "w-2 bg-slate-300 group-hover:bg-brand-blue"}`} />
                </button>
              ))}
              <button type="button" onClick={() => setPaused((current) => !current)}
                className="min-h-8 px-2 text-xs font-bold text-brand-navy hover:text-brand-gold motion-reduce:hidden">
                {paused ? "Play" : "Pause"}
              </button>
            </div>
          )}
        </div>

        <div className="overflow-hidden">
          <div className="flex transition-transform duration-500 ease-in-out motion-reduce:transition-none"
            style={{ transform: `translateX(-${activeIndex * 100}%)` }}>
            {items.map((item, index) => {
              const image = item.image_url || item.images?.[0] || FALLBACK_IMAGE;
              const price = item.sale_price ?? item.store_price;

              return (
                <div key={item.id} inert={index !== activeIndex}
                  className="grid w-full shrink-0 items-center gap-5 lg:grid-cols-[0.85fr_1.15fr] lg:gap-12">
                  <div className="min-w-0">
                    {(item.category_name || item.brand) && (
                      <p className="text-[10px] font-black uppercase tracking-[0.16em] text-brand-blue">{item.category_name || item.brand}</p>
                    )}
                    <h2 className="font-display mt-2 break-words text-[clamp(2rem,4.5vw,4.5rem)] font-black uppercase leading-[0.95] tracking-[-0.05em] text-brand-navy">
                      {item.name}
                    </h2>
                    <div className="mt-4 flex flex-wrap items-baseline gap-3">
                      {price > 0 && <strong className="font-display text-3xl font-black text-brand-navy">{formatPrice(price)}</strong>}
                      {item.sale_price != null && item.sale_price < item.store_price && (
                        <span className="text-sm font-bold text-slate-500 line-through">{formatPrice(item.store_price)}</span>
                      )}
                    </div>
                    <Link href={`/shop/product/${item.id}`} className="mt-4 inline-flex min-h-11 items-center bg-brand-gold px-5 py-3 text-xs font-black uppercase tracking-wide text-white transition hover:bg-[#b94721]">
                      View product
                    </Link>
                  </div>

                  <Link href={`/shop/product/${item.id}`} aria-label={`View ${item.name}`}
                    className="flex h-[220px] items-center justify-center border border-slate-200 bg-white p-4 sm:h-[300px] lg:h-[370px]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={image} alt={item.name} className={`h-full w-full object-contain ${image === FALLBACK_IMAGE ? "p-12" : ""}`}
                      onError={(event) => {
                        const element = event.currentTarget;
                        if (element.getAttribute("src") !== FALLBACK_IMAGE) {
                          element.src = FALLBACK_IMAGE;
                          element.classList.add("p-12");
                        }
                      }} />
                  </Link>
                </div>
              );
            })}
          </div>
        </div>

        <Link href="/shop" className="mt-5 inline-block text-xs font-black text-brand-navy underline underline-offset-4 hover:text-brand-gold">
          Shop the catalog →
        </Link>
      </div>
    </section>
  );
}
