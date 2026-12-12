import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './styles/index.css';
import { BASE } from './lib/base';
import { adoptHandedPass } from './lib/handoff';
import { watchForStaleBuild } from './lib/staleBuild';

// an open tab from before the latest publish reloads instead of waiting on files that are gone
watchForStaleBuild();

// A guest forwarded from an old address (vistafarwell.in, the embarko link) brings their pass along
// in the #fragment, which browsers never send to any server. Keep it and clean the address.
adoptHandedPass();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter basename={BASE.replace(/\/$/, '')}>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
