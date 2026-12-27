import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import './index.css'
import App from './App.tsx'

const DemoBanner = import.meta.env.VITE_DEMO === 'true' ? lazy(() => import('./demo/DemoBanner')) : null

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {DemoBanner && <Suspense fallback={null}><DemoBanner /></Suspense>}
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
