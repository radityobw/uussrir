import { DeleteObjectCommand, HeadObjectCommand, PutObjectCommand, GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { S3StorageAdapter } from './interfaces.js';
export { MemoryS3StorageAdapter } from './memory-storage.js';

export class AwsS3StorageAdapter implements S3StorageAdapter {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(config: {
    endpoint: string;
    region: string;
    bucket: string;
    accessKeyId: string;
    secretAccessKey: string;
    forcePathStyle: boolean;
  }) {
    this.bucket = config.bucket;
    this.client = new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      forcePathStyle: config.forcePathStyle,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  async createPresignedPutUrl(params: {
    key: string;
    contentType: string;
    maxBytes: number;
    expiresInSec: number;
  }): Promise<string> {
    const cmd = new PutObjectCommand({
      Bucket: this.bucket,
      Key: params.key,
      ContentType: params.contentType,
      ContentLength: params.maxBytes,
    });
    return getSignedUrl(this.client, cmd, { expiresIn: params.expiresInSec });
  }

  async createPresignedGetUrl(params: {
    key: string;
    filename: string;
    disposition: 'inline' | 'attachment';
    expiresInSec: number;
  }): Promise<string> {
    const safeName = params.filename.replace(/["\r\n]/g, '_');
    const cmd = new GetObjectCommand({
      Bucket: this.bucket,
      Key: params.key,
      ResponseContentDisposition: `${params.disposition}; filename="${safeName}"`,
    });
    return getSignedUrl(this.client, cmd, { expiresIn: params.expiresInSec });
  }

  async headObject(key: string): Promise<{ sizeBytes: number; contentType?: string } | null> {
    try {
      const res = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return {
        sizeBytes: res.ContentLength ?? 0,
        contentType: res.ContentType,
      };
    } catch {
      return null;
    }
  }

  async getObjectRange(key: string, startByte: number, endByte: number): Promise<Uint8Array | null> {
    try {
      const res = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Range: `bytes=${startByte}-${endByte}`,
        })
      );
      if (!res.Body) return null;
      return await res.Body.transformToByteArray();
    } catch {
      return null;
    }
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}
