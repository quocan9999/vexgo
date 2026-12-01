import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { Public, OptionalAuth } from '../auth/decorators/public.decorator.js';
import { RequireRoles } from '../auth/decorators/require-roles.decorator.js';
import {
  CurrentPrincipal,
  OptionalPrincipal,
} from '../auth/decorators/current-principal.decorator.js';
import type { AuthPrincipal } from '../auth/tokens/auth-principal.js';
import { AiChatbotService } from './ai-chatbot.service.js';
import { SendMessageDto } from './dto/send-message.dto.js';
import { AiChatbotHandoffDto } from './dto/ai-chatbot-handoff.dto.js';
import { ApiErrorResponseDto } from '../common/swagger/api-response-envelope.dto.js';

@ApiTags('Trợ lý ảo AI (AI Chatbot)')
@Controller('ai-chatbot')
export class AiChatbotController {
  constructor(private readonly chatbotService: AiChatbotService) {}

  @Post('messages')
  @OptionalAuth()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Gửi tin nhắn tới Trợ lý ảo VexGo AI',
    description:
      'Gửi câu hỏi hoặc yêu cầu hỗ trợ tới Trợ lý ảo AI. Hệ thống sử dụng Hybrid RAG để tra cứu quy chế và Tool Calling thời gian thực để tra cứu chuyến xe, vé xe, bưu kiện và khuyến mãi.',
  })
  @ApiResponse({
    status: 200,
    description:
      'Phản hồi từ Trợ lý ảo AI kèm trích dẫn và thẻ gợi ý chuyến xe (nếu có).',
  })
  @ApiResponse({
    status: 400,
    description: 'Dữ liệu tin nhắn không hợp lệ.',
    type: ApiErrorResponseDto,
  })
  async sendMessage(
    @Body() dto: SendMessageDto,
    @OptionalPrincipal() principal?: AuthPrincipal,
  ) {
    const response = await this.chatbotService.sendMessage(
      dto,
      principal?.taiKhoanId,
    );
    return response;
  }

  @Get('sessions/:sessionToken/messages')
  @OptionalAuth()
  @ApiOperation({
    summary: 'Khôi phục lịch sử hội thoại AI',
    description:
      'Khôi phục phiên khách vãng lai bằng UUID bí mật; phiên gắn tài khoản yêu cầu đăng nhập đúng chủ sở hữu.',
  })
  @ApiParam({
    name: 'sessionToken',
    description: 'Mã định danh phiên hội thoại (UUID)',
    example: 'c2e4293e-2b5d-4f1a-8c65-0d2d3e9501a2',
  })
  @ApiResponse({
    status: 200,
    description: 'Lịch sử tin nhắn của phiên hội thoại.',
  })
  @ApiResponse({
    status: 404,
    description: 'Không tìm thấy phiên hội thoại.',
    type: ApiErrorResponseDto,
  })
  async getSessionMessages(
    @Param('sessionToken', new ParseUUIDPipe()) sessionToken: string,
    @OptionalPrincipal() principal?: AuthPrincipal,
  ) {
    return this.chatbotService.getSessionMessages(
      sessionToken,
      principal?.taiKhoanId,
    );
  }

  @Post('sessions/:sessionToken/handoff')
  @OptionalAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Chuyển giao phiên hội thoại AI sang chat với nhân viên CSKH nhà xe',
    description:
      'Tạo hoặc kết nối lại cuộc trò chuyện trong module support-chat và chuyển tóm tắt trao đổi với AI cho nhân viên tư vấn. Yêu cầu đăng nhập tài khoản khách hàng.',
  })
  @ApiParam({
    name: 'sessionToken',
    description: 'Mã định danh phiên hội thoại AI (UUID)',
    example: 'c2e4293e-2b5d-4f1a-8c65-0d2d3e9501a2',
  })
  @ApiResponse({
    status: 200,
    description: 'Chuyển giao thành công sang cuộc trò chuyện CSKH.',
  })
  @ApiResponse({
    status: 403,
    description: 'Yêu cầu đăng nhập tài khoản khách hàng hoặc không có quyền truy cập phiên.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Không tìm thấy phiên AI hoặc không tìm thấy nhà xe.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'RequestId đã tồn tại với payload khác hoặc đang được xử lý.',
    type: ApiErrorResponseDto,
  })
  async handoffSession(
    @Param('sessionToken', new ParseUUIDPipe()) sessionToken: string,
    @Body() dto: AiChatbotHandoffDto,
    @OptionalPrincipal() principal?: AuthPrincipal,
  ) {
    const data = await this.chatbotService.handoffToSupportChat(
      sessionToken,
      dto,
      principal,
    );
    return { data };
  }

  @Get('requests/:requestId')
  @OptionalAuth()
  @ApiOperation({
    summary: 'Tra cứu trạng thái hoặc phục hồi kết quả yêu cầu theo requestId',
    description:
      'Kiểm tra trạng thái (PROCESSING, COMPLETED, FAILED) hoặc lấy lại kết quả của tin nhắn khi client gặp sự cố mạng hoặc timeout.',
  })
  @ApiParam({
    name: 'requestId',
    description: 'Mã định danh yêu cầu UUID v4',
    example: 'b7c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e',
  })
  @ApiResponse({
    status: 200,
    description: 'Trạng thái và kết quả của yêu cầu.',
  })
  @ApiResponse({
    status: 403,
    description: 'Không có quyền truy cập yêu cầu này hoặc thiếu mã xác minh.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Không tìm thấy yêu cầu tương ứng với requestId.',
    type: ApiErrorResponseDto,
  })
  async getRequestStatus(
    @Param('requestId', new ParseUUIDPipe()) requestId: string,
    @Headers('x-recovery-key') recoveryKeyHeader?: string,
    @Query('recoveryKey') recoveryKeyQuery?: string,
    @OptionalPrincipal() principal?: AuthPrincipal,
  ) {
    const recoveryKey = recoveryKeyHeader || recoveryKeyQuery;
    return this.chatbotService.getRequestStatus(
      requestId,
      recoveryKey,
      principal?.taiKhoanId,
    );
  }

  @Post('admin/test-chat')
  @ApiBearerAuth('JWT-auth')
  @RequireRoles('SUPER_ADMIN', 'NHA_XE_ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Kiểm thử Trợ lý ảo AI & RAG Debugger dành cho Quản trị viên',
    description:
      'Chạy mô phỏng câu hỏi khách hàng ở chế độ Sandbox (không yêu cầu tài khoản KhachHang và không lưu vào lịch sử hội thoại thật). Quản trị viên nhà xe tự động giới hạn trong phạm vi nhà xe của mình.',
  })
  @ApiResponse({
    status: 200,
    description: 'Phản hồi kiểm thử từ Trợ lý ảo AI kèm citations đối soát RAG.',
  })
  async testAdminChat(
    @Body() dto: SendMessageDto,
    @CurrentPrincipal() principal: AuthPrincipal,
  ) {
    return this.chatbotService.testAdminChat(dto, principal);
  }

  @Get('suggestions')
  @Public()
  @ApiOperation({
    summary: 'Danh sách câu hỏi gợi ý nhanh mặc định',
    description:
      'Cung cấp các câu hỏi mẫu để hiển thị dạng nút gợi ý nhanh cho khách hàng khi bắt đầu trò chuyện.',
  })
  @ApiResponse({
    status: 200,
    description: 'Danh sách các câu hỏi gợi ý nhanh.',
  })
  getSuggestions() {
    return this.chatbotService.getSuggestions();
  }
}
