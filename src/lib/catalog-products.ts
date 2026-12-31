/** Apply brochure-only product presentation without changing inventory rows. */
export function prepareCatalogProducts<T extends { name: string; image: string }>(products: T[]): T[] {
  const normalizedName = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();
  const isSenta = (name: string) => /^senta\s+silicone\b/i.test(name.trim());
  const plain = products.find(product => normalizedName(product.name) === "senta silicone" && product.image.trim());
  const image = plain?.image || products.find(product => isSenta(product.name) && product.image.trim())?.image;

  return products
    .filter(product => normalizedName(product.name) !== "senta silicone")
    .map(product => isSenta(product.name) && image ? { ...product, image } : { ...product });
}
