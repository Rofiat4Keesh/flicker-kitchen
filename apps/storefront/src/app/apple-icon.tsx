import { ImageResponse } from 'next/og';

// Branded home-screen icon (PNG), drawn from the FLICKER flame mark. Uses Next.js' built-in image generator.
export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0F2D3A' }}>
        <svg width="112" height="112" viewBox="0 0 32 32">
          <path fill="#FF7A00" d="M6 30C6 18 10 9.5 23 3.5c-1.7 3.6-3.3 6-6.4 8.2C13.4 14 12.4 18 12.4 30Z" />
          <path fill="#FF7A00" d="M13.2 19.2c3.2-3.9 8-5.4 13.6-5.4-2 4.2-6.4 6.6-13.6 7.4Z" />
        </svg>
      </div>
    ),
    size,
  );
}
