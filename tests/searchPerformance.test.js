import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { buildSellerPath, buildSellerSlug } from "../src/utils/seoSlug.js";

// Exercise the real service with isolated database/translation boundaries,
// without booting payment, storage, Firebase or any external services.
const source = (await readFile(new URL("../src/modules/vehicleListing/vehicleListing.service.js", import.meta.url), "utf8"))
  .replace(/^import\s+[\s\S]*?\s+from\s+["'][^"']+["'];/gm, "")
  .replace(/^export /gm, "");

test("dealer cards regenerate old paths using the same country and seller ID as profiles", async () => {
  const sellerId = "6ae1a33377ce4799f37c74e0";
  const name = "Hamad 89 Cars";
  const location = "Sitra, Bahrain";
  const legacyPath = `/seller/hamad-89-cars-sitra-bahrain-${sellerId}`;
  const cases = [
    { dealerCountry: "Bahrain", sellerCountry: "BH", expectedCountry: "Bahrain" },
    { dealerCountry: "", sellerCountry: "BH", expectedCountry: "BH" },
    { sellerCountryFallback: "BH", expectedCountry: "BH" },
    { expectedCountry: "" },
  ];
  const service = vm.runInNewContext(`${source}\ngetFeaturedDealersService;`, {
    LISTING_SOURCES: { DEALER_BUSINESS: "DEALER_BUSINESS", USER: "USER" },
    Dealer: { aggregate: async () => [{ items: cases.map(({ expectedCountry, ...countries }) => ({
      ...countries, sellerId, name, location, canonicalPath: legacyPath, sellerPath: legacyPath,
    })) }] },
    buildSellerSlug,
    translateDocuments: async ({ documents }) => {
      for (const item of documents) item.name = "Translated name";
    },
  });

  const { items } = await service({}, "ar");
  for (const [index, { expectedCountry }] of cases.entries()) {
    const path = buildSellerPath({ id: sellerId, name, countryIso: expectedCountry });
    assert.equal(items[index].canonicalPath, path);
    assert.equal(items[index].sellerPath, path);
    assert.equal(items[index].location, location);
  }
});

async function captureSearch(t, query = {}, userId = null) {
  let pipeline;
  class ObjectId {
    constructor(value) { this.value = value; }
    static isValid(value) { return /^[a-f0-9]{24}$/i.test(String(value)); }
    toString() { return this.value; }
  }
  const searchPublicListingsService = vm.runInNewContext(`${source}\nsearchPublicListingsService;`, {
    mongoose: { Types: { ObjectId } },
    LISTING_SOURCES: { DEALER_BUSINESS: "DEALER_BUSINESS", USER: "USER" },
    Category: { find: () => ({ select: async () => [] }) },
    VehicleListing: { aggregate: async (value) => {
      pipeline = value;
      return [{ metadata: [{ total: 55 }], items: [] }];
    } },
    translateDocuments: async () => {},
  });
  const result = await searchPublicListingsService({ category: "cars", page: 2, limit: 24, ...query }, userId);
  return structuredClone({ pipeline, result });
}

test("2027 year filters reach the database query for every vehicle category", async (t) => {
  for (const category of ["cars", "motorcycles", "commercial-vehicles", "heavy-equipments", "buggy", "caravan"]) {
    const { pipeline } = await captureSearch(t, { category, minYear: "2027", maxYear: "2027" });
    assert.deepEqual(pipeline[0].$match["vehicleInfo.manufacturingYear"], { $gte: 2027, $lte: 2027 });
  }
});

test("category browsing joins only the requested page and counts all matching listings", async (t) => {
  const { pipeline, result } = await captureSearch(t, { country: "Bahrain", minPrice: "1000" });
  assert.equal(pipeline.some((stage) => stage.$lookup), false);
  const { metadata, items } = pipeline.at(-1).$facet;
  assert.deepEqual(metadata, [{ $count: "total" }]);
  assert.deepEqual(items.slice(1, 3), [{ $skip: 24 }, { $limit: 24 }]);
  assert.equal(items.filter((stage) => stage.$lookup).length, 5);
  assert.deepEqual(result.pagination, {
    page: 2, limit: 24, totalItems: 55, totalPages: 3,
    hasNextPage: true, hasPreviousPage: true,
  });
  assert.equal(pipeline[0].$match.status, "PUBLISHED");
  assert.equal(pipeline[0].$match.isBlocked, false);
  assert.deepEqual(pipeline[0].$match["pricing.price"], { $gte: 1000 });
});

for (const query of [{ q: "Toyota Corolla" }, { sellerType: "owner" }, { sellerType: "dealer" }]) {
  test(`joined-field filters still apply before counting and pagination: ${JSON.stringify(query)}`, async (t) => {
    const { pipeline } = await captureSearch(t, query, "507f1f77bcf86cd799439011");
    assert.equal(pipeline.filter((stage) => stage.$lookup).length, 4);
    assert.ok(pipeline.at(-2).$match.$and.length);
    const { metadata, items } = pipeline.at(-1).$facet;
    assert.deepEqual(metadata, [{ $count: "total" }]);
    assert.deepEqual(items.slice(1, 3), [{ $skip: 24 }, { $limit: 24 }]);
    assert.deepEqual(items.filter((stage) => stage.$lookup).map((stage) => stage.$lookup.from), ["dealers", "savedvehicles"]);
    assert.ok(items.findIndex((stage) => stage.$lookup?.from === "savedvehicles") > items.findIndex((stage) => stage.$limit));
  });
}

test("featured eligibility and promotion ordering are retained before pagination", async (t) => {
  const { pipeline } = await captureSearch(t, { featured: "true" });
  assert.ok(pipeline.some((stage) => stage.$match?.isFeatured === true));
  assert.deepEqual(pipeline.find((stage) => stage.$sort).$sort, {
    isBumpedToTop: -1, isFeatured: -1, publishedAt: -1, createdAt: -1, _id: -1,
  });
  const { items } = pipeline.at(-1).$facet;
  assert.equal(items.some((stage) => stage.$sort), false);
  assert.deepEqual(items.slice(0, 2), [{ $skip: 24 }, { $limit: 24 }]);
});

test("most viewed sorting is preserved in the paginated result branch", async (t) => {
  const { pipeline } = await captureSearch(t, { sort: "views" });
  assert.deepEqual(pipeline.at(-1).$facet.items[0], {
    $sort: { viewCount: -1, publishedAt: -1, createdAt: -1, _id: -1 },
  });
});
