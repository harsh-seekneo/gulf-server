import mongoose from "mongoose";

const careerPositionSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const CareerPosition = mongoose.model("CareerPosition", careerPositionSchema);

export default CareerPosition;