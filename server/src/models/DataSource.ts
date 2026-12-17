import mongoose, { Document, Schema } from "mongoose";
import { SourceClassification } from "../types/sourceTypes.js";

export interface IDataSource extends Document {
  sourceId: string;
  name: string;
  provider: string;
  sourceClassification: SourceClassification;
  endpointUrl: string;
  authType: "none" | "api_key" | "token" | "local_archive";
  connectionStatus: "CONNECTED" | "STALE" | "UNCONFIGURED" | "UNAVAILABLE" | "ERROR";
  lastSyncAt?: Date;
  latestObservationAt?: Date;
  latestIngestionAt?: Date;
  lastResponseTimeMs?: number;
  requestQuota?: string;
  lastError?: string;
  freshnessStatus: "LIVE" | "HISTORICAL" | "STALE" | "UNKNOWN";
  availableVariables: string[];
  license?: string;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const dataSourceSchema = new Schema<IDataSource>(
  {
    sourceId: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true },
    provider: { type: String, required: true },
    sourceClassification: {
      type: String,
      enum: Object.values(SourceClassification),
      required: true,
    },
    endpointUrl: { type: String, required: true },
    authType: {
      type: String,
      enum: ["none", "api_key", "token", "local_archive"],
      required: true,
    },
    connectionStatus: {
      type: String,
      enum: ["CONNECTED", "STALE", "UNCONFIGURED", "UNAVAILABLE", "ERROR"],
      default: "UNCONFIGURED",
    },
    lastSyncAt: { type: Date },
    latestObservationAt: { type: Date },
    latestIngestionAt: { type: Date },
    lastResponseTimeMs: { type: Number },
    requestQuota: { type: String },
    lastError: { type: String },
    freshnessStatus: {
      type: String,
      enum: ["LIVE", "HISTORICAL", "STALE", "UNKNOWN"],
      default: "UNKNOWN",
    },
    availableVariables: { type: [String], default: [] },
    license: { type: String },
    notes: { type: String },
  },
  { timestamps: true, collection: "data_sources" }
);

export const DataSourceModel = mongoose.model<IDataSource>("DataSource", dataSourceSchema);
