import mongoose, { Document, Schema } from "mongoose";
import { SourceClassification } from "../types/sourceTypes.js";

export interface IPrediction extends Document {
  modelId: string;
  modelVersion: string;
  sourceClassification: SourceClassification;
  turbineId: string;
  observationTimestamp: Date;
  predictionTimestamp: Date;
  inputReadingRefs: string[];
  featureValidationStatus: "COMPATIBLE" | "MODEL_INPUT_INCOMPATIBLE";
  predictedPowerKw: number;
  rawPredictedPowerKw: number;
  theoreticalPowerKw?: number;
  residualKw?: number;
  unit: string;
  outOfDomain: boolean;
  oodReasons: string[];
  evaluationMetadata: Record<string, unknown>;
}

const predictionSchema = new Schema<IPrediction>(
  {
    modelId: { type: String, required: true },
    modelVersion: { type: String, required: true },
    sourceClassification: {
      type: String,
      enum: [SourceClassification.ML_PREDICTION],
      default: SourceClassification.ML_PREDICTION,
      required: true,
    },
    turbineId: { type: String, required: true },
    observationTimestamp: { type: Date, required: true },
    predictionTimestamp: { type: Date, required: true, default: () => new Date() },
    inputReadingRefs: { type: [String], default: [] },
    featureValidationStatus: {
      type: String,
      enum: ["COMPATIBLE", "MODEL_INPUT_INCOMPATIBLE"],
      required: true,
    },
    predictedPowerKw: { type: Number, required: true },
    rawPredictedPowerKw: { type: Number, required: true },
    theoreticalPowerKw: { type: Number },
    residualKw: { type: Number },
    unit: { type: String, default: "kW", required: true },
    outOfDomain: { type: Boolean, default: false },
    oodReasons: { type: [String], default: [] },
    evaluationMetadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, collection: "predictions" }
);

predictionSchema.index({ turbineId: 1, observationTimestamp: -1 });
predictionSchema.index({ modelId: 1, predictionTimestamp: -1 });

export const PredictionModel = mongoose.model<IPrediction>("Prediction", predictionSchema);
