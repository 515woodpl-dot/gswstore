"use client";

/* Native images keep the exact inventory photo in the printable document. */
/* eslint-disable @next/next/no-img-element */
import { useMemo, useRef, useState, type CSSProperties } from "react";
import { BRAND } from "@/lib/brand";
import { formatPrice } from "@/lib/utils";
import { imposeBookletPages } from "@/lib/catalog-booklet";
import { prepareCatalogProducts } from "@/lib/catalog-products";
import { groupCatalogEntries, splitCatalogEntries, type CatalogEntry } from "@/lib/catalog-layout";
import styles from "./CatalogBuilder.module.css";

export interface CatalogProduct {
  id: string; name: string; category: string; sku: string; price: number; image: string;
  parentId: string | null; variant: string; amount: number; packSize: number;
  unit: string; baseUnit: string; visible: boolean;
}
type Panel = { kind: "cover" | "back" | "products"; items: CatalogEntry[]; number: number };
const sellable = (p: CatalogProduct) => Number.isFinite(p.price) && p.price > 0;

export default function CatalogBuilder({ products: inventoryProducts, generatedAt }: { products: CatalogProduct[]; generatedAt: string }) {
  const products = useMemo(() => prepareCatalogProducts(inventoryProducts), [inventoryProducts]);
  const [selected, setSelected] = useState(() => new Set(products.filter(p => p.visible && p.amount >= p.packSize && sellable(p)).map(p => p.id)));
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [inStock, setInStock] = useState(true);
  const [title, setTitle] = useState("Built for your next project.");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());
  const printRoot = useRef<HTMLDivElement>(null);
  const categories = [...new Set(products.map(p => p.category))].sort();
  const filtered = products.filter(p => (!category || p.category === category) && (!inStock || p.amount >= p.packSize) && `${p.name} ${p.sku} ${p.variant}`.toLowerCase().includes(search.toLowerCase()));
  const chosen = useMemo(() => products.filter(p => selected.has(p.id) && sellable(p)), [products, selected]);
  const grouped = useMemo(() => groupCatalogEntries(chosen), [chosen]);
  const sides = useMemo(() => {
    const content = splitCatalogEntries(grouped);
    const panels: Panel[] = [
      { kind: "cover", items: [], number: 1 },
      ...content.map((items, index) => ({ kind: index === 2 ? "back" as const : "products" as const, items, number: index + 2 })),
    ];
    return imposeBookletPages(panels);
  }, [grouped]);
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
      window.print();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not prepare the catalog."); }
    finally { setBusy(false); }
  }

  function photo(product: CatalogProduct, className?: string) {
    return product.image && !failedImages.has(product.id)
      ? <img className={className} src={product.image} alt={product.name} loading="eager" onError={() => markFailed(product.id)} />
      : null;
  }
  function panel(page: Panel | null) {
    if (!page) return <div className={styles.panel} />;
    if (page.kind === "cover") return <section className={`${styles.panel} ${styles.editorialCover}`}>
      <div className={styles.coverBrand}>{BRAND.name}<span>TRADE SUPPLIES / PRODUCT CATALOG · {new Date(generatedAt).getUTCFullYear()}</span></div>
      <div className={styles.coverCopy}><p>For the work ahead.</p><h2>{title || "Built for your next project."}</h2><div className={styles.coverRule} /><p>Tools. Materials. Finishing essentials.</p></div>
      <div className={styles.coverArtwork}><img src="/catalog/senta-cover.png" alt="Senta silicone sealant" loading="eager" /></div>
      <div className={styles.coverFoot}><strong>VISIT. CHOOSE. GET TO WORK.</strong><span>{BRAND.siteUrl.replace(/^https?:\/\//, "")}</span></div>
    </section>;
    const categories = [...new Set(page.items.map(p => p.category))];
    const units = page.items.reduce((sum, entry) => sum + (entry.options ? 2 : 1), 0);
    const rows = Math.ceil(units / 2);
    const layout = { "--catalog-font": `${Math.max(7, Math.min(11, 15 - rows))}px` } as CSSProperties;
    return <section className={`${styles.panel} ${styles.productPanel}`} style={layout}>
      <div className={styles.panelHeading}><strong>{BRAND.name}</strong><span>THE COLLECTION</span></div>
      <div className={styles.categorySections}>{categories.map(category => {
        const entries = page.items.filter(p => p.category === category);
        const groupRows = Math.ceil(entries.reduce((sum, entry) => sum + (entry.options ? 2 : 1), 0) / 2);
        return <section key={category} className={styles.categorySection} style={{ flex: groupRows }}>
          <h2 className={styles.categoryHeading}>{category}</h2>
          <div className={styles.productGrid} style={{ "--catalog-rows": groupRows } as CSSProperties}>{entries.map(p => <article key={p.id} className={`${styles.product} ${p.options ? styles.optionProduct : ""}`}>
            {p.image && !failedImages.has(p.id) && <div className={styles.productPhoto}>{photo(p)}</div>}
            <div className={styles.productInfo}><h3>{p.name}{!p.options && p.variant && !p.name.includes(p.variant) ? ` · ${p.variant}` : ""}</h3>
              {p.options ? <table className={styles.options}><thead><tr><th>Option</th><th>Price</th></tr></thead><tbody>{p.options.map(option => <tr key={option.id}><td>{option.name.replace(/^senta\s+silicone\s*[-–—:]?\s*/i, "") || option.variant}<small>{option.unit}{option.packSize > 1 ? ` · ${option.packSize} ${option.baseUnit}` : ""}</small></td><td>{formatPrice(option.price)}</td></tr>)}</tbody></table>
                : <div className={styles.price}>{formatPrice(p.price)} <small>/ {p.unit}{p.packSize > 1 ? ` · ${p.packSize} ${p.baseUnit}` : ""}</small></div>}
            </div>
          </article>)}</div>
        </section>;
      })}</div>
      <div className={styles.panelFooter}><span>{page.kind === "back" ? <>{BRAND.address}<br />{BRAND.phone} · {BRAND.siteUrl.replace(/^https?:\/\//, "")}</> : "Prices before tax · Subject to availability"}</span><strong>{String(page.number).padStart(2, "0")}</strong></div>
    </section>;
  }

  return <div className={styles.builder}>
    <fieldset disabled={busy} className={styles.controls}>
      <div className={styles.top}><div><p className={styles.eyebrow}>Print studio</p><h1>Product catalog</h1><p>A folded brochure with your inventory photos and current selling prices.</p></div><button disabled={busy || chosen.length === 0} onClick={printCatalog}>{busy ? "Preparing photos…" : "Print / Save PDF"}</button></div>
      <div className={styles.instructions}><strong>Letter paper · Landscape · Two-sided · Flip on short edge · 100% scale</strong><p>Pages are arranged for folding. All selected products fit on one physical sheet: front and back, four folded panels. Fold once down the center. Turn off browser headers and footers and enable background graphics. Photos and text resize to fit your selection.</p></div>
      <label className={styles.titleInput}>Cover headline<input maxLength={70} value={title} onChange={e => setTitle(e.target.value)} /></label>
      <div className={styles.filters}><input aria-label="Search products" placeholder="Search products" value={search} onChange={e => setSearch(e.target.value)} /><select aria-label="Category" value={category} onChange={e => setCategory(e.target.value)}><option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}</select><label><input type="checkbox" checked={inStock} onChange={e => setInStock(e.target.checked)} />In stock only</label><button onClick={() => setSelected(new Set(filtered.filter(sellable).map(p => p.id)))}>Use filtered products</button></div>
      <div className={styles.selection}><strong>{chosen.length} options · {grouped.length} entries · 1 sheet · 4 panels</strong><button onClick={() => setSelected(new Set())}>Clear selection</button><span>{missing > 0 ? `${missing} products have no photo; no placeholders will be printed.` : ""}</span></div>
      <p className={styles.hint}>Filters change the list below. “Use filtered products” replaces your selection. Uncheck individual products to curate your brochure. Products without a selling price cannot be selected.</p>
      <div className={styles.picker}>{filtered.map(p => <label key={p.id}><input type="checkbox" disabled={!sellable(p)} checked={selected.has(p.id)} onChange={() => toggle(p.id)} /><span>{p.name}<small>{p.category}{!p.visible ? " · Hidden from store" : ""}</small></span><strong>{sellable(p) ? formatPrice(p.price) : "Set price"}</strong></label>)}</div>
      {filtered.length === 0 && <p>No products match these filters.</p>}
      {message && <p role="alert" className={styles.error}>{message}</p>}
      {chosen.length > 48 && <p className={styles.hint}>This is a dense catalog. All products are included on one sheet; review the small print in the preview before printing.</p>}
      <h2 className={styles.previewTitle}>Print preview <small>Outside and inside spreads, in printer order</small></h2>
    </fieldset>
    <div id="catalog-print" ref={printRoot} className={styles.printRoot}>{chosen.length > 0 && sides.map((side, index) => <div key={index} className={styles.spread}>{side.map((p, i) => <div key={i} className={styles.panelSlot}>{panel(p)}</div>)}</div>)}</div>
  </div>;
}
