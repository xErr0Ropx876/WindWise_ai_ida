import mongoose, { Document, Schema } from "mongoose";

export interface IFederatedClient extends Document {
  experimentId: string;
  clientId: string;
  participantType: "SIMULATED_PARTITIONED_KELMARSH" | "INDEPENDENT_ORGANIZATIONS";
  datasetSliceLabel: string;
  trainSamples: number;
  evalSamples: number;
  localMetrics: Record<string, unknown>;
}

const federatedClientSchema = new Schema<IFederatedClient>(
  {
    experimentId: { type: String, required: true, index: true },
    clientId: { type: String, required: true },
    participantType: {
      type: String,
      enum: ["SIMULATED_PARTITIONED_KELMARSH", "INDEPENDENT_ORGANIZATIONS"],
      required: true,
    },
    datasetSliceLabel: { type: String, required: true },
    trainSamples: { type: Number, required: true, min: 0 },
    evalSamples: { type: Number, required: true, min: 0 },
    localMetrics: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, collection: "federated_clients" }
);

federatedClientSchema.index({ experimentId: 1, clientId: 1 }, { unique: true });

export const FederatedClientModel = mongoose.model<IFederatedClient>(
  "FederatedClient",
  federatedClientSchema
);
