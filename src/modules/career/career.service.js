import CareerPosition from "./career.model.js";
import CareerApplication from "./careerApplication.model.js";
import { getNextSequence } from "../../shared/counter/counter.service.js";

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

// Public, unpaginated, mapped to { id, title, description } for the user-facing career page
export const getPublicOpenPositions = async () => {
  const positions = await CareerPosition.find({ isDeleted: false })
    .select("title description")
    .sort({ createdAt: -1 });

  return positions.map((p) => ({
    id: p._id,
    title: p.title,
    description: p.description,
  }));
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

// Public: create an application from the "Join Our Team" form
export const createApplication = async ({ fullName, email, phone, jobRole, message }) => {
  // Best-effort match against a real open position by title; falls back to freeform text
  const matchedPosition = await CareerPosition.findOne({
    isDeleted: false,
    title: { $regex: `^${jobRole}$`, $options: "i" },
  });

  const sequence = await getNextSequence("CAREER_APPLICATION");
  const applicationId = `CMP-${String(sequence).padStart(3, "0")}`;

  return CareerApplication.create({
    applicationId,
    position: matchedPosition ? matchedPosition._id : undefined,
    positionTitle: jobRole,
    name: fullName,
    email,
    mobile: phone,
    message,
  });
};

export const getDeletedApplications = async () => {
  return CareerApplication.find({ isDeleted: true }).sort({ updatedAt: -1 });
};

export const softDeleteApplication = async (id) => {
  return CareerApplication.findByIdAndUpdate(id, { isDeleted: true }, { new: true });
};

export const updatePosition = async (id, data) => {
  return CareerPosition.findByIdAndUpdate(id, data, {
    new: true,
    runValidators: true,
  });
};

export const getDeletedItems = async (page, limit) => {
  const skip = (page - 1) * limit;

  const [positions, positionTotal, applications, applicationTotal] = await Promise.all([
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