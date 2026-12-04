import React from 'react';
import { createRoot } from 'react-dom/client';
import { brand } from '../brand.config';
import App from './App';
import './styles.css';

// Turn brand.config.ts into CSS variables, so the whole theme follows the config.
const root = document.documentElement;
Object.entries(brand.colors).forEach(([k, v]) => root.style.setProperty(`--${k}`, v));
Object.entries(brand.fonts).forEach(([k, v]) => root.style.setProperty(`--font-${k}`, v));
document.title = `${brand.name} · ${brand.tagline}`;
document.querySelector('link[rel=icon]')?.setAttribute('href', brand.favicon);

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(() => {});
