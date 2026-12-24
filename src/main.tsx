import '@fontsource-variable/archivo/standard.css';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/base.css';

// Dos aplicaciones independientes: el móvil no descarga el motor 3D ni la TV el detector.
const Tv = lazy(() => import('./tv/TvApp'));
const Phone = lazy(() => import('./mobile/PhoneApp'));
const Viewer = lazy(() => import('./cast/Viewer'));
const isPhone = location.pathname.startsWith('/movil');
document.documentElement.classList.add(isPhone ? 'phone' : 'tv');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={<div className="boot">KhameBox Fitness</div>}>{isPhone ? <Phone /> : location.pathname === '/ver' ? <Viewer /> : <Tv />}</Suspense>
  </StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext && !('KhameNative' in window)) {
  navigator.serviceWorker.register('/sw.js').catch(() => {}); // con certificado autofirmado no se permite
}
