import Dealer from "./dealer.model.js";
import SubscriptionPlan from "../subscriptionPlan/subscriptionPlan.model.js";
import DealerSubscription from "../dealerSubscription/dealerSubscription.model.js";
import ApiError from "../../utils/ApiError.js";

export const getOrCreateDraft = async (userId) => {

  let dealer = await Dealer.findOne({
    user: userId,
    status: "DRAFT",
  }).sort({
    createdAt: -1,
  });


  if (!dealer) {
    dealer = await Dealer.create({
      user: userId,
      status: "DRAFT",
    });
  }


  return dealer;
};

/*
|--------------------------------------------------------------------------
| Save Complete Draft
|--------------------------------------------------------------------------
*/

export const saveDraft = async(
 userId,
 payload
)=>{


 let dealer =
 await Dealer.findOne({

   user:userId,
   status:"DRAFT"

 });



 if(!dealer){

   dealer =
   await Dealer.create({

      user:userId,
      status:"DRAFT"

   });

 }



 const {
   section,
   data,
   currentStep
 }
 = payload;



 if(section && data){


    dealer[section] = {

       ...(dealer[section]?.toObject?.() || {}),

       ...data

    };


 }



 if(currentStep){

    dealer.currentStep =
    currentStep;

 }



 await dealer.save();



 return dealer;


};

/*
|--------------------------------------------------------------------------
| Plans
|--------------------------------------------------------------------------
*/

export const getBusinessPagePlans = async () => {
  return SubscriptionPlan.find({
    category: "BUSINESS_PAGE",
    status: "ACTIVE",
  });
};

export const getFeaturedAddOnPlans = async () => {
  return SubscriptionPlan.find({
    category: "ADVERTISEMENT",
    isAddOn: true,
    status: "ACTIVE",
  });
};

/*
|--------------------------------------------------------------------------
| Submit Plan
|--------------------------------------------------------------------------
*/

export const submitPlan = async (
  dealerId,
  userId,
  planId,
  durationDays
) => {
  const plan = await SubscriptionPlan.findById(planId);

  if (!plan) {
    throw new ApiError(404, "Plan not found");
  }

  const tier = plan.pricingTiers.find(
    (item) => item.durationDays === durationDays
  );

  if (!tier) {
    throw new ApiError(
      400,
      "Invalid duration selected"
    );
  }

  let dealer;

try {

  dealer = await dealerService.saveDraft(
    req.user._id,
    req.body
  );

} catch(error){

  console.log(
    "DEALER SAVE ERROR:",
    error
  );

  throw error;
}
  if (!dealer) {
    throw new ApiError(
      404,
      "Dealer draft not found"
    );
  }

  dealer.selectedPlan = {
    plan: plan._id,
    planNameSnapshot: plan.planName,
    durationDays: tier.durationDays,
    amount: tier.price,
  };

  dealer.currentStep = 7;

  await dealer.save();

  return {
    dealer,
    pricing: {
      base: tier.price,
      durationDays: tier.durationDays,
    },
  };
};

/*
|--------------------------------------------------------------------------
| Payment
|--------------------------------------------------------------------------
*/

export const processPayment = async (
  dealerId,
  userId,
  paymentMethod
) => {
  const dealer = await Dealer.findOne({
    _id: dealerId,
    user: userId,
  });

  if (!dealer) {
    throw new ApiError(
      404,
      "Dealer draft not found"
    );
  }

  if (!dealer.selectedPlan?.plan) {
    throw new ApiError(
      400,
      "No plan selected"
    );
  }

  const startDate = new Date();

  const endDate = new Date(startDate);

  endDate.setDate(
    endDate.getDate() +
      dealer.selectedPlan.durationDays
  );

  const subscription =
    await DealerSubscription.create({
      subId: `SUB-${Date.now()}`,
      dealer: dealer._id,
      plan: dealer.selectedPlan.plan,
      planNameSnapshot:
        dealer.selectedPlan.planNameSnapshot,
      startDate,
      endDate,
      amount: dealer.selectedPlan.amount,
      status: "ACTIVE",
    });

  dealer.subscription = subscription._id;

  dealer.status = "PENDING_VERIFICATION";

  dealer.currentStep = 9;

  dealer.payment = {
    ...(dealer.payment || {}),
    paymentMethod,
    status: "PAID",
  };

  await dealer.save();

  return {
    dealer,
    subscription,
  };
};

/*
|--------------------------------------------------------------------------
| Status
|--------------------------------------------------------------------------
*/

export const getStatus = async (userId) => {
  const dealer = await Dealer.findOne({
    user: userId,
  }).sort({
    createdAt: -1,
  });

  return {
    status: dealer?.status || null,
  };
};