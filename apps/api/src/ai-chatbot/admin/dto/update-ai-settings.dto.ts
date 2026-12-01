import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';

export class UpdateAiSettingsDto {
  @ApiPropertyOptional({
    description: 'Thời gian lưu vết yêu cầu chống gửi trùng (ngày)',
    example: 7,
    minimum: 1,
    maximum: 90,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'idempotencyTtlDays phải là số nguyên.' })
  @Min(1, { message: 'Thời gian lưu vết tối thiểu 1 ngày.' })
  @Max(90, { message: 'Thời gian lưu vết tối đa 90 ngày.' })
  idempotencyTtlDays?: number;

  @ApiPropertyOptional({
    description: 'Thời hạn khóa xử lý yêu cầu (giây) để xử lý crash window',
    example: 60,
    minimum: 10,
    maximum: 300,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'leaseDurationSeconds phải là số nguyên.' })
  @Min(10, { message: 'Thời hạn khóa tối thiểu 10 giây.' })
  @Max(300, { message: 'Thời hạn khóa tối đa 300 giây.' })
  leaseDurationSeconds?: number;

  @ApiPropertyOptional({
    description: 'Giới hạn số tin nhắn ngữ cảnh lịch sử nạp vào LLM',
    example: 10,
    minimum: 0,
    maximum: 50,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'contextHistoryLimit phải là số nguyên.' })
  @Min(0, { message: 'Số tin nhắn ngữ cảnh không được âm.' })
  @Max(50, { message: 'Số tin nhắn ngữ cảnh tối đa 50 tin.' })
  contextHistoryLimit?: number;

  @ApiPropertyOptional({
    description: 'Nhiệt độ sinh phản hồi của mô hình LLM (0.0 đến 1.0)',
    example: 0.15,
    minimum: 0.0,
    maximum: 1.0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'temperature phải là số thực.' })
  @Min(0.0, { message: 'Nhiệt độ tối thiểu 0.0.' })
  @Max(1.0, { message: 'Nhiệt độ tối đa 1.0.' })
  temperature?: number;

  @ApiPropertyOptional({
    description: 'Kích thước tối đa mỗi đoạn văn bản khi phân mảnh tài liệu (ký tự)',
    example: 900,
    minimum: 300,
    maximum: 2000,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'chunkSize phải là số nguyên.' })
  @Min(300, { message: 'Kích thước đoạn tối thiểu 300 ký tự.' })
  @Max(2000, { message: 'Kích thước đoạn tối đa 2000 ký tự.' })
  chunkSize?: number;

  @ApiPropertyOptional({
    description: 'Độ gối đầu giữa hai đoạn văn bản liên tiếp (ký tự)',
    example: 150,
    minimum: 0,
    maximum: 500,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'chunkOverlap phải là số nguyên.' })
  @Min(0, { message: 'Độ gối đầu không được âm.' })
  @Max(500, { message: 'Độ gối đầu tối đa 500 ký tự.' })
  chunkOverlap?: number;

  @ApiPropertyOptional({
    description: 'Ngưỡng điểm tương đồng tối thiểu để giữ lại đoạn tri thức (0.10 đến 0.95)',
    example: 0.45,
    minimum: 0.1,
    maximum: 0.95,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'similarityThreshold phải là số thực.' })
  @Min(0.1, { message: 'Ngưỡng tương đồng tối thiểu 0.10.' })
  @Max(0.95, { message: 'Ngưỡng tương đồng tối đa 0.95.' })
  similarityThreshold?: number;

  @ApiPropertyOptional({
    description: 'Ngưỡng điểm phân loại độ tin cậy cao HIGH (0.30 đến 0.98)',
    example: 0.7,
    minimum: 0.3,
    maximum: 0.98,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'highTierThreshold phải là số thực.' })
  @Min(0.3, { message: 'Ngưỡng tin cậy cao tối thiểu 0.30.' })
  @Max(0.98, { message: 'Ngưỡng tin cậy cao tối đa 0.98.' })
  highTierThreshold?: number;

  @ApiPropertyOptional({
    description: 'Số lượng đoạn tri thức tối đa truy xuất cho mỗi câu hỏi (1 đến 12)',
    example: 5,
    minimum: 1,
    maximum: 12,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'topK phải là số nguyên.' })
  @Min(1, { message: 'Số đoạn trích xuất tối thiểu là 1.' })
  @Max(12, { message: 'Số đoạn trích xuất tối đa là 12.' })
  topK?: number;

  @ApiPropertyOptional({
    description: 'Trọng số điểm ngữ nghĩa Vector (Dense) trong công thức lai (0.10 đến 1.00)',
    example: 0.7,
    minimum: 0.1,
    maximum: 1.0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'denseWeight phải là số thực.' })
  @Min(0.1, { message: 'Trọng số vector tối thiểu 0.10.' })
  @Max(1.0, { message: 'Trọng số vector tối đa 1.00.' })
  denseWeight?: number;
}
