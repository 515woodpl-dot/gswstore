import test from "node:test";
import assert from "node:assert/strict";
import { groupCatalogEntries, splitCatalogEntries } from "./catalog-layout";
import type { CatalogProduct } from "@/components/admin/CatalogBuilder";

function item(name: string, category = "Silicone"): CatalogProduct {
  return { id: name, name, category, sku: name, price: 4.5, image: "/photo.png", parentId: null, variant: "", amount: 100, packSize: 1, unit: "Each", baseUnit: "Each", visible: true };
}
test("silicone options retain their individual prices and packaging in one entry", () => {
  const input = [item("Senta Silicone - Clear 100%"), item("Senta Silicone - White 100%"), { ...item("Senta Silicone - Clear Box"), price: 98.4, packSize: 24 }, { ...item("Senta Silicone - White Box"), price: 98.4, packSize: 24 }, item("Razor blades", "Blades")];
  const entries = groupCatalogEntries(input);
  assert.equal(entries.length, 2);
  assert.equal(entries[1].options?.length, 4);
  assert.equal(entries[1].options?.[2].price, 98.4);
  assert.equal(entries[1].options?.[2].packSize, 24);
  assert.equal(input[0].name, "Senta Silicone - Clear 100%");
});
test("content occupies three panels without dropping or duplicating entries", () => {
  for (const size of [0, 1, 2, 3, 12, 48]) {
    const entries = groupCatalogEntries(Array.from({ length: size }, (_, i) => item(`Tool ${i}`, i % 2 ? "Blades" : "Hardware")));
    const panels = splitCatalogEntries(entries);
    assert.equal(panels.length, 3);
    assert.deepEqual(panels.flat().map(p => p.id).sort(), entries.map(p => p.id).sort());
  }
});

test("small categories stay together rather than repeating on different panels", () => {
  const entries = groupCatalogEntries([item("Blade", "Blades"), item("Clip", "Hardware"), item("Bracket", "Hardware"), item("Senta Silicone - Clear"), item("Senta Silicone - White")]);
  const panels = splitCatalogEntries(entries);
  assert.equal(panels.filter(panel => panel.some(p => p.category === "Hardware")).length, 1);
  assert.equal(panels.filter(panel => panel.some(p => p.options)).length, 1);
});
