import mongoose from "mongoose";

import ApiError from "../../utils/ApiError.js";
import User from "./user.model.js";
import {
  countrySwitchBranches,
  escapeRegex,
  serializeUser,
} from "../../utils/user.utils.js";
import { USER_ACCOUNT_TYPES } from "../../../constant/user.constants.js";

export const getUserProfileService = async (userId) => {
  const user = await User.findById(userId);

  if (!user) {
    throw ApiError(404, "User account not found");
  }

  if (!user.isActive) {
    throw ApiError(403, "Your account is inactive");
  }

  return serializeUser(user);
};

export const getUserStatisticsService = async () => {
  const [result] = await User.aggregate([
    {
      $facet: {
        statistics: [
          {
            $group: {
              _id: null,

              totalUsers: {
                $sum: 1,
              },

              totalCustomers: {
                $sum: {
                  $cond: [{ $eq: ["$accountType", "BUYER"] }, 1, 0],
                },
              },

              totalVendors: {
                $sum: {
                  $cond: [{ $eq: ["$accountType", "INDIVIDUAL_SELLER"] }, 1, 0],
                },
              },

              totalDealers: {
                $sum: {
                  $cond: [{ $eq: ["$accountType", "DEALER"] }, 1, 0],
                },
              },

              totalActiveUsers: {
                $sum: {
                  $cond: [{ $eq: ["$isActive", true] }, 1, 0],
                },
              },

              pendingVerification: {
                $sum: {
                  $cond: [{ $eq: ["$isEmailVerified", false] }, 1, 0],
                },
              },

              blockedUsers: {
                $sum: {
                  $cond: [{ $eq: ["$isActive", false] }, 1, 0],
                },
              },

              totalIndividualSellers: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        {
                          $eq: ["$isActive", true],
                        },
                        {
                          $eq: ["$accountType", "INDIVIDUAL_SELLER"],
                        },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
              totalActiveDealers: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        {
                          $eq: ["$isActive", true],
                        },
                        {
                          $eq: ["$accountType", "DEALER"],
                        },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
            },
          },
          {
            $project: {
              _id: 0,
              totalUsers: 1,
              totalCustomers: 1,
              totalVendors: 1,
              totalDealers: 1,
              totalIndividualSellers: 1,
              totalActiveUsers: 1,
              totalActiveDealers: 1,
              pendingVerification: 1,
              blockedUsers: 1,
            },
          },
        ],

        newUsers: [
          {
            $sort: {
              createdAt: -1,
            },
          },
          {
            $limit: 10,
          },
          {
            $project: {
              _id: 1,
              userId: 1,
              fullName: 1,
              name: "$fullName",
              email: 1,
              phone: 1,
              countryCode: 1,
              countryIso: 1,

              country: {
                $switch: {
                  branches: countrySwitchBranches,
                  default: "$countryIso",
                },
              },

              role: "$accountType",
              accountType: 1,
              isActive: 1,
              isEmailVerified: 1,
              isPhoneVerified: 1,
              blockedAt: 1,
              blockReason: 1,
              createdAt: 1,
              lastLoginAt: 1,
            },
          },
        ],
      },
    },
    {
      $project: {
        statistics: {
          $ifNull: [
            {
              $arrayElemAt: ["$statistics", 0],
            },
            {
              totalUsers: 0,
              totalCustomers: 0,
              totalVendors: 0,
              totalDealers: 0,
              totalIndividualSellers: 0,
              totalActiveUsers: 0,
              totalActiveDealers: 0,
              pendingVerification: 0,
              blockedUsers: 0,
            },
          ],
        },

        newUsers: 1,
      },
    },
  ]);

  return {
    ...(result?.statistics || {
      totalUsers: 0,
      totalCustomers: 0,
      totalVendors: 0,
      totalDealers: 0,
      totalIndividualSellers: 0,
      totalActiveUsers: 0,
      totalActiveDealers: 0,
      pendingVerification: 0,
      blockedUsers: 0,
    }),

    newUsers: result?.newUsers || [],
  };
};

export const getUsersService = async (query = {}) => {
  const {
    search = "",
    accountType,
    status,
    countryIso,
    isEmailVerified,
    isPhoneVerified,
    dateFrom,
    dateTo,
    sortBy = "createdAt",
    sortOrder = "desc",
  } = query;

  const page = Math.max(Number(query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(query.limit) || 10, 1), 100);
  const skip = (page - 1) * limit;

  const match = {};

  if (search.trim()) {
    const regex = new RegExp(escapeRegex(search.trim()), "i");

    match.$or = [
      { userId: regex },
      { fullName: regex },
      { email: regex },
      { phone: regex },
    ];
  }

  if (accountType && USER_ACCOUNT_TYPES.includes(accountType)) {
    match.accountType = accountType;
  }

  if (status === "ACTIVE") {
    match.isActive = true;
    match.isEmailVerified = true;
  }

  if (status === "INACTIVE" || status === "BLOCKED") {
    match.isActive = false;
  }

  if (status === "PENDING") {
    match.isActive = true;
    match.isEmailVerified = false;
  }

  if (countryIso) {
    match.countryIso = countryIso.trim().toUpperCase();
  }

  if (isEmailVerified === "true" || isEmailVerified === "false") {
    match.isEmailVerified = isEmailVerified === "true";
  }

  if (isPhoneVerified === "true" || isPhoneVerified === "false") {
    match.isPhoneVerified = isPhoneVerified === "true";
  }

  if (dateFrom || dateTo) {
    match.createdAt = {};

    if (dateFrom) {
      const from = new Date(dateFrom);

      if (!Number.isNaN(from.getTime())) {
        from.setHours(0, 0, 0, 0);
        match.createdAt.$gte = from;
      }
    }

    if (dateTo) {
      const to = new Date(dateTo);

      if (!Number.isNaN(to.getTime())) {
        to.setHours(23, 59, 59, 999);
        match.createdAt.$lte = to;
      }
    }

    if (!Object.keys(match.createdAt).length) {
      delete match.createdAt;
    }
  }

  const allowedSortFields = [
    "createdAt",
    "fullName",
    "userId",
    "email",
    "accountType",
    "lastLoginAt",
  ];

  const selectedSortField = allowedSortFields.includes(sortBy)
    ? sortBy
    : "createdAt";

  const selectedSortOrder = sortOrder === "asc" ? 1 : -1;

  const [result] = await User.aggregate([
    {
      $match: match,
    },
    {
      $facet: {
        users: [
          {
            $sort: {
              [selectedSortField]: selectedSortOrder,
              _id: selectedSortOrder,
            },
          },
          {
            $skip: skip,
          },
          {
            $limit: limit,
          },
          {
            $project: {
              _id: 1,
              userId: 1,
              fullName: 1,
              email: 1,
              phone: 1,
              countryCode: 1,
              countryIso: 1,

              country: {
                $switch: {
                  branches: countrySwitchBranches,
                  default: "$countryIso",
                },
              },

              accountType: 1,
              isActive: 1,
              isEmailVerified: 1,
              isPhoneVerified: 1,
              blockedAt: 1,
              blockReason: 1,
              lastLoginAt: 1,
              createdAt: 1,
            },
          },
        ],

        total: [
          {
            $count: "count",
          },
        ],
      },
    },
  ]);

  const users = result?.users || [];
  const totalItems = result?.total?.[0]?.count || 0;
  const totalPages = Math.ceil(totalItems / limit);

  return {
    users,
    pagination: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  };
};

export const getUserByIdService = async (query = {}) => {
  const userId = query.userId || query.id || query._id;

  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw ApiError(400, "Valid user id is required");
  }

  const user = await User.findById(userId);

  if (!user) {
    throw ApiError(404, "User account not found");
  }

  return serializeUser(user);
};

export const blockUserService = async (payload = {}) => {
  const userId = payload.userId || payload.id || payload._id;
  const shouldBlock = payload.isBlocked ?? payload.blocked ?? true;

  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw ApiError(400, "Valid user id is required");
  }

  const reason = String(payload.reason || "").trim();

  if (reason.length > 300) {
    throw ApiError(400, "Block reason must be 300 characters or less");
  }

  const user = await User.findById(userId);

  if (!user) {
    throw ApiError(404, "User account not found");
  }

  const isBlocked =
    shouldBlock === true || String(shouldBlock).toLowerCase() === "true";

  user.isActive = !isBlocked;
  user.blockedAt = isBlocked ? new Date() : null;
  user.blockedBy = isBlocked && payload.adminId ? payload.adminId : null;
  user.blockReason = isBlocked ? reason : "";

  await user.save();

  return serializeUser(user);
};
