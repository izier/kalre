import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import { Camera, Check, ImagePlus, ScanBarcode, Search, X } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { api, ApiError, type BarcodeProduct, type FoodItem, type QuickMealLog } from '../api/client';
import { apiErrorMessage } from '../i18n/apiFeedback';
import { mealLabel, nutrientLabel } from '../i18n/labels';
import type { Language } from '../i18n/translations';
import { formatNumber } from '../utils/numberFormat';
import { encodePhoto, preparePhoto } from '../utils/photo';

type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
type ServingChoiceId = 'half_pack' | 'serving' | 'full_pack' | 'double';

interface NativeBarcodeDetection {
  rawValue?: string;
}

interface NativeBarcodeDetector {
  detect(source: HTMLVideoElement): Promise<NativeBarcodeDetection[]>;
}

interface NativeBarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): NativeBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

export interface BarcodeScannerProps {
  lang: Language;
  dateKey: string;
  mode?: 'barcode' | 'label';
  onModeChange?: (mode: 'barcode' | 'label') => void;
  onLogged: (logged?: QuickMealLog) => Promise<void>;
  onClose?: () => void;
  onSubmitBarcode?: (payload: {
    product: BarcodeProduct;
    grams: number;
    multiplier: number;
    mealType?: MealType;
    item: FoodItem;
  }) => Promise<void>;
}

const SUPPORTED_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

function gs1CheckDigit(payloadDigits: string): number {
  let sum = 0;
  for (let i = payloadDigits.length - 1, pos = 0; i >= 0; i -= 1, pos += 1) {
    const digit = payloadDigits.charCodeAt(i) - 48;
    sum += digit * (pos % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

function expandUpcEToUpcA(code: string): string | null {
  if (code.length !== 8 || (code[0] !== '0' && code[0] !== '1')) return null;
  const [ns, x1, x2, x3, x4, x5, x6, check] = code;
  let payload11: string;
  if (x6 === '0' || x6 === '1' || x6 === '2') {
    payload11 = `${ns}${x1}${x2}${x6}0000${x3}${x4}${x5}`;
  } else if (x6 === '3') {
    payload11 = `${ns}${x1}${x2}${x3}00000${x4}${x5}`;
  } else if (x6 === '4') {
    payload11 = `${ns}${x1}${x2}${x3}${x4}00000${x5}`;
  } else {
    payload11 = `${ns}${x1}${x2}${x3}${x4}${x5}0000${x6}`;
  }
  return `${payload11}${check}`;
}

function parseValidBarcodeDigits(raw: string): string | null {
  const digits = raw.replace(/[\s-]+/g, '').trim();
  if (!/^(?:\d{8}|\d{12}|\d{13})$/.test(digits)) return null;
  const checkDigit = Number(digits[digits.length - 1]);
  if (gs1CheckDigit(digits.slice(0, -1)) === checkDigit) return digits;
  if (digits.length === 8) {
    const expanded = expandUpcEToUpcA(digits);
    if (expanded && gs1CheckDigit(expanded.slice(0, -1)) === Number(expanded[expanded.length - 1])) {
      return digits;
    }
  }
  return null;
}

function roundMacro1(value: number): number {
  return Math.round(value * 10) / 10;
}

function sanitizeManualMealName(name: string): string {
  return name
    .replace(/[/\r\n+;,()[\]]+/g, ' ')
    .replace(/\b(?:per|tiap|setiap|untuk|each|dan|and)\b/gi, ' ')
    .replace(/\b(?:protein|prot|karbohidrat|karbo|carbohydrates?|carbs?|lemak|fat|serat|fib(?:er|re)|kkal|kcal|kalori|calories?|kal|cals?|kj)\b/gi, ' ')
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:g|gr|gram|grams|kg|ml|l)\b/gi, ' ')
    .replace(/[-–—±]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

function buildBarcodeLogText(product: BarcodeProduct, _grams: number, nutrition: {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
}): string {
  const baseName = sanitizeManualMealName(product.brand ? `${product.name} ${product.brand}` : product.name) || 'Produk kemasan';
  const safeFiberG = Math.min(nutrition.carbsG, nutrition.fiberG);
  return `${baseName} ${nutrition.calories} kcal protein ${nutrition.proteinG}g carbs ${nutrition.carbsG}g fat ${nutrition.fatG}g fiber ${safeFiberG}g`;
}

function LabelCameraModal({ lang, onClose, onCapture, onUpload }: {
  lang: Language;
  onClose: () => void;
  onCapture: (imageBase64: string) => void;
  onUpload: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const titleId = useId();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const id = lang === 'id';

  useEffect(() => {
    let active = true;
    let stream: MediaStream | undefined;
    const element = dialog.current;
    element?.showModal();
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(true);
      return () => { element?.close(); };
    }
    void navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } }).then((media) => {
      stream = media;
      if (active && video.current) {
        video.current.srcObject = stream;
      } else {
        stream.getTracks().forEach((track) => track.stop());
      }
    }).catch(() => {
      if (active) setError(true);
    });
    return () => {
      active = false;
      stream?.getTracks().forEach((track) => track.stop());
      if (video.current) video.current.srcObject = null;
      element?.close();
    };
  }, []);

  return (
    <dialog ref={dialog} className="plan-confirm camera-dialog" aria-labelledby={titleId} onCancel={onClose}>
      <h2 id={titleId}>{id ? 'Foto Tabel Nilai Gizi' : 'Capture Nutrition Facts'}</h2>
      <video ref={video} muted autoPlay playsInline hidden={error} onCanPlay={() => setReady(true)} />
      {error && (
        <p role="alert">
          {id ? 'Kamera tidak tersedia. Unggah foto tabel gizi.' : 'Camera unavailable. Upload a photo of the nutrition label.'}
        </p>
      )}
      <div>
        <button type="button" className="btn btn-secondary" style={{ minHeight: 44 }} onClick={onClose}>
          {id ? 'Batal' : 'Cancel'}
        </button>
        {error ? (
          <button type="button" className="btn btn-primary" style={{ minHeight: 44 }} onClick={onUpload}>
            {id ? 'Unggah foto' : 'Upload photo'}
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            style={{ minHeight: 44 }}
            disabled={!ready}
            onClick={() => {
              const frame = video.current;
              if (!frame?.videoWidth) return;
              try {
                onCapture(encodePhoto(frame, frame.videoWidth, frame.videoHeight));
              } catch {
                setError(true);
              }
            }}
          >
            {id ? 'Ambil foto' : 'Capture'}
          </button>
        )}
      </div>
    </dialog>
  );
}

export function BarcodeScanner({
  lang,
  dateKey,
  mode: controlledMode,
  onModeChange,
  onLogged,
  onClose,
  onSubmitBarcode
}: BarcodeScannerProps) {
  const id = lang === 'id';
  const barcodeInputId = useId();
  const labelCameraInputId = useId();
  const labelUploadInputId = useId();
  const labelCameraInput = useRef<HTMLInputElement>(null);
  const labelUploadInput = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const detectorTimerRef = useRef<number | null>(null);
  const scanLockedRef = useRef(false);
  const cameraGenRef = useRef(0);

  const [internalMode, setInternalMode] = useState<'barcode' | 'label'>(controlledMode ?? 'barcode');
  const activeMode = controlledMode ?? internalMode;
  const setMode = useCallback((next: 'barcode' | 'label') => {
    setInternalMode(next);
    onModeChange?.(next);
  }, [onModeChange]);

  const [manualCode, setManualCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [scanningLabel, setScanningLabel] = useState(false);
  const [saving, setSaving] = useState(false);
  const [labelCameraOpen, setLabelCameraOpen] = useState(false);
  const barcodeGramsInputId = useId();
  const [notFoundCode, setNotFoundCode] = useState<string | null>(null);
  const [product, setProduct] = useState<BarcodeProduct | null>(null);
  const [servingChoice, setServingChoice] = useState<ServingChoiceId | 'custom'>('serving');
  const [customGrams, setCustomGrams] = useState<string>('');
  const [mealType, setMealType] = useState<'auto' | MealType>('auto');
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const stopCamera = useCallback(() => {
    cameraGenRef.current += 1;
    if (detectorTimerRef.current !== null) {
      window.clearInterval(detectorTimerRef.current);
      detectorTimerRef.current = null;
    }
    try {
      controlsRef.current?.stop();
    } catch {
      // Ignore cleanup errors if stream already stopped.
    }
    controlsRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (activeMode !== 'barcode') {
      stopCamera();
    }
  }, [activeMode, stopCamera]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const lookupCode = useCallback(async (rawCode: string) => {
    const valid = parseValidBarcodeDigits(rawCode);
    if (!valid) {
      setError(id
        ? 'Masukkan kode barcode 8, 12, atau 13 digit yang valid.'
        : 'Enter a valid 8, 12, or 13 digit barcode.');
      return;
    }
    stopCamera();
    setManualCode(valid);
    setError('');
    setStatusMessage('');
    setNotFoundCode(null);
    setProduct(null);
    setLookingUp(true);
    try {
      const res = await api.lookupBarcode(valid);
      if (res.found) {
        setProduct(res.product);
        setServingChoice('serving');
        setCustomGrams(String(res.product.servingGrams));
      } else {
        setNotFoundCode(res.code);
      }
    } catch (err) {
      setError(apiErrorMessage(err, lang, 'FOOD_LOG_FAILED'));
    } finally {
      setLookingUp(false);
    }
  }, [id, lang, stopCamera]);

  const startCamera = useCallback(async () => {
    if (cameraActive || activeMode !== 'barcode') return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(id
        ? 'Kamera tidak tersedia di perangkat ini. Ketik angka barcode di bawah.'
        : 'Camera unavailable on this device. Enter the barcode digits below.');
      return;
    }
    setError('');
    setCameraError('');
    setNotFoundCode(null);
    scanLockedRef.current = false;
    const gen = ++cameraGenRef.current;
    setCameraActive(true);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
      if (cameraGenRef.current !== gen) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setCameraActive(false);
        return;
      }

      const handleDetected = (rawValue: string) => {
        if (scanLockedRef.current || cameraGenRef.current !== gen) return;
        const valid = parseValidBarcodeDigits(rawValue);
        if (!valid) return;
        scanLockedRef.current = true;
        stopCamera();
        void lookupCode(valid);
      };

      const DetectorCtor = (window as unknown as { BarcodeDetector?: NativeBarcodeDetectorConstructor }).BarcodeDetector;
      let canUseNative = false;
      if (DetectorCtor) {
        try {
          const supported = DetectorCtor.getSupportedFormats
            ? await DetectorCtor.getSupportedFormats()
            : SUPPORTED_FORMATS;
          canUseNative = SUPPORTED_FORMATS.some((fmt) => supported.includes(fmt));
        } catch {
          canUseNative = false;
        }
      }
      if (cameraGenRef.current !== gen) {
        stream.getTracks().forEach((track) => track.stop());
        if (streamRef.current === stream) streamRef.current = null;
        return;
      }

      if (canUseNative && DetectorCtor) {
        video.srcObject = stream;
        await video.play();
        if (cameraGenRef.current !== gen) {
          stream.getTracks().forEach((track) => track.stop());
          if (streamRef.current === stream) streamRef.current = null;
          video.srcObject = null;
          return;
        }
        const detector = new DetectorCtor({ formats: SUPPORTED_FORMATS });
        let detecting = false;
        detectorTimerRef.current = window.setInterval(() => {
          if (detecting || scanLockedRef.current || cameraGenRef.current !== gen || !videoRef.current || videoRef.current.readyState < 2) return;
          detecting = true;
          void detector.detect(videoRef.current).then((codes) => {
            const first = codes.find((entry) => entry.rawValue && parseValidBarcodeDigits(entry.rawValue));
            if (first?.rawValue) handleDetected(first.rawValue);
          }).catch(() => {
            // Ignore transient frame detection errors.
          }).finally(() => {
            detecting = false;
          });
        }, 160);
        return;
      }

      const hints = new Map<DecodeHintType, unknown>();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [
        BarcodeFormat.EAN_13,
        BarcodeFormat.EAN_8,
        BarcodeFormat.UPC_A,
        BarcodeFormat.UPC_E
      ]);
      const reader = new BrowserMultiFormatReader(hints);
      const controls = await reader.decodeFromStream(stream, video, (result) => {
        if (result) {
          handleDetected(result.getText());
        }
      });
      if (cameraGenRef.current !== gen) {
        try {
          controls.stop();
        } catch {
          // Ignore stop error on stale camera session.
        }
        stream.getTracks().forEach((track) => track.stop());
        if (streamRef.current === stream) streamRef.current = null;
        return;
      }
      controlsRef.current = controls;
    } catch {
      if (cameraGenRef.current === gen) {
        stopCamera();
        setCameraError(id
          ? 'Izin kamera belum aktif atau tidak tersedia. Masukkan angka barcode secara manual.'
          : 'Camera permission is unavailable. Enter the barcode digits manually.');
      }
    }
  }, [activeMode, cameraActive, id, lookupCode, stopCamera]);

  const handleManualSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (lookingUp || saving) return;
    void lookupCode(manualCode);
  };

  const analyzeLabelImage = async (getImage: () => Promise<string> | string) => {
    if (scanningLabel || saving) return;
    const valid = parseValidBarcodeDigits(notFoundCode ?? manualCode);
    if (!valid) {
      setError(id
        ? 'Masukkan kode barcode 8, 12, atau 13 digit terlebih dahulu sebelum memfoto label gizi.'
        : 'Enter a valid 8, 12, or 13 digit barcode before capturing the nutrition label.');
      return;
    }
    setScanningLabel(true);
    setError('');
    setStatusMessage('');
    try {
      const imageBase64 = await getImage();
      if (!imageBase64 || imageBase64.length > 1_600_000) {
        setError(id ? 'Ukuran foto terlalu besar. Coba foto ulang lebih dekat.' : 'Photo is too large. Try taking a closer shot.');
        return;
      }
      const res = await api.scanNutritionLabel(valid, { imageBase64, mimeType: 'image/jpeg' });
      setProduct(res.product);
      setNotFoundCode(null);
      setServingChoice('serving');
      setCustomGrams(String(res.product.servingGrams));
      setStatusMessage(id ? 'Tabel nilai gizi berhasil dibaca dan disimpan.' : 'Nutrition label read and saved.');
    } catch (err) {
      setError(apiErrorMessage(err, lang, 'PHOTO_ANALYSIS_FAILED'));
    } finally {
      setScanningLabel(false);
    }
  };

  const handleLabelFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) void analyzeLabelImage(() => preparePhoto(file));
  };

  const packServings = product?.servingsPerPack ?? 1;
  const servingOptions = useMemo(() => {
    if (!product) return [];
    const computeGrams = (multiplierToServing: number) =>
      Math.max(1, roundMacro1(product.servingGrams * multiplierToServing));
    const halfMultiplier = roundMacro1(0.5 * packServings);
    const options: Array<{ id: 'half_pack' | 'serving' | 'full_pack' | 'double'; label: string; multiplier: number; grams: number }> = [
      {
        id: 'half_pack',
        label: id ? '½ bungkus' : '½ pack',
        multiplier: halfMultiplier,
        grams: computeGrams(halfMultiplier)
      },
      {
        id: 'serving',
        label: id ? '1 takaran saji' : '1 serving',
        multiplier: 1,
        grams: computeGrams(1)
      }
    ];
    if (packServings !== 1) {
      options.push({
        id: 'full_pack',
        label: id ? '1 kemasan penuh' : '1 full pack',
        multiplier: packServings,
        grams: computeGrams(packServings)
      });
    }
    options.push({
      id: 'double',
      label: '2x',
      multiplier: 2,
      grams: computeGrams(2)
    });
    return options;
  }, [id, packServings, product]);

  const activeServing = useMemo(() => {
    if (!product) return undefined;
    if (servingChoice === 'custom') {
      const parsedGrams = Number(customGrams.replace(',', '.'));
      const safeGrams = Number.isFinite(parsedGrams) && parsedGrams > 0 ? Math.min(3000, roundMacro1(parsedGrams)) : product.servingGrams;
      return {
        id: 'custom' as const,
        label: id ? 'Porsi khusus' : 'Custom portion',
        multiplier: roundMacro1(safeGrams / Math.max(1, product.servingGrams)),
        grams: safeGrams
      };
    }
    return servingOptions.find((option) => option.id === servingChoice) ?? servingOptions[1];
  }, [customGrams, id, product, servingChoice, servingOptions]);

  const computedNutrition = useMemo(() => {
    if (!product || !activeServing) return null;
    const factor = activeServing.grams / 100;
    return {
      calories: Math.round(product.per100g.calories * factor),
      proteinG: roundMacro1(product.per100g.proteinG * factor),
      carbsG: roundMacro1(product.per100g.carbsG * factor),
      fatG: roundMacro1(product.per100g.fatG * factor),
      fiberG: roundMacro1(product.per100g.fiberG * factor),
      ...(product.per100g.sugarG !== undefined ? { sugarG: roundMacro1(product.per100g.sugarG * factor) } : {})
    };
  }, [activeServing, product]);

  const submitProductLog = async () => {
    if (!product || !activeServing || !computedNutrition || saving) return;
    setSaving(true);
    setError('');
    try {
      const item: FoodItem = {
        name: product.brand ? `${product.name} (${product.brand})` : product.name,
        portion: `${activeServing.label} (${formatNumber(activeServing.grams, lang)} g)`,
        calories: computedNutrition.calories,
        proteinG: computedNutrition.proteinG,
        carbsG: computedNutrition.carbsG,
        fatG: computedNutrition.fatG,
        fiberG: computedNutrition.fiberG,
        ...(computedNutrition.sugarG !== undefined ? { sugarG: computedNutrition.sugarG } : {}),
        evidence: {
          kind: 'barcode',
          source: product.source,
          code: product.code,
          estimatedGrams: activeServing.grams
        }
      };

      const selectedSlot = mealType === 'auto' ? undefined : mealType;
      const barcodeApi = api as typeof api & {
        logBarcode?: (payload: {
          code: string;
          servings?: number;
          grams?: number;
          mealType?: MealType;
          dateKey?: string;
        }) => Promise<QuickMealLog>;
      };
      let logged: QuickMealLog | undefined;
      if (onSubmitBarcode) {
        await onSubmitBarcode({
          product,
          grams: activeServing.grams,
          multiplier: activeServing.multiplier,
          mealType: selectedSlot,
          item
        });
      } else if (typeof barcodeApi.logBarcode === 'function') {
        logged = await barcodeApi.logBarcode({
          code: product.code,
          servings: activeServing.multiplier,
          ...(servingChoice === 'custom' ? { grams: activeServing.grams } : {}),
          ...(selectedSlot ? { mealType: selectedSlot } : {}),
          dateKey
        });
      } else {
        const text = buildBarcodeLogText(product, activeServing.grams, computedNutrition);
        logged = await api.logFoodText(text, selectedSlot, dateKey);
      }

      setProduct(null);
      setNotFoundCode(null);
      setManualCode('');
      setStatusMessage(id ? `${item.name} dicatat (${computedNutrition.calories} kkal).` : `Logged ${item.name} (${computedNutrition.calories} kcal).`);
      await onLogged(logged);
    } catch (err) {
      setError(apiErrorMessage(err, lang, 'FOOD_LOG_FAILED'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="barcode-scanner">
      {statusMessage && <p role="status" className="quick-log-status">{statusMessage}</p>}

      {!product && activeMode === 'barcode' && (
        <div className="meal-tools-form">
          <div className="meal-tools-actions">
            {!cameraActive ? (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: 44 }}
                disabled={lookingUp || saving}
                onClick={() => void startCamera()}
              >
                <ScanBarcode size={17} aria-hidden="true" />
                {id ? 'Scan barcode dengan kamera' : 'Scan barcode with camera'}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: 44 }}
                onClick={stopCamera}
              >
                <X size={16} aria-hidden="true" />
                {id ? 'Hentikan kamera' : 'Stop camera'}
              </button>
            )}
          </div>

          <div hidden={!cameraActive} style={{ position: 'relative' }}>
            <video
              ref={videoRef}
              muted
              autoPlay
              playsInline
              style={{
                width: '100%',
                maxHeight: '38dvh',
                borderRadius: 12,
                background: '#171511',
                objectFit: 'cover'
              }}
            />
          </div>

          {cameraError && <p role="alert" className="section-meta">{cameraError}</p>}

          <form className="quick-form log-form" onSubmit={handleManualSubmit}>
            <label className="sr-only" htmlFor={barcodeInputId}>
              {id ? 'Kode angka barcode (8, 12, atau 13 digit)' : 'Barcode digits (8, 12, or 13 digits)'}
            </label>
            <input
              id={barcodeInputId}
              className="input"
              type="text"
              inputMode="numeric"
              pattern="[0-9\s\-]*"
              maxLength={18}
              style={{ fontSize: 16, minHeight: 44, border: '1px solid var(--control-border)' }}
              placeholder={id ? 'Ketik angka barcode (mis. 8992761111014)' : 'Enter barcode digits (e.g. 8992761111014)'}
              value={manualCode}
              disabled={lookingUp || saving}
              onChange={(event) => {
                setManualCode(event.target.value);
                setError('');
                setNotFoundCode(null);
              }}
            />
            <button
              type="submit"
              className="btn btn-primary"
              style={{ minHeight: 44 }}
              disabled={lookingUp || saving || !manualCode.trim()}
            >
              <Search size={16} aria-hidden="true" />
              {lookingUp ? '…' : (id ? 'Cari' : 'Look up')}
            </button>
          </form>

          {notFoundCode && (
            <div className="photo-draft" role="status">
              <strong>{id ? `Barcode ${notFoundCode} belum ada` : `Barcode ${notFoundCode} not found`}</strong>
              <p>
                {id
                  ? 'Foto tabel Informasi Nilai Gizi di kemasan agar produk ini langsung tersimpan.'
                  : 'Take a photo of the Nutrition Facts table on the pack to save this product.'}
              </p>
              <div className="meal-tools-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ minHeight: 44 }}
                  onClick={() => {
                    setManualCode(notFoundCode);
                    setMode('label');
                  }}
                >
                  <Camera size={16} aria-hidden="true" />
                  {id ? 'Foto Tabel Nilai Gizi' : 'Take Nutrition Facts Photo'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {!product && activeMode === 'label' && (
        <div className="meal-tools-form">
          {labelCameraOpen && (
            <LabelCameraModal
              lang={lang}
              onClose={() => setLabelCameraOpen(false)}
              onCapture={(imageBase64) => {
                setLabelCameraOpen(false);
                void analyzeLabelImage(() => imageBase64);
              }}
              onUpload={() => {
                setLabelCameraOpen(false);
                labelUploadInput.current?.click();
              }}
            />
          )}
          <label>
            {id ? 'Kode barcode kemasan' : 'Package barcode'}
            <input
              className="input"
              type="text"
              inputMode="numeric"
              pattern="[0-9\s\-]*"
              maxLength={18}
              style={{ fontSize: 16, minHeight: 44, border: '1px solid var(--control-border)' }}
              placeholder={id ? 'Angka barcode (8, 12, atau 13 digit)' : 'Barcode digits (8, 12, or 13 digits)'}
              value={notFoundCode ?? manualCode}
              disabled={scanningLabel || saving}
              onChange={(event) => {
                setNotFoundCode(null);
                setManualCode(event.target.value);
                setError('');
              }}
            />
          </label>
          <div className="photo-actions">
            <input
              aria-labelledby={labelCameraInputId}
              aria-hidden="true"
              ref={labelCameraInput}
              className="photo-input"
              type="file"
              accept="image/*"
              capture="environment"
              tabIndex={-1}
              disabled={scanningLabel || saving}
              onChange={handleLabelFile}
            />
            <button
              id={labelCameraInputId}
              type="button"
              className="btn btn-primary"
              style={{ minHeight: 44 }}
              disabled={scanningLabel || saving}
              onClick={() => {
                const valid = parseValidBarcodeDigits(notFoundCode ?? manualCode);
                if (!valid) {
                  setError(id
                    ? 'Masukkan kode barcode 8, 12, atau 13 digit terlebih dahulu.'
                    : 'Enter a valid 8, 12, or 13 digit barcode first.');
                  return;
                }
                if (window.matchMedia('(pointer: fine)').matches && typeof navigator.mediaDevices?.getUserMedia === 'function') {
                  setLabelCameraOpen(true);
                } else {
                  labelCameraInput.current?.click();
                }
              }}
            >
              <Camera size={16} aria-hidden="true" />
              {scanningLabel ? (id ? 'Membaca label…' : 'Reading label…') : (id ? 'Foto Tabel Nilai Gizi' : 'Take Nutrition Facts Photo')}
            </button>
            <input
              id={labelUploadInputId}
              ref={labelUploadInput}
              className="photo-input"
              type="file"
              accept="image/*"
              disabled={scanningLabel || saving}
              onChange={handleLabelFile}
            />
            <label
              className="btn btn-secondary"
              style={{ minHeight: 44 }}
              htmlFor={labelUploadInputId}
            >
              <ImagePlus size={16} aria-hidden="true" />
              {id ? 'Unggah foto label' : 'Upload label photo'}
            </label>
          </div>
          {onModeChange && (
            <button
              type="button"
              className="context-action"
              style={{ minHeight: 44, justifySelf: 'start' }}
              onClick={() => setMode('barcode')}
            >
              {id ? 'Kembali ke scan barcode' : 'Back to barcode scan'}
            </button>
          )}
        </div>
      )}

      {product && activeServing && computedNutrition && (
        <div className="photo-draft">
          <div className="comparison-choice-top">
            <strong>{product.brand ? `${product.name} · ${product.brand}` : product.name}</strong>
            <span className="meal-badge" title={`${product.source} · ${product.code}`}>
              {product.source === 'BPOM-OCR' ? 'BPOM OCR' : (product.source === 'OFF' ? 'OpenFoodFacts' : (id ? 'BPOM / Barcode' : 'Barcode'))}
            </span>
          </div>
          <p className="section-meta">
            {product.servingLabel} · {formatNumber(product.servingGrams, lang)} g
            {product.servingsPerPack ? ` · ${formatNumber(product.servingsPerPack, lang)} ${id ? 'sajian/kemasan' : 'servings/pack'}` : ''}
          </p>

          <div className="choice-chip-grid" role="group" aria-label={id ? 'Pilih takaran saji' : 'Choose serving size'}>
            {servingOptions.map((option) => (
              <button
                key={option.id}
                type="button"
                className={`choice-chip${servingChoice === option.id ? ' active' : ''}`}
                style={{ minHeight: 44 }}
                aria-pressed={servingChoice === option.id}
                disabled={saving}
                onClick={() => {
                  setServingChoice(option.id);
                  setCustomGrams(String(option.grams));
                }}
              >
                {option.label} ({formatNumber(option.grams, lang)} g)
              </button>
            ))}
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
            <span className="section-meta" style={{ margin: 0 }}>{id ? 'Atau isi gram/ml tepat:' : 'Or enter exact g/ml:'}</span>
            <input
              id={barcodeGramsInputId}
              className="input"
              type="number"
              inputMode="decimal"
              min={1}
              max={3000}
              step="any"
              style={{ width: 96, fontSize: 16, minHeight: 40, border: '1px solid var(--control-border)' }}
              value={customGrams}
              disabled={saving}
              onChange={(event) => {
                setCustomGrams(event.target.value);
                setServingChoice('custom');
              }}
            />
          </label>

          <p>
            <strong>{formatNumber(computedNutrition.calories, lang)} {id ? 'kkal' : 'kcal'}</strong> ·{' '}
            {nutrientLabel('protein', computedNutrition.proteinG, lang)} ·{' '}
            {nutrientLabel('carbs', computedNutrition.carbsG, lang)} ·{' '}
            {nutrientLabel('fat', computedNutrition.fatG, lang)} ·{' '}
            {nutrientLabel('fiber', computedNutrition.fiberG, lang)}
            {computedNutrition.sugarG !== undefined && ` · ${nutrientLabel('sugar', computedNutrition.sugarG, lang)}`}
          </p>

          <div className="choice-chip-grid" role="group" aria-label={id ? 'Waktu makan' : 'Meal slot'}>
            {(['auto', 'breakfast', 'lunch', 'dinner', 'snack'] as const).map((slot) => (
              <button
                key={slot}
                type="button"
                className={`choice-chip${mealType === slot ? ' active' : ''}`}
                style={{ minHeight: 44 }}
                aria-pressed={mealType === slot}
                disabled={saving}
                onClick={() => setMealType(slot)}
              >
                {slot === 'auto' ? (id ? 'Otomatis' : 'Auto') : mealLabel(slot, lang)}
              </button>
            ))}
          </div>

          <div className="meal-tools-actions">
            <button
              type="button"
              className="btn btn-primary"
              style={{ minHeight: 44 }}
              disabled={saving}
              onClick={() => void submitProductLog()}
            >
              <Check size={16} aria-hidden="true" />
              {saving ? '…' : (id ? 'Catat makanan' : 'Log meal')}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: 44 }}
              disabled={saving}
              onClick={() => {
                const codeToFix = product.code;
                setProduct(null);
                setNotFoundCode(codeToFix);
                setManualCode(codeToFix);
                setMode('label');
              }}
            >
              <Camera size={16} aria-hidden="true" />
              {id ? 'Salah kalori? Foto tabel gizi' : 'Wrong calories? Scan label'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: 44 }}
              disabled={saving}
              onClick={() => {
                setProduct(null);
                setNotFoundCode(null);
                if (onClose) onClose();
              }}
            >
              <X size={16} aria-hidden="true" />
              {id ? 'Scan lagi' : 'Scan another'}
            </button>
          </div>
        </div>
      )}

      {error && <p role="alert" className="error-banner">{error}</p>}
    </div>
  );
}
