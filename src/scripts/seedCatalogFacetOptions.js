import mongoose from "mongoose";

import connectDB from "../config/database.js";
import Category from "../modules/catalog/models/category.model.js";
import FacetOption from "../modules/catalog/models/facetOption.model.js";
import {
  CATALOG_MENU_GROUPS,
} from "../modules/catalog/catalog.service.js";

const isDryRun = process.argv.includes("--dry-run");

const normalizeLookupValue = (value = "") =>
  value.trim().toLowerCase().replace(/&/g, "and").replace(/\s+/g, " ");

const createSearchValue = (value = "") =>
  value
    .trim()
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\([^)]*\)/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const getCategoryNames = (group) => [
  group.categoryName,
  ...(group.categoryAliases || []),
];

const findCategoryForGroup = async (group) => {
  const categories = await Category.find({
    isDeleted: false,
    parentCategory: group.parentCategory,
  })
    .select("name parentCategory")
    .lean();

  const names = new Set(getCategoryNames(group).map(normalizeLookupValue));

  return categories.find((category) =>
    names.has(normalizeLookupValue(category.name)),
  );
};

const seedGroup = async (group) => {
  const category = await findCategoryForGroup(group);

  if (!category) {
    console.log(`[seedCatalogFacetOptions] Skipped ${group.label}: category not found`);
    return 0;
  }

  if (isDryRun) {
    console.log(
      `[seedCatalogFacetOptions] Dry run: ${group.label} -> ${group.facets.length} options`,
    );
    return group.facets.length;
  }

  let processed = 0;

  for (const label of group.facets) {
    const value = createSearchValue(label);

    await FacetOption.updateOne(
      {
        category: category._id,
        facetKey: "type",
        value,
        isDeleted: false,
      },
      {
        $set: {
          label,
          status: "ACTIVE",
        },
        $setOnInsert: {
          category: category._id,
          facetKey: "type",
          value,
          isDeleted: false,
        },
      },
      { upsert: true },
    );

    processed += 1;
  }

  return processed;
};

const seedCatalogFacetOptions = async () => {
  if (isDryRun) {
    const total = CATALOG_MENU_GROUPS.reduce(
      (sum, group) => sum + group.facets.length,
      0,
    );
    console.log(`[seedCatalogFacetOptions] Dry run OK: ${total} options prepared`);
    return;
  }

  await connectDB();

  let total = 0;

  for (const group of CATALOG_MENU_GROUPS) {
    total += await seedGroup(group);
  }

  console.log(`[seedCatalogFacetOptions] Seed complete: ${total} body type options processed`);
};

seedCatalogFacetOptions()
  .catch((error) => {
    console.error("[seedCatalogFacetOptions] Seed failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
  });
