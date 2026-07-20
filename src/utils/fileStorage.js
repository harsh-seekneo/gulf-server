import crypto from "crypto";
import fs from "fs/promises";
import path from "path";

import ApiError from "../utils/ApiError.js";

const PUBLIC_DIRECTORY = path.resolve(
  process.cwd(),
  "public"
);

const getFileExtension = (fileName = "") => {
  const extension = path
    .extname(fileName)
    .replace(".", "")
    .toLowerCase();

  return extension || "jpg";
};

const normalizeFolder = (folder = "") => {
  return String(folder)
    .replace(/\\/g, "/")
    .replace(/^\/+|\/+$/g, "")
    .replace(/\.\./g, "");
};

const normalizeFileKey = (key = "") => {
  return String(key)
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/\.\./g, "");
};

const getPublicBaseUrl = () => {
  const baseUrl =
    process.env.PUBLIC_FILE_BASE_URL ||
    process.env.SERVER_BASE_URL;

  if (!baseUrl) {
    throw new ApiError(
      500,
      "PUBLIC_FILE_BASE_URL is not configured"
    );
  }

  return baseUrl.replace(/\/$/, "");
};

export const uploadFile = async ({
  file,
  folder,
}) => {
  if (!file?.buffer) {
    throw new ApiError(
      400,
      "Valid image file is required"
    );
  }

  const normalizedFolder =
    normalizeFolder(folder);

  if (!normalizedFolder) {
    throw new ApiError(
      400,
      "Valid upload folder is required"
    );
  }

  const extension = getFileExtension(
    file.originalname
  );

  const uniqueName = `${Date.now()}-${crypto.randomUUID()}.${extension}`;

  const key = `${normalizedFolder}/${uniqueName}`;

  const uploadDirectory = path.join(
    PUBLIC_DIRECTORY,
    normalizedFolder
  );

  const absoluteFilePath = path.join(
    PUBLIC_DIRECTORY,
    key
  );

  await fs.mkdir(uploadDirectory, {
    recursive: true,
  });

  await fs.writeFile(
    absoluteFilePath,
    file.buffer
  );

  const baseUrl = getPublicBaseUrl();

  return {
    url: `${baseUrl}/${key}`,
    key,
  };
};

export const deleteFile = async (key) => {
  if (!key) {
    return;
  }

  const normalizedKey =
    normalizeFileKey(key);

  if (!normalizedKey) {
    return;
  }

  const absoluteFilePath = path.resolve(
    PUBLIC_DIRECTORY,
    normalizedKey
  );

  /*
   * Prevent deletion of files outside
   * the project's public directory.
   */
  if (
    !absoluteFilePath.startsWith(
      `${PUBLIC_DIRECTORY}${path.sep}`
    )
  ) {
    throw new ApiError(
      400,
      "Invalid file key"
    );
  }

  try {
    await fs.unlink(absoluteFilePath);
  } catch (error) {
    if (error.code === "ENOENT") {
      return;
    }

    throw error;
  }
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