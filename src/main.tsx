import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import { Capacitor } from '@capacitor/core'
import { Nodejs } from '@capawesome/capacitor-nodejs'
import { ForegroundService } from '@capawesome-team/capacitor-android-foreground-service'

if (Capacitor.getPlatform() === 'android') {
  // Listen for readiness
  Nodejs.addListener('ready', () => {
    console.log('NodeJS Runtime Ready');
  });

  // Start Foreground Service first (best effort)
  ForegroundService.startForegroundService({
    id: 123,
    title: 'Lucid Music',
    body: 'Local backend is running',
    smallIcon: 'ic_launcher'
  }).then(() => {
    console.log('Foreground Service started successfully');
  }).catch(err => {
    console.warn('Foreground Service failed to start (non-fatal):', err);
  });

  // Start Nodejs (always run)
  Nodejs.start({ script: 'index.js' }).then(() => {
    console.log('NodeJS manually started successfully');
  }).catch(err => {
    console.error('Error starting Nodejs:', err);
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
