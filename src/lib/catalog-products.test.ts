import test from "node:test";
import assert from "node:assert/strict";
import { prepareCatalogProducts } from "./catalog-products";

test("the plain Senta Silicone photo is shared by variants and the plain listing is excluded", () => {
  const products = [
    { name: "Senta Silicone - Clear", image: "/clear.jpg", price: 4 },
    { name: " SENTA  Silicone ", image: "/shared.jpg", price: 3 },
    { name: "senta silicone — White", image: "", price: 5 },
    { name: "Other Sealant", image: "/other.jpg", price: 6 },
  ];
  assert.deepEqual(prepareCatalogProducts(products), [
    { name: "Senta Silicone - Clear", image: "/shared.jpg", price: 4 },
    { name: "senta silicone — White", image: "/shared.jpg", price: 5 },
    { name: "Other Sealant", image: "/other.jpg", price: 6 },
  ]);
  assert.equal(products[0].image, "/clear.jpg");
  assert.equal(products.length, 4);
});

test("a variant photo supplies the shared photo when the plain listing has none", () => {
  assert.deepEqual(prepareCatalogProducts([
    { name: "Senta Silicone", image: "  " },
    { name: "Senta Silicone - White", image: "" },
    { name: "Senta Silicone - Clear", image: "/variant.jpg" },
  ]), [
    { name: "Senta Silicone - White", image: "/variant.jpg" },
    { name: "Senta Silicone - Clear", image: "/variant.jpg" },
  ]);
});

test("missing photos stay missing and similarly named products are not modified", () => {
  const products = [
    { name: "Senta Silicone", image: "" },
    { name: "Senta Silicone - Clear", image: "" },
    { name: "Senta SiliconeX", image: "/different.jpg" },
    { name: "Other Senta Silicone", image: "/other.jpg" },
  ];
  assert.deepEqual(prepareCatalogProducts(products), products.slice(1));
  assert.deepEqual(prepareCatalogProducts([]), []);
});

test("all plain listings are removed and the first available plain photo wins", () => {
  assert.deepEqual(prepareCatalogProducts([
    { name: "Senta Silicone", image: "" },
    { name: "senta silicone", image: "/preferred.jpg" },
    { name: "SENTA SILICONE", image: "/later.jpg" },
    { name: " Senta  Silicone Black", image: "/black.jpg" },
  ]), [{ name: " Senta  Silicone Black", image: "/preferred.jpg" }]);
});
