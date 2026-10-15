const PHONE_FIELDS = new Set([
  "phone", "phone2", "phone3", "mobileNumber", "whatsapp", "whatsappNumber",
]);

export const maskContactNumber = (value) => {
  if (!value) return value;
  // Count digits from the end so separators cannot reveal part of the suffix.
  return String(value).replace(/\d(?=(?:\D*\d){0,3}\D*$)/g, "X");
};

export const protectPublicContacts = (payload, canViewContacts = false) => {
  if (canViewContacts) return payload;

  // Work on the JSON representation, including duplicate aggregation lookups.
  // Never send the original suffix to an unauthenticated browser.
  return JSON.parse(JSON.stringify(payload), (key, value) =>
    PHONE_FIELDS.has(key) && (typeof value === "string" || typeof value === "number")
      ? maskContactNumber(value)
      : value,
  );
};
