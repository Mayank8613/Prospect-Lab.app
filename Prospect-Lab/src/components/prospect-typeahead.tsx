"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ProspectRecord } from "@/lib/ml/prospect-model";
import { cn } from "@/lib/utils";

export function ProspectTypeahead({
  value,
  selectedLabel,
  onQueryChange,
  onSelect,
}: {
  value: string;
  selectedLabel?: string;
  onQueryChange: (q: string) => void;
  onSelect: (prospect: ProspectRecord) => void;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ProspectRecord[]>([]);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; width: number } | null>(
    null,
  );
  const listId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const q = value.trim();
    if (q.length < 1) {
      setItems([]);
      setOpen(false);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/prospects?q=${encodeURIComponent(q)}&limit=12&year=2027`,
          { signal: controller.signal },
        );
        const data = await res.json();
        const next = (data.prospects ?? []) as ProspectRecord[];
        setItems(next);
        setActive(0);
        setOpen(true);
      } catch {
        /* aborted or network */
      } finally {
        setLoading(false);
      }
    }, 160);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value]);

  useLayoutEffect(() => {
    if (!open) {
      setMenuPos(null);
      return;
    }
    function place() {
      const el = inputRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setMenuPos({
        top: rect.bottom + 6,
        left: rect.left,
        width: rect.width,
      });
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, items.length, loading]);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      const target = e.target as Node;
      if (wrapRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  function choose(item: ProspectRecord) {
    onSelect(item);
    setOpen(false);
  }

  const menu =
    mounted &&
    open &&
    menuPos &&
    createPortal(
      <div
        ref={menuRef}
        id={listId}
        role="listbox"
        style={{
          position: "fixed",
          top: menuPos.top,
          left: menuPos.left,
          width: menuPos.width,
          zIndex: 9999,
        }}
        className="max-h-72 overflow-auto rounded-xl border border-black/20 bg-white text-black shadow-2xl ring-1 ring-black/10"
      >
        {loading && (
          <div className="px-3 py-2 text-xs text-black/55">Searching…</div>
        )}
        {!loading && items.length === 0 && (
          <div className="px-3 py-2 text-xs text-black/55">
            No matches (or under the current min-games threshold).
          </div>
        )}
        {items.map((item, idx) => (
          <button
            key={`${item.Player}-${item.Year_NCAA}-${item.Team_NCAA}`}
            type="button"
            role="option"
            aria-selected={idx === active}
            className={cn(
              "flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm text-black",
              idx === active ? "bg-amber-100" : "hover:bg-black/5",
            )}
            onMouseEnter={() => setActive(idx)}
            onMouseDown={(e) => {
              // Keep focus on input; select before blur closes the menu.
              e.preventDefault();
              choose(item);
            }}
          >
            <span className="font-medium text-black">{item.Player}</span>
            <span className="shrink-0 text-xs text-black/55">
              {item.Team_NCAA} · {Number(item.PTS_PerGame_NCAA ?? 0).toFixed(1)} PPG
            </span>
          </button>
        ))}
      </div>,
      document.body,
    );

  return (
    <div ref={wrapRef} className="relative z-20 space-y-2 text-sm">
      <span className="text-muted-foreground">Search current NCAA prospects</span>
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => {
          onQueryChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => value.trim() && setOpen(true)}
        onKeyDown={(e) => {
          if (!open || items.length === 0) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => Math.min(items.length - 1, i + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => Math.max(0, i - 1));
          } else if (e.key === "Enter") {
            e.preventDefault();
            choose(items[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        placeholder="Start typing a 2026–27 name…"
        className="h-10 w-full rounded-lg border border-black/20 bg-white px-3 text-black placeholder:text-black/45"
      />
      {selectedLabel && (
        <div className="text-xs text-muted-foreground">Selected: {selectedLabel}</div>
      )}
      {menu}
    </div>
  );
}
