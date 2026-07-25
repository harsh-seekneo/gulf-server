export const escapeHtml = (value) => {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
};

export const createBaseEmailTemplate = ({ title, body }) => {
  return `
    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#0f172a;background:#f8fafc;padding:24px">
      <div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden">
        <div style="background:#07111f;color:#ffffff;padding:22px 24px">
          <h1 style="font-size:20px;line-height:1.3;margin:0">${escapeHtml(title)}</h1>
        </div>
        <div style="padding:24px">
          ${body}
        </div>
      </div>
    </div>
  `;
};
