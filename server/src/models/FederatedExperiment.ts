import mongoose, { Document, Schema } from "mongoose";
import { SourceClassification } from "../types/sourceTypes.js";

export interface IFederatedExperiment extends Document {
  experimentId: string;
  classification: SourceClassification;
  participantType: "SIMULATED_PARTITIONED_KELMARSH" | "INDEPENDENT_ORGANIZATIONS";
  experimentLabel: string;
  aggregationAlgorithm: string;
  modelArchitecture: string;
  modelVersion: string;
  totalRounds: number;
  completedRounds: number;
  status: "CREATED" | "RUNNING" | "COMPLETED" | "FAILED";
  privacyConfig: Record<string, unknown>;
  roundMetrics: Array<Record<string, unknown>>;
  comparisonMetrics?: Record<string, unknown>;
  limitations: string[];
}

const federatedExperimentSchema = new Schema<IFederatedExperiment>(
  {
    experimentId: { type: String, required: true, unique: true },
    classification: {
      type: String,
      enum: [SourceClassification.FEDERATED_MODEL_RESULT],
      default: SourceClassification.FEDERATED_MODEL_RESULT,
      required: true,
    },
    participantType: {
      type: String,
      enum: ["SIMULATED_PARTITIONED_KELMARSH", "INDEPENDENT_ORGANIZATIONS"],
      required: true,
    },
    experimentLabel: { type: String, required: true },
    aggregationAlgorithm: { type: String, required: true },
    modelArchitecture: { type: String, required: true },
    modelVersion: { type: String, required: true },
    totalRounds: { type: Number, required: true, min: 1 },
    completedRounds: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ["CREATED", "RUNNING", "COMPLETED", "FAILED"],
      default: "CREATED",
    },
    privacyConfig: { type: Schema.Types.Mixed, default: {} },
    roundMetrics: { type: Schema.Types.Mixed, default: [] },
    comparisonMetrics: { type: Schema.Types.Mixed },
    limitations: { type: [String], default: [] },
  },
  { timestamps: true, collection: "federated_experiments" }
);

export const FederatedExperimentModel = mongoose.model<IFederatedExperiment>(
  "FederatedExperiment",
  federatedExperimentSchema
);
