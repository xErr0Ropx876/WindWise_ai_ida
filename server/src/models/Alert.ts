import mongoose, { Document, Schema } from "mongoose";

export interface IAlert extends Document {
  alertType: string;
  severity: "Critical" | "High" | "Medium" | "Low" | "Info";
  sourceId: string;
  turbineId?: string;
  eventReferenceId?: string;
  ruleId: string;
  message: string;
  observedAt: Date;
  acknowledged: boolean;
  acknowledgedBy?: string;
  acknowledgedAt?: Date;
}

const alertSchema = new Schema<IAlert>(
  {
    alertType: { type: String, required: true },
    severity: {
      type: String,
      enum: ["Critical", "High", "Medium", "Low", "Info"],
      required: true,
    },
    sourceId: { type: String, required: true },
    turbineId: { type: String },
    eventReferenceId: { type: String },
    ruleId: { type: String, required: true },
    message: { type: String, required: true },
    observedAt: { type: Date, required: true },
    acknowledged: { type: Boolean, default: false },
    acknowledgedBy: { type: String },
    acknowledgedAt: { type: Date },
  },
  { timestamps: true, collection: "alerts" }
);

alertSchema.index({ acknowledged: 1, observedAt: -1 });

export const AlertModel = mongoose.model<IAlert>("Alert", alertSchema);
