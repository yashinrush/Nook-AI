import "./legacyKeys"; // must stay first: renames pre-rebrand storage keys
import React from 'react'
import ReactDOM from 'react-dom/client'
import Dock from './Dock'
import './Dock.css'

document.addEventListener('contextmenu', (e) => e.preventDefault());

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <Dock />
  </React.StrictMode>,
)
