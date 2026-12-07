// 极简图标替换层：把 <i data-lucide="Name"></i> 换成内联 SVG（不依赖 lucide 包）
const P = {
  Plus: '<path d="M12 5v14M5 12h14"/>',
  Minus: '<path d="M5 12h14"/>',
  Check: '<path d="M20 6L9 17l-5-5"/>',
  Refrigerator: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M6 10h12M9 6.5v2M9 13.5v2"/>',
  DoorOpen: '<path d="M4 21h16"/><path d="M7 21V4a1 1 0 011-1h7l3 3v15"/><path d="M14 12h.01"/>',
  DoorClosed: '<rect x="6" y="3" width="12" height="18" rx="2.5"/><path d="M14 12h.01"/>',
  Snowflake: '<path d="M12 2v20M4 7l16 10M20 7L4 17"/>',
  RotateCcw: '<path d="M3 12a9 9 0 1015-6.7"/><path d="M21 3v6h-6"/>',
  MousePointer2: '<path d="M4 3l7.5 18 2.5-7 7-2.5z"/>',
  PackagePlus: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M12 12v6M9 9h6"/>',
  PackageOpen: '<path d="M3 7l9-4 9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7"/>',
  Milk: '<path d="M8 2h8v3l2 3v14H6V8l2-3z"/><path d="M6 12h12"/>',
  GlassWater: '<path d="M5 3h14l-2 18H7z"/><path d="M6.5 9h11"/>',
  Egg: '<path d="M12 3c4 0 7 6 7 10a7 7 0 01-14 0c0-4 3-10 7-10z"/>',
  CupSoda: '<path d="M6 8h12l-1.5 13h-9z"/><path d="M9 4l1 4M15 3l-1 5"/>',
  Apple: '<path d="M12 7c3-3 8-1 8 5s-4 9-8 9-8-3-8-9 5-8 8-5z"/><path d="M12 7V3"/>',
  Citrus: '<circle cx="12" cy="12" r="8"/><path d="M12 4v16M4 12h16"/>',
  IceCreamBowl: '<path d="M4 11h16l-2 7H6z"/><path d="M9 11c0-3 6-3 6 0"/>',
  Sprout: '<path d="M12 21v-8"/><path d="M12 13C7 13 4 10 4 5c5 0 8 3 8 8z"/><path d="M12 13c5 0 8-3 8-8-5 0-8 3-8 8z"/>',
  Shrimp: '<path d="M18 8a6 6 0 11-8 9"/><path d="M6 20c4-2 6-6 6-10"/><path d="M18 8l2-3"/>',
  Package: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
  Fish: '<path d="M3 12c4-5 10-5 14 0-4 5-10 5-14 0z"/><path d="M17 12l4-3v6z"/>',
  Cheese: '<path d="M3 16l9-9 9 3v6H3z"/><circle cx="9" cy="14" r="1"/><circle cx="14" cy="15" r="1"/>',
  Grape: '<circle cx="9" cy="10" r="2"/><circle cx="14" cy="10" r="2"/><circle cx="11.5" cy="14" r="2"/><path d="M12 5v3"/>',
  Carrot: '<path d="M14 6l4 4-9 9-4-4z"/><path d="M14 6c1-2 3-3 5-3-0 2-1 4-3 5"/>'
};
export function createIcons(opts = {}) {
  const attrs = (opts && opts.attrs) || {};
  document.querySelectorAll('i[data-lucide]').forEach(function (el) {
    const name = el.getAttribute('data-lucide');
    const inner = P[name] || P.Package;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    Object.keys(attrs).forEach(function (k) { svg.setAttribute(k, attrs[k]); });
    svg.innerHTML = inner;
    el.replaceWith(svg);
  });
}
export default { createIcons };
