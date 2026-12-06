"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X, ArrowUpRight, SearchX, Check, Clock3, AlertTriangle } from "lucide-react";
import type { Lecturer, Status } from "./data";

export function Avatar({ person, small = false }: { person: Lecturer; small?: boolean }) {
  return <span className={`avatar tone-${person.color} ${small ? "avatar-small" : ""}`} aria-hidden="true">{person.initials}</span>;
}
export function StatusChip({ status }: { status: Status }) {
  const Icon = status === "Đã duyệt" ? Check : status === "Chờ" ? Clock3 : AlertTriangle;
  return <span className={`status-chip ${status === "Đã duyệt" ? "success" : status === "Chờ" ? "warning" : "danger"}`}><Icon size={12} />{status}</span>;
}
export function CardHeading({ eyebrow, title, action, onAction }: { eyebrow?: string; title: string; action?: string; onAction?: () => void }) {
  return <div className="card-heading"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2>{title}</h2></div>{action && <button className="text-button" onClick={onAction}>{action}<ArrowUpRight size={15} /></button>}</div>;
}
export function EmptyState({ title = "Không tìm thấy kết quả", description = "Thử từ khóa khác hoặc điều chỉnh bộ lọc.", onReset }: { title?: string; description?: string; onReset?: () => void }) {
  return <div className="empty-state"><span className="empty-icon"><SearchX size={28} /></span><h3>{title}</h3><p>{description}</p>{onReset && <button className="button secondary" onClick={onReset}>Xóa bộ lọc</button>}</div>;
}
export function LoadingSkeleton() {
  return <div className="loading-layout" role="status" aria-label="Đang tải dữ liệu"><span className="sr-only">Đang tải dữ liệu…</span><div className="skeleton skeleton-banner" /><div className="skeleton-grid">{[1,2,3,4].map(i => <div className="skeleton skeleton-kpi" key={i} />)}</div><div className="skeleton skeleton-body" /></div>;
}

export function Overlay({ title, children, onClose, drawer = false, className = "" }: { title: string; children: ReactNode; onClose: () => void; drawer?: boolean; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const panel = ref.current;
    const selectors = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], textarea, [tabindex="0"]';
    const focusable = () => Array.from(panel?.querySelectorAll<HTMLElement>(selectors) ?? []).filter(el => el.getClientRects().length > 0);
    (panel?.querySelector<HTMLElement>('[data-autofocus]') ?? focusable()[0] ?? panel)?.focus();
    function keydown(event: KeyboardEvent) {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeRef.current(); }
      if (event.key === "Tab") {
        const elements = focusable();
        const first = elements[0], last = elements[elements.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    }
    document.addEventListener("keydown", keydown);
    return () => { document.body.style.overflow = originalOverflow; document.removeEventListener("keydown", keydown); if (previous?.isConnected) previous.focus(); };
  }, []);
  return <div className={`overlay ${drawer ? "drawer-overlay" : ""}`} onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`${drawer ? "drawer" : "dialog"} ${className}`}><div className="dialog-heading"><h2>{title}</h2><button className="icon-button" aria-label="Đóng" onClick={onClose}><X size={20} /></button></div>{children}</div></div>;
}
