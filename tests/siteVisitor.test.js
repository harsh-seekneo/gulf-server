import assert from "node:assert/strict";
import test from "node:test";
import SiteVisitor from "../src/modules/homeStats/siteVisitor.model.js";
import Dealer from "../src/modules/dealer/dealer.model.js";
import User from "../src/modules/user/user.model.js";
import VehicleListing from "../src/modules/vehicleListing/vehicleListing.model.js";
import { getHomeStatsService, recordSiteVisitorService } from "../src/modules/homeStats/homeStats.service.js";

const visitorId = "12345678-1234-4234-8234-123456789abc";

test("visitor retries upsert the same unique browser record", async (t) => {
  const ids = new Set();
  t.mock.method(SiteVisitor, "updateOne", async (filter, update, options) => {
    assert.equal(options.upsert, true);
    assert.ok(update.$setOnInsert.createdAt instanceof Date);
    ids.add(filter._id);
  });
  await Promise.all([recordSiteVisitorService(visitorId), recordSiteVisitorService(visitorId.toUpperCase())]);
  assert.equal(ids.size, 1);
});

test("invalid IDs are rejected before database access", async () => {
  for (const value of [null, {}, "", "arbitrary", "12345678-1234-1234-8234-123456789abc"]) {
    await assert.rejects(recordSiteVisitorService(value), { statusCode: 400 });
  }
});

test("duplicate-key races succeed; database failures remain retryable", async (t) => {
  const stub = t.mock.method(SiteVisitor, "updateOne", async () => { throw Object.assign(Error("duplicate"), { code: 11000 }); });
  await recordSiteVisitorService(visitorId);
  stub.mock.mockImplementation(async () => { throw Error("database unavailable"); });
  await assert.rejects(recordSiteVisitorService(visitorId), /database unavailable/);
});

test("home visitors comes from browser records independently of listing/ad views", async (t) => {
  t.mock.method(SiteVisitor, "countDocuments", async () => 17);
  t.mock.method(VehicleListing, "countDocuments", async () => 2);
  t.mock.method(User, "countDocuments", async () => 3);
  t.mock.method(Dealer, "countDocuments", async () => 4);
  assert.deepEqual(await getHomeStatsService(), {
    visitors: 17, activeListings: 2, registeredUsers: 3,
    dealersAndShowrooms: 4, vehiclesSold: 2, gccCountries: 6,
  });
});
