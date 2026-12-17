import mongoose, { Document, Schema } from "mongoose";

export interface IAnomaly extends Document {
  episodeId?: string;
  turbineId: string;
  sourceId: string;
  startTime: Date;
  endTime: Date;
  steps: number;
  durationHours: number;
  primaryCondition: string;
  severity: "Critical" | "High" | "Medium" | "Low";
  residualKw: number;
  anomalyScore: number;
  thresholdKw: number;
  detectionMethod: string;
  estimatedEnergyLossMwh?: number;
  supportingMeasurements: Record<string, unknown>;
  createdAt: Date;
}

const anomalySchema = new Schema<IAnomaly>(
  {
    episodeId: { type: String },
    turbineId: { type: String, required: true },
    sourceId: { type: String, required: true },
    startTime: { type: Date, required: true },
    endTime: { type: Date, required: true },
    steps: { type: Number, required: true, min: 1 },
    durationHours: { type: Number, required: true, min: 0 },
    primaryCondition: { type: String, required: true },
    severity: {
      type: String,
      enum: ["Critical", "High", "Medium", "Low"],
      required: true,
    },
    residualKw: { type: Number, required: true },
    anomalyScore: { type: Number, required: true },
    thresholdKw: { type: Number, required: true },
    detectionMethod: { type: String, required: true },
    estimatedEnergyLossMwh: { type: Number },
    supportingMeasurements: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, collection: "anomalies" }
);

anomalySchema.index({ turbineId: 1, startTime: -1 });
anomalySchema.index({ severity: 1, startTime: -1 });

export const AnomalyModel = mongoose.model<IAnomaly>("Anomaly", anomalySchema);
