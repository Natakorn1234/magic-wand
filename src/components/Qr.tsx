import QRCode from "qrcode";

const QUIET_ZONE = 3;

/** วาด QR เป็น SVG จึงคมทุกขนาดจอ */
export function Qr({ text, label }: { text: string; label: string }) {
  if (!text) return <div className="qr" />;

  const { size, data } = QRCode.create(text).modules;
  let path = "";
  data.forEach((dark, i) => {
    if (dark) path += `M${i % size} ${Math.floor(i / size)}h1v1h-1z`;
  });
  const side = size + QUIET_ZONE * 2;

  return (
    <svg
      className="qr"
      viewBox={`${-QUIET_ZONE} ${-QUIET_ZONE} ${side} ${side}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={label}
    >
      <path d={path} />
    </svg>
  );
}
