import mongoose, { Document, Schema } from "mongoose";

export interface IModelRegistryEntry extends Document {
  modelId: string;
  modelVersion: string;
  pipeline: string;
  status: string;
  requiredFeatures: string[];
  supportedSourceTypes: string[];
  trainingDataset: string;
  evaluationMetrics: Record<string, unknown>;
}

const modelRegistrySchema = new Schema<IModelRegistryEntry>(
  {
    modelId: { type: String, required: true, unique: true },
    modelVersion: { type: String, required: true },
    pipeline: { type: String, required: true },
    status: { type: String, required: true },
    requiredFeatures: { type: [String], default: [] },
    supportedSourceTypes: { type: [String], default: [] },
    trainingDataset: { type: String, required: true },
    evaluationMetrics: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, collection: "model_registry" }
);

export const ModelRegistryModel = mongoose.model<IModelRegistryEntry>(
  "ModelRegistryEntry",
  modelRegistrySchema
);
