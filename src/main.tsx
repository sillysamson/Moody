import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { savedTheme } from './store';
import { STAMP } from './version';
import { initSquircle } from './squircle';
import './styles.css';

const sys = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light', th = savedTheme();
document.documentElement.dataset.theme = th === 'system' ? sys : th;
document.body.classList.add('splash');
const editable = (e: Event) => e.target instanceof Element && e.target.closest('input, textarea');
document.addEventListener('contextmenu', (e) => { if (!editable(e)) e.preventDefault(); });
document.addEventListener('selectstart', (e) => { if (!editable(e)) e.preventDefault(); });

// If something ever throws while rendering, show what happened (and which build this is) instead of a blank screen.
class Boundary extends Component<{ children: ReactNode }, { err: unknown }> {
  state: { err: unknown } = { err: null };
  static getDerivedStateFromError(err: unknown) { return { err }; }
  componentDidCatch(err: unknown) { console.error('Moodys crashed', err); }
  render() {
    if (!this.state.err) return this.props.children;
    const e = this.state.err;
    return (
      <div role="alert" style={{ padding: 24, color: 'var(--text)', background: 'var(--bg)', minHeight: '100dvh', font: '16px/1.45 system-ui, sans-serif' }}>
        <h2 style={{ margin: '24px 0 8px' }}>Something went wrong</h2>
        <p style={{ opacity: 0.7 }}>Moodys {STAMP}</p>
        <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, opacity: 0.8 }}>{String((e instanceof Error && e.stack) || e).slice(0, 900)}</pre>
        <p><button onClick={() => location.reload()} style={{ padding: '12px 20px', borderRadius: 14, background: '#0a6cff', color: '#fff' }}>Reload</button></p>
        <p><button onClick={() => { if (confirm('Delete all Moodys data on this device?')) { localStorage.clear(); location.reload(); } }} style={{ padding: '12px 20px', borderRadius: 14, background: 'rgba(128,128,128,.25)', color: 'inherit' }}>Reset app data</button></p>
      </div>
    );
  }
}
createRoot(document.getElementById('root')!).render(<Boundary><App /></Boundary>);
initSquircle();
