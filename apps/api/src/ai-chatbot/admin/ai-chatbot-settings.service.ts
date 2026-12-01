import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { UpdateAiSettingsDto } from './dto/update-ai-settings.dto.js';
import { Prisma } from '../../generated/prisma/client.js';

export interface AiChatbotSettingsData {
  id: number;
  idempotencyTtlDays: number;
  leaseDurationSeconds: number;
  contextHistoryLimit: number;
  temperature: number;
  chunkSize: number;
  chunkOverlap: number;
  similarityThreshold: number;
  highTierThreshold: number;
  topK: number;
  denseWeight: number;
  updatedAt: Date;
}

export const DEFAULT_AI_SETTINGS: AiChatbotSettingsData = {
  id: 1,
  idempotencyTtlDays: 7,
  leaseDurationSeconds: 60,
  contextHistoryLimit: 10,
  temperature: 0.15,
  chunkSize: 900,
  chunkOverlap: 150,
  similarityThreshold: 0.45,
  highTierThreshold: 0.7,
  topK: 5,
  denseWeight: 0.7,
  updatedAt: new Date(),
};

@Injectable()
export class AiChatbotSettingsService {
  private readonly logger = new Logger(AiChatbotSettingsService.name);

  constructor(private readonly prisma: PrismaService) {}

  private mapSettingRecord(setting: {
    id: number;
    idempotencyTtlDays: number;
    leaseDurationSeconds: number;
    contextHistoryLimit: number;
    temperature: Prisma.Decimal | string | number;
    chunkSize?: number;
    chunkOverlap?: number;
    similarityThreshold?: Prisma.Decimal | string | number;
    highTierThreshold?: Prisma.Decimal | string | number;
    topK?: number;
    denseWeight?: Prisma.Decimal | string | number;
    updatedAt: Date;
  }): AiChatbotSettingsData {
    return {
      id: setting.id,
      idempotencyTtlDays: setting.idempotencyTtlDays,
      leaseDurationSeconds: setting.leaseDurationSeconds,
      contextHistoryLimit: setting.contextHistoryLimit,
      temperature: Number(setting.temperature),
      chunkSize: setting.chunkSize ?? DEFAULT_AI_SETTINGS.chunkSize,
      chunkOverlap: setting.chunkOverlap ?? DEFAULT_AI_SETTINGS.chunkOverlap,
      similarityThreshold:
        setting.similarityThreshold !== undefined
          ? Number(setting.similarityThreshold)
          : DEFAULT_AI_SETTINGS.similarityThreshold,
      highTierThreshold:
        setting.highTierThreshold !== undefined
          ? Number(setting.highTierThreshold)
          : DEFAULT_AI_SETTINGS.highTierThreshold,
      topK: setting.topK ?? DEFAULT_AI_SETTINGS.topK,
      denseWeight:
        setting.denseWeight !== undefined
          ? Number(setting.denseWeight)
          : DEFAULT_AI_SETTINGS.denseWeight,
      updatedAt: setting.updatedAt,
    };
  }

  async getSettings(): Promise<AiChatbotSettingsData> {
    try {
      const setting = await this.prisma.aiChatbotSetting.findUnique({
        where: { id: 1 },
      });
      if (!setting) {
        return DEFAULT_AI_SETTINGS;
      }
      return this.mapSettingRecord(setting);
    } catch (err) {
      this.logger.warn(
        `Could not read AI settings, falling back to default: ${String(err)}`,
      );
      return DEFAULT_AI_SETTINGS;
    }
  }

  async updateSettings(dto: UpdateAiSettingsDto): Promise<AiChatbotSettingsData> {
    const current = await this.getSettings();
    const effectiveChunkSize = dto.chunkSize ?? current.chunkSize;
    const effectiveChunkOverlap = dto.chunkOverlap ?? current.chunkOverlap;
    const effectiveSimilarity = dto.similarityThreshold ?? current.similarityThreshold;
    const effectiveHighTier = dto.highTierThreshold ?? current.highTierThreshold;

    const validationDetails: Array<{ field: string; message: string }> = [];
    if (effectiveChunkOverlap >= Math.floor(effectiveChunkSize / 2)) {
      validationDetails.push({
        field: 'chunkOverlap',
        message: 'Độ gối đầu (chunkOverlap) phải nhỏ hơn một nửa kích thước đoạn (chunkSize / 2).',
      });
    }
    if (effectiveSimilarity > effectiveHighTier) {
      validationDetails.push({
        field: 'similarityThreshold',
        message:
          'Ngưỡng khớp tối thiểu không được lớn hơn ngưỡng phân loại tin cậy cao.',
      });
    }
    if (validationDetails.length > 0) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'VALIDATION_ERROR',
        message: 'Thông số cấu hình AI không hợp lệ.',
        details: validationDetails,
      });
    }

    const data: Prisma.AiChatbotSettingUpdateInput = {};
    if (dto.idempotencyTtlDays !== undefined)
      data.idempotencyTtlDays = dto.idempotencyTtlDays;
    if (dto.leaseDurationSeconds !== undefined)
      data.leaseDurationSeconds = dto.leaseDurationSeconds;
    if (dto.contextHistoryLimit !== undefined)
      data.contextHistoryLimit = dto.contextHistoryLimit;
    if (dto.temperature !== undefined)
      data.temperature = new Prisma.Decimal(dto.temperature);
    if (dto.chunkSize !== undefined) data.chunkSize = dto.chunkSize;
    if (dto.chunkOverlap !== undefined) data.chunkOverlap = dto.chunkOverlap;
    if (dto.similarityThreshold !== undefined)
      data.similarityThreshold = new Prisma.Decimal(dto.similarityThreshold);
    if (dto.highTierThreshold !== undefined)
      data.highTierThreshold = new Prisma.Decimal(dto.highTierThreshold);
    if (dto.topK !== undefined) data.topK = dto.topK;
    if (dto.denseWeight !== undefined)
      data.denseWeight = new Prisma.Decimal(dto.denseWeight);

    const updated = await this.prisma.aiChatbotSetting.upsert({
      where: { id: 1 },
      create: {
        id: 1,
        idempotencyTtlDays:
          dto.idempotencyTtlDays ?? DEFAULT_AI_SETTINGS.idempotencyTtlDays,
        leaseDurationSeconds:
          dto.leaseDurationSeconds ?? DEFAULT_AI_SETTINGS.leaseDurationSeconds,
        contextHistoryLimit:
          dto.contextHistoryLimit ?? DEFAULT_AI_SETTINGS.contextHistoryLimit,
        temperature: new Prisma.Decimal(
          dto.temperature ?? DEFAULT_AI_SETTINGS.temperature,
        ),
        chunkSize: dto.chunkSize ?? DEFAULT_AI_SETTINGS.chunkSize,
        chunkOverlap: dto.chunkOverlap ?? DEFAULT_AI_SETTINGS.chunkOverlap,
        similarityThreshold: new Prisma.Decimal(
          dto.similarityThreshold ?? DEFAULT_AI_SETTINGS.similarityThreshold,
        ),
        highTierThreshold: new Prisma.Decimal(
          dto.highTierThreshold ?? DEFAULT_AI_SETTINGS.highTierThreshold,
        ),
        topK: dto.topK ?? DEFAULT_AI_SETTINGS.topK,
        denseWeight: new Prisma.Decimal(
          dto.denseWeight ?? DEFAULT_AI_SETTINGS.denseWeight,
        ),
      },
      update: data,
    });

    this.logger.log(
      `AI Chatbot settings updated: TTL=${updated.idempotencyTtlDays}d, Lease=${updated.leaseDurationSeconds}s, ContextLimit=${updated.contextHistoryLimit}, Temp=${updated.temperature}, Chunk=${updated.chunkSize}/${updated.chunkOverlap}, Threshold=${updated.similarityThreshold}/${updated.highTierThreshold}, TopK=${updated.topK}, DenseW=${updated.denseWeight}`,
    );

    return this.mapSettingRecord(updated);
  }
}
