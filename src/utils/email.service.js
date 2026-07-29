import nodemailer from "nodemailer";

import { createAdvertisementRejectionEmail } from "./mailTemplates/advertisementRejection.template.js";
import { escapeHtml } from "./mailTemplates/baseEmailTemplate.js";

let transporter;

const getTransporter = () => {
  if (transporter) return transporter;

  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;

  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS) {
    throw new Error(
      "SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS are required"
    );
  }

  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure:
      process.env.SMTP_SECURE === "true" || Number(SMTP_PORT) === 465,
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS,
    },
  });

  return transporter;
};

export const sendEmail = async ({ to, subject, html, text }) => {
  const mailer = getTransporter();

  return mailer.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to,
    subject,
    html,
    text,
  });
};

export const sendUserEmailVerification = async ({
  to,
  fullName,
  verificationUrl,
}) => {
  const safeName = escapeHtml(fullName || "there");
  const safeUrl = escapeHtml(verificationUrl);

  return sendEmail({
    to,
    subject: "Verify your GulfInCart email",
    text: `Hi ${safeName}, verify your GulfInCart email using this link: ${verificationUrl}. This link expires in 24 hours.`,
    html: `
      <div style="font-family:Arial,sans-serif;line-height:1.6;color:#0f172a">
        <h2 style="margin:0 0 12px">Verify your GulfInCart email</h2>
        <p>Hi ${safeName},</p>
        <p>Please verify your email address to continue setting up your GulfInCart account.</p>
        <p>
          <a href="${safeUrl}" style="display:inline-block;background:#070c18;color:#ffffff;text-decoration:none;padding:12px 18px;border-radius:8px;font-weight:700">
            Verify email
          </a>
        </p>
        <p>If the button does not work, copy and paste this link into your browser:</p>
        <p style="word-break:break-all">${safeUrl}</p>
        <p>This link expires in 24 hours.</p>
      </div>
    `,
  });
};

export const sendPasswordResetOtpEmail = async ({ to, fullName, otp }) => {
  const safeName = escapeHtml(fullName || "there");
  const safeOtp = escapeHtml(otp);

  return sendEmail({
    to,
    subject: "Your GulfInCart password reset OTP",
    text: `Hi ${fullName || "there"}, your GulfInCart password reset OTP is ${otp}. It expires in 10 minutes.`,
    html: `
      <div style="font-family:Arial,sans-serif;line-height:1.6;color:#0f172a">
        <h2 style="margin:0 0 12px">Password reset OTP</h2>
        <p>Hi ${safeName},</p>
        <p>Use this OTP to reset your GulfInCart password:</p>
        <p style="font-size:28px;font-weight:800;letter-spacing:6px;margin:18px 0">${safeOtp}</p>
        <p>This OTP expires in 10 minutes. If you did not request it, you can ignore this email.</p>
      </div>
    `,
  });
};

export const sendAdvertisementRejectionEmail = async ({
  to,
  fullName,
  advertisementId,
  advertisementName,
  reason,
  remark,
}) => {
  const template = createAdvertisementRejectionEmail({
    fullName,
    advertisementId,
    advertisementName,
    reason,
    remark,
  });

  return sendEmail({
    to,
    subject: template.subject,
    text: template.text,
    html: template.html,
  });
};
