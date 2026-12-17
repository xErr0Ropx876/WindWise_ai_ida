import mongoose, { Document, Schema } from "mongoose";
import { SourceClassification } from "../types/sourceTypes.js";

export interface IEnergyRecord extends Document {
  sourceId: string;
  sourceType: SourceClassification;
  regionCode: string;
  regionName: string;
  fuelType: string;
  observationTimestamp: Date;
  ingestionTimestamp: Date;
  originalRecordId?: string;
  generationMw?: number;
  forecastMw?: number;
  demandMw?: number;
  unit: string;
  validationStatus: "VALID" | "FLAGGED";
  provenance: string;
}

const energyRecordSchema = new Schema<IEnergyRecord>(
  {
    sourceId: { type: String, required: true },
    sourceType: {
      type: String,
      enum: [SourceClassification.REGIONAL_ENERGY],
      default: SourceClassification.REGIONAL_ENERGY,
      required: true,
    },
    regionCode: { type: String, required: true },
    regionName: { type: String, required: true },
    fuelType: { type: String, required: true },
    observationTimestamp: { type: Date, required: true },
    ingestionTimestamp: { type: Date, required: true, default: () => new Date() },
    originalRecordId: { type: String },
    generationMw: { type: Number },
    forecastMw: { type: Number },
    demandMw: { type: Number },
    unit: { type: String, required: true, default: "MW" },
    validationStatus: { type: String, enum: ["VALID", "FLAGGED"], default: "VALID" },
    provenance: { type: String, required: true },
  },
  { timestamps: true, collection: "energy_records" }
);

energyRecordSchema.index(
  { sourceId: 1, regionCode: 1, fuelType: 1, observationTimestamp: -1 },
  { unique: true }
);

export const EnergyRecordModel = mongoose.model<IEnergyRecord>(
  "EnergyRecord",
  energyRecordSchema
);
