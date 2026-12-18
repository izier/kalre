import type { Express, Request, RequestHandler, Response } from 'express';
import { z } from 'zod';
import type { KalreRepository } from '../db/repository.js';
import type { ApiFeedbackCode } from '../i18n/apiFeedback.js';
import type { AccessCheckResult } from '../services/access.js';
import { AiQuotaExceededError } from '../services/aiQuota.js';
import { fetchOpenFoodFactsProduct, isBarcodeProductSane, parseValidatedBarcode } from '../services/barcode.js';
import { EvidenceInputError } from '../services/evidence.js';
import type { GeminiService } from '../services/gemini.js';
import { imageMimeType } from '../services/images.js';
import type { UserProfile } from '../types/domain.js';

export interface AuthedRequest extends Request {
  telegramUserId?: string;
  telegramUsername?: string;
  authProvider?: 'telegram' | 'firebase';
  rawProviderId?: string;
  firebaseEmail?: string;
  firebaseProvider?: string;
  emailVerified?: boolean;
  profile?: UserProfile | null;
  isWeb?: boolean;
  isTelegramBrowser?: boolean;
}

export interface BarcodeRouteDeps {
  repo: KalreRepository;
  gemini: GeminiService;
  requireAuth: RequestHandler;
  verifyUserAccessOr403: (req: AuthedRequest, res: Response, allowExpiredHistory?: boolean) => Promise<AccessCheckResult | null>;
  resolveUser: (req: AuthedRequest) => Promise<UserProfile | null>;
  runWebAi: <T>(req: AuthedRequest, access: AccessCheckResult, user: UserProfile | null | undefined, fn: () => Promise<T>) => Promise<T>;
  sendQuotaExceeded: (res: Response, error: AiQuotaExceededError) => void;
  sendApiFailure: (req: AuthedRequest, res: Response, error: unknown, code: ApiFeedbackCode, status?: number) => void;
}

const labelBodySchema = z.object({
  imageBase64: z.string().min(16).max(1_600_000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']).optional()
}).strict();

export function registerBarcodeRoutes(app: Express, deps: BarcodeRouteDeps): void {
  if (typeof deps.gemini.setCacheRepo === 'function') {
    deps.gemini.setCacheRepo(deps.repo);
  }

  app.get('/api/barcode/:code', deps.requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await deps.verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await deps.resolveUser(req);
      const lang = user?.language ?? 'id';
      const code = parseValidatedBarcode(String(req.params.code ?? ''));
      if (!code) {
        res.status(422).json({
          code: 'INVALID_BARCODE',
          error: lang === 'id'
            ? 'Masukkan kode barcode 8, 12, atau 13 digit yang valid.'
            : 'Enter a valid 8, 12, or 13 digit barcode.'
        });
        return;
      }

      const cached = await deps.repo.getBarcodeProduct(code);
      if (cached && isBarcodeProductSane(cached)) {
        res.json({ found: true, product: cached });
        return;
      }

      const offProduct = await fetchOpenFoodFactsProduct(code);
      if (offProduct) {
        const saved = await deps.repo.upsertBarcodeProduct(offProduct);
        res.json({ found: true, product: saved });
        return;
      }

      res.json({ found: false, code, promptLabelScan: true });
    } catch (error) {
      deps.sendApiFailure(req, res, error, 'FOOD_LOG_FAILED');
    }
  });

  app.post('/api/barcode/:code/label', deps.requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await deps.verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await deps.resolveUser(req);
      const lang = user?.language ?? 'id';
      const code = parseValidatedBarcode(String(req.params.code ?? ''));
      if (!code) {
        res.status(422).json({
          code: 'INVALID_BARCODE',
          error: lang === 'id'
            ? 'Masukkan kode barcode 8, 12, atau 13 digit yang valid.'
            : 'Enter a valid 8, 12, or 13 digit barcode.'
        });
        return;
      }

      const body = labelBodySchema.safeParse(req.body);
      if (!body.success) {
        res.status(422).json({
          error: lang === 'id'
            ? 'Foto label gizi belum valid. Pastikan ukurannya di bawah 1,5 MB.'
            : 'Invalid nutrition label photo. Ensure the image is under 1.5 MB.'
        });
        return;
      }

      const detectedMime = imageMimeType(Buffer.from(body.data.imageBase64, 'base64'));
      if (!detectedMime) {
        res.status(422).json({
          error: lang === 'id'
            ? 'Format gambar tidak dikenali. Gunakan JPG, PNG, atau WebP.'
            : 'Unrecognized image format. Use JPG, PNG, or WebP.'
        });
        return;
      }

      const product = await deps.runWebAi(req, access, user, async () => {
        const scan = await deps.gemini.scanLogPhoto({
          imageBase64: body.data.imageBase64,
          mimeType: detectedMime,
          language: lang,
          expectedKind: 'label'
        });
        if (scan.kind !== 'label') {
          throw new EvidenceInputError(
            lang === 'id'
              ? 'Tabel Informasi Nilai Gizi belum terbaca jelas. Foto ulang lebih dekat agar angkanya terlihat.'
              : 'Could not read the Nutrition Facts table clearly. Take a closer photo with clear numbers.'
          );
        }
        return deps.repo.upsertBarcodeProduct({ ...scan.product, code });
      });

      res.json({ found: true, product });
    } catch (error) {
      if (error instanceof AiQuotaExceededError) {
        deps.sendQuotaExceeded(res, error);
        return;
      }
      if (error instanceof EvidenceInputError) {
        res.status(422).json({ error: error.message });
        return;
      }
      deps.sendApiFailure(req, res, error, 'PHOTO_ANALYSIS_FAILED');
    }
  });
}
