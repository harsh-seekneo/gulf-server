import Dealer from "../dealer/dealer.model.js";
import User from "../user/user.model.js";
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


/*
|--------------------------------------------------------------------------
| Dashboard Stats
|--------------------------------------------------------------------------
*/

export const getStats = async () => {

  const [
    total,
    pending,
    approved,
    rejected
  ] = await Promise.all([

    Dealer.countDocuments(),

    Dealer.countDocuments({
      status:"PENDING_VERIFICATION"
    }),

    Dealer.countDocuments({
      status:"APPROVED"
    }),

    Dealer.countDocuments({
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



  dealer.status = status;


  dealer.adminReview = {

    reviewedBy: adminUserId,

    reviewedAt: new Date(),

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

        "dealerProfile.tradeLicenseNumber":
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


  if(country){
    filter["location.country"]=country;
  }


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

export const getByIdForAdmin = async(id)=>{


  const dealer =
    await Dealer.findById(id)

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
