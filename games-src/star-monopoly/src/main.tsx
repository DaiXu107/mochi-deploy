import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router'
import './index.css'
import App from './App.tsx'

// 子目录部署适配：背景图走 BASE_URL（原写在 index.css 里的 /assets/nebula.jpg 是绝对路径）
document.body.style.backgroundImage = `url(${import.meta.env.BASE_URL}assets/nebula.jpg)`
document.body.style.backgroundSize = 'cover'
document.body.style.backgroundPosition = 'center'
document.body.style.backgroundAttachment = 'fixed'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
)
