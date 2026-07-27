import Dealer from "./dealer.model.js";
import SubscriptionPlan from "../subscriptionPlan/subscriptionPlan.model.js";
import DealerSubscription from "../dealerSubscription/dealerSubscription.model.js";
import ApiError from "../../utils/ApiError.js";
import User from "../user/user.model.js"; // add this import at the top

export const getOrCreateDraft = async (userId) => {

  let dealer = await Dealer.findOne({
    user: userId,
  });


  if (dealer) {
    return dealer;
  }


  dealer = await Dealer.create({
    user: userId,
    status: "DRAFT",
  });


  return dealer;
};
/*
|--------------------------------------------------------------------------
| Save Complete Draft
|--------------------------------------------------------------------------
*/

export const saveDraft = async (
 userId,
 payload
)=>{

let dealer = await Dealer.findOne({
  user: userId,
});

if (!dealer) {
  throw new ApiError(404, "Dealer profile not found");
}



if(payload.business){

 dealer.business = {
  ...(dealer.business || {}),
  ...payload.business
 };

}


if(payload.branding){

 dealer.branding = {
  ...(dealer.branding || {}),
  ...payload.branding
 };

}
if(payload.documents){

 dealer.documents = payload.documents;

}




if(payload.location){

 dealer.location = {
  ...(dealer.location || {}),
  ...payload.location
 };

}



if(payload.hours){

 dealer.hours =
 payload.hours;

}



if (payload.plan) {
  dealer.plan = {
    ...(dealer.plan || {}),
    ...payload.plan,
  };
}

if (payload.selectedPlan) {
  dealer.selectedPlan = {
    ...(dealer.selectedPlan || {}),
    ...payload.selectedPlan,
  };
}

if (payload.payment) {
  dealer.payment = {
    ...(dealer.payment || {}),
    ...payload.payment,
  };
}



if(payload.currentStep){

 dealer.currentStep =
 payload.currentStep;

}

console.log("============== SAVE DRAFT ==============");
console.log("Incoming selectedPlan:");
console.log(payload.selectedPlan);

console.log("Dealer selectedPlan before save:");
console.log(dealer.selectedPlan);



await dealer.save();
console.log("Dealer selectedPlan after save:");
console.log(dealer.selectedPlan);


console.log(
 "DRAFT SAVED:",
 dealer._id,
 dealer.currentStep
);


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
    throw new ApiError(400, "Invalid duration selected");
  }

  const dealer = await Dealer.findOne({
  _id: dealerId,
  user: userId,
});

  console.log("========== FIND DEALER DEBUG ==========");

console.log({
 dealerId,
 userId,
 planId,
 durationDays
});


console.log(
 "Dealer Found:",
 dealer
);

  if (!dealer) {
    throw new ApiError(404, "Dealer draft not found");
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
      "Dealer profile not found"
    );
  }



  // Prevent duplicate submission
  if (
    dealer.status === "PENDING_VERIFICATION" ||
    dealer.status === "APPROVED"
  ) {

    throw new ApiError(
      409,
      "Dealer profile has already been submitted."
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

      amount:
        dealer.selectedPlan.amount,

      status: "ACTIVE",

    });




  /*
  |--------------------------------------------------------------------------
  | Generate Dealer Application ID
  |--------------------------------------------------------------------------
  */

  if (!dealer.appId) {


    const lastDealer =
      await Dealer.findOne({
        appId: {
          $exists: true,
          $ne: null,
        },
      })
      .sort({
        createdAt: -1,
      });



    let nextNumber = 3001;



    if (lastDealer?.appId) {


      const lastNumber =
        Number(
          lastDealer.appId.replace(
            "APP-",
            ""
          )
        );


      if (!Number.isNaN(lastNumber)) {

        nextNumber =
          lastNumber + 1;

      }

    }



    dealer.appId =
      `APP-${nextNumber}`;

  }




  /*
  |--------------------------------------------------------------------------
  | Update Dealer Status
  |--------------------------------------------------------------------------
  */


  dealer.subscription =
    subscription._id;


  dealer.status =
    "PENDING_VERIFICATION";


  dealer.currentStep =
    9;




  dealer.payment = {

    ...(dealer.payment || {}),

    paymentMethod,

    status:
      "PAID",

  };



  await dealer.save();





  /*
  |--------------------------------------------------------------------------
  | Update User Dealer Profile
  |--------------------------------------------------------------------------
  */


  await User.findByIdAndUpdate(
    userId,
    {

      accountType:
        "DEALER",

      dealer:
        dealer._id,

      "dealerProfile.businessName":
        dealer.business?.name || "",

      "dealerProfile.tradeLicenseNumber":
        dealer.business?.tradeLicenseUrl || "",

    }
  );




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
  })
    .sort({
      createdAt: -1,
    })
    .populate("subscription")
    .populate("addOnSubscriptions");

  return {
    status: dealer?.status || null,
    dealer: dealer || null,
  };
};

/*
|--------------------------------------------------------------------------
| Admin: Verification Queue
|--------------------------------------------------------------------------
*/

export const getStats = async () => {
  const [pending, approved, rejected] = await Promise.all([
    Dealer.countDocuments({ status: "PENDING_VERIFICATION" }),
    Dealer.countDocuments({ status: "APPROVED" }),
    Dealer.countDocuments({ status: "REJECTED" }),
  ]);
  return { pending, approved, rejected };
};

export const getAllForAdmin = async ({ status, country, sort = "-createdAt" }) => {
  const filter = { status: { $ne: "DRAFT" } };
  if (status) filter.status = status;
  if (country) filter["location.country"] = country;
  return Dealer.find(filter).populate("user", "fullname email phone").sort(sort);
};

export const getByIdForAdmin = async (id) => {
  const dealer = await Dealer.findById(id)
    .populate("user", "fullName email phone")
    .populate("subscription")
    .populate("addOnSubscriptions");

  if (!dealer) {
    throw new ApiError(404, "Dealer not found");
  }

  return dealer;
};

export const updateReviewStatus = async (id, status, adminUserId, { reason, note } = {}) => {
  const dealer = await Dealer.findById(id);
  if (!dealer) throw new ApiError(404, "Dealer not found");

  dealer.status = status;
  dealer.adminReview = {
    reviewedBy: adminUserId,
    reviewedAt: new Date(),
    reason: reason ?? dealer.adminReview?.reason ?? "",
    note: note ?? dealer.adminReview?.note ?? "",
  };
  dealer.isPublished = status === "APPROVED";

  await dealer.save();

  if (status === "APPROVED") {
    await User.findByIdAndUpdate(dealer.user, {
      accountType: "DEALER",
      "dealerProfile.dealer": dealer._id,
      "dealerProfile.businessName": dealer.business?.name || "",
      "dealerProfile.tradeLicenseNumber": dealer.business?.tradeLicenseUrl || "",
    });
  }

  return dealer;
};
