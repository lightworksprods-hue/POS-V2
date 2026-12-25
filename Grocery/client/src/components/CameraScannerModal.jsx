import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';

const CAMERA_ERROR_MESSAGE = 'Unable to start the camera. Allow camera permission and open the POS over HTTPS (or localhost).';

export default function CameraScannerModal({ isOpen, onClose, onScanSuccess }) {
  const scannerRef = useRef(null);
  const photoInputRef = useRef(null);
  const isScanningRef = useRef(false);
  const hasScannedRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const onScanSuccessRef = useRef(onScanSuccess);
  const [cameraError, setCameraError] = useState('');
  const [isReadingPhoto, setIsReadingPhoto] = useState(false);

  onCloseRef.current = onClose;
  onScanSuccessRef.current = onScanSuccess;

  useEffect(() => {
    if (!isOpen) return undefined;

    let isActive = true;
    hasScannedRef.current = false;
    setCameraError('');

    const startCamera = async () => {
      try {
        const scanner = new Html5Qrcode('camera-reader', {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
          ],
        });
        scannerRef.current = scanner;
        isScanningRef.current = true;

        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 280, height: 160 },
            aspectRatio: 1.777778,
          },
          async (decodedText) => {
            if (!isActive || hasScannedRef.current || !decodedText) return;
            hasScannedRef.current = true;

            try {
              if (isScanningRef.current) {
                await scanner.stop();
                isScanningRef.current = false;
              }
              await scanner.clear();
            } catch (error) {
              console.warn('Camera scanner cleanup failed:', error);
            } finally {
              scannerRef.current = null;
              onScanSuccessRef.current(decodedText);
              onCloseRef.current();
            }
          },
          () => {
            // Most frame misses are expected while the barcode is out of focus.
          }
        );
      } catch (error) {
        if (!isActive) return;
        console.error('Camera scanner init error:', error);
        isScanningRef.current = false;
        setCameraError(CAMERA_ERROR_MESSAGE);
      }
    };

    startCamera();

    return () => {
      isActive = false;
      const scanner = scannerRef.current;
      scannerRef.current = null;
      isScanningRef.current = false;

      if (scanner) {
        scanner.stop()
          .catch(() => {})
          .finally(() => scanner.clear().catch(() => {}));
      }
    };
  }, [isOpen]);

  const handlePhotoCapture = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setIsReadingPhoto(true);
    setCameraError('Reading barcode photo...');
    let photoScanner = null;
    try {
      if (scannerRef.current) {
        await scannerRef.current.stop().catch(() => {});
        await scannerRef.current.clear().catch(() => {});
        scannerRef.current = null;
        isScanningRef.current = false;
      }

      photoScanner = new Html5Qrcode('camera-photo-reader', {
        formatsToSupport: [
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.UPC_E,
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
        ],
      });

      const decodedText = String(await photoScanner.scanFile(file, false)).trim();
      if (!decodedText) throw new Error('Empty barcode result');
      setCameraError(`Barcode found: ${decodedText}`);
      await photoScanner.clear().catch(() => {});
      onScanSuccessRef.current(decodedText);
      onCloseRef.current();
    } catch (error) {
      console.warn('Barcode photo scan failed:', error);
      setCameraError('Barcode was not clear. Take another photo with the barcode in focus.');
      await photoScanner?.clear().catch(() => {});
    } finally {
      setIsReadingPhoto(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="camera-scanner-title">
      <div className="modal-dialog camera-scanner-modal">
        <div className="modal-header">
          <h2 id="camera-scanner-title" className="modal-title">Scan Barcode with Camera</h2>
          <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Close camera">
            &times;
          </button>
        </div>
        <div className="modal-body">
          <div className="camera-scanner-container">
            <div id="camera-reader"></div>
            <div id="camera-photo-reader" className="camera-photo-reader" aria-hidden="true"></div>
            {cameraError && <p className="camera-scanner-error" role="alert">{cameraError}</p>}
            <input
              ref={photoInputRef}
              className="camera-photo-input"
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoCapture}
              aria-label="Take a barcode photo"
            />
            <button
              type="button"
              className="camera-photo-button"
              onClick={() => photoInputRef.current?.click()}
              disabled={isReadingPhoto}
            >
              {isReadingPhoto ? 'Reading photo...' : 'Take barcode photo instead'}
            </button>
            <div className="camera-guide-box">Point the rear camera at the product barcode.</div>
          </div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Close Camera</button>
        </div>
      </div>
    </div>
  );
}
