const escapeHtml = (value) => {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
};

const getFrontendUrl = () => {
  return (process.env.FRONTEND_URL || "https://gulfincart.com").replace(/\/$/, "");
};

const createBaseTemplate = ({
  title,
  greetingName,
  intro,
  statusLabel,
  statusColor,
  details = [],
  reason,
  note,
  ctaLabel,
  ctaUrl,
}) => {
  const safeTitle = escapeHtml(title);
  const safeName = escapeHtml(greetingName || "there");
  const safeIntro = escapeHtml(intro);
  const safeStatus = escapeHtml(statusLabel);
  const safeCtaLabel = escapeHtml(ctaLabel || "Open GulfInCart");
  const safeCtaUrl = escapeHtml(ctaUrl || getFrontendUrl());
  const detailRows = details
    .filter((item) => item.value !== undefined && item.value !== null && item.value !== "")
    .map(
      (item) => `
        <tr>
          <td style="padding:10px 0;color:#64748b;font-size:14px">${escapeHtml(item.label)}</td>
          <td style="padding:10px 0;color:#0f172a;font-size:14px;font-weight:700;text-align:right">${escapeHtml(item.value)}</td>
        </tr>
      `,
    )
    .join("");
  const reasonBlock = reason
    ? `
      <div style="margin-top:18px;padding:14px;border-radius:10px;background:#fff7ed;border:1px solid #fed7aa">
        <p style="margin:0 0 6px;color:#9a3412;font-size:13px;font-weight:800;text-transform:uppercase">Reason</p>
        <p style="margin:0;color:#7c2d12;font-size:14px;line-height:1.6">${escapeHtml(reason)}</p>
      </div>
    `
    : "";
  const noteBlock = note
    ? `
      <div style="margin-top:12px;padding:14px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0">
        <p style="margin:0 0 6px;color:#475569;font-size:13px;font-weight:800;text-transform:uppercase">Admin Note</p>
        <p style="margin:0;color:#334155;font-size:14px;line-height:1.6">${escapeHtml(note)}</p>
      </div>
    `
    : "";

  return `
    <div style="margin:0;padding:0;background:#f6f8fb;font-family:Arial,sans-serif;color:#0f172a">
      <div style="max-width:640px;margin:0 auto;padding:28px 16px">
        <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden">
          <div style="padding:24px 26px;background:#0f172a;color:#ffffff">
            <p style="margin:0 0 8px;color:#93c5fd;font-size:12px;font-weight:800;letter-spacing:.12em;text-transform:uppercase">GulfInCart Review Update</p>
            <h1 style="margin:0;font-size:24px;line-height:1.25">${safeTitle}</h1>
          </div>
          <div style="padding:26px">
            <p style="margin:0 0 12px;font-size:16px">Hi ${safeName},</p>
            <p style="margin:0 0 18px;color:#475569;font-size:15px;line-height:1.7">${safeIntro}</p>
            <div style="display:inline-block;padding:8px 12px;border-radius:999px;background:${statusColor};color:#ffffff;font-size:12px;font-weight:800;text-transform:uppercase">
              ${safeStatus}
            </div>
            ${
              detailRows
                ? `
              <table style="width:100%;border-collapse:collapse;margin-top:20px;border-top:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0">
                ${detailRows}
              </table>
            `
                : ""
            }
            ${reasonBlock}
            ${noteBlock}
            <p style="margin:22px 0 0">
              <a href="${safeCtaUrl}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:12px 18px;border-radius:8px;font-weight:800;font-size:14px">
                ${safeCtaLabel}
              </a>
            </p>
            <p style="margin:22px 0 0;color:#64748b;font-size:13px;line-height:1.6">
              If you have questions, please contact GulfInCart support from your account.
            </p>
          </div>
        </div>
      </div>
    </div>
  `;
};

const createTextTemplate = ({ greetingName, intro, statusLabel, details = [], reason, note }) => {
  const rows = details
    .filter((item) => item.value !== undefined && item.value !== null && item.value !== "")
    .map((item) => `${item.label}: ${item.value}`)
    .join("\n");

  return [
    `Hi ${greetingName || "there"},`,
    intro,
    `Status: ${statusLabel}`,
    rows,
    reason ? `Reason: ${reason}` : "",
    note ? `Admin note: ${note}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
};

const buildReviewTemplate = (options) => ({
  subject: options.subject,
  text: createTextTemplate(options),
  html: createBaseTemplate(options),
});

export const advertisementApprovalEmailTemplate = ({ userName, advertisement }) =>
  buildReviewTemplate({
    subject: "Your GulfInCart advertisement is approved",
    title: "Advertisement approved",
    greetingName: userName,
    intro: "Your advertisement has been approved and is now ready to appear on GulfInCart.",
    statusLabel: "Approved",
    statusColor: "#16a34a",
    ctaLabel: "View My Advertisements",
    ctaUrl: `${getFrontendUrl()}/profile/advertisements`,
    details: [
      { label: "Advertisement", value: advertisement?.name || advertisement?.advertisementId },
      { label: "Advertisement ID", value: advertisement?.advertisementId },
      { label: "Duration", value: advertisement?.durationDays ? `${advertisement.durationDays} days` : "" },
    ],
  });

export const advertisementRejectionEmailTemplate = ({ userName, advertisement, reason }) =>
  buildReviewTemplate({
    subject: "Your GulfInCart advertisement needs changes",
    title: "Advertisement rejected",
    greetingName: userName,
    intro: "Your advertisement was reviewed and could not be approved in its current form.",
    statusLabel: "Rejected",
    statusColor: "#dc2626",
    reason,
    ctaLabel: "Review Advertisement",
    ctaUrl: `${getFrontendUrl()}/profile/advertisements`,
    details: [
      { label: "Advertisement", value: advertisement?.name || advertisement?.advertisementId },
      { label: "Advertisement ID", value: advertisement?.advertisementId },
    ],
  });

export const vehicleApprovalEmailTemplate = ({ userName, listing }) =>
  buildReviewTemplate({
    subject: "Your GulfInCart vehicle listing is approved",
    title: "Vehicle listing approved",
    greetingName: userName,
    intro: "Your vehicle listing has been approved and published on GulfInCart.",
    statusLabel: "Approved",
    statusColor: "#16a34a",
    ctaLabel: "View My Listings",
    ctaUrl: `${getFrontendUrl()}/my-listings`,
    details: [
      { label: "Listing", value: listing?.vehicleInfo?.title || listing?.listingId },
      { label: "Listing ID", value: listing?.listingId },
      { label: "Price", value: listing?.pricing?.price ? `BHD ${listing.pricing.price}` : "" },
    ],
  });

export const vehicleRejectionEmailTemplate = ({ userName, listing, reason, note }) =>
  buildReviewTemplate({
    subject: "Your GulfInCart vehicle listing needs changes",
    title: "Vehicle listing rejected",
    greetingName: userName,
    intro: "Your vehicle listing was reviewed and could not be approved in its current form.",
    statusLabel: "Rejected",
    statusColor: "#dc2626",
    reason,
    note,
    ctaLabel: "Review My Listings",
    ctaUrl: `${getFrontendUrl()}/my-listings`,
    details: [
      { label: "Listing", value: listing?.vehicleInfo?.title || listing?.listingId },
      { label: "Listing ID", value: listing?.listingId },
    ],
  });

export const dealerApprovalEmailTemplate = ({ userName, dealer }) =>
  buildReviewTemplate({
    subject: "Your GulfInCart dealer profile is approved",
    title: "Dealer verification approved",
    greetingName: userName,
    intro: "Your dealer profile has been verified and approved. You can now use dealer features on GulfInCart.",
    statusLabel: "Approved",
    statusColor: "#16a34a",
    ctaLabel: "Open Dealer Profile",
    ctaUrl: `${getFrontendUrl()}/profile`,
    details: [
      { label: "Business", value: dealer?.business?.name },
      { label: "Application ID", value: dealer?.appId },
    ],
  });

export const dealerRejectionEmailTemplate = ({ userName, dealer, reason, note }) =>
  buildReviewTemplate({
    subject: "Your GulfInCart dealer verification was rejected",
    title: "Dealer verification rejected",
    greetingName: userName,
    intro: "Your dealer verification was reviewed and could not be approved in its current form.",
    statusLabel: "Rejected",
    statusColor: "#dc2626",
    reason,
    note,
    ctaLabel: "Review Dealer Application",
    ctaUrl: `${getFrontendUrl()}/become-a-dealer/setup`,
    details: [
      { label: "Business", value: dealer?.business?.name },
      { label: "Application ID", value: dealer?.appId },
    ],
  });

export const dealerIncompleteEmailTemplate = ({ userName, dealer, reason, note }) =>
  buildReviewTemplate({
    subject: "Your GulfInCart dealer application needs more information",
    title: "Dealer application incomplete",
    greetingName: userName,
    intro: "Your dealer application has been reviewed and needs more information before approval.",
    statusLabel: "Incomplete",
    statusColor: "#f59e0b",
    reason,
    note,
    ctaLabel: "Complete Dealer Application",
    ctaUrl: `${getFrontendUrl()}/become-a-dealer/setup`,
    details: [
      { label: "Business", value: dealer?.business?.name },
      { label: "Application ID", value: dealer?.appId },
    ],
  });
