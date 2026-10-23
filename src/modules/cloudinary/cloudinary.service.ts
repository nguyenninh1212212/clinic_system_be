import { Injectable } from '@nestjs/common';
import { v2 as cloudinary } from 'cloudinary';
import { Readable } from 'node:stream';
import { CloudinaryResponse } from './dto/create-cloudinary.dto';

@Injectable()
export class CloudinaryService {
  uploadFile(file: Express.Multer.File): Promise<CloudinaryResponse> {
    return new Promise<CloudinaryResponse>((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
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
}
