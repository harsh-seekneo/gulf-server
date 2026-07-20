import CareerPosition from "./career.model.js";
import CareerApplication from "./careerApplication.model.js";

export const createPosition = async (data) => {
  return CareerPosition.create(data);
};

export const getOpenPositions = async (page, limit) => {
  const skip = (page - 1) * limit;

  const [positions, total] = await Promise.all([
    CareerPosition.find({ isDeleted: false })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),

    CareerPosition.countDocuments({ isDeleted: false }),
  ]);

  return {
    data: positions,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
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

export const getApplications = async (page, limit) => {
  const skip = (page - 1) * limit;

  const [applications, total] = await Promise.all([
    CareerApplication.find({ isDeleted: false })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),

    CareerApplication.countDocuments({ isDeleted: false }),
  ]);

  return {
    data: applications,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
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

export const getDeletedItems = async (page, limit) => {
  const skip = (page - 1) * limit;

  const [positions, positionTotal, applications, applicationTotal] =
    await Promise.all([
      CareerPosition.find({ isDeleted: true })
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit),

      CareerPosition.countDocuments({ isDeleted: true }),

      CareerApplication.find({ isDeleted: true })
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit),

      CareerApplication.countDocuments({ isDeleted: true }),
    ]);

  return {
    positions,
    applications,

    pagination: {
      page,
      limit,

      positionTotal,
      positionPages: Math.ceil(positionTotal / limit),

      applicationTotal,
      applicationPages: Math.ceil(applicationTotal / limit),
    },
  };
};