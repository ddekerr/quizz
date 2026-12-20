import { useMemo } from 'react';
import { qrMatrix } from '../qr';

const QUIET_ZONE = 4;

/** QR-код у вигляді SVG. Завжди чорним по білому з тихою зоною, незалежно від теми, щоб його зчитували. */
export function QrCode(props: { text: string; size?: number | string; label?: string }) {
  const matrix = useMemo(() => {
    try {
      return qrMatrix(props.text);
    } catch {
      return null;
    }
  }, [props.text]);

  if (!matrix) return <div className="error">Не вдалося створити QR-код для цієї адреси</div>;

  const total = matrix.length + QUIET_ZONE * 2;
  let path = '';
  matrix.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) path += `M${x + QUIET_ZONE} ${y + QUIET_ZONE}h1v1h-1z`;
    }),
  );
  const size = props.size ?? 320;

  return (
    <svg
      viewBox={`0 0 ${total} ${total}`}
      role="img"
      aria-label={props.label ?? 'QR-код'}
      shapeRendering="crispEdges"
      style={{ width: size, height: size, maxWidth: '100%', display: 'block', background: '#fff', borderRadius: 12 }}
    >
      <rect width={total} height={total} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
