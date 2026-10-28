import assert from "node:assert/strict";
import test from "node:test";
import Dealer from "../src/modules/dealer/dealer.model.js";
import User from "../src/modules/user/user.model.js";
import VehicleListing from "../src/modules/vehicleListing/vehicleListing.model.js";
import { getSitemapUrlsService } from "../src/modules/sitemap/sitemap.service.js";

test("only public listings and approved published dealers with active accounts enter the sitemap", async (t) => {
  const updatedAt = new Date("2026-10-19T00:00:00.000Z");
  const listing = { _id: "507f1f77bcf86cd799439011", vehicleInfo: { title: "Test Car" }, updatedAt };
  const user = { _id: "507f1f77bcf86cd799439012", fullName: "Dealer Name", currentCountryIso: "AE" };
  const dealer = { user, business: {}, location: {}, updatedAt };
  const chain = (rows, populate) => ({
    select() { return this; },
    populate(options) { populate?.(options); return this; },
    sort() { return this; },
    async lean() { return rows; },
  });
  let listingMatch;
  t.mock.method(VehicleListing, "find", (match) => {
    listingMatch = match;
    assert.equal(match.status, "PUBLISHED");
    assert.equal(match.isDeleted, false);
    assert.equal(match.isActive, true);
    assert.equal(match.isBlocked, false);
    assert.deepEqual(match.isSold, { $ne: true });
    assert.equal(match.$or.length, 3);
    assert.ok(match.$or[2].expiresAt.$gt instanceof Date);
    return chain([listing]);
  });
  t.mock.method(Dealer, "find", (match) => {
    assert.deepEqual(match, { status: "APPROVED", isPublished: true, isDeleted: { $ne: true } });
    // The dealer has no listings; null users represent inactive or missing accounts.
    return chain([dealer, { ...dealer }, { ...dealer, user: null }], (options) => {
      assert.equal(options.path, "user");
      assert.equal(options.model, User);
      assert.deepEqual(options.match, { isActive: true });
    });
  });
  t.mock.method(VehicleListing, "exists", async (match) => {
    assert.deepEqual(match, { createdByAdmin: true, ...listingMatch });
    return { _id: listing._id };
  });

  const result = await getSitemapUrlsService();
  assert.deepEqual(result.listings.map(({ path }) => path), ["/listing/test-car-507f1f77bcf86cd799439011"]);
  assert.deepEqual(result.sellers.map(({ path }) => path), ["/seller/gulfincart", "/seller/dealer-name-ae-507f1f77bcf86cd799439012"]);
  assert.equal(result.listings[0].lastModified, updatedAt.toISOString());
  assert.equal(result.sellers[0].lastModified, undefined, "platform pages must not invent an update date");
  assert.equal(result.sellers[1].lastModified, updatedAt.toISOString());
  assert.equal(result.total, 3);
});
