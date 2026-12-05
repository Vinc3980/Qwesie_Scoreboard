import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { IMAGE_MAX_BYTES, isAllowedImageMime, processImageUpload } from '../storage/image.js';
import { getStorage } from '../storage/index.js';
import type { ImageScope } from '../storage/types.js';
import { AppError } from '../utils/errors.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: IMAGE_MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (isAllowedImageMime(file.mimetype)) return cb(null, true);
    return cb(new AppError('Only JPEG, PNG, and WebP images are allowed', 400));
  },
});

const rawUpload = upload.single('file');
export function uploadMiddleware(req: Request, res: Response, next: NextFunction) {
  rawUpload(req, res, (err: any) => {
    if (!err) return next();
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ success: false, error: { message: 'Image exceeds 5 MB limit' }, timestamp: new Date().toISOString() });
    }
    if (err instanceof AppError) {
      return res.status(err.statusCode || 400).json({ success: false, error: { message: err.message }, timestamp: new Date().toISOString() });
    }
    return next(err);
  });
}

function parseScope(req: Request): ImageScope {
  const raw = String((req.body?.scope || req.query?.scope || 'generic') as string).toLowerCase();
  const allowed: ImageScope[] = ['player-photo', 'team-logo', 'team-coach', 'team-photo', 'brand-logo', 'generic'];
  return (allowed.includes(raw as ImageScope) ? raw : 'generic') as ImageScope;
}

export class UploadsController {
  static async health(_req: Request, res: Response, next: NextFunction) {
    try {
      const storage = getStorage();
      const key = `_health/${Date.now()}-ok.txt`;
      const body = Buffer.from('ok');
      await storage.put(key, body, 'text/plain');
      const url = storage.publicUrl(key);
      let publicFetch: any = { url, ok: null, status: null, contentType: null, cors: null, error: null };
      try {
        const r = await fetch(url, { method: 'GET' });
        publicFetch.status = r.status;
        publicFetch.ok = r.ok;
        publicFetch.contentType = r.headers.get('content-type');
        publicFetch.cors = r.headers.get('access-control-allow-origin');
      } catch (e: any) {
        publicFetch.error = e?.message || String(e);
      }
      return res.json({
        success: true,
        data: {
          storage: (storage as any).kind || 'unknown',
          publicBaseUrl: (process.env.STORAGE_PUBLIC_BASE_URL || '').trim() || null,
          writeOk: true,
          publicFetch,
          hint: publicFetch.ok ? null : 'Public URL not readable. If using S3-compatible storage, make bucket/objects public-read or serve via app proxy and set STORAGE_PUBLIC_BASE_URL accordingly.',
        },
        timestamp: new Date().toISOString(),
      });
    } catch (e) { return next(e); }
  }

  static async upload(req: Request, res: Response, next: NextFunction) {
    try {
      const file = (req as any).file as Express.Multer.File | undefined;
      if (!file) return res.status(400).json({ success: false, error: { message: 'file is required' }, timestamp: new Date().toISOString() });
      if (!file.buffer?.length) return res.status(400).json({ success: false, error: { message: 'Empty image upload' }, timestamp: new Date().toISOString() });

      const scope = parseScope(req);
      const processed = await processImageUpload({
        buffer: file.buffer,
        mimeType: file.mimetype,
        scope,
        originalName: file.originalname,
      });

      const storage = getStorage();
      await storage.put(processed.mainKey, processed.main, 'image/webp');
      await storage.put(processed.thumbKey, processed.thumb, 'image/webp');

      const url = storage.publicUrl(processed.mainKey);
      const thumbUrl = storage.publicUrl(processed.thumbKey);
      return res.json({
        success: true,
        data: {
          url,
          thumbUrl,
          key: processed.mainKey,
          thumbKey: processed.thumbKey,
          width: processed.width,
          height: processed.height,
          contentType: 'image/webp',
        },
        timestamp: new Date().toISOString(),
      });
    } catch (e) {
      return next(e);
    }
  }
}
