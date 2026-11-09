import { UploadApiResponse } from 'cloudinary';

export type CloudinaryResponse = UploadApiResponse;

export interface CloudinaryPublicIdResponse {
  publicId: string;
}
