import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import ServerApp from './ServerApp.jsx';
import './styles/variables.css';
import './styles/global.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {import.meta.env.VITE_DEMO_MODE === 'true' ? <App /> : <ServerApp />}
  </React.StrictMode>
);
