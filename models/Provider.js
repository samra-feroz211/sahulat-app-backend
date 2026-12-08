import mongoose from "mongoose";

const providerSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    category: { type: String, required: true },
    areas: [String],
    documents: [
      {
        docType: { type: String, default: "other" },
        url: String,
        publicId: String,
        _id: false,
      },
    ],
    verificationStatus: {
      type: String,
      enum: ["pending", "verified", "rejected"],
      default: "pending",
    },
    rejectionReason: String,
  },
  { timestamps: true }
);

export default mongoose.model("Provider", providerSchema);
