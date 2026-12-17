import mongoose, { Document, Schema } from "mongoose";

export interface IInspectionImage extends Document {
  inspectionId: string;
  turbineId: string;
  uploadedBy: string;
  imageSource: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  storageRef: string;
  imageDataBase64?: string;
  geminiModelId?: string;
  analysisOutput?: Record<string, unknown>;
  humanReviewStatus: "PENDING_REVIEW" | "CONFIRMED" | "DISMISSED";
  reviewedBy?: string;
  reviewedAt?: Date;
  reviewerNotes?: string;
  uploadedAt: Date;
}

const inspectionImageSchema = new Schema<IInspectionImage>(
  {
    inspectionId: { type: String, required: true, unique: true },
    turbineId: { type: String, required: true, index: true },
    uploadedBy: { type: String, required: true },
    imageSource: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    sha256: { type: String, required: true },
    storageRef: { type: String, required: true },
    imageDataBase64: { type: String },
    geminiModelId: { type: String },
    analysisOutput: { type: Schema.Types.Mixed },
    humanReviewStatus: {
      type: String,
      enum: ["PENDING_REVIEW", "CONFIRMED", "DISMISSED"],
      default: "PENDING_REVIEW",
      required: true,
    },
    reviewedBy: { type: String },
    reviewedAt: { type: Date },
    reviewerNotes: { type: String, maxlength: 2000 },
    uploadedAt: { type: Date, default: () => new Date(), required: true },
  },
  { timestamps: true, collection: "inspection_images" }
);

export const InspectionImageModel = mongoose.model<IInspectionImage>(
  "InspectionImage",
  inspectionImageSchema
);
