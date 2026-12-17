import mongoose, { Document, Schema } from "mongoose";

export interface IMaintenanceLog extends Document {
  turbineId: string;
  episodeId?: string;
  operatorId: string;
  operatorName: string;
  status: "OPEN" | "IN_REVIEW" | "SCHEDULED" | "COMPLETED" | "DISMISSED";
  notes: string;
  estimatedHours?: number;
  loggedAt: Date;
}

const maintenanceLogSchema = new Schema<IMaintenanceLog>(
  {
    turbineId: { type: String, required: true, index: true },
    episodeId: { type: String, index: true },
    operatorId: { type: String, required: true },
    operatorName: { type: String, required: true },
    status: {
      type: String,
      enum: ["OPEN", "IN_REVIEW", "SCHEDULED", "COMPLETED", "DISMISSED"],
      default: "OPEN",
      required: true,
    },
    notes: { type: String, required: true, maxlength: 2000 },
    estimatedHours: { type: Number, min: 0 },
    loggedAt: { type: Date, default: () => new Date(), required: true },
  },
  { timestamps: true, collection: "maintenance_logs" }
);

export const MaintenanceLogModel = mongoose.model<IMaintenanceLog>(
  "MaintenanceLog",
  maintenanceLogSchema
);
