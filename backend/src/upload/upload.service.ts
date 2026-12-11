import { Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { computeIpfsCidV0 } from './ipfs.util';

@Injectable()
export class UploadService {
  private readonly uploadDir = path.resolve('./uploads');

  /**
   * Trích xuất tên file an toàn nếu URL trỏ tới thư mục /uploads/
   */
  private extractUploadFilename(imageUrl: string): string | null {
    try {
      const pathname =
        imageUrl.startsWith('http://') || imageUrl.startsWith('https://')
          ? new URL(imageUrl).pathname
          : imageUrl.split('?')[0].split('#')[0];

      if (pathname.includes('/uploads/')) {
        const rawName = pathname.split('/uploads/').pop() || '';
        const safeName = path.basename(rawName);
        if (safeName && safeName === rawName && !safeName.includes('..')) {
          return safeName;
        }
      }
    } catch {
      return null;
    }
    return null;
  }

  /**
   * Tính lại IPFS CIDv0 từ nội dung file ảnh thực tế (file local hoặc qua HTTP/HTTPS)
   * Không tin tưởng giá trị CID lưu sẵn trong Off-chain DB.
   */
  async getCidFromImageUrl(imageUrl?: string | null): Promise<{
    cid: string | null;
    source?: string;
    error?: string;
  }> {
    const trimmed = (imageUrl || '').trim();
    if (!trimmed) {
      return { cid: '', source: 'empty' };
    }

    // 1. Ưu tiên đọc file trực tiếp từ thư mục ./uploads nếu tồn tại trên server hiện tại
    const filename = this.extractUploadFilename(trimmed);
    if (filename) {
      const localPath = path.join(this.uploadDir, filename);
      if (fs.existsSync(localPath)) {
        try {
          const buffer = fs.readFileSync(localPath);
          return { cid: computeIpfsCidV0(buffer), source: 'local' };
        } catch (err: any) {
          return { cid: null, error: `Không thể đọc file ảnh nội bộ: ${err?.message || 'Lỗi I/O'}` };
        }
      }
    }

    // 2. Nếu không có trên đĩa local (ví dụ ảnh trên server chính hoặc Pinata/HTTP URL) -> tải bytes về và băm lại CID
    let fetchUrl = trimmed;
    if (!fetchUrl.startsWith('http://') && !fetchUrl.startsWith('https://')) {
      const fallbackOrigin = (process.env.UPLOAD_FALLBACK_ORIGIN || 'https://voting.io.vn').replace(/\/+$/, '');
      fetchUrl = `${fallbackOrigin}${fetchUrl.startsWith('/') ? '' : '/'}${fetchUrl}`;
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(fetchUrl, { signal: controller.signal });
      clearTimeout(timer);

      if (!res.ok) {
        return {
          cid: null,
          error: `Không thể tải ảnh từ '${trimmed}' để kiểm tra toàn vẹn CID (HTTP ${res.status}).`,
        };
      }

      const arrayBuffer = await res.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      return { cid: computeIpfsCidV0(buffer), source: 'remote' };
    } catch (err: any) {
      return {
        cid: null,
        error: `Không thể truy cập ảnh '${trimmed}' để xác thực CID (${err?.message || 'Timeout/Network error'}).`,
      };
    }
  }
}
