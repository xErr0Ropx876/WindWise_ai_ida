import { z } from "zod";

export const elexonCurrentItemSchema = z.object({
  dataset: z.string().min(1),
  fuelType: z.string().min(1),
  currentUsage: z.number().finite(),
  currentPercentage: z.number().finite(),
  halfHourUsage: z.number().finite(),
  halfHourPercentage: z.number().finite(),
  twentyFourHourUsage: z.number().finite(),
  twentyFourHourPercentage: z.number().finite(),
});

export const elexonCurrentResponseSchema = z.array(elexonCurrentItemSchema).min(1);

export const elexonSummaryFuelSchema = z.object({
  fuelType: z.string().min(1),
  generation: z.number().finite(),
});

export const elexonSummaryPeriodSchema = z.object({
  startTime: z.string().datetime({ offset: true }),
  settlementPeriod: z.number().int().min(1).max(50).optional(),
  data: z.array(elexonSummaryFuelSchema).min(1),
});

export const elexonSummaryResponseSchema = z.array(elexonSummaryPeriodSchema).min(1);

export type ElexonCurrentItem = z.infer<typeof elexonCurrentItemSchema>;
export type ElexonSummaryPeriod = z.infer<typeof elexonSummaryPeriodSchema>;
