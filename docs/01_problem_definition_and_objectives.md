# Phase 1: Project Background, Problem Definition, and Objectives

## 1. Project Title
**WindWise: Intelligent Wind Turbine Performance Analysis, Forecasting and Decision Support System**

## 2. Background
Wind energy is a cornerstone of global decarbonization, yet wind turbine electricity generation is inherently variable and sensitive to meteorological, aerodynamic, electrical, and mechanical factors:
- **Atmospheric & Meteorological Drivers:** Wind speed, wind direction, air density, ambient temperature, and turbulence intensity.
- **Turbine Operating Characteristics:** Manufacturer power curve, rotor speed, blade pitch angle, yaw alignment, generator efficiency, and operational availability.
- **Operational & Maintenance States:** Planned maintenance, grid curtailment, icing/weather stops, and gradual component degradation.

Because SCADA (Supervisory Control and Data Acquisition) systems continuously log 10-minute operational measurements, data-driven intelligence platforms can transform raw telemetry into actionable operational insights without issuing direct control commands.

## 3. Problem Statement
Wind farm operators face challenges in:
1. Quantifying whether a turbine is generating electricity as expected under observed wind and environmental conditions.
2. Separating normal low-wind generation from genuine underperformance, curtailment, or downtime.
3. Detecting subtle performance anomalies early without relying solely on static SCADA fault alarms.
4. Translating analytical findings into explainable, prioritized maintenance or inspection recommendations under limited maintenance hours and operational constraints.

## 4. Core Analytical Questions
WindWise is designed to answer eight core questions:
1. How efficiently is a wind turbine generating electricity?
2. What variables influence electricity generation?
3. How much electricity should a turbine generate under given wind conditions?
4. Is its actual electricity generation lower than expected?
5. Can machine learning estimate or predict its power generation?
6. Can unusual operating behaviour be detected?
7. What recommendations can help improve energy production and operating efficiency?
8. How can operators prioritize potential interventions under operational constraints?

## 5. Scope and Academic Guardrails
- WindWise is an **academic decision-support prototype** inspired by commercial renewable energy intelligence platforms.
- It operates strictly on historical/uploaded SCADA data in **advisory mode**—it does not claim access to proprietary OEM systems or issue live turbine-control commands.
- Without labelled mechanical fault logs, anomaly detection reports *performance deviations and abnormal operating intervals* for human inspection rather than claiming specific mechanical diagnoses (e.g., gearbox or blade failure).
