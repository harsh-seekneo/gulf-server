import Dealer from "../dealer/dealer.model.js";
import DealerSubscription from "../dealerSubscription/dealerSubscription.model.js";
import User from "../user/user.model.js";
import UserSubscription from "../userSubscription/userSubscription.model.js";
import ApiError from "../../utils/ApiError.js";
import {
  sendDealerApprovalEmail,
  sendDealerIncompleteEmail,
  sendDealerRejectionEmail,
} from "../../utils/reviewNotification.email.js";
import {
  notifySafely,
  sendDealerVerificationNotification,
} from "../notifications/notification.service.js";
import {
  addOfferDays,
  getOfferDays,
} from "../dealerSubscription/dealerSubscription.utils.js";
import { applyLocationCountryMatch } from "../../utils/adminCountryFilter.js";

const diffDays = (startDate, endDate) =>
  Math.max(1, Math.ceil((endDate - startDate) / (1000 * 60 * 60 * 24)));

const getBusinessPlanActivationWindow = ({
  approvedAt,
  durationDays,
  launchOfferEnabled,
  launchOfferFreeMonths,
  launchOfferFirstPurchaseOnly,
  previousPurchaseCount,
}) => {
  const startDate = new Date(approvedAt);
  const baseDays = Number(durationDays || 30);
  let endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + baseDays);

  const launchOfferApplied =
    Boolean(launchOfferEnabled) &&
    Number(launchOfferFreeMonths || 0) > 0 &&
    (!launchOfferFirstPurchaseOnly || previousPurchaseCount === 0);

  if (launchOfferApplied) {
    endDate = addOfferDays(endDate, getOfferDays(launchOfferFreeMonths));
  }

  return { startDate, endDate, launchOfferApplied };
};

const activateBusinessSubscriptionForApproval = async (dealer, approvedAt) => {
  if (!dealer.subscription) {
    return null;
  }

  const subscription = await DealerSubscription.findById(dealer.subscription);

  if (!subscription) {
    return null;
  }

  if (subscription.status === "ACTIVE" && subscription.startDate && subscription.endDate) {
    return subscription;
  }

  if (!["PENDING_ACTIVATION", "ACTIVE"].includes(subscription.status)) {
    throw new ApiError(400, "Business subscription cannot be activated");
  }

  const previousPurchaseCount = await DealerSubscription.countDocuments({
    dealer: dealer._id,
    _id: { $ne: subscription._id },
  });

  const activationWindow = getBusinessPlanActivationWindow({
    approvedAt,
    durationDays: subscription.durationDaysSnapshot || dealer.selectedPlan?.durationDays,
    launchOfferEnabled: subscription.launchOfferEnabledSnapshot,
    launchOfferFreeMonths: subscription.launchOfferFreeMonthsSnapshot,
    launchOfferFirstPurchaseOnly: subscription.launchOfferFirstPurchaseOnlySnapshot,
    previousPurchaseCount,
  });

  subscription.startDate = activationWindow.startDate;
  subscription.endDate = activationWindow.endDate;
  subscription.activatedAt = activationWindow.startDate;
  subscription.launchOfferApplied = activationWindow.launchOfferApplied;
  subscription.status = "ACTIVE";

  await subscription.save();

  if (Array.isArray(dealer.addOnSubscriptions) && dealer.addOnSubscriptions.length) {
    await DealerSubscription.updateMany(
      {
        _id: { $in: dealer.addOnSubscriptions },
        status: "PENDING_ACTIVATION",
      },
      {
        $set: {
          startDate: activationWindow.startDate,
          endDate: activationWindow.endDate,
          activatedAt: activationWindow.startDate,
          status: "ACTIVE",
        },
      },
    );
  }

  if (dealer.business?.businessSubscriptionRef) {
    const businessListingSubscription = await UserSubscription.findById(
      dealer.business.businessSubscriptionRef
    );

    if (businessListingSubscription) {
      businessListingSubscription.activatedAt = activationWindow.startDate;
      businessListingSubscription.expiresAt = activationWindow.endDate;
      businessListingSubscription.validityDaysSnapshot = diffDays(
        activationWindow.startDate,
        activationWindow.endDate
      );
      businessListingSubscription.status = "ACTIVE";
      await businessListingSubscription.save();
    }
  }

  return subscription;
};


/*
|--------------------------------------------------------------------------
| Dashboard Stats
|--------------------------------------------------------------------------
*/

export const getStats = async (query = {}) => {
  const baseFilter = applyLocationCountryMatch({}, query.country);

  const [
    total,
    pending,
    approved,
    rejected
  ] = await Promise.all([

    Dealer.countDocuments(baseFilter),

    Dealer.countDocuments({
      ...baseFilter,
      status:"PENDING_VERIFICATION"
    }),

    Dealer.countDocuments({
      ...baseFilter,
      status:"APPROVED"
    }),

    Dealer.countDocuments({
      ...baseFilter,
      status:"REJECTED"
    })

  ]);


  return {
    total,
    pending,
    approved,
    rejected
  };

};



/*
|--------------------------------------------------------------------------
| Update Review Status
|--------------------------------------------------------------------------
*/

export const updateReviewStatus = async (
  id,
  status,
  adminUserId,
  {
    reason,
    note
  } = {}
) => {


  const dealer =
    await Dealer.findById(id);


  if(!dealer){
    throw new ApiError(
      404,
      "Dealer not found"
    );
  }



  const reviewedAt = new Date();

  if (status === "APPROVED") {
    await activateBusinessSubscriptionForApproval(dealer, reviewedAt);
  }

  dealer.status = status;


  dealer.adminReview = {

    reviewedBy: adminUserId,

    reviewedAt,

    reason:
      reason ??
      dealer.adminReview?.reason ??
      "",

    note:
      note ??
      dealer.adminReview?.note ??
      ""

  };


  dealer.isPublished =
    status === "APPROVED";



  await dealer.save();



  // Link user account after approval
  if(status === "APPROVED"){

    await User.findByIdAndUpdate(
      dealer.user,
      {
        accountType:"DEALER",

        "dealerProfile.dealer": dealer._id,

        "dealerProfile.businessName":
          dealer.business?.name || "",

"dealerProfile.tradeLicenseCertificateUrl":
  dealer.business?.tradeLicenseUrl || ""
      }
    );

  } 

  const user = await User.findById(dealer.user).select(
    "fullName name email"
  );

  if(status === "APPROVED"){
    await sendDealerApprovalEmail({
      user,
      dealer
    });
  }

  if(status === "REJECTED"){
    await sendDealerRejectionEmail({
      user,
      dealer,
      reason,
      note
    });
  }

  if(status === "INCOMPLETE"){
    await sendDealerIncompleteEmail({
      user,
      dealer,
      reason,
      note
    });
  }

  if (["APPROVED", "REJECTED", "INCOMPLETE"].includes(status)) {
    await notifySafely(
      () =>
        sendDealerVerificationNotification({
          dealerId: dealer._id,
          status,
          reason: note || reason || "",
        }),
      "notification:dealer-verification:review"
    );
  }



  return dealer;

};



/*
|--------------------------------------------------------------------------
| Get All Dealers
|--------------------------------------------------------------------------
*/

export const getAllForAdmin = async ({
  status,
  country,
  sort="-createdAt"
})=>{


  const filter = {
    status:{
      $ne:"DRAFT"
    }
  };


  if(status){
    filter.status=status;
  }


  applyLocationCountryMatch(filter, country);


  return Dealer.find(filter)
    .populate(
      "user",
      "fullName email phone"
    )
    .populate(
      "adminReview.reviewedBy",
      "name email"
    )
    .sort(sort);

};


/*
|--------------------------------------------------------------------------
| Get Dealer By ID
|--------------------------------------------------------------------------
*/

export const getByIdForAdmin = async(id, country = "")=>{


  const dealer =
    await Dealer.findOne(applyLocationCountryMatch({ _id: id }, country))

    .populate(
      "user",
      "fullName email phone"
    )

    .populate(
      "adminReview.reviewedBy",
      "name email"
    )

    .populate("subscription")

    .populate("addOnSubscriptions");



  if(!dealer){

    throw new ApiError(
      404,
      "Dealer not found"
    );

  }


  return dealer;

};
