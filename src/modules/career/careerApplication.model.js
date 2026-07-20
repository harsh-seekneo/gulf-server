import mongoose from "mongoose";

const careerApplicationSchema = new mongoose.Schema(
  {
    position: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "CareerPosition",
      required: true,
    },
    positionTitle: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    mobile: { type: String, required: true, trim: true },
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const CareerApplication = mongoose.model("CareerApplication", careerApplicationSchema);

export default CareerApplication;
