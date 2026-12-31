"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatPrice } from "@/lib/utils";
import { costForSale } from "@/lib/packaging";
import { BRAND } from "@/lib/brand";

interface OrderItemRow {
  id: string;
  item_id: string | null;
  name: string;
  sku: string | null;
  quantity: number;
  unit_price: number;
  list_price: number | null;
  cost_price: number;
  base_units_per_sale?: number;
  discount_amount: number;
  discount_reason: string;
  status?: "active" | "cancelled";
  cancelled_quantity?: number;
}
interface OrderRow {
  id: string;
  order_number: string;
  created_at: string;
  total: number;
  discount_total: number;
  tax_total: number;
  tax_rate: number;
  tax_city: string;
  tax_zip: string;
  tax_exempt: boolean;
  buyer_type: "personal" | "company";
  payment_method: "cash" | "zelle" | "square" | "legacy_unknown";
  payment_status?: "unpaid" | "pending" | "paid" | "partially_refunded" | "refunded" | "failed";
  reseller_permit_status: "not_required" | "approved" | "rejected";
  status: string;
  source: string | null;
  is_test: boolean;
  sold_by_name: string;
  transaction_type: "sale" | "internal_use";
  internal_use_reason: string;
  order_items: OrderItemRow[];
}
interface InventoryRow { id: string; name: string; amount: number; base_unit?: string | null; selling_unit?: string | null; units_per_sale?: number | null; }

type SaleKindFilter = "all" | "cash" | "online" | "payment_link" | "walk_in";

const SALE_KINDS: { key: SaleKindFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "cash", label: "Cash" },
  { key: "online", label: "Online orders" },
  { key: "payment_link", label: "Payment-link orders" },
  { key: "walk_in", label: "Walk-in orders" },
];

function matchesSaleKind(order: OrderRow, kind: SaleKindFilter) {
  if (kind === "cash") return order.payment_method === "cash";
  if (kind === "online") return order.source === "online";
  if (kind === "payment_link") return order.source === "admin_payment_link";
  if (kind === "walk_in") return order.source === "walk_in";
  return true;
}

function squareAmounts(order: OrderRow, unrefundedReturns = 0) {
  if (order.payment_method !== "square" || order.transaction_type === "internal_use") {
    return { gross: 0, fee: 0, deposit: 0 };
  }
  const grossCents = Math.max(0, Math.round((Number(order.total || 0) + unrefundedReturns) * 100));
  const feeCents = grossCents > 0 ? Math.round(grossCents * 0.026) + 15 : 0;
  return { gross: grossCents / 100, fee: feeCents / 100, deposit: Math.max(0, grossCents - feeCents) / 100 };
}

const RANGES = [
  { key: "today", label: "Today" },
  { key: "week", label: "Last 7 days" },
  { key: "last30", label: "Last 30 days" },
  { key: "last90", label: "Last 90 days" },
  { key: "month", label: "This month" },
  { key: "year", label: "This year" },
  { key: "all", label: "All time" },
];

interface ItemStat {
  id: string;
  name: string;
  qty: number;
  stock: number;
  baseUnit: string;
  sellingUnit: string;
  unitsPerSale: number;
  listRevenue: number;
  discounts: number;
  revenue: number;
  cost: number;
  profit: number;
  costMissing: boolean;
  packagingMismatch: boolean;
}

const money = (value: number) => formatPrice(value);

export default function SalesReport({
  orders: allOrders,
  inventory,
  returnAmounts = {},
  cancelledRecoveryOrders = [],
  range,
  from,
  to,
  loadError,
}: {
  orders: OrderRow[];
  inventory: InventoryRow[];
  returnAmounts?: Record<string, number>;
  cancelledRecoveryOrders?: OrderRow[];
  range: string;
  from: string;
  to: string;
  loadError?: string;
}) {
  const router = useRouter();
  const [expanded, setExpanded] = useState<string | null>("first");
  const [printOrder, setPrintOrder] = useState<OrderRow | null>(null);
  const [showUnsold, setShowUnsold] = useState(false);
  const [showAllOrders, setShowAllOrders] = useState(false);
  const [mobileTab, setMobileTab] = useState<"items" | "orders" | "staff">("items");
  const [repairingCosts, setRepairingCosts] = useState(false);
  const [confirmingRepairCosts, setConfirmingRepairCosts] = useState(false);
  const [costRepairMessage, setCostRepairMessage] = useState("");
  const [showTests, setShowTests] = useState(false);
  const [recoveries, setRecoveries] = useState(cancelledRecoveryOrders);
  const [restoringItem, setRestoringItem] = useState<string | null>(null);
  const [recoveryMessage, setRecoveryMessage] = useState<Record<string, string>>({});
  const [saleKind, setSaleKind] = useState<SaleKindFilter>("all");

  useEffect(() => {
    if (!printOrder) return;
    const clearPrintOrder = () => setPrintOrder(null);
    window.addEventListener("afterprint", clearPrintOrder);
    const timer = window.setTimeout(() => window.print(), 100);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("afterprint", clearPrintOrder);
    };
  }, [printOrder]);
  const testFilteredOrders = useMemo(
    () => showTests ? allOrders : allOrders.filter((order) => !order.is_test),
    [allOrders, showTests],
  );
  const orders = useMemo(
    () => testFilteredOrders.filter((order) => matchesSaleKind(order, saleKind)),
    [saleKind, testFilteredOrders],
  );
  const saleKindCounts = useMemo(() => Object.fromEntries(
    SALE_KINDS.map((kind) => [kind.key, testFilteredOrders.filter((order) => matchesSaleKind(order, kind.key)).length]),
  ) as Record<SaleKindFilter, number>, [testFilteredOrders]);

  async function restoreCancelledItem(orderId: string, item: OrderItemRow) {
    if (!window.confirm(`Restore ${item.quantity * Math.max(1, Number(item.base_units_per_sale) || 1)} unit${item.quantity * Math.max(1, Number(item.base_units_per_sale) || 1) === 1 ? "" : "s"} of ${item.name} to inventory?`)) return;
    setRestoringItem(item.id);
    setRecoveryMessage((current) => ({ ...current, [item.id]: "" }));
    try {
      const response = await fetch(`/api/admin/orders/${orderId}/restore-cancelled-item`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId: item.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not restore inventory.");
      setRecoveryMessage((current) => ({ ...current, [item.id]: `Restored ${result.baseUnitsRestocked} units to inventory.` }));
      setRecoveries((current) => current.map((order) => order.id === orderId ? {
        ...order,
        order_items: order.order_items.map((candidate) => candidate.id === item.id ? { ...candidate, status: "cancelled", cancelled_quantity: candidate.quantity } : candidate),
      } : order));
      router.refresh();
    } catch (error) {
      setRecoveryMessage((current) => ({ ...current, [item.id]: error instanceof Error ? error.message : "Could not restore inventory." }));
    } finally { setRestoringItem(null); }
  }

  function cancelledRecoveryPanel() {
    const repairable = recoveries.flatMap((order) => order.order_items
      .filter((item) => item.item_id && item.status === "active" && Number(item.cancelled_quantity || 0) === 0)
      .map((item) => ({ order, item })));
    if (repairable.length === 0) return null;
    return <section className="mt-4 overflow-hidden rounded-2xl border border-amber-300 bg-amber-50">
      <div className="border-b border-amber-200 px-5 py-4"><h2 className="text-lg font-black text-amber-950">Cancelled order inventory recovery</h2><p className="mt-1 text-sm text-amber-900">These unpaid cancelled items still have active inventory lines. Restore stock once if the cancellation did not return it automatically. They are excluded from sales totals.</p></div>
      <div className="divide-y divide-amber-200">{repairable.map(({ order, item }) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div><p className="font-mono text-sm font-bold text-amber-950">{order.order_number}</p><p className="mt-0.5 text-sm font-semibold text-[#0f172a]">{item.name} × {item.quantity}</p><p className="text-xs text-amber-900">{item.quantity * Math.max(1, Number(item.base_units_per_sale) || 1)} base units to restore</p>{recoveryMessage[item.id] && <p className={`mt-1 text-xs font-bold ${recoveryMessage[item.id].startsWith("Restored") ? "text-emerald-700" : "text-rose-700"}`}>{recoveryMessage[item.id]}</p>}</div><button type="button" onClick={() => restoreCancelledItem(order.id, item)} disabled={restoringItem === item.id} className="min-h-11 rounded-xl bg-[#b4532f] px-4 text-sm font-bold text-white disabled:opacity-50">{restoringItem === item.id ? "Restoring..." : "Restore stock"}</button></div>)}</div>
    </section>;
  }

  // Totals. Quantities on a sale are in SELLING units; stock and cost are per BASE unit,
  // so cost = cost_per_base_unit × qty × base_units_per_sale (see costForSale).
  const stats = useMemo(() => {
    let revenue = 0, cost = 0, discounts = 0, units = 0, internalUnits = 0, saleOrders = 0, squareGross = 0, squareFees = 0, squareDeposit = 0;
    const channels = { walkIn: 0, online: 0, paymentLink: 0, manual: 0 };
    const byStaff: Record<string, { revenue: number; cost: number; discounts: number; count: number }> = {};
    let missingCostUnits = 0;
    const byItem: Record<string, ItemStat> = {};
    for (const item of inventory) {
      byItem[item.id] = {
        id: item.id, name: item.name, qty: 0, stock: Number(item.amount) || 0,
        baseUnit: item.base_unit || "Each", sellingUnit: item.selling_unit || "Each",
        unitsPerSale: Math.max(1, Number(item.units_per_sale) || 1),
        listRevenue: 0, discounts: 0, revenue: 0, cost: 0, profit: 0, costMissing: false, packagingMismatch: false,
      };
    }

    for (const o of orders) {
      if (o.transaction_type === "internal_use") {
        internalUnits += o.order_items.reduce((sum, item) => sum + item.quantity, 0);
        continue;
      }
      saleOrders += 1;
      const square = squareAmounts(o, returnAmounts[o.id] || 0);
      squareGross += square.gross;
      squareFees += square.fee;
      squareDeposit += square.deposit;
      const orderMerchandiseRevenue = o.order_items.reduce((sum, item) => sum + Number(item.unit_price) * item.quantity, 0);
      const orderDiscount = o.order_items.reduce((sum, item) => sum + Number(item.discount_amount || 0), 0);
      revenue += orderMerchandiseRevenue;
      discounts += orderDiscount;
      for (const it of o.order_items) {
        units += it.quantity;
        const itemCost = costForSale(it.cost_price, it.quantity, it.base_units_per_sale);
        const itemRev = Number(it.unit_price) * it.quantity;
        const itemListRevenue = Number(it.list_price ?? it.unit_price) * it.quantity;
        const itemDiscount = Number(it.discount_amount || 0);
        cost += itemCost;

        const key = it.item_id || `sold-${it.id}`;
        if (!byItem[key]) {
          byItem[key] = {
            id: key, name: it.name, qty: 0, stock: 0, baseUnit: "Each", sellingUnit: "Each", unitsPerSale: 1,
            listRevenue: 0, discounts: 0, revenue: 0, cost: 0, profit: 0, costMissing: false, packagingMismatch: false,
          };
        }
        const entry = byItem[key];
        entry.qty += it.quantity;
        entry.listRevenue += itemListRevenue;
        entry.discounts += itemDiscount;
        entry.revenue += itemRev;
        entry.cost += itemCost;
        entry.profit += itemRev - itemCost;
        if (Number(it.cost_price || 0) <= 0 && it.quantity > 0) {
          entry.costMissing = true;
          missingCostUnits += it.quantity;
        }
        // The sale stored its own packaging snapshot. If the product's packaging was
        // edited afterwards, this line's cost no longer matches the current setup.
        if (it.item_id && Math.max(1, Number(it.base_units_per_sale) || 1) !== entry.unitsPerSale) {
          entry.packagingMismatch = true;
        }
      }
      if (o.source === "walk_in") channels.walkIn += orderMerchandiseRevenue;
      else if (o.source === "admin_payment_link") channels.paymentLink += orderMerchandiseRevenue;
      else if (o.source === "manual") channels.manual += orderMerchandiseRevenue;
      else channels.online += orderMerchandiseRevenue;

      const staff = o.sold_by_name || (o.source === "walk_in" ? "Unknown staff" : "Online");
      if (!byStaff[staff]) byStaff[staff] = { revenue: 0, cost: 0, discounts: 0, count: 0 };
      byStaff[staff].revenue += orderMerchandiseRevenue;
      byStaff[staff].discounts += orderDiscount;
      byStaff[staff].count += 1;
      for (const it of o.order_items) byStaff[staff].cost += costForSale(it.cost_price, it.quantity, it.base_units_per_sale);
    }
    const profit = revenue - cost;
    const margin = revenue > 0 ? (profit / revenue) * 100 : 0;
    return {
      revenue, cost, profit, margin, discounts, units, channels, internalUnits, missingCostUnits, squareGross, squareFees, squareDeposit,
      orders: saleOrders,
      byStaff: Object.entries(byStaff).sort((a, b) => b[1].revenue - a[1].revenue),
      byItem: Object.values(byItem).sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name)),
    };
  }, [inventory, orders, returnAmounts]);

  function applyRange(key: string) {
    router.push(`/admin/sales?range=${key}`);
  }
  function applyCustom(f: string, t: string) {
    router.push(`/admin/sales?from=${f}&to=${t}`);
  }

  async function repairHistoricalCosts() {
    setConfirmingRepairCosts(false);
    setRepairingCosts(true);
    setCostRepairMessage("");
    try {
      const response = await fetch("/api/admin/backfill-sale-costs", { method: "POST" });
      const result = await response.json();
      if (!response.ok) {
        setCostRepairMessage(result.error || "Could not repair historical costs.");
        return;
      }
      const updated = Number(result.updated) || 0;
      setCostRepairMessage(
        updated > 0
          ? `${updated} historical sale line${updated === 1 ? "" : "s"} repaired using current landed costs.`
          : "No lines were repaired. Add an Average Landed Cost to the affected products in Inventory first.",
      );
      router.refresh();
    } catch {
      setCostRepairMessage("Could not repair historical costs.");
    } finally {
      setRepairingCosts(false);
    }
  }

  function exportCsv() {
    const rows: string[][] = [
      ["Order", "Date", "Source", "Sold by", "Purchase for", "Payment method", "Tax city", "Tax ZIP", "Tax rate", "Tax charged", "Tax exempt", "Permit status", "Square gross", "Square fee (2.60% + $0.15)", "Final Square deposit", "Item", "SKU", "Qty", "List price", "Sold price", "Cost per base unit", "Base units per sale", "Line cost", "Discount", "Discount reason", "Line total", "Line profit"],
    ];
    for (const o of orders) {
      if (o.transaction_type === "internal_use") continue;
      const square = squareAmounts(o, returnAmounts[o.id] || 0);
      for (const [itemIndex, it] of o.order_items.entries()) {
        const lineTotal = it.unit_price * it.quantity;
        const lineCost = costForSale(it.cost_price, it.quantity, it.base_units_per_sale);
        const costMissing = Number(it.cost_price || 0) <= 0 && it.quantity > 0;
        rows.push([
          o.order_number,
          new Date(o.created_at).toLocaleString(),
          o.source === "walk_in" ? "Walk-in" : o.source === "manual" ? "Manual" : o.source === "admin_payment_link" ? "Payment link" : "Online",
          o.sold_by_name || "",
          o.buyer_type === "company" ? "Company" : "Personal",
          o.payment_method === "square" ? "Square Up" : o.payment_method === "zelle" ? "Zelle" : o.payment_method === "cash" ? "Cash" : "Legacy / unknown",
          o.tax_city || "",
          o.tax_zip || "",
          (Number(o.tax_rate || 0) * 100).toFixed(2) + "%",
          Number(o.tax_total || 0).toFixed(2),
          o.tax_exempt ? "Yes" : "No",
          o.reseller_permit_status || "not_required",
          itemIndex === 0 && square.gross > 0 ? square.gross.toFixed(2) : "",
          itemIndex === 0 && square.fee > 0 ? square.fee.toFixed(2) : "",
          itemIndex === 0 && square.deposit > 0 ? square.deposit.toFixed(2) : "",
          it.name,
          it.sku ?? "",
          String(it.quantity),
          it.list_price != null ? it.list_price.toFixed(2) : "",
          it.unit_price.toFixed(2),
          costMissing ? "" : Number(it.cost_price).toFixed(2),
          String(it.base_units_per_sale || 1),
          costMissing ? "" : lineCost.toFixed(2),
          Number(it.discount_amount).toFixed(2),
          it.discount_reason ?? "",
          lineTotal.toFixed(2),
          costMissing ? "" : (lineTotal - lineCost).toFixed(2),
        ]);
      }
    }
    downloadCsv(rows, `sps-sales-${from}-to-${to}.csv`);
  }

  // QuickBooks Online — Sales Receipt import format.
  // One row per line item; rows sharing a Sales Receipt No. group into one receipt.
  function exportQuickBooks() {
    const rows: string[][] = [
      ["SalesReceiptNo", "Customer", "SalesReceiptDate", "Item(Product/Service)", "ItemDescription", "ItemQuantity", "ItemRate", "ItemAmount"],
    ];
    for (const o of orders) {
      if (o.transaction_type === "internal_use") continue;
      const date = new Date(o.created_at);
      const qbDate = `${date.getMonth() + 1}/${date.getDate()}/${date.getFullYear()}`;
      const customer =
        o.source === "walk_in" ? "Walk-in Customer"
        : o.source === "manual" ? "Walk-in Customer"
        : "Online Customer";
      for (const it of o.order_items) {
        rows.push([
          o.order_number,
          customer,
          qbDate,
          it.name,
          it.discount_reason ? `${it.name} (${it.discount_reason})` : it.name,
          String(it.quantity),
          it.unit_price.toFixed(2),
          (it.unit_price * it.quantity).toFixed(2),
        ]);
      }
    }
    downloadCsv(rows, `gsw-quickbooks-${from}-to-${to}.csv`);
  }

  function downloadCsv(rows: string[][], filename: string) {
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  const listRevenue = stats.byItem.reduce((sum, item) => sum + item.listRevenue, 0);
  const unsoldCount = stats.byItem.filter((item) => item.qty === 0).length;
  const visibleItems = showUnsold ? stats.byItem : stats.byItem.filter((item) => item.qty > 0);
  const mismatchCount = stats.byItem.filter((item) => item.packagingMismatch).length;
  const expandedOrderId = expanded === "first" ? orders[0]?.id ?? null : expanded;
  const displayedOrders = showAllOrders ? orders : orders.slice(0, 8);
  const costUnknown = stats.missingCostUnits > 0;

  function stockLabel(item: ItemStat) {
    return (
      <>
        <span className="font-semibold text-[#0f172a]">{item.stock.toLocaleString()}</span>{" "}
        <span className="text-[#5b6678]">{item.baseUnit}</span>
        {item.unitsPerSale > 1 && (
          <span className="block text-xs text-[#5b6678]">≈ {Math.floor(item.stock / item.unitsPerSale).toLocaleString()} {item.sellingUnit}</span>
        )}
      </>
    );
  }

  function itemPanel(mobile = false) {
    if (mobile) {
      return (
        <div className="divide-y divide-[#e6e8ec]">
          {visibleItems.map((item) => {
            const negative = !item.costMissing && item.profit < 0;
            return (
              <div key={item.id} className={`grid grid-cols-[1fr_auto] gap-3 px-4 py-4 ${item.qty === 0 ? "opacity-50" : ""}`}>
                <div className="min-w-0">
                  <p className="text-[15px] font-bold leading-snug text-[#0f172a]">{item.name}</p>
                  <p className="mt-1 text-sm text-[#5b6678]">{item.qty} sold · {item.stock.toLocaleString()} {item.baseUnit} in stock{item.unitsPerSale > 1 ? ` (${Math.floor(item.stock / item.unitsPerSale).toLocaleString()} ${item.sellingUnit})` : ""}</p>
                  {item.packagingMismatch && <p className="mt-1 text-xs font-semibold text-[#9a4a14]">▲ Packaging changed since this was sold — check cost</p>}
                </div>
                <div className="text-right tabular-nums">
                  <p className="text-base font-bold text-[#0f172a]">{item.qty ? money(item.revenue) : "—"}</p>
                  <p className={`mt-1 text-sm font-bold ${item.costMissing ? "text-[#9a4a14]" : negative ? "text-[#b4233a]" : "text-[#23694a]"}`}>{item.qty ? item.costMissing ? "Cost missing" : money(item.profit) : "—"}</p>
                </div>
              </div>
            );
          })}
          <div className="sticky bottom-0 grid grid-cols-3 gap-3 bg-[#0f172a] px-4 py-4 text-white shadow-[0_-4px_16px_rgba(15,23,42,.12)]">
            <MiniTotal label="Units" value={String(stats.units)} />
            <MiniTotal label="Revenue" value={money(stats.revenue)} />
            <MiniTotal label="Profit" value={costUnknown ? "Unknown" : money(stats.profit)} />
          </div>
        </div>
      );
    }
    return (
      <section className="overflow-hidden rounded-2xl border border-[#e6e8ec] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e6e8ec] px-5 py-4">
          <div>
            <h2 className="text-lg font-black text-[#0f172a]">Sales and profit by item</h2>
            <p className="text-sm text-[#5b6678]">Qty is in selling units. Stock is in base units. Cost = cost per base unit × qty × base units per sale.</p>
          </div>
          {unsoldCount > 0 && <button type="button" onClick={() => setShowUnsold((value) => !value)} className="min-h-11 rounded-xl border border-[#e6e8ec] px-4 text-sm font-bold text-[#5b6678] hover:bg-[#fbfaf8]">{showUnsold ? `Hide ${unsoldCount} unsold` : `Show ${unsoldCount} unsold`}</button>}
        </div>
        {mismatchCount > 0 && <p className="border-b border-amber-200 bg-amber-50 px-5 py-3 text-sm font-semibold text-amber-900">▲ {mismatchCount} product{mismatchCount === 1 ? " was" : "s were"} sold under different packaging than it has now. Those lines keep the packaging they were sold with, so their cost and profit can look wrong. Confirm the packaging and re-check the sale.</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-sm tabular-nums">
            <thead className="bg-[#fbfaf8] text-xs font-bold uppercase tracking-wide text-[#5b6678]">
              <tr>
                <th className="px-5 py-3 text-left">Item</th>
                <th className="px-3 py-3 text-right">Qty sold</th>
                <th className="px-3 py-3 text-right">In stock</th>
                <th className="px-3 py-3 text-right">List</th>
                <th className="px-3 py-3 text-right">Discount</th>
                <th className="px-3 py-3 text-right">Net</th>
                <th className="px-3 py-3 text-right">Cost</th>
                <th className="px-3 py-3 text-right">Profit</th>
                <th className="px-5 py-3 text-right">Margin</th>
              </tr>
            </thead>
            <tbody>
              {visibleItems.map((item) => {
                const margin = item.revenue > 0 ? item.profit / item.revenue * 100 : 0;
                const negative = !item.costMissing && item.profit < 0;
                return (
                  <tr key={item.id} className={`border-t border-[#eef0f2] align-middle ${item.qty === 0 ? "text-slate-400" : "text-[#5b6678]"}`}>
                    <td className="max-w-[360px] px-5 py-3 font-semibold text-[#0f172a]">
                      {item.name}
                      {item.packagingMismatch && <span title="Packaging was edited after this item sold" className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold uppercase text-amber-800">Packaging changed</span>}
                    </td>
                    <td className="px-3 py-3 text-right">{item.qty || "—"}</td>
                    <td className="px-3 py-3 text-right">{stockLabel(item)}</td>
                    <td className="px-3 py-3 text-right">{item.qty ? money(item.listRevenue) : "—"}</td>
                    <td className="px-3 py-3 text-right text-[#9a4a14]">{item.discounts ? `−${money(item.discounts)}` : "—"}</td>
                    <td className="px-3 py-3 text-right font-semibold text-[#0f172a]">{item.qty ? money(item.revenue) : "—"}</td>
                    <td className={`px-3 py-3 text-right ${item.costMissing && item.qty ? "font-bold text-[#9a4a14]" : ""}`}>{item.qty ? item.costMissing ? "Missing" : money(item.cost) : "—"}</td>
                    <td className={`px-3 py-3 text-right font-bold ${negative ? "text-[#b4233a]" : item.qty ? "text-[#23694a]" : ""}`}>{item.qty ? item.costMissing ? "—" : money(item.profit) : "—"}</td>
                    <td className={`px-5 py-3 text-right font-bold ${negative ? "text-[#b4233a]" : item.qty ? "text-[#23694a]" : ""}`}>{item.qty ? item.costMissing ? "—" : `${margin.toFixed(1)}%` : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[#cbd1d8] bg-[#fbfaf8] text-base font-black text-[#0f172a]">
                <td className="px-5 py-4">Totals</td>
                <td className="px-3 py-4 text-right">{stats.units}</td>
                <td className="px-3 py-4 text-right text-sm font-semibold text-[#5b6678]">—</td>
                <td className="px-3 py-4 text-right">{money(listRevenue)}</td>
                <td className="px-3 py-4 text-right text-[#9a4a14]">{stats.discounts ? `−${money(stats.discounts)}` : "—"}</td>
                <td className="px-3 py-4 text-right">{money(stats.revenue)}</td>
                <td className="px-3 py-4 text-right">{costUnknown ? "Incomplete" : money(stats.cost)}</td>
                <td className={`px-3 py-4 text-right ${stats.profit < 0 ? "text-[#b4233a]" : "text-[#23694a]"}`}>{costUnknown ? "—" : money(stats.profit)}</td>
                <td className={`px-5 py-4 text-right ${stats.profit < 0 ? "text-[#b4233a]" : "text-[#23694a]"}`}>{costUnknown ? "—" : `${stats.margin.toFixed(1)}%`}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e6e8ec] bg-[#fbfaf8] px-5 py-3 text-sm text-[#5b6678]">
          <span>Net revenue excludes sales tax. Square deposit uses 2.60% + $0.15 per transaction.</span>
          {stats.missingCostUnits > 0 && <button type="button" onClick={() => setConfirmingRepairCosts(true)} disabled={repairingCosts} className="min-h-10 font-bold text-[#9a4a14] disabled:opacity-50">{repairingCosts ? "Repairing…" : `Repair ${stats.missingCostUnits} missing costs`}</button>}
        </div>
        {costRepairMessage && <p className="border-t border-amber-200 bg-amber-50 px-5 py-3 text-sm font-semibold text-amber-900">{costRepairMessage}</p>}
      </section>
    );
  }

  function staffPanel() {
    return (
      <section className="rounded-2xl border border-[#e6e8ec] bg-white p-5">
        <h2 className="text-lg font-black text-[#0f172a]">By staff member</h2>
        <div className="mt-4 space-y-4">
          {stats.byStaff.length === 0 ? <p className="text-sm text-[#5b6678]">No staff sales in this period.</p> : stats.byStaff.map(([name, member]) => {
            const share = stats.revenue > 0 ? member.revenue / stats.revenue * 100 : 0;
            return (
              <div key={name}>
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <p className="text-base font-bold text-[#0f172a]">{name}</p>
                    <p className="text-sm text-[#5b6678]">{member.count} order{member.count === 1 ? "" : "s"}{member.discounts ? ` · −${money(member.discounts)} discounts` : ""}</p>
                  </div>
                  <p className="text-lg font-black tabular-nums text-[#0f172a]">{money(member.revenue)}</p>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#eceff2]"><div className="h-full rounded-full bg-[#b4532f]" style={{ width: `${Math.max(2, share)}%` }} /></div>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  function ordersPanel() {
    return (
      <section className="overflow-hidden rounded-2xl border border-[#e6e8ec] bg-white">
        <div className="flex items-center justify-between border-b border-[#e6e8ec] px-5 py-4">
          <h2 className="text-lg font-black text-[#0f172a]">Orders</h2>
          <span className="text-xs font-bold uppercase tracking-wide text-[#5b6678]">Newest first</span>
        </div>
        <div>
          {displayedOrders.length === 0 ? <p className="px-5 py-10 text-center text-sm text-[#5b6678]">No sales in this period.</p> : displayedOrders.map((order) => {
            const isOpen = expandedOrderId === order.id;
            const square = squareAmounts(order, returnAmounts[order.id] || 0);
            return (
              <article key={order.id} className="border-b border-[#eef0f2] last:border-0">
                <button type="button" onClick={() => setExpanded(isOpen ? null : order.id)} className="flex min-h-16 w-full items-center justify-between gap-3 px-5 py-3 text-left hover:bg-[#fbfaf8]">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-sm font-bold text-[#0f172a]">{order.order_number}</p>
                    <p className="mt-0.5 text-sm text-[#5b6678]">{new Date(order.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })} · {order.source === "admin_payment_link" ? "Payment link" : order.source === "walk_in" ? "Walk-in" : order.source === "manual" ? "Manual" : "Online"} · {order.sold_by_name || "—"}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-base font-black tabular-nums text-[#0f172a]">{money(order.total)}</p>
                    <p className="text-xs font-bold uppercase text-[#5b6678]">{order.payment_method === "square" ? "Square" : order.payment_method || "Legacy"}</p>
                  </div>
                </button>
                {isOpen && (
                  <div className="border-t border-[#eef0f2] bg-[#fbfaf8] px-4 py-4">
                    <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-bold uppercase">
                      <span className="rounded-md bg-white px-2.5 py-1.5 text-[#5b6678] ring-1 ring-[#e6e8ec]">{order.buyer_type === "company" ? "Company" : "Personal"}</span>
                      <span className="rounded-md bg-white px-2.5 py-1.5 text-[#5b6678] ring-1 ring-[#e6e8ec]">{order.tax_city || "No city"} {order.tax_zip || ""} · {money(order.tax_total || 0)} tax</span>
                      {order.is_test && <span className="rounded-md bg-violet-100 px-2.5 py-1.5 text-violet-700">Test</span>}
                      <button type="button" onClick={() => setPrintOrder(order)} className="ml-auto min-h-11 rounded-xl bg-[#b4532f] px-4 text-sm font-bold normal-case text-white hover:bg-[#963f22]">
                        🖨 Print order
                      </button>
                    </div>
                    <div className="space-y-2">{order.order_items.map((item) => <CompactOrderItem key={item.id} item={item} order={order} onSaved={() => router.refresh()} />)}</div>
                    {(returnAmounts[order.id] || 0) > 0 && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Returned items total {money(returnAmounts[order.id])}. The register payment was not changed; reconcile any customer refund separately.</p>}
                    {square.gross > 0 && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Square: {money(square.gross)} − {money(square.fee)} = <strong>{money(square.deposit)} deposit</strong></p>}
                    {(order.source === "walk_in" || order.source === "manual") && (
                      <div className="mt-4 flex min-h-11 flex-wrap items-center justify-end gap-4 border-t border-[#e6e8ec] pt-3">
                        {order.transaction_type !== "internal_use" && <InternalUseButton orderId={order.id} onSaved={() => router.refresh()} />}
                        <DeleteSaleButton orderId={order.id} orderNumber={order.order_number} onDeleted={() => router.refresh()} />
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
          {orders.length > 8 && <button type="button" onClick={() => setShowAllOrders((value) => !value)} className="min-h-12 w-full border-t border-[#e6e8ec] px-4 text-sm font-bold text-[#b4532f] hover:bg-[#fbfaf8]">{showAllOrders ? "Show newest 8" : `${orders.length - 8} more orders · View all`}</button>}
        </div>
      </section>
    );
  }

  return (
    <div className="admin-dashboard mx-auto max-w-[1680px] px-4 py-5 sm:px-6 lg:px-8">
      {printOrder && <section id="sales-order-print" className="hidden" aria-label="Printable invoice">
        <header className="invoice-header">
          <div>
            <p className="invoice-eyebrow">Tools · Materials · Supplies</p>
            <h1 className="invoice-brand">{BRAND.name}</h1>
            <p className="invoice-contact">{BRAND.address}<br />{BRAND.phone} · {BRAND.orderEmail}</p>
          </div>
          <div className="invoice-reference">
            <p className="invoice-title">Invoice</p>
            <p className="invoice-number">{printOrder.order_number}</p>
            <p className="invoice-date">{new Date(printOrder.created_at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}</p>
          </div>
        </header>
        <div className="invoice-details mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <p><strong>Sale:</strong> {printOrder.source === "walk_in" ? "Walk-in" : printOrder.source === "manual" ? "Manual" : printOrder.source === "admin_payment_link" ? "Payment link" : "Online"}</p>
          <p><strong>Purchase for:</strong> {printOrder.buyer_type === "company" ? "Company" : "Personal"}</p>
          {printOrder.sold_by_name && <p><strong>Sold by:</strong> {printOrder.sold_by_name}</p>}
          {printOrder.tax_city && <p><strong>Location:</strong> {printOrder.tax_city} {printOrder.tax_zip}</p>}
        </div>
        <table className="invoice-items mt-6 w-full border-collapse text-sm">
          <thead><tr className="border-b border-slate-400 text-left"><th className="py-2">Item</th><th className="py-2 text-right">Qty</th><th className="py-2 text-right">Each</th><th className="py-2 text-right">Amount</th></tr></thead>
          <tbody>{printOrder.order_items.map((item) => <tr key={item.id} className="border-b border-slate-200"><td className="py-3 pr-3">{item.name}{item.sku ? <span className="block text-xs text-slate-500">SKU {item.sku}</span> : null}</td><td className="py-3 text-right">{item.quantity}</td><td className="py-3 text-right">{money(Number(item.unit_price))}</td><td className="py-3 text-right">{money(Number(item.unit_price) * item.quantity)}</td></tr>)}</tbody>
        </table>
        <div className="invoice-totals ml-auto mt-5 w-full max-w-xs space-y-2 text-sm">
          <div className="flex justify-between"><span>Subtotal</span><span>{money(printOrder.order_items.reduce((sum, item) => sum + Number(item.unit_price) * item.quantity, 0))}</span></div>
          <div className="flex justify-between"><span>Tax</span><span>{money(Number(printOrder.tax_total) || 0)}</span></div>
          <div className="invoice-total flex justify-between border-t-2 pt-2 text-lg font-black"><span>Total</span><span>{money(Number(printOrder.total) || 0)}</span></div>
        </div>
        <footer className="invoice-footer">
          <p>Payment method: {printOrder.payment_method === "square" ? "Square" : printOrder.payment_method === "legacy_unknown" ? "Legacy / unknown" : printOrder.payment_method}</p>
          <p className="invoice-thanks">Thank you for your business.</p>
          <p>{BRAND.siteUrl.replace(/^https?:\/\//, "")}</p>
        </footer>
      </section>}
      {confirmingRepairCosts && <div role="alertdialog" aria-labelledby="repair-costs-title" aria-describedby="repair-costs-description" className="fixed inset-x-4 bottom-4 z-[100] mx-auto flex max-w-3xl flex-wrap items-center gap-3 rounded-2xl border border-white/20 bg-[#0f172a] p-4 text-white shadow-2xl sm:bottom-6">
        <div className="min-w-0 flex-1"><p id="repair-costs-title" className="font-bold">Repair historical costs?</p><p id="repair-costs-description" className="mt-1 text-sm text-white/85">This estimates missing costs from each product&apos;s current average landed cost. Existing recorded costs are kept.</p></div>
        <button type="button" onClick={() => setConfirmingRepairCosts(false)} className="min-h-11 rounded-lg border border-white/40 px-4 font-bold text-white">Cancel</button>
        <button type="button" onClick={repairHistoricalCosts} className="min-h-11 rounded-lg bg-[#e45b2a] px-4 font-bold text-white">Repair costs</button>
      </div>}
      {/* 1. Title and exports */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-[#0f172a] sm:text-3xl">Sales Report</h1>
          <p className="mt-1 text-sm text-[#5b6678]">{from} → {to} · {stats.orders} order{stats.orders === 1 ? "" : "s"}</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={exportCsv} className="h-12 rounded-xl border border-[#e6e8ec] bg-white px-5 text-sm font-bold text-[#0f172a] hover:bg-[#fbfaf8]">Export CSV</button>
          <button onClick={exportQuickBooks} aria-label="Export for QuickBooks" className="h-12 rounded-xl bg-[#0f172a] px-5 text-sm font-bold text-white hover:bg-slate-800">QuickBooks</button>
        </div>
      </div>

      {loadError && <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">Could not load the complete report: {loadError}</div>}
      {!loadError && orders.length === 0 && <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">No sales were found from {from} through {to}. Choose Last 90 days or All time to include older sales.</div>}
      {cancelledRecoveryPanel()}

      {/* 2. Filters: period, custom dates, kind of sale */}
      <div className="mt-4 space-y-3 rounded-2xl border border-[#e6e8ec] bg-white p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden flex-wrap items-center gap-1 sm:flex">
            {RANGES.map((r) => (
              <button key={r.key} onClick={() => applyRange(r.key)}
                className={`h-11 rounded-xl px-4 text-sm font-bold transition ${range === r.key ? "bg-[#0f172a] text-white" : "text-[#5b6678] hover:bg-[#fbfaf8]"}`}>
                {r.label}
              </button>
            ))}
          </div>
          <select aria-label="Date range" value={range} onChange={(event) => applyRange(event.target.value)} className="h-12 flex-1 rounded-xl border border-[#e6e8ec] px-3 text-sm font-bold sm:hidden">{RANGES.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select>
          <div className="hidden items-center gap-2 text-sm lg:flex">
            <input type="date" defaultValue={from} id="from-date" className="h-11 rounded-xl border border-[#e6e8ec] px-3" />
            <span className="text-slate-400">→</span>
            <input type="date" defaultValue={to} id="to-date" className="h-11 rounded-xl border border-[#e6e8ec] px-3" />
            <button
              onClick={() => {
                const f = (document.getElementById("from-date") as HTMLInputElement).value;
                const t = (document.getElementById("to-date") as HTMLInputElement).value;
                if (f && t) applyCustom(f, t);
              }}
              className="h-11 rounded-xl bg-[#eef0f2] px-4 font-bold text-[#0f172a] hover:bg-[#e2e6ea]">
              Apply
            </button>
          </div>
          <label className="ml-auto flex min-h-11 cursor-pointer items-center gap-2 px-2 text-sm font-bold text-[#5b6678]">
            <input type="checkbox" className="h-4 w-4" checked={showTests} onChange={(event) => setShowTests(event.target.checked)} />
            Include test orders
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-[#eef0f2] pt-3">
          <span className="text-xs font-bold uppercase tracking-wide text-[#5b6678]">Kind of sale</span>
          <select aria-label="Kind of sale" value={saleKind} onChange={(event) => { setSaleKind(event.target.value as SaleKindFilter); setExpanded("first"); }} className="h-12 flex-1 rounded-xl border border-[#e6e8ec] bg-white px-3 text-sm font-bold text-[#0f172a] xl:hidden">{SALE_KINDS.map((kind) => <option key={kind.key} value={kind.key}>{kind.label} ({saleKindCounts[kind.key]})</option>)}</select>
          <div className="hidden gap-1 xl:flex">{SALE_KINDS.map((kind) => <button key={kind.key} type="button" onClick={() => { setSaleKind(kind.key); setExpanded("first"); }} className={`h-11 rounded-xl px-4 text-sm font-bold ${saleKind === kind.key ? "bg-[#b4532f] text-white" : "text-[#5b6678] hover:bg-[#fbfaf8]"}`}>{kind.label} <span className="font-medium opacity-70">{saleKindCounts[kind.key]}</span></button>)}</div>
        </div>
      </div>

      {/* 3. Headline numbers */}
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label="Net revenue" value={money(stats.revenue)} note={`List ${money(listRevenue)} less ${money(stats.discounts)} discounts`} accent="text-[#23694a]" />
        <StatCard label="Cost" value={costUnknown ? "Incomplete" : money(stats.cost)} note="Landed cost of goods sold" accent="text-[#0f172a]" />
        <StatCard label="Profit" value={costUnknown ? "Unknown" : money(stats.profit)} note={costUnknown ? `${stats.missingCostUnits} units need a cost` : "Revenue less landed cost"} accent={!costUnknown && stats.profit < 0 ? "text-[#b4233a]" : "text-[#23694a]"} />
        <StatCard label="Margin" value={costUnknown ? "Unknown" : `${stats.margin.toFixed(1)}%`} note="Profit ÷ net revenue" accent={!costUnknown && stats.margin < 20 ? "text-[#9a4a14]" : "text-[#23694a]"} />
        <div className="col-span-2 lg:col-span-1"><StatCard label="Units sold" value={stats.units.toLocaleString()} note={stats.internalUnits ? `${stats.internalUnits} more used internally` : "Selling units"} accent="text-[#0f172a]" /></div>
      </div>

      {/* 4. Where the money came from, and Square payouts */}
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <MetricGroup title="Sales channels" items={[
          { label: "Walk-in", value: money(stats.channels.walkIn) },
          { label: "Online", value: money(stats.channels.online) },
          { label: "Payment link", value: money(stats.channels.paymentLink) },
          { label: "Manual", value: money(stats.channels.manual) },
        ]} />
        <MetricGroup title="Square payments" items={[
          { label: "Gross", value: money(stats.squareGross) },
          { label: "Fees", value: `−${money(stats.squareFees)}`, tone: "caution" },
          { label: "Deposit", value: money(stats.squareDeposit), tone: "positive" },
          { label: "Discounts", value: `−${money(stats.discounts)}`, tone: "caution" },
        ]} />
      </div>

      {/* 5. Items (the main table) and 6. Orders + staff */}
      <div className="mt-4 hidden space-y-4 md:block">
        {itemPanel()}
        <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)] xl:items-start">
          {ordersPanel()}
          {staffPanel()}
        </div>
      </div>

      <div className="mt-4 md:hidden">
        <div className="grid grid-cols-3 rounded-2xl border border-[#e6e8ec] bg-white p-1">{(["items", "orders", "staff"] as const).map((tab) => <button key={tab} type="button" onClick={() => setMobileTab(tab)} className={`min-h-12 rounded-xl text-sm font-bold capitalize ${mobileTab === tab ? "bg-[#0f172a] text-white" : "text-[#5b6678]"}`}>{tab}</button>)}</div>
        <div className="mt-3">
          {mobileTab === "items" && <div className="overflow-hidden rounded-2xl border border-[#e6e8ec] bg-white">
            {mismatchCount > 0 && <p className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">▲ {mismatchCount} product{mismatchCount === 1 ? "" : "s"} sold under different packaging than now — cost may look off.</p>}
            {unsoldCount > 0 && <button type="button" onClick={() => setShowUnsold((value) => !value)} className="min-h-12 w-full border-b border-[#e6e8ec] px-4 text-sm font-bold text-[#5b6678]">{showUnsold ? `Hide ${unsoldCount} unsold` : `Show ${unsoldCount} unsold`}</button>}
            {itemPanel(true)}
          </div>}
          {mobileTab === "orders" && ordersPanel()}
          {mobileTab === "staff" && staffPanel()}
        </div>
      </div>
    </div>
  );
}

function InternalUseButton({ orderId, onSaved }: { orderId: string; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function markInternal() {
    if (!reason.trim()) { setError("Enter a reason for internal use or donation."); return; }
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/admin/internal-use", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId, reason: reason.trim() }) });
      if (!response.ok) { setError((await response.json()).error || "Could not classify this order."); return; }
      setEditing(false);
      onSaved();
    } catch {
      setError("Could not classify this order.");
    } finally {
      setSaving(false);
    }
  }
  if (!editing) return <button onClick={() => setEditing(true)} className="min-h-11 text-sm font-semibold text-slate-700 hover:text-slate-950">Mark internal use</button>;
  return <div className="flex flex-wrap items-center gap-2">
    <input aria-label="Reason for internal use or donation" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Reason for internal use or donation" className="h-11 min-w-52 rounded-lg border border-slate-300 px-3 text-sm" />
    <button type="button" onClick={markInternal} disabled={saving} className="min-h-11 rounded-lg bg-[#0f172a] px-3 text-sm font-bold text-white disabled:opacity-50">{saving ? "Saving…" : "Save"}</button>
    <button type="button" onClick={() => { setEditing(false); setError(""); }} disabled={saving} className="min-h-11 px-2 text-sm font-bold">Cancel</button>
    {error && <span role="alert" className="text-sm font-semibold text-rose-700">{error}</span>}
  </div>;
}

function StatCard({ label, value, note, accent = "text-[#0f172a]" }: { label: string; value: string; note: string; accent?: string }) {
  return (
    <div className="min-h-[124px] rounded-2xl border border-[#e6e8ec] bg-white p-4 sm:p-5">
      <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#5b6678]">{label}</p>
      <p className={`mt-2 text-2xl font-black tracking-tight tabular-nums sm:text-3xl ${accent}`}>{value}</p>
      <p className="mt-2 text-xs leading-snug text-[#5b6678] sm:text-sm">{note}</p>
    </div>
  );
}

function MetricGroup({ title, items }: { title: string; items: { label: string; value: string; tone?: "positive" | "caution" }[] }) {
  return (
    <section className="rounded-2xl border border-[#e6e8ec] bg-white p-4 sm:p-5">
      <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-[#5b6678]">{title}</h2>
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
        {items.map((item) => (
          <div key={item.label}>
            <p className="text-sm text-[#5b6678]">{item.label}</p>
            <p className={`mt-0.5 text-xl font-black tabular-nums ${item.tone === "positive" ? "text-[#23694a]" : item.tone === "caution" ? "text-[#9a4a14]" : "text-[#0f172a]"}`}>{item.value}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function MiniTotal({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-wide text-white/60">{label}</p>
      <p className="mt-0.5 text-base font-black tabular-nums">{value}</p>
    </div>
  );
}

function CompactOrderItem({ item, order, onSaved }: { item: OrderItemRow; order: OrderRow; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [price, setPrice] = useState(item.unit_price.toFixed(2));
  const [reason, setReason] = useState(item.discount_reason ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [returning, setReturning] = useState(false);
  const [returnReason, setReturnReason] = useState("");
  const [returnQty, setReturnQty] = useState(1);
  const [wasCharged, setWasCharged] = useState(false);
  const [confirmingReturn, setConfirmingReturn] = useState(false);

  const list = item.list_price ?? item.unit_price;
  const newPrice = Number(price);
  const wouldDiscount = list - newPrice > 0;
  const costMissing = Number(item.cost_price || 0) <= 0 && item.quantity > 0;

  async function save() {
    setError("");
    if (isNaN(newPrice) || newPrice < 0) { setError("Invalid price"); return; }
    if (wouldDiscount && !reason.trim()) { setError("Reason required for a discount"); return; }
    setSaving(true);
    try {
      const res = await fetch("/api/admin/edit-sale-item", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: item.id, newUnitPrice: newPrice, discountReason: reason }),
      });
      const json = await res.json();
      if (!res.ok) { setError(json.error || "Failed"); setSaving(false); return; }
      setEditing(false);
      onSaved(); // refresh the report so totals + exports reflect the change
    } catch {
      setError("Failed to save");
      setSaving(false);
    }
  }

  function requestReturn() {
    setError("");
    if (returnReason.trim().length < 3 || !Number.isInteger(returnQty) || returnQty < 1 || returnQty > item.quantity) {
      setError("Choose a valid quantity and enter a reason.");
      return;
    }
    setConfirmingReturn(true);
  }

  async function returnItem() {
    setConfirmingReturn(false);
    setSaving(true);
    try {
      const res = await fetch("/api/admin/return-sale-item", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, itemId: item.id, quantity: returnQty, reason: returnReason, wasCharged }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not return item.");
      setReturning(false);
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not return item.");
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3"><p className="text-sm font-bold text-[#0f172a]">{item.name} × {item.quantity}</p><div className="mt-2 flex gap-2"><input type="number" step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} className="h-11 w-28 rounded-lg border border-amber-300 px-3 text-sm" autoFocus />{wouldDiscount && <input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Discount reason" className="h-11 min-w-0 flex-1 rounded-lg border border-amber-300 px-3 text-sm" />}</div>{error && <p className="mt-1 text-xs font-bold text-[#b4233a]">{error}</p>}<div className="mt-2 flex gap-2"><button onClick={save} disabled={saving} className="min-h-11 rounded-lg bg-[#0f172a] px-4 text-sm font-bold text-white disabled:opacity-50">{saving ? "Saving…" : "Save"}</button><button onClick={() => { setEditing(false); setPrice(item.unit_price.toFixed(2)); setError(""); }} className="min-h-11 rounded-lg border border-[#e6e8ec] px-4 text-sm font-bold text-[#5b6678]">Cancel</button></div></div>
    );
  }

  if (returning) {
    return <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
      <p className="font-bold text-[#0f172a]">Return {item.name} to inventory</p>
      <p className="mt-1 text-amber-900">Each pack returns {Math.max(1, Number(item.base_units_per_sale) || 1)} base units. Choose how the customer was charged.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" onClick={() => setWasCharged(false)} className={`min-h-11 rounded-lg px-3 font-bold ${!wasCharged ? "bg-[#0f172a] text-white" : "border border-amber-300 bg-white"}`}>Not charged · entry error</button>
        <button type="button" onClick={() => setWasCharged(true)} className={`min-h-11 rounded-lg px-3 font-bold ${wasCharged ? "bg-[#0f172a] text-white" : "border border-amber-300 bg-white"}`}>Charged · refund separately</button>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <input type="number" min="1" max={item.quantity} step="1" aria-label="Packs to return" value={returnQty} onChange={(event) => setReturnQty(Number(event.target.value))} className="h-11 w-20 rounded-lg border border-amber-300 px-2" />
        <input type="text" aria-label="Return reason" placeholder="Reason for return" value={returnReason} onChange={(event) => setReturnReason(event.target.value)} className="h-11 min-w-48 flex-1 rounded-lg border border-amber-300 px-3" />
        <button type="button" onClick={requestReturn} disabled={saving} className="min-h-11 rounded-lg bg-[#0f172a] px-4 font-bold text-white disabled:opacity-50">{saving ? "Returning…" : "Return to stock"}</button>
        <button type="button" onClick={() => { setReturning(false); setError(""); }} disabled={saving} className="min-h-11 px-3 font-bold">Cancel</button>
      </div>
      {error && <p className="mt-2 text-xs font-bold text-[#b4233a]">{error}</p>}
      {confirmingReturn && <div role="alertdialog" aria-labelledby={`return-title-${item.id}`} aria-describedby={`return-description-${item.id}`} className="fixed inset-x-4 bottom-4 z-[100] mx-auto flex max-w-3xl flex-wrap items-center gap-3 rounded-2xl border border-white/20 bg-[#0f172a] p-4 text-white shadow-2xl sm:bottom-6">
        <div className="min-w-0 flex-1">
          <p id={`return-title-${item.id}`} className="font-bold">Confirm sale correction</p>
          <p id={`return-description-${item.id}`} className="mt-1 text-sm text-white/85">Remove {returnQty} pack{returnQty === 1 ? "" : "s"} of {item.name} and return {returnQty * Math.max(1, Number(item.base_units_per_sale) || 1)} units to inventory. {wasCharged ? "Handle the customer refund separately." : "No refund is due because this line was not charged."}</p>
        </div>
        <button type="button" onClick={() => setConfirmingReturn(false)} className="min-h-11 rounded-lg border border-white/40 px-4 font-bold text-white">Cancel</button>
        <button type="button" onClick={returnItem} className="min-h-11 rounded-lg bg-[#e45b2a] px-4 font-bold text-white">Confirm return</button>
      </div>}
    </div>;
  }

  const lineCost = costForSale(item.cost_price, item.quantity, item.base_units_per_sale);
  const lineProfit = item.unit_price * item.quantity - lineCost;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 rounded-lg bg-white px-3 py-2.5 text-sm ring-1 ring-[#e6e8ec]"><div className="min-w-0"><p className="font-semibold text-[#0f172a]">{item.name} × {item.quantity}</p><p className="text-[#5b6678]">{Number(item.base_units_per_sale) > 1 ? `${item.quantity} × ${item.base_units_per_sale} base units · ` : ""}Cost {costMissing ? "missing" : formatPrice(lineCost)} · <span className={costMissing ? "text-[#9a4a14]" : lineProfit < 0 ? "text-[#b4233a]" : "text-[#23694a]"}>Profit {costMissing ? "—" : formatPrice(lineProfit)}</span></p></div><p className="font-bold tabular-nums text-[#0f172a]">{formatPrice(item.unit_price * item.quantity)}</p><div className="flex items-center"><button type="button" onClick={() => setEditing(true)} className="min-h-11 px-2 font-bold text-[#b4532f]">Edit</button>{(order.source === "walk_in" || order.source === "manual") && order.status === "completed" && item.item_id && !item.item_id.startsWith("manual-") && <button type="button" onClick={() => setReturning(true)} className="min-h-11 px-2 font-bold text-[#b4233a]">Return</button>}</div></div>
  );
}

function DeleteSaleButton({ orderId, orderNumber, onDeleted }: { orderId: string; orderNumber: string; onDeleted: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  async function handleDelete() {
    setDeleting(true);
    try {
      const res = await fetch("/api/admin/delete-sale", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      if (!res.ok) {
        const json = await res.json();
        setError(json.error || "Could not delete the sale.");
        setDeleting(false);
        return;
      }
      onDeleted();
    } catch {
      setError("Could not delete the sale.");
      setDeleting(false);
    }
  }

  if (!confirming) {
    return (
      <button onClick={() => setConfirming(true)}
        className="min-h-11 text-sm font-semibold text-rose-600 hover:text-rose-800">
        🗑 Remove this sale
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <span className="text-sm text-rose-700">Delete {orderNumber}? Inventory will be restored.</span>
      {error && <span role="alert" className="text-sm font-semibold text-rose-700">{error}</span>}
      <button onClick={handleDelete} disabled={deleting}
        className="rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50">
        {deleting ? "Deleting…" : "Yes, delete"}
      </button>
      <button onClick={() => setConfirming(false)}
        className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">
        Cancel
      </button>
    </div>
  );
}
