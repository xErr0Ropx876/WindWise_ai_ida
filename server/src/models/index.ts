import { AiInvestigationModel } from "./AiInvestigation.js";
import { AlertModel } from "./Alert.js";
import { AnomalyModel } from "./Anomaly.js";
import { DataSourceModel } from "./DataSource.js";
import { EnergyRecordModel } from "./EnergyRecord.js";
import { ElexonEnergyRecordModel } from "./energy-record.model.js";
import { FederatedClientModel } from "./FederatedClient.js";
import { FederatedExperimentModel } from "./FederatedExperiment.js";
import { InspectionImageModel } from "./InspectionImage.js";
import { MaintenanceLogModel } from "./MaintenanceLog.js";
import { ModelRegistryModel } from "./ModelRegistryEntry.js";
import { PredictionModel } from "./Prediction.js";
import { RecommendationModel } from "./Recommendation.js";
import { SensorReadingModel } from "./SensorReading.js";
import { SimulationResultModel } from "./SimulationResult.js";
import { SimulationRunModel } from "./SimulationRun.js";
import { SyncLogModel } from "./SyncLog.js";
import { TurbineModel } from "./Turbine.js";
import { UserModel } from "./User.js";
import { WeatherReadingModel } from "./WeatherReading.js";
import { WindFarmModel } from "./WindFarm.js";

export const ALL_MODELS = [
  UserModel,
  WindFarmModel,
  TurbineModel,
  DataSourceModel,
  SensorReadingModel,
  WeatherReadingModel,
  EnergyRecordModel,
  ElexonEnergyRecordModel,
  PredictionModel,
  AnomalyModel,
  AlertModel,
  RecommendationModel,
  MaintenanceLogModel,
  SimulationRunModel,
  SimulationResultModel,
  FederatedExperimentModel,
  FederatedClientModel,
  ModelRegistryModel,
  SyncLogModel,
  InspectionImageModel,
  AiInvestigationModel,
];

/**
 * Initialize MongoDB collections and indexes ONLY.
 * Strictly prohibits inserting synthetic or example operational records.
 */
export async function ensureAllIndexes(): Promise<void> {
  await Promise.all(ALL_MODELS.map((model) => model.createIndexes()));
}

export {
  AiInvestigationModel,
  AlertModel,
  AnomalyModel,
  DataSourceModel,
  EnergyRecordModel,
  ElexonEnergyRecordModel,
  FederatedClientModel,
  FederatedExperimentModel,
  InspectionImageModel,
  MaintenanceLogModel,
  ModelRegistryModel,
  PredictionModel,
  RecommendationModel,
  SensorReadingModel,
  SimulationResultModel,
  SimulationRunModel,
  SyncLogModel,
  TurbineModel,
  UserModel,
  WeatherReadingModel,
  WindFarmModel,
};
