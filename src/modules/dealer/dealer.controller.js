import asyncHandler from "../../utils/asyncHandler.js";
import ApiResponse from "../../utils/ApiResponse.js";
import * as dealerService from "./dealer.service.js";


export const getDraft = asyncHandler(async (req, res) => {

  const dealer = await dealerService.getOrCreateDraft(
    req.user._id
  );

  return ApiResponse(
  res,
  200,
  dealer,
  "Draft fetched successfully"
);
});


export const patchDraft = asyncHandler(async (req,res)=>{

  console.log("========== SAVE DEALER DRAFT ==========");
  console.log("USER:", req.user._id);
  console.log("BODY:", req.body);


  const dealer = await dealerService.saveDraft(
    req.user._id,
    req.body
  );


 return ApiResponse(
  res,
  200,
  dealer,
  "Draft saved successfully"
);
});



export const getPlans = asyncHandler(async(req,res)=>{

 const plans =
 await dealerService.getBusinessPagePlans();


return ApiResponse(
  res,
  200,
  plans,
  "Plans fetched"
);

});



export const getAddOnPlans = asyncHandler(async(req,res)=>{

 const plans =
 await dealerService.getFeaturedAddOnPlans();


return ApiResponse(
  res,
  200,
  plans,
  "Addon plans fetched"
);
});



export const submitPlan = asyncHandler(async(req,res)=>{


 const {
   dealerId,
   planId,
   durationDays
 } = req.body;


 const result =
 await dealerService.submitPlan(
   dealerId,
   req.user._id,
   planId,
   durationDays
 );


 return ApiResponse(
  res,
  200,
  result,
  "Plan submitted"
);
});



export const pay = asyncHandler(async(req,res)=>{


const {
 dealerId,
 paymentMethod
}=req.body;


const result =
await dealerService.processPayment(
 dealerId,
 req.user._id,
 paymentMethod
);


return ApiResponse(
  res,
  200,
  result,
  "Payment completed"
);


});



export const getStatus = asyncHandler(async(req,res)=>{


const status =
await dealerService.getStatus(
 req.user._id
);


return ApiResponse(
  res,
  200,
  status,
  "Status fetched"
);

});