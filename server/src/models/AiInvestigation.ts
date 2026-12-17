import mongoose, { Document, Schema } from "mongoose";

export interface IAiInvestigation extends Document {
  investigationId: string;
  userId: string;
  agentType: string;
  modelId: string;
  prompt: string;
  toolCallsExecuted: Array<{ name: string; args: Record<string, unknown>; status: string }>;
  structuredReport: Record<string, unknown>;
  createdAt: Date;
}

const aiInvestigationSchema = new Schema<IAiInvestigation>(
  {
    investigationId: { type: String, required: true, unique: true },
    userId: { type: String, required: true, index: true },
    agentType: { type: String, required: true },
    modelId: { type: String, required: true },
    prompt: { type: String, required: true },
    toolCallsExecuted: {
      type: [
        new Schema(
          {
            name: { type: String, required: true },
            args: { type: Schema.Types.Mixed, default: {} },
            status: { type: String, required: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    structuredReport: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true, collection: "ai_investigations" }
);

export const AiInvestigationModel = mongoose.model<IAiInvestigation>(
  "AiInvestigation",
  aiInvestigationSchema
);
