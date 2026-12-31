import '@fontsource-variable/hanken-grotesk';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

// Monitors and floor lettering are drawn on canvases, which only use a font that has loaded.
await document.fonts.load('800 40px "Hanken Grotesk Variable"').catch(() => []);

createRoot(document.getElementById('root')!).render(<App />);
