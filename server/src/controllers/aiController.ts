import crypto from "crypto";
import { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { AGENT_PROFILES, AgentId } from "../agents/agentConfigs.js";
import {
  analyzeInspectionImageWithGemini,
  explainShapAttributionWithGeminiLite,
  extractScenarioParameters,
  runAgentConversation,
  runStructuredInvestigation,
} from "../ai/geminiOrchestrator.js";
import { AuthenticatedRequest } from "../middleware/auth.js";
import { HttpError } from "../middleware/errorHandler.js";
import { verifyImageMagicBytes } from "../middleware/upload.js";
import { AiInvestigationModel, InspectionImageModel } from "../models/index.js";
import { SYSTEM_MESSAGES } from "../types/sourceTypes.js";

const agentIds = Object.keys(AGENT_PROFILES) as [AgentId, ...AgentId[]];

export const aiChatSchema = z.object({
  prompt: z.string().min(3).max(4000),
  agentType: z.enum(agentIds).optional(),
});

export const aiScenarioSchema = z.object({
  prompt: z.string().min(5).max(2000),
});

export async function listAgents(_req: Request, res: Response): Promise<void> {
  res.json({
    agents: Object.values(AGENT_PROFILES).map((a) => ({
      id: a.id,
      name: a.name,
      description: a.description,
      allowedTools: a.allowedTools,
      modelTier: a.useAdvancedModel ? "advanced" : "lite",
    })),
  });
}

export async function aiChat(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as z.infer<typeof aiChatSchema>;
    const result = await runAgentConversation({
      prompt: body.prompt,
      agentType: body.agentType,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function aiInvestigate(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ error: "UNAUTHORIZED" });
      return;
    }
    const body = req.body as z.infer<typeof aiChatSchema>;
    const result = await runStructuredInvestigation({
      prompt: body.prompt,
      userId: req.user.userId,
      agentType: body.agentType,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function aiScenario(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as z.infer<typeof aiScenarioSchema>;
    const result = await extractScenarioParameters(body.prompt);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function aiReport(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ error: "UNAUTHORIZED" });
      return;
    }
    const body = req.body as z.infer<typeof aiChatSchema>;
    const result = await runStructuredInvestigation({
      prompt: `Generate a formal operational & research-grounded report for: ${body.prompt}`,
      userId: req.user.userId,
      agentType: body.agentType ?? "research_assistant",
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function listAiInvestigations(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const items = await AiInvestigationModel.find({ userId: req.user?.userId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ count: items.length, investigations: items });
  } catch (err) {
    next(err);
  }
}

export const inspectReviewSchema = z.object({
  humanReviewStatus: z.enum(["CONFIRMED", "DISMISSED"]),
  reviewerNotes: z.string().max(2000).optional(),
});

export async function inspectTurbineImage(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ error: "UNAUTHORIZED" });
      return;
    }
    const file = req.file;
    if (!file) {
      throw new HttpError(400, "MISSING_IMAGE", "Please attach an inspection image (JPEG, PNG, or WebP).");
    }
    if (!verifyImageMagicBytes(file.buffer, file.mimetype)) {
      throw new HttpError(
        400,
        "INVALID_IMAGE_SIGNATURE",
        "Uploaded file header does not match declared JPEG/PNG/WebP image format."
      );
    }

    const turbineId = String(req.body?.turbineId || "").trim();
    const imageSource = String(req.body?.imageSource || "Technician Upload").trim();
    const operatorNotes = req.body?.notes ? String(req.body.notes).trim() : undefined;
    if (!turbineId) {
      throw new HttpError(400, "MISSING_TURBINE_ID", "turbineId is required.");
    }

    const { geminiModelId, analysisOutput } = await analyzeInspectionImageWithGemini({
      imageBuffer: file.buffer,
      mimeType: file.mimetype,
      turbineId,
      imageSource,
      operatorNotes,
    });

    const inspectionId = `IMG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const sha256 = crypto.createHash("sha256").update(file.buffer).digest("hex");

    const doc = await InspectionImageModel.create({
      inspectionId,
      turbineId,
      uploadedBy: req.user.email,
      imageSource,
      mimeType: file.mimetype,
      sizeBytes: file.size,
      sha256,
      storageRef: `mongodb:inspection_images:${inspectionId}`,
      imageDataBase64: file.buffer.toString("base64"),
      geminiModelId,
      analysisOutput,
      humanReviewStatus: "PENDING_REVIEW",
      uploadedAt: new Date(),
    });

    res.status(201).json({
      inspectionId: doc.inspectionId,
      turbineId: doc.turbineId,
      imageSource: doc.imageSource,
      mimeType: doc.mimeType,
      sizeBytes: doc.sizeBytes,
      sha256: doc.sha256,
      geminiModelId: doc.geminiModelId,
      humanReviewStatus: doc.humanReviewStatus,
      uploadedAt: doc.uploadedAt,
      analysisOutput: doc.analysisOutput,
      advisoryDisclaimer:
        "Visual AI observations are advisory aids for human review and do not confirm structural blade failure.",
    });
  } catch (err) {
    next(err);
  }
}

export async function listInspectionImages(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const filter: Record<string, unknown> = {};
    if (req.query.turbineId) filter.turbineId = String(req.query.turbineId);
    const items = await InspectionImageModel.find(filter)
      .select("-imageDataBase64")
      .sort({ uploadedAt: -1 })
      .limit(50)
      .lean();
    res.json({
      count: items.length,
      statusMessage: items.length === 0 ? SYSTEM_MESSAGES.NO_DATA_AVAILABLE : null,
      inspections: items,
    });
  } catch (err) {
    next(err);
  }
}

export async function reviewInspectionImage(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = req.body as z.infer<typeof inspectReviewSchema>;
    const updated = await InspectionImageModel.findOneAndUpdate(
      { inspectionId: String(req.params.id) },
      {
        $set: {
          humanReviewStatus: body.humanReviewStatus,
          reviewerNotes: body.reviewerNotes,
          reviewedBy: req.user?.email ?? "reviewer",
          reviewedAt: new Date(),
        },
      },
      { new: true }
    )
      .select("-imageDataBase64")
      .lean();
    if (!updated) {
      res.status(404).json({ error: "NOT_FOUND", message: SYSTEM_MESSAGES.NO_DATA_AVAILABLE });
      return;
    }
    res.json(updated);
  } catch (err) {
    next(err);
  }
}

export const aiExplainShapSchema = z.object({
  inputs: z.object({
    windSpeedMs: z.number().min(0).max(50),
    windDirectionDeg: z.number().min(0).max(360),
    ambientTempC: z.number().min(-40).max(60),
    hubHeightM: z.number().min(20).max(200),
    hour: z.number().int().min(0).max(23),
    month: z.number().int().min(1).max(12),
  }),
  predictedPowerKw: z.number(),
  theoreticalPowerKw: z.number(),
  baseValueKw: z.number(),
  contributions: z
    .array(
      z.object({
        feature: z.string().min(1),
        feature_value: z.number(),
        shap_value_kw: z.number(),
      })
    )
    .min(1)
    .max(20),
});

export async function aiExplainShap(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = req.body as z.infer<typeof aiExplainShapSchema>;
    const result = await explainShapAttributionWithGeminiLite(body);
    res.json(result);
  } catch (err) {
    next(err);
  }
}
