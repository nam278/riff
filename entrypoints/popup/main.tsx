import React from 'react';
import ReactDOM from 'react-dom/client';

import App from '@/app/popup/App';
import { applyInitialTheme } from '@/app/sidepanel/apply-theme';

import '@/app/sidepanel/fonts.css';
import '@/app/sidepanel/style.css';
import './popup.css';

applyInitialTheme();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
