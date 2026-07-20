import CareerPosition from "./career.model.js";
import CareerApplication from "./careerApplication.model.js";

export const createPosition = async (data) => {
  return CareerPosition.create(data);
};

export const getOpenPositions = async () => {
  return CareerPosition.find({ isDeleted: false }).sort({ createdAt: -1 });
};

export const getDeletedPositions = async () => {
  return CareerPosition.find({ isDeleted: true }).sort({ updatedAt: -1 });
};

export const softDeletePosition = async (id) => {
  return CareerPosition.findByIdAndUpdate(id, { isDeleted: true }, { new: true });
};

export const getStats = async () => {
  const [totalApplications, openPositions, deletedPositions, deletedApplications] =
    await Promise.all([
      CareerApplication.countDocuments({ isDeleted: false }),
      CareerPosition.countDocuments({ isDeleted: false }),
      CareerPosition.countDocuments({ isDeleted: true }),
      CareerApplication.countDocuments({ isDeleted: true }),
    ]);

  return {
    totalApplications,
    openPositions,
    deleted: deletedPositions + deletedApplications,
  };
};

export const getApplications = async () => {
  return CareerApplication.find({ isDeleted: false }).sort({ createdAt: -1 });
};

export const getDeletedApplications = async () => {
  return CareerApplication.find({ isDeleted: true }).sort({ updatedAt: -1 });
};

export const softDeleteApplication = async (id) => {
  return CareerApplication.findByIdAndUpdate(id, { isDeleted: true }, { new: true });
};
export const updatePosition = async (id, data) => {
  return CareerPosition.findByIdAndUpdate(
    id,
    data,
    {
      new: true,
      runValidators: true,
    }
  );
};