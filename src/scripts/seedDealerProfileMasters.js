import dotenv from "dotenv";
import mongoose from "mongoose";

import connectDB from "../config/database.js";
import DealerProfileMaster from "../modules/catalog/models/dealerProfileMaster.model.js";
import {
  createMasterOptionValue,
} from "../modules/catalog/dealerProfileMaster.service.js";

dotenv.config();

const isDryRun = process.argv.includes("--dry-run");

const masters = [
  {
    key: "businessCategory",
    label: "Business Category",
    isRequired: true,
    options: [
      "Showroom",
      "Dealership",
      "Rental Company",
      "Garage",
      "Accessory Dealer",
      "Spare Parts Dealer",
      "Service Provider",
      "Commercial Vehicle Dealer",
      "Heavy Equipment Dealer",
      "Insurance",
    ],
  },
  {
    key: "businessType",
    label: "Business Type",
    isRequired: false,
    options: [
      "Individual Dealer",
      "Multi-Brand Dealer",
      "Authorized Dealer",
    ],
  },
];

const toOptions = (options) =>
  options.map((label) => ({
    label,
    value: createMasterOptionValue(label),
    isActive: true,
  }));

const seedDealerProfileMasters = async () => {
  await connectDB();

  for (const master of masters) {
    const payload = {
      ...master,
      isActive: true,
      options: toOptions(master.options),
    };

    if (isDryRun) {
      console.log(`[seedDealerProfileMasters] Would upsert ${master.key}`);
      continue;
    }

    await DealerProfileMaster.findOneAndUpdate(
      { key: master.key },
      { $set: payload },
      { upsert: true, new: true },
    );
  }

  console.log(
    `[seedDealerProfileMasters] ${isDryRun ? "Dry run OK" : "Seed complete"}: ${masters.length} dealer profile masters processed`,
  );

  await mongoose.connection.close();
};

seedDealerProfileMasters().catch((error) => {
  console.error("[seedDealerProfileMasters] Failed", error);
  process.exit(1);
});
