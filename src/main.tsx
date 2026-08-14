import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import './app/styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if('serviceWorker'in navigator)window.addEventListener('load',()=>void navigator.serviceWorker.register('/sw.js'))
if(navigator.storage?.persist)void navigator.storage.persist()
