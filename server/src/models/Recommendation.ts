import mongoose, { Document, Schema } from "mongoose";

export interface IRecommendation extends Document {
  episodeId: string;
  turbineId: string;
  detectedCondition: string;
  supportingMeasurements: string;
  explanation: string;
  severity: string;
  confidence: string;
  suggestedAction: string;
  reason: string;
  estimatedEnergyLossMwh: number;
  durationHours: number;
  ruleVersion: string;
}

const recommendationSchema = new Schema<IRecommendation>(
  {
    episodeId: { type: String, required: true, index: true },
    turbineId: { type: String, required: true, index: true },
    detectedCondition: { type: String, required: true },
    supportingMeasurements: { type: String, required: true },
    explanation: { type: String, required: true },
    severity: { type: String, required: true },
    confidence: { type: String, required: true },
    suggestedAction: { type: String, required: true },
    reason: { type: String, required: true },
    estimatedEnergyLossMwh: { type: Number, required: true },
    durationHours: { type: Number, required: true },
    ruleVersion: { type: String, default: "windwise-rules-v1" },
  },
  { timestamps: true, collection: "recommendations" }
);

export const RecommendationModel = mongoose.model<IRecommendation>(
  "Recommendation",
  recommendationSchema
);
