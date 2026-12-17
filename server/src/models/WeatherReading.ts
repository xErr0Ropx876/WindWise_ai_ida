import mongoose, { Document, Schema } from "mongoose";
import { SourceClassification } from "../types/sourceTypes.js";

export interface IWeatherReading extends Document {
  sourceId: string;
  sourceType: SourceClassification;
  locationId: string;
  latitude: number;
  longitude: number;
  observationTimestamp: Date;
  ingestionTimestamp: Date;
  windSpeed10mMs?: number;
  windSpeed80mMs?: number;
  windDirection80mDeg?: number;
  windGusts10mMs?: number;
  temperature2mC?: number;
  surfacePressureHpa?: number;
  units: Record<string, string>;
  validationStatus: "VALID" | "FLAGGED";
  freshnessStatus: "LIVE" | "FORECAST" | "HISTORICAL";
  provenance: string;
}

const weatherReadingSchema = new Schema<IWeatherReading>(
  {
    sourceId: { type: String, required: true },
    sourceType: {
      type: String,
      enum: [
        SourceClassification.MODELLED_WEATHER,
        SourceClassification.WEATHER_FORECAST,
        SourceClassification.LIVE_OBSERVED,
        SourceClassification.HISTORICAL_OBSERVED,
      ],
      required: true,
    },
    locationId: { type: String, required: true },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    observationTimestamp: { type: Date, required: true },
    ingestionTimestamp: { type: Date, required: true, default: () => new Date() },
    windSpeed10mMs: { type: Number },
    windSpeed80mMs: { type: Number },
    windDirection80mDeg: { type: Number },
    windGusts10mMs: { type: Number },
    temperature2mC: { type: Number },
    surfacePressureHpa: { type: Number },
    units: { type: Schema.Types.Mixed, required: true },
    validationStatus: { type: String, enum: ["VALID", "FLAGGED"], default: "VALID" },
    freshnessStatus: {
      type: String,
      enum: ["LIVE", "FORECAST", "HISTORICAL"],
      required: true,
    },
    provenance: { type: String, required: true },
  },
  { timestamps: true, collection: "weather_readings" }
);

weatherReadingSchema.index(
  { sourceId: 1, locationId: 1, sourceType: 1, observationTimestamp: -1 },
  { unique: true }
);

export const WeatherReadingModel = mongoose.model<IWeatherReading>(
  "WeatherReading",
  weatherReadingSchema
);
