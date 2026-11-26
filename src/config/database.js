import dotenv from "dotenv";
dotenv.config();
import mongoose from "mongoose";

const connectDB = async () => {
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is required");
  }

  await mongoose.connect('mongodb+srv://gulfincartbh_db_user:teSHhTjUkKckJgtU@cluster0.edl6yre.mongodb.net/gulfincart_prod?retryWrites=true&w=majority');
  // await mongoose.connect(process.env.MONGO_URI);
  console.log("MongoDB connected");
};

export default connectDB;
