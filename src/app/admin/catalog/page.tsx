import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { createClient } from "@/lib/supabase/server";
import { positivePackagingFactor } from "@/lib/packaging";
import CatalogBuilder, { type CatalogProduct } from "@/components/admin/CatalogBuilder";

export const dynamic = "force-dynamic";
export const metadata = { title: "Print Catalog — Admin" };

export default async function CatalogPage() {
  const auth = await requireAdmin();
  if (!auth.ok) {
    if (auth.reason === "unauthenticated") redirect("/auth/login?next=/admin/catalog");
    redirect("/?error=not_authorized");
  }
  const sb = await createClient();
  const products: CatalogProduct[] = [];
  // Supabase caps each response; page through inventory so large catalogs are complete.
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await sb.from("inventory")
      .select("id,name,category_name,sku,amount,store_price,sale_price,image_url,images,parent_id,variant_label,base_unit,selling_unit,units_per_sale,store_visible")
      .order("category_name").order("name").order("id").range(offset, offset + 499);
    if (error) return <div className="m-6 rounded-xl bg-rose-50 p-6 text-rose-800">Could not load the catalog. Refresh to try again. No partial catalog was generated.</div>;
    for (const row of data ?? []) products.push({
      id: row.id, name: row.name, category: row.category_name || "Supplies", sku: row.sku || row.id,
      price: row.sale_price == null ? Number(row.store_price) : Number(row.sale_price),
      image: row.image_url || row.images?.[0] || "",
      parentId: row.parent_id, variant: row.variant_label || "",
      amount: Number(row.amount) || 0, packSize: positivePackagingFactor(row.units_per_sale),
      unit: row.selling_unit || "Each", baseUnit: row.base_unit || "Each", visible: row.store_visible === true,
    });
    if (!data || data.length < 500) break;
  }
  return <CatalogBuilder products={products} generatedAt={new Date().toISOString()} />;
}
