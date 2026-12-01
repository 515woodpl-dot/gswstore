import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { getStoreItem, getStoreItems, getItemReviews } from "@/lib/inventory";
import { formatPrice, stockLabel, stockColor, priceBreakdown } from "@/lib/utils";
import { BRAND } from "@/lib/brand";
import AddToCartButton from "@/components/AddToCartButton";
import VariantSelector from "@/components/VariantSelector";
import ImageGallery from "@/components/ImageGallery";
import Accordion from "@/components/Accordion";
import KeyAttributes from "@/components/KeyAttributes";
import ProductReviews from "@/components/ProductReviews";
import { Stars } from "@/components/Stars";
import { StockBadge } from "@/components/ui";

export const revalidate = 60;
interface Props { params: Promise<{ id: string }> }

function ProductDescription({ text }: { text: string }) {
  const paragraphs = text.replace(/\*\*/g, "").split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter(Boolean);
  return (
    <div className="mt-6 space-y-4 text-sm leading-7 text-slate-600">
      {paragraphs.map((paragraph, index) => <p key={index} className="whitespace-pre-line">{paragraph}</p>)}
    </div>
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  try {
    const { id } = await params;
    const item = await getStoreItem(id);
    const description = (item.description || `Shop ${item.name} for local pickup from ${BRAND.name}.`).replace(/\s+/g, " ").trim();
    const image = item.image_url || item.images?.[0];
    const imageUrl = image ? (image.startsWith("http") ? image : new URL(image, BRAND.siteUrl).toString()) : undefined;
    return {
      title: item.name,
      description,
      openGraph: { title: item.name, description, images: imageUrl ? [imageUrl] : [] },
      twitter: { card: "summary_large_image", title: item.name, description, images: imageUrl ? [imageUrl] : [] },
    };
  } catch {
    return { title: "Product" };
  }
}

export default async function ProductPage({ params }: Props) {
  const { id } = await params;
  let item, allItems, reviews;
  try {
    [item, allItems, reviews] = await Promise.all([getStoreItem(id), getStoreItems(), getItemReviews(id)]);
  } catch {
    notFound();
  }

  const reviewCount = reviews!.length;
  const reviewAvg = reviewCount ? reviews!.reduce((sum, review) => sum + review.rating, 0) / reviewCount : 0;
  const price = priceBreakdown({
    store_price: item!.store_price,
    sale_price: item!.sale_price,
    tax_enabled: item!.tax_enabled,
    tax_rate_percent: item!.tax_rate_percent,
  });
  const related = allItems!.filter((candidate) => candidate.category_name === item!.category_name && candidate.id !== item!.id).slice(0, 3);
  const galleryImages = [...new Set([...(item!.image_url ? [item!.image_url] : []), ...(item!.images ?? [])])];
  const placeholder = "/brand/sps-logo-square.png";
  const productDimensions = item!.dimensions || item!.attributes?.Dimensions || item!.attributes?.Dimension || item!.attributes?.Size || "";

  const attributes = Object.fromEntries(Object.entries(item!.attributes ?? {}).filter(
    ([name, value]) => !["dimensions", "dimension", "size"].includes(name.toLowerCase()) || value !== productDimensions,
  ));

  const sections = [
    {
      title: "Specifications",
      content: (
        <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {item!.brand && <div><dt className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Brand</dt><dd className="mt-1 font-bold text-brand-navy">{item!.brand}</dd></div>}
          {item!.model_number && <div><dt className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Model</dt><dd className="mt-1 font-bold text-brand-navy">{item!.model_number}</dd></div>}
          {item!.voltage && item!.voltage !== "N/A" && <div><dt className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Voltage</dt><dd className="mt-1 font-bold text-brand-navy">{item!.voltage}</dd></div>}
          {item!.weight && <div><dt className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Weight</dt><dd className="mt-1 font-bold text-brand-navy">{item!.weight}</dd></div>}
          {item!.material && <div><dt className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Material</dt><dd className="mt-1 font-bold text-brand-navy">{item!.material}</dd></div>}
          {item!.sku && <div><dt className="text-[10px] font-bold uppercase tracking-wide text-slate-500">SKU</dt><dd className="mt-1 font-bold text-brand-navy">{item!.sku}</dd></div>}
          {item!.category_name && <div><dt className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Category</dt><dd className="mt-1 font-bold text-brand-navy">{item!.category_name}</dd></div>}
        </dl>
      ),
    },
    {
      title: "Pickup & returns",
      content: (
        <div className="space-y-2">
          <p>In-store pickup only. We prepare your order for collection at the Auburn counter.</p>
          <p className="font-bold" style={{ color: stockColor(item!.stock_status) }}>{stockLabel(item!.stock_status, item!.amount)}</p>
        </div>
      ),
    },
  ];

  return (
    <div className="bg-[#fbfaf7]">
      <nav className="mx-auto flex max-w-7xl items-center gap-2 overflow-hidden px-4 py-5 text-[10px] font-bold text-slate-400 sm:px-6 lg:px-8" aria-label="Breadcrumb">
        <Link href="/" className="hover:text-brand-gold">Home</Link><span>/</span>
        <Link href={item!.category_name ? `/shop?cat=${encodeURIComponent(item!.category_name)}#catalog` : "/shop#catalog"} className="hover:text-brand-gold">{item!.category_name || "Shop"}</Link><span>/</span>
        <span className="truncate text-brand-navy">{item!.name}</span>
      </nav>

      <section className="mx-auto grid max-w-7xl items-start gap-10 px-4 pb-8 sm:px-6 lg:grid-cols-[1.12fr_0.88fr] lg:gap-x-16 lg:px-8 lg:pb-10">
        <div className="min-w-0 pt-1 lg:col-start-2 lg:row-start-1">
          <div className="flex items-center justify-between gap-5">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-brand-blue">{item!.brand || "Stone Product Supply"}</p>
            {item!.sku && <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">SKU {item!.sku}</p>}
          </div>
          <div className="mt-3 flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="font-display break-words text-[clamp(1.45rem,6vw,1.875rem)] font-black uppercase leading-[0.98] tracking-[-0.04em] text-brand-navy sm:text-[clamp(2.25rem,5vw,4.5rem)]">{item!.name}</h1>
              {productDimensions && <p className="mt-2 text-sm font-semibold text-brand-blue">Dimensions {productDimensions}</p>}
            </div>
            {galleryImages[0] && (
              <a href="#product-gallery" aria-label="View product photos" className="shrink-0 overflow-hidden border border-slate-200 bg-white lg:hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={galleryImages[0]} alt="" className="h-20 w-20 object-contain sm:h-28 sm:w-28" />
              </a>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
            <StockBadge status={item!.stock_status} />
            {reviewCount > 0 && <a href="#reviews" className="flex items-center gap-2 text-slate-500 hover:text-brand-gold"><Stars value={reviewAvg} /><b>{reviewAvg.toFixed(1)}</b><span>({reviewCount})</span></a>}
          </div>

          {item!.variants?.length ? (
            <div className="mt-5"><VariantSelector product={item!} /></div>
          ) : (
            <div className="mt-5 border-y border-slate-300 py-4 sm:py-6">
              <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-[9px] font-black uppercase tracking-[0.18em] text-slate-400">Counter price</p>
                  {item!.sale_price ? (
                    <div className="mt-1 flex items-baseline gap-3"><p className="font-display text-4xl font-black text-brand-gold">{formatPrice(item!.sale_price)}</p><p className="text-base font-bold text-slate-400 line-through">{formatPrice(item!.store_price)}</p></div>
                  ) : <p className="font-display mt-1 text-4xl font-black text-brand-navy">{formatPrice(item!.store_price)}</p>}
                  {price.taxed && <p className="mt-1 text-[10px] text-slate-500">{formatPrice(price.total)} with {price.taxRate}% tax</p>}
                </div>
                {item!.sale_price && <span className="bg-orange-100 px-3 py-2 text-[9px] font-black uppercase tracking-wide text-brand-gold">On sale</span>}
              </div>
              <AddToCartButton item={item!} />
            </div>
          )}
        </div>

        <div id="product-gallery" className="min-w-0 self-start lg:col-start-1 lg:row-start-1">
          <ImageGallery key={item!.id} images={galleryImages} name={item!.name} />
          <div className="mt-2">
            <div className="mt-6 border-l-[3px] border-emerald-600 bg-emerald-50 p-4">
              <div className="flex items-center gap-3"><span className="grid h-8 w-8 place-items-center rounded-full bg-emerald-600 text-xs font-black text-white">✓</span><p className="text-[10px] text-emerald-800"><b className="block text-xs">{item!.amount > 0 ? "Ready for pickup" : "Check availability"}</b>{stockLabel(item!.stock_status, item!.amount)} at Auburn</p></div>
            </div>
            <ul className="mt-5 grid gap-2 text-[10px] text-slate-500">
              <li>↗ Order by 4 PM for same-day pickup in Auburn.</li>
              <li>↺ Unopened items returnable within 30 days</li>
              <li>? Product question? Call {BRAND.phone}</li>
            </ul>
            {item!.description && <ProductDescription text={item!.description} />}
            <KeyAttributes attributes={attributes} />
            <div className="mt-6">
              <p className="mb-3 text-[10px] font-black uppercase tracking-[0.2em] text-brand-gold">Product details</p>
              <Accordion sections={sections} defaultOpen={0} />
            </div>
            <div id="reviews"><ProductReviews itemId={item!.id} initialReviews={reviews!} /></div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        {related.length > 0 && (
          <section className="border-t border-slate-300 pt-10">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-brand-gold">Keep the job moving</p>
            <h2 className="font-display mt-2 text-4xl font-black uppercase tracking-[-0.05em] text-brand-navy">More in {item!.category_name}</h2>
            <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((relatedItem) => (
                <article key={relatedItem.id} className="group overflow-hidden border border-slate-300 bg-white">
                  <Link href={`/shop/product/${relatedItem.id}`} className="block overflow-hidden bg-[#e5e1da]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={relatedItem.image_url || relatedItem.images?.[0] || placeholder} alt={relatedItem.name} className="aspect-[4/3] w-full object-cover transition duration-500 group-hover:scale-[1.03]" />
                  </Link>
                  <div className="p-5"><p className="text-[9px] font-black uppercase tracking-[0.16em] text-brand-blue">{relatedItem.category_name}</p><h3 className="font-display mt-2 text-lg font-black uppercase text-brand-navy">{relatedItem.name}</h3><p className="mt-3 font-display text-xl font-black text-brand-gold">{formatPrice(relatedItem.sale_price ?? relatedItem.store_price)}</p></div>
                </article>
              ))}
            </div>
          </section>
        )}
      </div>

      <section className="bg-brand-blue text-white">
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_0.9fr_auto] lg:px-8">
          <div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-orange-200">Not sure it fits your setup?</p><h2 className="font-display mt-3 text-4xl font-black uppercase leading-[0.9] tracking-[-0.05em]">Ask someone who knows the work.</h2></div>
          <p className="text-xs leading-6 text-white/65">We’ll confirm material compatibility, sizing, and the right consumables before you order.</p>
          <a href={`tel:${BRAND.phoneRaw}`} className="bg-[#f4efe7] px-5 py-4 text-xs font-black uppercase tracking-wide text-brand-navy">Call the counter →</a>
        </div>
      </section>
    </div>
  );
}
