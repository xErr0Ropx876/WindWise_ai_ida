import mongoose, { Document, Schema } from "mongoose";
import { SourceClassification } from "../types/sourceTypes.js";

export interface ISensorReading extends Document {
  sourceId: string;
  sourceType: SourceClassification;
  farmId: string;
  turbineId: string;
  observationTimestamp: Date;
  ingestionTimestamp: Date;
  originalRecordId?: string;
  values: Record<string, number | null>;
  units: Record<string, string>;
  qualityFlags: string[];
  validationStatus: "VALID" | "FLAGGED" | "PARTIAL";
  freshnessStatus: "LIVE" | "STALE" | "HISTORICAL";
  provenance: string;
}

const sensorReadingSchema = new Schema<ISensorReading>(
  {
    sourceId: { type: String, required: true },
    sourceType: {
      type: String,
      enum: Object.values(SourceClassification),
      required: true,
    },
    farmId: { type: String, required: true },
    turbineId: { type: String, required: true },
    observationTimestamp: { type: Date, required: true },
    ingestionTimestamp: { type: Date, required: true, default: () => new Date() },
    originalRecordId: { type: String },
    values: { type: Schema.Types.Mixed, required: true },
    units: { type: Schema.Types.Mixed, required: true },
    qualityFlags: { type: [String], default: [] },
    validationStatus: {
      type: String,
      enum: ["VALID", "FLAGGED", "PARTIAL"],
      default: "VALID",
      required: true,
    },
    freshnessStatus: {
      type: String,
      enum: ["LIVE", "STALE", "HISTORICAL"],
      required: true,
    },
    provenance: { type: String, required: true },
  },
  { timestamps: true, collection: "sensor_readings" }
);

sensorReadingSchema.index(
  { sourceId: 1, turbineId: 1, observationTimestamp: -1 },
  { unique: true }
);
sensorReadingSchema.index({ farmId: 1, observationTimestamp: -1 });
sensorReadingSchema.index({ turbineId: 1, observationTimestamp: -1 });

export const SensorReadingModel = mongoose.model<ISensorReading>(
  "SensorReading",
  sensorReadingSchema
);
