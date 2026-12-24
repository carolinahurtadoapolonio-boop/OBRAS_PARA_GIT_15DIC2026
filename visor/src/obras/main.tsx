import React from 'react';
import { createRoot } from 'react-dom/client';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../styles/institutional-tokens.css';
import './obras-base.css';
import './obras.css';
import App from './App';
import { VistaAdmin } from './Acceso';
import { esVistaAdmin } from './sesionAdmin';

// /OBRAS/admin/ → inicio de sesión y visor con el creador de reportes; /OBRAS/ → visor público.
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {esVistaAdmin() ? <VistaAdmin /> : <App />}
  </React.StrictMode>
);
