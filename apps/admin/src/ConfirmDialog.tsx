import { useEffect, useId, useRef } from "react";

export default function ConfirmDialog({ title, onConfirm, onCancel }: { title: string; onConfirm: () => void; onCancel: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onCancel(); }}>
      <h2 id={id}>{title}</h2>
      <div className="row">
        <button type="button" onClick={onConfirm}>Delete</button>
        <button type="button" className="secondary" onClick={onCancel}>Cancel</button>
      </div>
    </dialog>
  );
}
