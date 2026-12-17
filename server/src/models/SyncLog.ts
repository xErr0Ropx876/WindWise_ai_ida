import mongoose, { Document, Schema } from "mongoose";

export interface ISyncLog extends Document {
  sourceId: string;
  startedAt: Date;
  finishedAt?: Date;
  status: "SUCCESS" | "PARTIAL" | "UNAVAILABLE" | "ERROR";
  httpStatus?: number;
  responseTimeMs?: number;
  recordsFetched: number;
  recordsInserted: number;
  duplicatesSkipped: number;
  latestObservationTimestamp?: Date;
  errorMessage?: string;
}

const syncLogSchema = new Schema<ISyncLog>(
  {
    sourceId: { type: String, required: true, index: true },
    startedAt: { type: Date, required: true },
    finishedAt: { type: Date },
    status: {
      type: String,
      enum: ["SUCCESS", "PARTIAL", "UNAVAILABLE", "ERROR"],
      required: true,
    },
    httpStatus: { type: Number },
    responseTimeMs: { type: Number },
    recordsFetched: { type: Number, default: 0 },
    recordsInserted: { type: Number, default: 0 },
    duplicatesSkipped: { type: Number, default: 0 },
    latestObservationTimestamp: { type: Date },
    errorMessage: { type: String },
  },
  { timestamps: true, collection: "sync_logs" }
);

syncLogSchema.index({ sourceId: 1, startedAt: -1 });

export const SyncLogModel = mongoose.model<ISyncLog>("SyncLog", syncLogSchema);
