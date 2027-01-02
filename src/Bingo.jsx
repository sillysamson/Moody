import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// centre-crop to 3:4, small enough for localStorage
async function crop(file) {
  const img = await createImageBitmap(file), w = Math.min(img.width, img.height * 0.75), h = w / 0.75;
  const c = Object.assign(document.createElement('canvas'), { width: 450, height: 600 });
  c.getContext('2d').drawImage(img, (img.width - w) / 2, (img.height - h) / 2, w, h, 0, 0, 450, 600);
  img.close();
  return c.toDataURL('image/jpeg', 0.8);
}

// same full-screen modal behaviour as the mood check-in: slides up, drag the header down or swipe back to close
export default function Bingo({ s, up, onDone, closeRef, zoom, GCircle }) {
  const root = useRef(), scrim = useRef(), pull = useRef(null), closing = useRef(false);
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  useLayoutEffect(() => {
    zoom(true);
    if (still()) return;
    root.current.animate([{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], { duration: 520, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' });
    scrim.current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360 });
  }, []);
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    zoom(false);
    if (still()) return onDone();
    const from = getComputedStyle(root.current).transform;
    scrim.current.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' });
    root.current.animate([{ transform: from === 'none' ? 'translateY(0)' : from }, { transform: 'translateY(100%)' }], { duration: 340, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }).finished.then(onDone, onDone);
  };
  closeRef.current = close;
  const pdown = (e) => { if (e.target.closest('button')) return; pull.current = { y: e.clientY, dy: 0 }; e.currentTarget.setPointerCapture(e.pointerId); };
  const pmove = (e) => { const p = pull.current; if (p) { p.dy = Math.max(0, e.clientY - p.y); root.current.style.transform = `translateY(${p.dy}px)`; } };
  const pup = () => { const p = pull.current; pull.current = null; if (!p) return; if (p.dy > 120) close(); else root.current.style.transform = ''; };
  const now = new Date(), year = now.getFullYear() + (now.getMonth() === 11 ? 1 : 0); // December plans next year
  const [open, setOpen] = useState(null);
  const cells = s.bingo?.[year] || [];
  const set = (i, patch) => up((x) => { const l = [...(x.bingo?.[year] || [])]; l[i] = { ...l[i], ...patch }; return { ...x, bingo: { ...x.bingo, [year]: l } }; });
  const c = cells[open] || {};
  const from = useRef();
  const grow = (el) => {
    const a = from.current;
    if (!el || !a) return;
    from.current = null;
    const r = el.getBoundingClientRect();
    el.animate([{ transform: `translate(${a.left + a.width / 2 - r.left - r.width / 2}px, ${a.top + a.height / 2 - r.top - r.height / 2}px) scale(${a.width / r.width})`, opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' });
  };
  const attach = async (e) => {
    const input = e.target, f = input.files[0], i = open;
    if (!f) return;
    try { set(i, { img: await crop(f) }); } catch { window.alert('That image could not be read'); }
    input.value = ''; // lets the same file be picked again
  };
  return createPortal(
    <>
    <div className="mscrim" ref={scrim} onClick={close} />
    <div className="mmodal bingofull" ref={root} role="dialog" aria-modal="true" aria-label={`Bingo ${year}`}>
      <div className="mhead" onPointerDown={pdown} onPointerMove={pmove} onPointerUp={pup} onPointerCancel={pup}>
        <i className="mgrab" aria-hidden="true" />
        <GCircle icon="x" label="Close" onClick={close} />
        <h1>Bingo {year}</h1>
      </div>
      <div className="bingo">
        {Array.from({ length: 25 }, (_, i) => (
          <button key={i} aria-label={cells[i]?.title || `Empty cell ${i + 1}`} className={cells[i]?.done ? 'done' : ''} onClick={(e) => { from.current = e.currentTarget.getBoundingClientRect(); setOpen(i); }}>
            {cells[i]?.img && <img src={cells[i].img} alt="" />}<span>{cells[i]?.title || '+'}</span>
          </button>
        ))}
      </div>
      {open !== null && createPortal(
        <div className="bdlg" onClick={(e) => e.target === e.currentTarget && setOpen(null)}>
          <div ref={grow}>
            {c.img && <img src={c.img} alt={c.title || ''} />}
            <input placeholder="Title" value={c.title || ''} onChange={(e) => set(open, { title: e.target.value })} />
            <textarea placeholder="Description" rows={3} value={c.desc || ''} onChange={(e) => set(open, { desc: e.target.value })} />
            <label className="btn">{c.img ? 'Change image' : 'Add image'}<input type="file" accept="image/*" hidden onChange={attach} /></label>
            <button className="btn" onClick={() => set(open, { done: !c.done })}>{c.done ? 'Done ✓' : 'Mark done'}</button>
            <button className="btn" onClick={() => setOpen(null)}>Back to board</button>
          </div>
        </div>, document.body)}
    </div>
    </>, document.body);
}
