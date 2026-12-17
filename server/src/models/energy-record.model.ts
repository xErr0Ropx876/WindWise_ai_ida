import mongoose, { Document, Schema } from "mongoose";
import { SourceClassification } from "../types/sourceTypes.js";

export interface IElexonEnergyRecord extends Document {
  provider: string;
  region: string;
  sourceType: SourceClassification;
  dataCategory: string;
  recordKind: "CURRENT_SNAPSHOT" | "HISTORICAL_SUMMARY";
  dataset: string;
  fuelType: string;
  currentUsage?: number;
  currentPercentage?: number;
  halfHourUsage?: number;
  halfHourPercentage?: number;
  twentyFourHourUsage?: number;
  twentyFourHourPercentage?: number;
  generationMw?: number;
  settlementPeriod?: number;
  unit: string;
  observationTimestamp: Date | null;
  retrievedAt: Date;
  snapshotHash?: string;
  sourceMetadata: Record<string, unknown>;
  rawRecord: Record<string, unknown>;
}

const elexonEnergyRecordSchema = new Schema<IElexonEnergyRecord>(
  {
    provider: { type: String, required: true, default: "Elexon BMRS" },
    region: { type: String, required: true, default: "Great Britain" },
    sourceType: {
      type: String,
      enum: [SourceClassification.REGIONAL_ENERGY],
      default: SourceClassification.REGIONAL_ENERGY,
      required: true,
    },
    dataCategory: {
      type: String,
      required: true,
      default: "ELECTRICITY_GENERATION",
    },
    recordKind: {
      type: String,
      enum: ["CURRENT_SNAPSHOT", "HISTORICAL_SUMMARY"],
      required: true,
    },
    dataset: { type: String, required: true },
    fuelType: { type: String, required: true, index: true },
    currentUsage: { type: Number },
    currentPercentage: { type: Number },
    halfHourUsage: { type: Number },
    halfHourPercentage: { type: Number },
    twentyFourHourUsage: { type: Number },
    twentyFourHourPercentage: { type: Number },
    generationMw: { type: Number },
    settlementPeriod: { type: Number },
    unit: { type: String, required: true, default: "MW" },
    observationTimestamp: { type: Date, default: null },
    retrievedAt: { type: Date, required: true, default: () => new Date() },
    snapshotHash: { type: String },
    sourceMetadata: { type: Schema.Types.Mixed, required: true },
    rawRecord: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true, collection: "elexon_energy_records" }
);

// Prevent duplicate historical records per settlement timestamp & fuelType
elexonEnergyRecordSchema.index(
  { recordKind: 1, fuelType: 1, observationTimestamp: 1 },
  {
    unique: true,
    partialFilterExpression: {
      recordKind: "HISTORICAL_SUMMARY",
      observationTimestamp: { $type: "date" },
    },
  }
);

// Prevent identical repeated snapshots from bloating storage
elexonEnergyRecordSchema.index(
  { recordKind: 1, fuelType: 1, snapshotHash: 1 },
  {
    unique: true,
    partialFilterExpression: {
      recordKind: "CURRENT_SNAPSHOT",
      snapshotHash: { $type: "string" },
    },
  }
);

elexonEnergyRecordSchema.index({ recordKind: 1, retrievedAt: -1 });
elexonEnergyRecordSchema.index({ recordKind: 1, observationTimestamp: -1 });

export const ElexonEnergyRecordModel = mongoose.model<IElexonEnergyRecord>(
  "ElexonEnergyRecord",
  elexonEnergyRecordSchema
);
