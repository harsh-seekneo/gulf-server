import asyncHandler from "../../utils/asyncHandler.js";
import ApiResponse from "../../utils/ApiResponse.js";
import ApiError from "../../utils/ApiError.js";
import * as careerService from "./career.service.js";

export const createPosition = asyncHandler(async (req, res) => {
  const { title, description } = req.body;
  const position = await careerService.createPosition({ title, description });
  return ApiResponse(res, 201, position, "Position created successfully");
});

export const getOpenPositions = asyncHandler(async (req, res) => {
  const positions = await careerService.getOpenPositions();
  return ApiResponse(res, 200, positions, "Open positions fetched");
});

export const getStats = asyncHandler(async (req, res) => {
  const stats = await careerService.getStats();
  return ApiResponse(res, 200, stats, "Career stats fetched");
});

export const deletePosition = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const position = await careerService.softDeletePosition(id);

  if (!position) {
    throw ApiError(404, "Position not found");
  }

  return ApiResponse(res, 200, position, "Position deleted successfully");
});

export const getApplications = asyncHandler(async (req, res) => {
  const applications = await careerService.getApplications();
  return ApiResponse(res, 200, applications, "Applications fetched");
});

export const deleteApplication = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const application = await careerService.softDeleteApplication(id);

  if (!application) {
    throw ApiError(404, "Application not found");
  }

  return ApiResponse(res, 200, application, "Application deleted successfully");
});

export const getDeletedItems = asyncHandler(async (req, res) => {
  const [deletedPositions, deletedApplications] = await Promise.all([
    careerService.getDeletedPositions(),
    careerService.getDeletedApplications(),
  ]);

  return ApiResponse(
    res,
    200,
    { positions: deletedPositions, applications: deletedApplications },
    "Deleted items fetched"
  );
});

export const updatePosition = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const position = await careerService.updatePosition(id, req.body);

  if (!position) {
    throw ApiError(404, "Position not found");
  }

  return ApiResponse(
    res,
    200,
    position,
    "Position updated successfully"
  );
});
