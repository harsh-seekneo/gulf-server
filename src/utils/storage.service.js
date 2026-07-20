import crypto from "crypto";

import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

import ApiError from "../utils/ApiError.js";

const s3Client = new S3Client({
  region: process.env.AWS_REGION,

  credentials: {
    accessKeyId:
      process.env.AWS_ACCESS_KEY_ID,

    secretAccessKey:
      process.env.AWS_SECRET_ACCESS_KEY,
  },
});

const getFileExtension = (fileName = "") => {
  const extension = fileName
    .split(".")
    .pop()
    ?.toLowerCase();

  return extension || "jpg";
};

export const uploadFile = async ({
  file,
  folder,
}) => {
  if (!file?.buffer) {
    throw ApiError(
      400,
      "Valid image file is required"
    );
  }

  const extension = getFileExtension(
    file.originalname
  );

  const uniqueName = `${Date.now()}-${crypto.randomUUID()}.${extension}`;

  const key = `${folder}/${uniqueName}`;

  await s3Client.send(
    new PutObjectCommand({
      Bucket:
        process.env.AWS_S3_BUCKET_NAME,

      Key: key,

      Body: file.buffer,

      ContentType: file.mimetype,

      CacheControl:
        "public, max-age=31536000, immutable",
    })
  );

  const baseUrl =
    process.env.AWS_S3_PUBLIC_URL?.replace(
      /\/$/,
      ""
    );

  if (!baseUrl) {
    throw ApiError(
      500,
      "AWS_S3_PUBLIC_URL is not configured"
    );
  }

  return {
    url: `${baseUrl}/${key}`,
    key,
  };
};

export const deleteFile = async (key) => {
  if (!key) {
    return;
  }

  await s3Client.send(
    new DeleteObjectCommand({
      Bucket:
        process.env.AWS_S3_BUCKET_NAME,

      Key: key,
    })
  );
};

export const replaceFile = async ({
  file,
  folder,
  oldKey,
}) => {
  const newFile = await uploadFile({
    file,
    folder,
  });

  if (oldKey) {
    try {
      await deleteFile(oldKey);
    } catch (error) {
      console.error(
        "[storage.service.js: replaceFile old-file cleanup]",
        error
      );
    }
  }

  return newFile;
};