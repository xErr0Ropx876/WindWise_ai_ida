import mongoose, { Document, Schema } from "mongoose";
import { SourceClassification } from "../types/sourceTypes.js";

export interface ISimulationResult extends Document {
  runId: string;
  classification: SourceClassification;
  baselineInputs: Record<string, unknown>;
  scenarioInputs: Record<string, unknown>;
  baselinePredictedPowerKw: number;
  scenarioPredictedPowerKw: number;
  absoluteDifferenceKw: number;
  relativeDifferencePct: number;
  durationHours: number;
  energyImpactMwh: number;
  uncertainty?: Record<string, unknown>;
  limitations: string[];
}

const simulationResultSchema = new Schema<ISimulationResult>(
  {
    runId: { type: String, required: true, unique: true },
    classification: {
      type: String,
      enum: [
        SourceClassification.COUNTERFACTUAL_SCENARIO,
        SourceClassification.PHYSICS_SIMULATION,
      ],
      default: SourceClassification.COUNTERFACTUAL_SCENARIO,
      required: true,
    },
    baselineInputs: { type: Schema.Types.Mixed, required: true },
    scenarioInputs: { type: Schema.Types.Mixed, required: true },
    baselinePredictedPowerKw: { type: Number, required: true },
    scenarioPredictedPowerKw: { type: Number, required: true },
    absoluteDifferenceKw: { type: Number, required: true },
    relativeDifferencePct: { type: Number, required: true },
    durationHours: { type: Number, required: true },
    energyImpactMwh: { type: Number, required: true },
    uncertainty: { type: Schema.Types.Mixed },
    limitations: { type: [String], default: [] },
  },
  { timestamps: true, collection: "simulation_results" }
);

export const SimulationResultModel = mongoose.model<ISimulationResult>(
  "SimulationResult",
  simulationResultSchema
);
