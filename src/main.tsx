import React from 'react';
import ReactDOM from 'react-dom/client';
import AuthGate from './AuthGate';
import UpdateBanner from './UpdateBanner';
import 'leaflet/dist/leaflet.css';
import './style.css';
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><AuthGate /><UpdateBanner /></React.StrictMode>);
