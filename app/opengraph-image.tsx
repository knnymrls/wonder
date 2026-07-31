import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ImageResponse } from 'next/og'

export const alt = 'Wonder'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

// The brand "sunset" gradient (same as the landing hero).
const SUNSET =
  'linear-gradient(180deg, #5f9bff 0%, #a8b6ff 25%, #cbb8ff 50%, #f4b8e7 75%, #ffd8be 87.5%, #fff7f2 100%)'

const CLOUD =
  'M15.9609 0C18.6858 7.13986e-05 20.9785 0.772184 22.6279 2.36035C24.0746 3.75692 24.9171 5.6838 25.1875 7.99023C26.6708 8.18609 27.9433 8.7735 28.8857 9.79004C30.0223 11.0163 30.5479 12.7223 30.5479 14.7012C30.5478 16.9244 29.8629 18.6808 28.7197 20.0312C27.5941 21.3596 26.0821 22.228 24.5225 22.7998C21.4265 23.934 17.8788 24 15.9629 24C14.0385 24.0004 10.15 23.9171 6.71582 22.6582C4.98817 22.0253 3.30519 21.0723 2.05078 19.6191C0.776435 18.1445 4.33912e-05 16.2219 0 13.7764C0 11.2586 0.678264 9.13307 2.10938 7.63184C3.40781 6.27232 5.20625 5.55057 7.33594 5.42188C7.64396 4.59 8.05438 3.83852 8.56543 3.17773C8.57523 3.16506 8.58485 3.15225 8.59473 3.13965C8.65601 3.06142 8.71906 2.9848 8.7832 2.90918C8.79078 2.90025 8.79805 2.89073 8.80566 2.88184H8.80664C9.22515 2.39314 9.70279 1.95884 10.2412 1.58594C11.782 0.517283 13.7291 0 15.9609 0ZM10.8271 8.09375C10.3033 8.21815 9.96761 8.53483 9.68555 9.00586C8.94233 10.2477 8.84042 11.9952 9.14453 13.3965C9.3119 14.1667 9.68432 15.0847 10.3496 15.5215C10.6279 15.7043 10.8701 15.7413 11.1895 15.7139C11.6807 15.6024 12.0633 15.2508 12.3213 14.8096C13.0698 13.5299 13.1691 11.8563 12.8711 10.4189C12.6642 9.42107 12.0108 7.96694 10.8271 8.09375ZM19.3623 8.09375C18.8385 8.21814 18.5028 8.53489 18.2207 9.00586C17.4775 10.2477 17.3756 11.9952 17.6797 13.3965C17.8471 14.1668 18.2194 15.0847 18.8848 15.5215C19.1629 15.7042 19.4044 15.7412 19.7236 15.7139C20.2151 15.6025 20.5984 15.2509 20.8564 14.8096C21.605 13.5298 21.7033 11.8563 21.4053 10.4189C21.1984 9.42113 20.5458 7.96713 19.3623 8.09375Z'

export default async function OpengraphImage() {
  const font = await readFile(join(process.cwd(), 'app/google-sans-700.ttf'))

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 32,
          background: SUNSET,
          fontFamily: 'Google Sans',
        }}
      >
        <svg
          width="184"
          height="145"
          viewBox="0 0 30.5479 24"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            fill="#ffffff"
            fillRule="evenodd"
            clipRule="evenodd"
            d={CLOUD}
          />
        </svg>
        <div
          style={{
            fontSize: 200,
            fontWeight: 700,
            color: '#ffffff',
            letterSpacing: -8,
          }}
        >
          Wonder
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [{ name: 'Google Sans', data: font, weight: 700, style: 'normal' }],
    },
  )
}
