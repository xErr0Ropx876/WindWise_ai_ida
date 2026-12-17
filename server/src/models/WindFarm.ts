import mongoose, { Document, Schema } from "mongoose";
import { SourceClassification } from "../types/sourceTypes.js";

export interface IWindFarm extends Document {
  farmId: string;
  name: string;
  country: string;
  region?: string;
  latitude: number;
  longitude: number;
  ratedCapacityKw: number;
  turbineCount: number;
  sourceId: string;
  sourceClassification: SourceClassification;
  provenance: string;
  license?: string;
  createdAt: Date;
  updatedAt: Date;
}

const windFarmSchema = new Schema<IWindFarm>(
  {
    farmId: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    country: { type: String, required: true, trim: true },
    region: { type: String, trim: true },
    latitude: { type: Number, required: true, min: -90, max: 90 },
    longitude: { type: Number, required: true, min: -180, max: 180 },
    ratedCapacityKw: { type: Number, required: true, min: 0 },
    turbineCount: { type: Number, required: true, min: 1 },
    sourceId: { type: String, required: true, trim: true },
    sourceClassification: {
      type: String,
      enum: Object.values(SourceClassification),
      required: true,
    },
    provenance: { type: String, required: true },
    license: { type: String },
  },
  { timestamps: true, collection: "wind_farms" }
);

export const WindFarmModel = mongoose.model<IWindFarm>("WindFarm", windFarmSchema);
