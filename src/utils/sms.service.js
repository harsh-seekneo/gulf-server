import {
  PinpointSMSVoiceV2Client,
  SendTextMessageCommand,
} from "@aws-sdk/client-pinpoint-sms-voice-v2";
import { parsePhoneNumberFromString } from "libphonenumber-js";

import ApiError from "./ApiError.js";

const SUPPORTED_SMS_COUNTRIES = Object.freeze([
  "BH",
  "SA",
  "AE",
  "KW",
  "OM",
  "QA",
]);
const SHARED_ROUTE_COUNTRIES = Object.freeze(["OM"]);

let smsClient;

const getEnvValue = (name) => String(process.env[name] || "").trim();

const createSmsClient = () => {
  const region = getEnvValue("AWS_REGION");

  if (!region) {
    throw ApiError(500, "SMS service is not configured");
  }

  const accessKeyId = getEnvValue("AWS_ACCESS_KEY_ID");
  const secretAccessKey = getEnvValue("AWS_SECRET_ACCESS_KEY");

  const clientConfig = { region };

  if (accessKeyId && secretAccessKey) {
    clientConfig.credentials = {
      accessKeyId,
      secretAccessKey,
    };
  }

  return new PinpointSMSVoiceV2Client(clientConfig);
};

const getSmsClient = () => {
  if (!smsClient) {
    smsClient = createSmsClient();
  }

  return smsClient;
};

export const maskPhoneNumber = (phoneNumber = "") => {
  const normalized = String(phoneNumber).replace(/[^\d+]/g, "");
  const hasPlus = normalized.startsWith("+");
  const digits = normalized.replace(/\D/g, "");

  if (digits.length <= 4) {
    return hasPlus ? "+****" : "****";
  }

  const visiblePrefix = digits.slice(
    0,
    Math.min(3, digits.length - 2)
  );
  const visibleSuffix = digits.slice(-2);
  const maskedLength = Math.max(
    digits.length - visiblePrefix.length - 2,
    4
  );

  return `${hasPlus ? "+" : ""}${visiblePrefix}${"*".repeat(maskedLength)}${visibleSuffix}`;
};

export const resolveSmsDestinationCountry = (destinationPhoneNumber) => {
  const parsedPhone = parsePhoneNumberFromString(
    String(destinationPhoneNumber || "")
  );

  if (!parsedPhone?.isValid() || !parsedPhone.number || !parsedPhone.country) {
    throw ApiError(400, "Please provide a valid E.164 phone number");
  }

  const countryIso = parsedPhone.country.toUpperCase();

  if (!SUPPORTED_SMS_COUNTRIES.includes(countryIso)) {
    throw ApiError(400, "SMS destination country is not supported");
  }

  return {
    countryIso,
    e164PhoneNumber: parsedPhone.number,
  };
};

const getDefaultOriginationIdentity = () =>
  getEnvValue("AWS_SMS_PHONE_POOL_ID");

const resolveOriginationIdentity = (countryIso) => {
  if (!SHARED_ROUTE_COUNTRIES.includes(countryIso)) {
    const countrySpecificOriginator = getEnvValue(
      `AWS_SMS_ORIGINATOR_${countryIso}`
    );

    if (countrySpecificOriginator) {
      return countrySpecificOriginator;
    }
  }

  const defaultOriginator = getDefaultOriginationIdentity();

  if (defaultOriginator) {
    return defaultOriginator;
  }

  throw ApiError(500, "SMS service is not configured");
};

export const sendTransactionalSms = async ({
  destinationPhoneNumber,
  messageContent,
}) => {
  const trimmedMessage = String(messageContent || "").trim();

  if (!trimmedMessage) {
    throw ApiError(400, "SMS message content is required");
  }

  const { countryIso, e164PhoneNumber } =
    resolveSmsDestinationCountry(destinationPhoneNumber);
  const originationIdentity = resolveOriginationIdentity(countryIso);
  const configurationSetName = getEnvValue("AWS_SMS_CONFIGURATION_SET_NAME");

  try {
    const response = await getSmsClient().send(
      new SendTextMessageCommand({
        DestinationPhoneNumber: e164PhoneNumber,
        MessageBody: trimmedMessage,
        MessageType: "TRANSACTIONAL",
        OriginationIdentity: originationIdentity,
        ...(configurationSetName
          ? { ConfigurationSetName: configurationSetName }
          : {}),
      })
    );

    return response.MessageId;
  } catch (error) {
    console.error("[sms.service.js: sendTransactionalSms]", {
      destinationPhoneNumber: maskPhoneNumber(e164PhoneNumber),
      countryIso,
      errorName: error?.name,
    });

    throw ApiError(502, "Unable to send SMS at this time");
  }
};
