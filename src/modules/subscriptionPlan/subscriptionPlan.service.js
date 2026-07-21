import mongoose from "mongoose";

import SubscriptionPlan from "./subscriptionPlan.model.js";
import ApiError from "../../utils/ApiError.js";

export const createSubscriptionPlanService = async (payload) => {
  try {
    const existingPlan = await SubscriptionPlan.findOne({
      planNameNormalized: payload.planName.trim().toLowerCase().replace(/\s+/g, ""),
      category: payload.category,
    });

    if (existingPlan) {
      throw ApiError(
        409,
        "A plan with this name already exists in this category"
      );
    }
    const plan = await SubscriptionPlan.create(payload);

    return plan;
  } catch (error) {
    console.error(
      error.stack || "[subscriptionPlan.service.js: createSubscriptionPlanService] Unknown error"
    );
    throw error;
  }
};

export const getPlansByCategoryService = async (category) => {
  try {
    const plans = await SubscriptionPlan.find({ category }).sort({
      createdAt: 1,
    });

    return plans;
  } catch (error) {
    console.error(
      error.stack || "[subscriptionPlan.service.js: getPlansByCategoryService] Unknown error"
    );
    throw error;
  }
};

export const getPlanByIdService = async (planId) => {
  try {
    const plan = await SubscriptionPlan.findById(planId);

    if (!plan) {
      throw ApiError(404, "Subscription plan not found");
    }

    return plan;
  } catch (error) {
    console.error(
      error.stack || "[subscriptionPlan.service.js: getPlanByIdService] Unknown error"
    );
    throw error;
  }
};

export const updateSubscriptionPlanService = async (planId, updates) => {
  try {
    const plan = await SubscriptionPlan.findById(planId);

    if (!plan) {
      throw ApiError(404, "Subscription plan not found");
    }

    Object.assign(plan, updates);

    await plan.save();

    return plan;
  } catch (error) {
    console.error(
      error.stack || "[subscriptionPlan.service.js: updateSubscriptionPlanService] Unknown error"
    );
    throw error;
  }
};

export const bulkUpdateSubscriptionPlansService = async (plans) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const updatedPlans = [];

    for (const item of plans) {
      const plan = await SubscriptionPlan.findById(item.id).session(session);

      if (!plan) {
        throw ApiError(404, `Subscription plan not found: ${item.id}`);
      }

      const { id, ...updates } = item;
      Object.assign(plan, updates);
      await plan.save({ session });

      updatedPlans.push(plan);
    }

    await session.commitTransaction();

    return updatedPlans;
  } catch (error) {
    await session.abortTransaction();

    console.error(
      error.stack || "[subscriptionPlan.service.js: bulkUpdateSubscriptionPlansService] Unknown error"
    );
    throw error;
  } finally {
    session.endSession();
  }
};

export const deleteSubscriptionPlanService = async (planId) => {
  try {
    const plan = await SubscriptionPlan.findById(planId);

    if (!plan) {
      throw ApiError(404, "Subscription plan not found");
    }

    await plan.deleteOne();

    return { id: planId };
  } catch (error) {
    console.error(
      error.stack || "[subscriptionPlan.service.js: deleteSubscriptionPlanService] Unknown error"
    );
    throw error;
  }
};

export const bulkDeleteSubscriptionPlansService = async (ids) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const existingCount = await SubscriptionPlan.countDocuments({
      _id: { $in: ids },
    }).session(session);

    if (existingCount !== ids.length) {
      throw ApiError(404, "One or more plans not found");
    }

    await SubscriptionPlan.deleteMany({ _id: { $in: ids } }).session(session);

    await session.commitTransaction();

    return { deletedIds: ids };
  } catch (error) {
    await session.abortTransaction();

    console.error(
      error.stack || "[subscriptionPlan.service.js: bulkDeleteSubscriptionPlansService] Unknown error"
    );
    throw error;
  } finally {
    session.endSession();
  }
};

export const getPublicPlansByCategoryService = async (category) => {
  try {
    const plans = await SubscriptionPlan.find({
      category,
      status: "ACTIVE",
    }).sort({ createdAt: 1 });

    return plans;
  } catch (error) {
    console.error(
      error.stack || "[subscriptionPlan.service.js: getPublicPlansByCategoryService] Unknown error"
    );
    throw error;
  }
};