// app.controller.ts
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import { CloudinaryService } from './cloudinary.service';

@ApiTags('Uploads')
@ApiBearerAuth()
@Controller('uploads')
@UseGuards(JwtGuard)
export class CloudinaryController {
  constructor(private readonly cloudinaryService: CloudinaryService) {}

  @Post('avatar')
  @ApiOperation({ summary: 'Upload an avatar image' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
      required: ['file'],
    },
  })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  uploadAvatar(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('An avatar file is required.');
    return this.cloudinaryService.uploadAvatar(file);
  }

  @Post('document')
  @ApiOperation({ summary: 'Upload a document' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
      required: ['file'],
    },
  })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }),
  )
  uploadDocument(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('A document file is required.');
    return this.cloudinaryService.uploadDocument(file);
  }

  @Delete('avatar')
  @ApiOperation({ summary: 'Delete an avatar image' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        publicId: { type: 'string', example: 'clinic/avatars/avatar_123' },
      },
      required: ['publicId'],
    },
  })
  deleteAvatar(@Body('publicId') publicId: string) {
    return this.cloudinaryService.deleteAvatar(publicId);
  }

  @Delete('document')
  @ApiOperation({ summary: 'Delete a document' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        publicId: {
          type: 'string',
          example: 'clinic/documents/report_123.pdf',
        },
      },
      required: ['publicId'],
    },
  })
  deleteDocument(@Body('publicId') publicId: string) {
    return this.cloudinaryService.deleteDocument(publicId);
  }
}
