import { createBaseEmailTemplate, escapeHtml } from "./baseEmailTemplate.js";

export const createAdvertisementRejectionEmail = ({
  fullName,
  advertisementId,
  advertisementName,
  reason,
  remark,
}) => {
  const safeName = escapeHtml(fullName || "there");
  const safeAdId = escapeHtml(advertisementId || "your advertisement");
  const safeAdName = escapeHtml(advertisementName || "Advertisement");
  const safeReason = escapeHtml(reason);
  const safeRemark = escapeHtml(remark);

  return {
    subject: `GulfInCart advertisement rejected - ${advertisementId || safeAdName}`,
    text:
      `Hi ${fullName || "there"}, your GulfInCart advertisement ${advertisementId || advertisementName} was rejected.\n\n` +
      `Reason: ${reason}\n\nRemark: ${remark}\n\n` +
      "Please update the advertisement details and submit again.",
    html: createBaseEmailTemplate({
      title: "Advertisement rejected",
      body: `
        <p style="margin:0 0 14px">Hi ${safeName},</p>
        <p style="margin:0 0 16px">Your GulfInCart advertisement review has been completed, but it could not be approved yet.</p>

        <div style="border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin:18px 0;background:#f8fafc">
          <p style="margin:0 0 6px;color:#64748b;font-size:13px">Advertisement</p>
          <p style="margin:0;font-weight:700">${safeAdName}</p>
          <p style="margin:4px 0 0;color:#64748b;font-size:13px">${safeAdId}</p>
        </div>

        <div style="border-left:4px solid #dc2626;padding-left:14px;margin:18px 0">
          <p style="margin:0 0 6px;font-weight:700;color:#991b1b">Reason</p>
          <p style="margin:0">${safeReason}</p>
        </div>

        <div style="border-left:4px solid #f97316;padding-left:14px;margin:18px 0">
          <p style="margin:0 0 6px;font-weight:700;color:#9a3412">Admin remark</p>
          <p style="margin:0">${safeRemark}</p>
        </div>

        <p style="margin:18px 0 0">Please update the advertisement details and submit it again for review.</p>
      `,
    }),
  };
};
