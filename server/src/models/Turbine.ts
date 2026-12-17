import mongoose, { Document, Schema } from "mongoose";
import { SourceClassification } from "../types/sourceTypes.js";

export interface ITurbine extends Document {
  turbineId: string;
  farmId: string;
  name: string;
  manufacturer?: string;
  modelName?: string;
  ratedPowerKw: number;
  rotorDiameterM?: number;
  hubHeightM?: number;
  latitude?: number;
  longitude?: number;
  elevationM?: number;
  samplingIntervalMinutes: number;
  sourceId: string;
  sourceClassification: SourceClassification;
  availableVariables: string[];
  provenance: string;
  createdAt: Date;
  updatedAt: Date;
}

const turbineSchema = new Schema<ITurbine>(
  {
    turbineId: { type: String, required: true, unique: true, trim: true },
    farmId: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true },
    manufacturer: { type: String },
    modelName: { type: String },
    ratedPowerKw: { type: Number, required: true, min: 0 },
    rotorDiameterM: { type: Number, min: 0 },
    hubHeightM: { type: Number, min: 0 },
    latitude: { type: Number },
    longitude: { type: Number },
    elevationM: { type: Number },
    samplingIntervalMinutes: { type: Number, required: true, min: 1 },
    sourceId: { type: String, required: true },
    sourceClassification: {
      type: String,
      enum: Object.values(SourceClassification),
      required: true,
    },
    availableVariables: { type: [String], default: [] },
    provenance: { type: String, required: true },
  },
  { timestamps: true, collection: "turbines" }
);

turbineSchema.index({ farmId: 1, turbineId: 1 });

export const TurbineModel = mongoose.model<ITurbine>("Turbine", turbineSchema);
