import { BadRequestException, Injectable } from '@nestjs/common';
import { v2 as cloudinary, type UploadApiOptions } from 'cloudinary';
import { Readable } from 'node:stream';
import {
  CloudinaryPublicIdResponse,
  CloudinaryResponse,
} from './dto/create-cloudinary.dto';

export interface CloudinaryDeleteResponse {
  result: string;
}

@Injectable()
export class CloudinaryService {
  private static readonly MAX_AVATAR_SIZE = 5 * 1024 * 1024;
  private static readonly MAX_DOCUMENT_SIZE = 20 * 1024 * 1024;
  private static readonly DOCUMENT_MIME_TYPES = new Set([
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain',
  ]);

  async uploadAvatar(
    file: Express.Multer.File,
  ): Promise<CloudinaryPublicIdResponse> {
    this.assertFile(file, 'avatar');
    if (!file.mimetype.startsWith('image/')) {
      throw new BadRequestException('Avatar must be an image file.');
    }
    if (file.size > CloudinaryService.MAX_AVATAR_SIZE) {
      throw new BadRequestException('Avatar must not exceed 5 MB.');
    }
    const uploadedFile = await this.uploadFile(file, {
      folder: 'clinic/avatars',
      resource_type: 'image',
      transformation: [
        { width: 512, height: 512, crop: 'fill', gravity: 'face' },
      ],
    });
    return { publicId: uploadedFile.public_id };
  }

  uploadDocument(file: Express.Multer.File): Promise<CloudinaryResponse> {
    this.assertFile(file, 'document');
    if (!CloudinaryService.DOCUMENT_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException(
        'Only PDF, Word, Excel, and text documents are supported.',
      );
    }
    if (file.size > CloudinaryService.MAX_DOCUMENT_SIZE) {
      throw new BadRequestException('Document must not exceed 20 MB.');
    }
    return this.uploadFile(file, {
      folder: 'clinic/documents',
      resource_type: 'raw',
      use_filename: true,
      unique_filename: true,
    });
  }

  async deleteAvatar(publicId: string): Promise<any> {
    this.assertPublicId(publicId, 'clinic/avatars/');
    return cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      invalidate: true,
    });
  }

  async deleteDocument(publicId: string): Promise<any> {
    this.assertPublicId(publicId, 'clinic/documents/');
    return cloudinary.uploader.destroy(publicId, {
      resource_type: 'raw',
      invalidate: true,
    });
  }

  uploadFile(
    file: Express.Multer.File,
    options: UploadApiOptions = {},
  ): Promise<CloudinaryResponse> {
    return new Promise<CloudinaryResponse>((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        options,
        (error, result) => {
          if (error) {
            reject(new Error(error.message));
            return;
          }
          if (!result) {
            reject(new Error('Cloudinary did not return an upload result.'));
            return;
          }
          resolve(result);
        },
      );
      const source = Readable.from([file.buffer]);
      source.on('error', (error: Error) => {
        uploadStream.destroy(error);
        reject(error);
      });
      uploadStream.on('error', (error: Error) => {
        reject(error);
      });
      source.pipe(uploadStream);
    });
  }

  private assertFile(
    file: Express.Multer.File | undefined,
    label: string,
  ): void {
    if (!file?.buffer?.length) {
      throw new BadRequestException(`A ${label} file is required.`);
    }
  }

  private assertPublicId(publicId: string, folder: string): void {
    if (!publicId?.startsWith(folder)) {
      throw new BadRequestException(
        `publicId must belong to the ${folder} folder.`,
      );
    }
  }
}
