import ApiResponse from "../../utils/ApiResponse.js";
import asyncHandler from "../../utils/asyncHandler.js";
import {
  getPaymentStatusService,
  processTapReturnService,
  processTapWebhookService,
} from "./payment.service.js";

export const handleTapReturn = asyncHandler(async (req, res) => {
  const result = await processTapReturnService(req.validated.query.tap_id);

  return ApiResponse(res, 200, result, "Payment status verified");
});

export const handleTapWebhook = asyncHandler(async (req, res) => {
  await processTapWebhookService({
    payload: req.body,
    headers: req.headers,
  });

  return res.status(200).json({ success: true });
});

export const getPaymentStatus = asyncHandler(async (req, res) => {
  const result = await getPaymentStatusService({
    paymentId: req.validated.params.paymentId,
    userId: req.auth.userId,
  });

  return ApiResponse(res, 200, result, "Payment status fetched");
});
