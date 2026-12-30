import { createElement, type IconNode, ScanLine, Store, UsersRound, UserRound, History, ChevronDown, ChevronRight, ArrowRight, ArrowUpRight, Camera, Upload, Type, FileText, LockKeyhole, Plus, SlidersHorizontal, Pencil, ShieldCheck, Leaf, Sprout, WheatOff, Moon, WineOff, Ham, Heart, TriangleAlert, X, Trash2, Check, Languages, ScanText, FileUp, RotateCcw, Bookmark, ClipboardList, HandPlatter, MessageCircle, CircleCheck, CircleHelp, CircleX, MapPin, Download, ZoomIn, BookOpen, Settings2, Info, ChartPie, Cloud, Navigation, Printer } from 'lucide';

const icons = { ScanLine, Store, UsersRound, UserRound, History, ChevronDown, ChevronRight, ArrowRight, ArrowUpRight, Camera, Upload, Type, FileText, LockKeyhole, Plus, SlidersHorizontal, Pencil, ShieldCheck, Leaf, Sprout, WheatOff, Moon, WineOff, Ham, Heart, TriangleAlert, X, Trash2, Check, Languages, ScanText, FileUp, RotateCcw, Bookmark, ClipboardList, HandPlatter, MessageCircle, CircleCheck, CircleHelp, CircleX, MapPin, Download, ZoomIn, BookOpen, Settings2, Info, ChartPie, Cloud, Navigation, Printer } satisfies Record<string, IconNode>;
export type IconName = keyof typeof icons;
const cache = new Map<string, string>();
export function icon(name: IconName, size = 19) {
  const key = name + size;
  if (!cache.has(key)) {
    const svg = createElement(icons[name], {width: size, height: size, 'aria-hidden': 'true', 'stroke-width': 1.9});
    cache.set(key, svg.outerHTML);
  }
  return cache.get(key)!;
}

export function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}

export function announce(message: string) {
  const region = document.getElementById('feedback')!;
  region.textContent = message;
  region.getAnimations().forEach(animation => animation.cancel());
  region.animate([{opacity: 1}, {opacity: 1, offset: .89}, {opacity: 0}], {duration: 4200});
}
