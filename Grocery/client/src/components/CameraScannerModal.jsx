import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';

const CAMERA_ERROR_MESSAGE = 'Unable to start the camera. Allow camera permission and open the POS over HTTPS (or localhost).';

function playBarcodeBeep() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      const audioContext = new AudioContextClass();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = 'square';
      oscillator.frequency.setValueAtTime(1850, audioContext.currentTime);
      gain.gain.setValueAtTime(0.08, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.11);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start();
      oscillator.stop(audioContext.currentTime + 0.11);
      oscillator.addEventListener('ended', () => audioContext.close().catch(() => {}), { once: true });
    }
    if (navigator.vibrate) navigator.vibrate(45);
  } catch (error) {
    // Audio and vibration are optional device features.
    console.warn('Barcode beep unavailable:', error);
  }
}

class CameraScannerBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    console.error('Camera scanner render error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="camera-scanner-screen camera-scanner-fallback" role="alert">
          <p>Unable to open the camera. Check camera permission and try again.</p>
          <button type="button" className="camera-screen-close" onClick={this.props.onClose}>×</button>
        </div>
      );
    }
    return this.props.children;
  }
}

function CameraScannerModalContent({ isOpen, onClose, onScanSuccess, cartItems = [] }) {
  const scannerRef = useRef(null);
  const photoInputRef = useRef(null);
  const isScanningRef = useRef(false);
  const hasScannedRef = useRef(false);
  const lastDecodedRef = useRef({ code: '', at: 0 });
  const scanResetTimerRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const onScanSuccessRef = useRef(onScanSuccess);
  const [cameraError, setCameraError] = useState('');
  const [isReadingPhoto, setIsReadingPhoto] = useState(false);
  const [showScannedCart, setShowScannedCart] = useState(false);
  const [scanNotice, setScanNotice] = useState('');
  const [cameraBackdrop, setCameraBackdrop] = useState('');
  const [showCartFlyAnimation, setShowCartFlyAnimation] = useState(false);
  const scanNoticeTimerRef = useRef(null);
  const cameraBackdropTimerRef = useRef(null);
  const cartFlyAnimationTimerRef = useRef(null);

  onCloseRef.current = onClose;
  onScanSuccessRef.current = onScanSuccess;

  useEffect(() => {
    if (!isOpen) return undefined;

    let isActive = true;
    hasScannedRef.current = false;
    lastDecodedRef.current = { code: '', at: 0 };
    setCameraError('');
    setShowScannedCart(false);
    setCameraBackdrop('');
    setShowCartFlyAnimation(false);

    const handleCartItemAdded = () => {
      setScanNotice('Added to cart');
      setShowCartFlyAnimation(true);
      window.clearTimeout(scanNoticeTimerRef.current);
      scanNoticeTimerRef.current = window.setTimeout(() => setScanNotice(''), 1800);
      window.clearTimeout(cartFlyAnimationTimerRef.current);
      cartFlyAnimationTimerRef.current = window.setTimeout(() => setShowCartFlyAnimation(false), 760);
    };
    window.addEventListener('pos-cart-item-added', handleCartItemAdded);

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
            qrbox: { width: 280, height: 280 },
            aspectRatio: 1.777778,
          },
          async (decodedText) => {
            const code = String(decodedText || '').trim();
            const now = Date.now();
            if (!isActive || hasScannedRef.current || !code) return;
            if (lastDecodedRef.current.code === code && now - lastDecodedRef.current.at < 1400) return;
            hasScannedRef.current = true;
            lastDecodedRef.current = { code, at: now };

            try {
              playBarcodeBeep();
              setScanNotice('Adding to cart...');
              window.clearTimeout(scanNoticeTimerRef.current);
              scanNoticeTimerRef.current = window.setTimeout(() => setScanNotice(''), 1800);
              onScanSuccessRef.current(code);
            } catch (error) {
              console.warn('Barcode scan handling failed:', error);
            } finally {
              // Keep the camera running for the next product. The short lock
              // prevents one barcode from being added repeatedly while it is
              // still inside the guide frame.
              scanResetTimerRef.current = window.setTimeout(() => {
                hasScannedRef.current = false;
              }, 350);
            }
          },
          () => {
            // Most frame misses are expected while the barcode is out of focus.
          }
        );

        const captureBackdrop = () => {
          const video = document.querySelector('#camera-reader video');
          if (!video || video.readyState < 2) return;
          const canvas = document.createElement('canvas');
          canvas.width = video.videoWidth || 640;
          canvas.height = video.videoHeight || 360;
          const context = canvas.getContext('2d');
          if (!context) return;
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          setCameraBackdrop(canvas.toDataURL('image/jpeg', 0.35));
        };
        cameraBackdropTimerRef.current = window.setInterval(captureBackdrop, 250);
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
      window.clearTimeout(scanResetTimerRef.current);
      window.clearTimeout(scanNoticeTimerRef.current);
      window.clearTimeout(cartFlyAnimationTimerRef.current);
      window.clearInterval(cameraBackdropTimerRef.current);
      window.removeEventListener('pos-cart-item-added', handleCartItemAdded);
      cameraBackdropTimerRef.current = null;
      setCameraBackdrop('');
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
      playBarcodeBeep();
      setScanNotice('Adding to cart...');
      window.clearTimeout(scanNoticeTimerRef.current);
      scanNoticeTimerRef.current = window.setTimeout(() => setScanNotice(''), 1800);
      onScanSuccessRef.current(decodedText);
      window.setTimeout(() => onCloseRef.current(), 760);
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
    <div className="camera-scanner-screen" role="dialog" aria-modal="true" aria-label="Barcode camera scanner">
      <div className="camera-scanner-container">
        {cameraBackdrop && (
          <div
            className="camera-scanner-backdrop"
            aria-hidden="true"
            style={{ backgroundImage: `url("${cameraBackdrop}")` }}
          />
        )}
        <div id="camera-reader"></div>
        <div className="camera-scan-blur camera-scan-blur-top" aria-hidden="true"></div>
        <div className="camera-scan-blur camera-scan-blur-bottom" aria-hidden="true"></div>
        <div className="camera-scan-blur camera-scan-blur-left" aria-hidden="true"></div>
        <div className="camera-scan-blur camera-scan-blur-right" aria-hidden="true"></div>
        <div id="camera-photo-reader" className="camera-photo-reader" aria-hidden="true"></div>
        {scanNotice && <div className="camera-scan-notice" role="status">✓ {scanNotice}</div>}
        {showCartFlyAnimation && (
          <div className="camera-cart-fly" aria-hidden="true">
            <span className="camera-cart-fly-product">
              <svg viewBox="0 0 24 24"><path d="m7 8 5-4 5 4v10H7V8Zm3 10v-5h4v5M5 8h14" /></svg>
            </span>
            <span className="camera-cart-fly-cart">
              <svg viewBox="0 0 24 24"><path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 1.9-1.4L21 8H6M10 20a1 1 0 1 1-2 0 1 1 0 0 1 2 0Zm9 0a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z" /></svg>
            </span>
          </div>
        )}
        {showScannedCart && (
          <aside className="camera-scanned-cart" aria-label="Scanned products">
            <div className="camera-scanned-cart-header">
              <strong>Scanned products</strong>
              <span>{cartItems.length} item{cartItems.length === 1 ? '' : 's'}</span>
            </div>
            {cartItems.length === 0 ? (
              <p>No products scanned yet.</p>
            ) : (
              cartItems.map((item) => (
                <div className="camera-scanned-cart-row" key={item.id}>
                  <span>{item.name}</span>
                  <b>×{item.quantity}</b>
                </div>
              ))
            )}
          </aside>
        )}
        <div className="camera-scan-guide" aria-hidden="true">
          <div className="camera-scan-guide-frame"></div>
        </div>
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
        {cameraError && (
          <button
            type="button"
            className="camera-photo-button"
            onClick={() => photoInputRef.current?.click()}
            disabled={isReadingPhoto}
          >
            {isReadingPhoto ? 'Reading photo...' : 'Take barcode photo instead'}
          </button>
        )}
        <div className="camera-guide-box">Point the rear camera at the product barcode.</div>
      </div>
      <button type="button" className="camera-screen-close" onClick={onClose} aria-label="Close camera">×</button>
    </div>
  );
}

export default function CameraScannerModal(props) {
  if (!props.isOpen) return null;
  return (
    <CameraScannerBoundary onClose={props.onClose}>
      <CameraScannerModalContent {...props} />
    </CameraScannerBoundary>
  );
}
