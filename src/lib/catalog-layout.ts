import type { CatalogProduct } from "@/components/admin/CatalogBuilder";

export interface CatalogEntry extends CatalogProduct { options?: CatalogProduct[] }

export function groupCatalogEntries(products: CatalogProduct[]): CatalogEntry[] {
  const entries: CatalogEntry[] = [];
  const silicones = products.filter(p => /^senta\s+silicone\b/i.test(p.name.trim()));
  for (const product of products) {
    if (silicones.includes(product)) {
      if (product !== silicones[0]) continue;
      entries.push({ ...product, name: "Senta 100% RTV Silicone Sealant", category: "Silicone sealants", options: silicones });
    } else entries.push({ ...product });
  }
  return entries.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

/** Keep categories together; split only large categories that need several panels. */
export function splitCatalogEntries(entries: CatalogEntry[]): CatalogEntry[][] {
  const weight = (entry: CatalogEntry) => entry.options ? 2 : 1;
  const panels: CatalogEntry[][] = [[], [], []];
  const totals = [0, 0, 0];
  const target = Math.max(1, Math.ceil(entries.reduce((sum, entry) => sum + weight(entry), 0) / 3));
  const categories = [...new Set(entries.map(entry => entry.category))];
  for (const category of categories) {
    let chunk: CatalogEntry[] = [], filled = 0;
    const place = () => {
      if (!chunk.length) return;
      const panel = totals.indexOf(Math.min(...totals));
      panels[panel].push(...chunk); totals[panel] += filled;
      chunk = []; filled = 0;
    };
    for (const entry of entries.filter(item => item.category === category)) {
      if (filled && filled + weight(entry) > target) place();
      chunk.push(entry); filled += weight(entry);
    }
    place();
  }
  return panels;
}
