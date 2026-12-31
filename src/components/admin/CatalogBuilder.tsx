"use client";

/* Native images keep the exact inventory photo in the printable document. */
/* eslint-disable @next/next/no-img-element */
import { useMemo, useRef, useState } from "react";
import { BRAND } from "@/lib/brand";
import { formatPrice } from "@/lib/utils";
import { imposeBookletPages } from "@/lib/catalog-booklet";
import styles from "./CatalogBuilder.module.css";

export interface CatalogProduct {
  id: string; name: string; category: string; sku: string; price: number; image: string;
  parentId: string | null; variant: string; amount: number; packSize: number;
  unit: string; baseUnit: string; visible: boolean;
}
type Panel = { kind: "cover" | "back" | "products"; items: CatalogProduct[]; number: number };
const sellable = (p: CatalogProduct) => Number.isFinite(p.price) && p.price > 0;

export default function CatalogBuilder({ products, generatedAt }: { products: CatalogProduct[]; generatedAt: string }) {
  const [selected, setSelected] = useState(() => new Set(products.filter(p => p.visible && p.amount >= p.packSize && sellable(p)).map(p => p.id)));
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [inStock, setInStock] = useState(true);
  const [title, setTitle] = useState("Built for your next project.");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [allowMissing, setAllowMissing] = useState(false);
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());
  const printRoot = useRef<HTMLDivElement>(null);
  const categories = [...new Set(products.map(p => p.category))].sort();
  const filtered = products.filter(p => (!category || p.category === category) && (!inStock || p.amount >= p.packSize) && `${p.name} ${p.sku} ${p.variant}`.toLowerCase().includes(search.toLowerCase()));
  const chosen = useMemo(() => products.filter(p => selected.has(p.id) && sellable(p)), [products, selected]);
  const sides = useMemo(() => {
    const panels: Panel[] = [{ kind: "cover", items: chosen.slice(0, 3), number: 1 }];
    for (let i = 0; i < chosen.length; i += 6) panels.push({ kind: "products", items: chosen.slice(i, i + 6), number: panels.length + 1 });
    while ((panels.length + 1) % 4 !== 0) panels.push({ kind: "products", items: [], number: panels.length + 1 });
    panels.push({ kind: "back", items: [], number: panels.length + 1 });
    return imposeBookletPages(panels);
  }, [chosen]);
  const missing = chosen.filter(p => !p.image || failedImages.has(p.id)).length;

  function toggle(id: string) {
    setSelected(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }
  function markFailed(id: string) { setFailedImages(current => new Set([...current, id])); }

  async function printCatalog() {
    setBusy(true); setMessage("");
    try {
      if (document.fonts) await document.fonts.ready;
      const images = Array.from(printRoot.current?.querySelectorAll("img") || []);
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          Promise.all(images.map(img => img.decode().catch(() => undefined))),
          new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Photos are still loading. Wait a moment, then try printing again.")), 20000); }),
        ]);
      } finally { clearTimeout(timer); }
      const broken = images.some(img => !img.complete || img.naturalWidth === 0);
      if ((broken || missing > 0) && !allowMissing) {
        setMessage("Some photos are missing or could not load. Fix their inventory images, or enable printing with placeholders below.");
        return;
      }
      window.print();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not prepare the catalog."); }
    finally { setBusy(false); }
  }

  function photo(product: CatalogProduct, className?: string) {
    return product.image && !failedImages.has(product.id)
      ? <img className={className} src={product.image} alt={product.name} loading="eager" onError={() => markFailed(product.id)} />
      : <div className={styles.placeholder}>Photo unavailable</div>;
  }
  function panel(page: Panel | null) {
    if (!page) return <div className={styles.panel} />;
    if (page.kind === "cover") return <section className={`${styles.panel} ${styles.cover}`}>
      <div className={styles.eyebrow}>{BRAND.name} / Product catalog</div>
      <h2>{title || "Built for your next project."}</h2>
      <p className={styles.coverIntro}>Tools, materials &amp; supplies.<br />Find your next essential.</p>
      <div className={styles.coverPhotos}>{page.items.map(p => <div key={p.id}>{photo(p)}</div>)}</div>
      <div className={styles.coverBottom}><strong>{chosen.length} products. One place.</strong><span>{new Date(generatedAt).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}</span></div>
    </section>;
    if (page.kind === "back") return <section className={`${styles.panel} ${styles.back}`}>
      <p className={styles.eyebrow}>Visit. Choose. Get to work.</p><h2>Your next project<br />starts here.</h2>
      <div className={styles.contact}><h3>{BRAND.name}</h3><p>{BRAND.address}</p><p>{BRAND.phone}</p><p>{BRAND.orderEmail}</p><strong>{BRAND.siteUrl.replace(/^https?:\/\//, "")}</strong></div>
      <div className={styles.finePrint}>Catalog prepared {new Date(generatedAt).toLocaleDateString("en-US", { timeZone: "UTC" })}. Prices are per listed selling unit, before tax. Prices and availability may change. Please confirm current pricing when ordering.</div>
    </section>;
    return <section className={`${styles.panel} ${styles.productPanel}`}>
      <div className={styles.panelHeading}><strong>{BRAND.name}</strong><span>THE COLLECTION</span></div>
      {page.items.length ? <div className={styles.productGrid}>{page.items.map(p => <article key={p.id} className={styles.product}>
        <div className={styles.productPhoto}>{photo(p)}</div>
        <div className={styles.category}>{p.category}</div><h3>{p.name}{p.variant && !p.name.includes(p.variant) ? ` · ${p.variant}` : ""}</h3>
        <div className={styles.price}>{formatPrice(p.price)} <small>/ {p.unit}{p.packSize > 1 ? ` · ${p.packSize} ${p.baseUnit}` : ""}</small></div>
        <div className={styles.sku}>{p.sku}</div>
      </article>)}</div> : <div className={styles.spacerPanel}><h2>More for your next project.</h2><p>Explore the full range online.</p><strong>{BRAND.siteUrl.replace(/^https?:\/\//, "")}</strong></div>}
      <div className={styles.panelFooter}><span>Prices before tax · Subject to availability</span><strong>{String(page.number).padStart(2, "0")}</strong></div>
    </section>;
  }

  return <div className={styles.builder}>
    <fieldset disabled={busy} className={styles.controls}>
      <div className={styles.top}><div><p className={styles.eyebrow}>Print studio</p><h1>Product catalog</h1><p>A folded brochure with your inventory photos and current selling prices.</p></div><button disabled={busy || chosen.length === 0} onClick={printCatalog}>{busy ? "Preparing photos…" : "Print / Save PDF"}</button></div>
      <div className={styles.instructions}><strong>Letter paper · Landscape · Two-sided · Flip on short edge · 100% scale</strong><p>Pages are arranged for folding. Print all sides in order, stack the sheets, then fold together down the center. Turn off browser headers and footers and enable background graphics. For a single-sheet bifold, select up to 12 products.</p></div>
      <label className={styles.titleInput}>Cover headline<input maxLength={70} value={title} onChange={e => setTitle(e.target.value)} /></label>
      <div className={styles.filters}><input aria-label="Search products" placeholder="Search name or SKU" value={search} onChange={e => setSearch(e.target.value)} /><select aria-label="Category" value={category} onChange={e => setCategory(e.target.value)}><option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}</select><label><input type="checkbox" checked={inStock} onChange={e => setInStock(e.target.checked)} />In stock only</label><button onClick={() => setSelected(new Set(filtered.filter(sellable).map(p => p.id)))}>Use filtered products</button></div>
      <div className={styles.selection}><strong>{chosen.length} selected · {sides.length / 2} sheet{sides.length === 2 ? "" : "s"}</strong><button onClick={() => setSelected(new Set())}>Clear selection</button><label><input type="checkbox" checked={allowMissing} onChange={e => setAllowMissing(e.target.checked)} />Allow photo placeholders{missing ? ` (${missing} missing)` : ""}</label></div>
      <p className={styles.hint}>Filters change the list below. “Use filtered products” replaces your selection. Uncheck individual products to curate your brochure. Products without a selling price cannot be selected.</p>
      <div className={styles.picker}>{filtered.map(p => <label key={p.id}><input type="checkbox" disabled={!sellable(p)} checked={selected.has(p.id)} onChange={() => toggle(p.id)} /><span>{p.name}<small>{p.category} · {p.sku}{!p.visible ? " · Hidden from store" : ""}</small></span><strong>{sellable(p) ? formatPrice(p.price) : "Set price"}</strong></label>)}</div>
      {filtered.length === 0 && <p>No products match these filters.</p>}
      {message && <p role="alert" className={styles.error}>{message}</p>}
      <h2 className={styles.previewTitle}>Print preview <small>Outside and inside spreads, in printer order</small></h2>
    </fieldset>
    <div id="catalog-print" ref={printRoot} className={styles.printRoot}>{chosen.length > 0 && sides.map((side, index) => <div key={index} className={styles.spread}>{side.map((p, i) => <div key={i} className={styles.panelSlot}>{panel(p)}</div>)}</div>)}</div>
  </div>;
}
