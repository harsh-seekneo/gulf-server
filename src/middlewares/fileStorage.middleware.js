import {
  uploadFile,
  deleteFile,
} from "../utils/storage.service.js";

/**
 * Uploads the file received from Multer to permanent storage.
 *
 * Multer must run before this middleware so that req.file is available.
 *
 * Uploaded file information will be available as:
 * req.uploadedFile
 */
export const uploadSingleFile =
  ({ folder }) =>
  async (req, res, next) => {
    try {
      if (!folder) {
        throw new Error(
          "Storage folder is required in uploadSingleFile middleware",
        );
      }

      if (!req.file) {
        req.uploadedFile = null;
        return next();
      }

      const uploadedFile = await uploadFile({
        file: req.file,
        folder,
      });

      req.uploadedFile = uploadedFile;

      return next();
    } catch (error) {
      return next(error);
    }
  };

/**
 * Deletes a newly uploaded file when any middleware,
 * controller or service after uploadSingleFile fails.
 *
 * This must be registered after all routes.
 */
export const cleanupUploadedFileOnError = async (
  error,
  req,
  res,
  next,
) => {
  if (req.uploadedFile?.key) {
    try {
      await deleteFile(req.uploadedFile.key);
    } catch (cleanupError) {
      console.error(
        "[cleanupUploadedFileOnError]",
        cleanupError,
      );
    }
  }

  return next(error);
};
