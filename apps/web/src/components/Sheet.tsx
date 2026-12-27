"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Modal dialog. It is mounted only while open. */
export function Sheet({
  children,
  onClose,
  title,
}: {
  children: ReactNode;
  onClose: () => void;
  title: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      className="sheet"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      ref={ref}
    >
      <div className="sheet-body">
        <header>
          <h2>{title}</h2>
          <button aria-label="닫기" className="icon" onClick={onClose} type="button">
            ✕
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
