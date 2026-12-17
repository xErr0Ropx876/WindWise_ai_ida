import mongoose, { Document, Schema } from "mongoose";
import { SourceClassification } from "../types/sourceTypes.js";

export interface ISimulationRun extends Document {
  runId: string;
  requestedBy: string;
  classification: SourceClassification;
  simulationEngine: string;
  modelId: string;
  modelVersion: string;
  baselineRecordRef: {
    sourceId: string;
    turbineId: string;
    observationTimestamp: Date;
  };
  scenarioParameters: Record<string, unknown>;
  assumptions: string[];
  outOfDomainWarnings: string[];
  executionTimestamp: Date;
}

const simulationRunSchema = new Schema<ISimulationRun>(
  {
    runId: { type: String, required: true, unique: true },
    requestedBy: { type: String, required: true },
    classification: {
      type: String,
      enum: [
        SourceClassification.COUNTERFACTUAL_SCENARIO,
        SourceClassification.PHYSICS_SIMULATION,
      ],
      default: SourceClassification.COUNTERFACTUAL_SCENARIO,
      required: true,
    },
    simulationEngine: { type: String, required: true },
    modelId: { type: String, required: true },
    modelVersion: { type: String, required: true },
    baselineRecordRef: {
      sourceId: { type: String, required: true },
      turbineId: { type: String, required: true },
      observationTimestamp: { type: Date, required: true },
    },
    scenarioParameters: { type: Schema.Types.Mixed, required: true },
    assumptions: { type: [String], default: [] },
    outOfDomainWarnings: { type: [String], default: [] },
    executionTimestamp: { type: Date, default: () => new Date(), required: true },
  },
  { timestamps: true, collection: "simulation_runs" }
);

simulationRunSchema.index({ executionTimestamp: -1 });

export const SimulationRunModel = mongoose.model<ISimulationRun>(
  "SimulationRun",
  simulationRunSchema
);
