import asyncHandler from "../../utils/asyncHandler.js";
import ApiResponse from "../../utils/ApiResponse.js";
import * as dealerService from "./dealer.verification.service.js";
/*
|--------------------------------------------------------------------------
| Dashboard Stats
|--------------------------------------------------------------------------
*/

export const getStats = asyncHandler(async (req, res) => {

  const stats = await dealerService.getStats(req.validated.query);

  return ApiResponse(
    res,
    200,
    stats,
    "Stats fetched"
  );

});


/*
|--------------------------------------------------------------------------
| Get All Dealer Applications
|--------------------------------------------------------------------------
*/

export const getAll = asyncHandler(async (req, res) => {

  const dealers =
    await dealerService.getAllForAdmin(
      req.query
    );

  return ApiResponse(
    res,
    200,
    dealers,
    "Dealers fetched"
  );

});


/*
|--------------------------------------------------------------------------
| Get Dealer Details
|--------------------------------------------------------------------------
*/

export const getById = asyncHandler(async(req,res)=>{

  const dealer =
    await dealerService.getByIdForAdmin(
      req.params.id,
      req.validated.query?.country
    );

  return ApiResponse(
    res,
    200,
    dealer,
    "Dealer fetched"
  );

});


/*
|--------------------------------------------------------------------------
| Approve Dealer
|--------------------------------------------------------------------------
*/

export const approve = asyncHandler(async(req,res)=>{

  const dealer =
    await dealerService.updateReviewStatus(
      req.params.id,
      "APPROVED",
      req.admin._id
    );


  return ApiResponse(
    res,
    200,
    dealer,
    "Dealer approved"
  );

});


/*
|--------------------------------------------------------------------------
| Reject Dealer
|--------------------------------------------------------------------------
*/

export const reject = asyncHandler(async(req,res)=>{

  const {
    reason,
    note
  } = req.body;


  const dealer =
    await dealerService.updateReviewStatus(
      req.params.id,
      "REJECTED",
      req.admin._id,
      {
        reason,
        note
      }
    );


  return ApiResponse(
    res,
    200,
    dealer,
    "Dealer rejected"
  );

});


/*
|--------------------------------------------------------------------------
| Block Dealer
|--------------------------------------------------------------------------
*/

export const block = asyncHandler(async(req,res)=>{

  const {
    reason,
    note
  } = req.body;


  const dealer =
    await dealerService.updateReviewStatus(
      req.params.id,
      "BLOCKED",
      req.admin._id,
      {
        reason,
        note
      }
    );


  return ApiResponse(
    res,
    200,
    dealer,
    "Dealer blocked"
  );

});


/*
|--------------------------------------------------------------------------
| Unblock Dealer
|--------------------------------------------------------------------------
*/

export const unblock = asyncHandler(async(req,res)=>{


  const dealer =
    await dealerService.updateReviewStatus(
      req.params.id,
      "APPROVED",
      req.admin._id
    );


  return ApiResponse(
    res,
    200,
    dealer,
    "Dealer unblocked"
  );

});


/*
|--------------------------------------------------------------------------
| Mark Incomplete
|--------------------------------------------------------------------------
*/

export const markIncomplete = asyncHandler(async(req,res)=>{

  const {
    reason,
    note
  } = req.body;


  const dealer =
    await dealerService.updateReviewStatus(
      req.params.id,
      "INCOMPLETE",
      req.admin._id,
      {
        reason,
        note
      }
    );


  return ApiResponse(
    res,
    200,
    dealer,
    "Dealer marked incomplete"
  );

});
