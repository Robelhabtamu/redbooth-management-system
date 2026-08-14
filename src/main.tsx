import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import './app/styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

window.addEventListener('load', () => {
  if ('serviceWorker' in navigator) void navigator.serviceWorker.getRegistrations().then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())))
  if ('caches' in window) void caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('redbooth-shell-')).map((key) => caches.delete(key))))
  if ('indexedDB' in window) indexedDB.deleteDatabase('redbooth-offline')
})
