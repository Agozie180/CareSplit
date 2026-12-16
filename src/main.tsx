import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import Home from './Home';
import './style.css';
import '@fontsource-variable/geist/wght.css';
import '@fontsource-variable/geist-mono/wght.css';
import './visual.css';
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {new URLSearchParams(location.search).has('plan') ||
    new URLSearchParams(location.search).has('demo') ||
    new URLSearchParams(location.search).has('new') ? (
      <App />
    ) : (
      <Home />
    )}
  </React.StrictMode>,
);
