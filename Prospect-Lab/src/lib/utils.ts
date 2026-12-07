import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatStat(value: number, digits = 1) {
  return Number.isFinite(value) ? value.toFixed(digits) : "—";
}

export function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}
