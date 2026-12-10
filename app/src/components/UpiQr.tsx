import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { brand } from '../styles/tokens';

/** A real, scannable UPI QR code for a upi://pay intent. */
export default function UpiQr({ value, label }: { value: string; label?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    QRCode.toDataURL(value, { margin: 1, width: 240, color: { dark: brand.navy, light: '#FFFFFF' } }).then(setSrc).catch(() => setSrc(null));
  }, [value]);
  return (
    <div className="p-3 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant" aria-label={label}>
      {src ? <img src={src} width={160} height={160} alt={label || 'UPI QR code'} /> : <div className="w-[160px] h-[160px] animate-pulse bg-light-surface-container" />}
    </div>
  );
}
