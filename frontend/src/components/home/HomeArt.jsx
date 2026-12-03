import { useId } from 'react';
import Icon from '../common/Icon';
import './HomeArt.css';

// Hiasan beranda: orbit dan gelembung ikon di sekitar maskot, botol produk, dan ilustrasi tips.
// Semua dekoratif (aria-hidden), informasinya ada di teks kartu.

export const HeroOrbit = ({ children }) => {
  const clipId = useId();
  return (
    <div className="hero-orbit">
      <svg className="hero-orbit-ring is-back" viewBox="0 0 400 400" aria-hidden="true">
        <g transform="rotate(-14 200 215)">
          <ellipse cx="200" cy="215" rx="196" ry="62" />
        </g>
      </svg>
      <div className="hero-orbit-face">{children}</div>
      {/* Separuh depan orbit digambar di atas wajah, jadi wajah tampak dikelilingi cincin */}
      <svg className="hero-orbit-ring is-front" viewBox="0 0 400 400" aria-hidden="true">
        <defs>
          <clipPath id={clipId}>
            <rect x="0" y="215" width="400" height="200" />
          </clipPath>
        </defs>
        <g transform="rotate(-14 200 215)">
          <ellipse cx="200" cy="215" rx="196" ry="62" clipPath={`url(#${clipId})`} />
        </g>
      </svg>

      <span className="hero-bubble is-tube" aria-hidden="true">
        <Icon name="tube" size={30} />
      </span>
      <span className="hero-bubble is-shield" aria-hidden="true">
        <Icon name="shield" size={30} />
      </span>
      <span className="hero-bubble is-heart" aria-hidden="true">
        <Icon name="heart" size={26} filled />
      </span>

      <Icon name="sparkle" size={26} filled className="hero-sparkle is-a" />
      <Icon name="sparkle" size={18} filled className="hero-sparkle is-b" />
      <Icon name="sparkle" size={30} filled className="hero-sparkle is-c" />
    </div>
  );
};

// Bentuk dan warna per kategori produk (database belum punya foto produk)
const BOTTLES = {
  cleanser: { shape: 'tube', body: '#F9D0DC', cap: '#E23E7A' },
  toner: { shape: 'bottle', body: '#DCEBFA', cap: '#5B8DC9' },
  serum: { shape: 'dropper', body: '#F4A9BF', cap: '#C42363' },
  moisturizer: { shape: 'jar', body: '#FDE8EE', cap: '#E23E7A' },
  sunscreen: { shape: 'tube', body: '#FFD27A', cap: '#F08A24' },
  mask: { shape: 'jar', body: '#D9F0E3', cap: '#2E7D4F' },
  exfoliant: { shape: 'bottle', body: '#EBDDF7', cap: '#8A5BC4' },
};

export const ProductArt = ({ category }) => {
  const { shape, body, cap } = BOTTLES[category] ?? BOTTLES.moisturizer;
  return (
    <svg className="product-art" viewBox="0 0 64 80" aria-hidden="true">
      <ellipse cx="32" cy="75" rx="20" ry="3" fill="rgba(196,35,99,0.12)" />
      {shape === 'tube' && (
        <>
          <path d="M18 8h28l-4 54H22L18 8Z" fill={body} />
          <rect x="24" y="62" width="16" height="12" rx="3" fill={cap} />
          <rect x="24" y="24" width="16" height="16" rx="3" fill="#fff" opacity="0.7" />
        </>
      )}
      {shape === 'bottle' && (
        <>
          <rect x="26" y="6" width="12" height="12" rx="3" fill={cap} />
          <rect x="18" y="18" width="28" height="56" rx="8" fill={body} />
          <rect x="23" y="34" width="18" height="18" rx="3" fill="#fff" opacity="0.7" />
        </>
      )}
      {shape === 'dropper' && (
        <>
          <ellipse cx="32" cy="8" rx="6" ry="6" fill={cap} />
          <rect x="28" y="12" width="8" height="12" rx="2" fill={cap} />
          <path d="M20 30c0-4 3-6 6-6h12c3 0 6 2 6 6v38a6 6 0 0 1-6 6H26a6 6 0 0 1-6-6V30Z" fill={body} />
          <rect x="24" y="40" width="16" height="16" rx="3" fill="#fff" opacity="0.7" />
        </>
      )}
      {shape === 'jar' && (
        <>
          <rect x="12" y="34" width="40" height="12" rx="4" fill={cap} />
          <rect x="14" y="44" width="36" height="30" rx="7" fill={body} />
          <rect x="22" y="52" width="20" height="12" rx="3" fill="#fff" opacity="0.7" />
        </>
      )}
    </svg>
  );
};

export const TipArt = () => (
  <svg className="tip-art" viewBox="0 0 220 170" aria-hidden="true">
    {/* daun */}
    <path d="M30 150c-6-34 12-60 44-66-4 30-18 52-44 66Z" fill="#9CCB9F" />
    <path d="M36 146c10-20 22-34 36-58" stroke="#6FA875" strokeWidth="2" fill="none" />
    <path d="M182 150c10-30-2-58-30-70 0 30 10 52 30 70Z" fill="#9CCB9F" />
    {/* tube */}
    <g transform="rotate(14 160 90)">
      <path d="M136 22h44l-6 98h-32l-6-98Z" fill="#F9D0DC" />
      <rect x="144" y="120" width="28" height="22" rx="5" fill="#F4A9BF" />
      <rect x="146" y="50" width="22" height="30" rx="4" fill="#fff" opacity="0.7" />
    </g>
    {/* jar krim */}
    <ellipse cx="96" cy="88" rx="44" ry="14" fill="#FFFFFF" />
    <path d="M58 86c8-22 70-22 78 0" fill="#FFFFFF" />
    <path d="M78 74c10-12 28-12 36 0" fill="none" stroke="#F9D0DC" strokeWidth="3" strokeLinecap="round" />
    <rect x="50" y="94" width="92" height="56" rx="14" fill="#F4A9BF" />
    <rect x="50" y="94" width="92" height="12" rx="6" fill="#E23E7A" opacity="0.35" />
    <rect x="72" y="114" width="48" height="20" rx="5" fill="#fff" opacity="0.6" />
    {/* hati kecil */}
    <path
      d="M40 40s-12-7-12-15a6.5 6.5 0 0 1 12-3.5 6.5 6.5 0 0 1 12 3.5c0 8-12 15-12 15Z"
      fill="none"
      stroke="#E23E7A"
      strokeWidth="2.5"
      strokeLinejoin="round"
    />
    <path d="M196 30s-7-4-7-9a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 5-7 9-7 9Z" fill="#F4A9BF" />
  </svg>
);
