export const previewSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90">
  <defs>
    <radialGradient id="space-grad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#0b1126"/>
      <stop offset="100%" stop-color="#060913"/>
    </radialGradient>
    <linearGradient id="ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#818cf8"/>
      <stop offset="50%" stop-color="#38bdf8"/>
      <stop offset="100%" stop-color="#a855f7"/>
    </linearGradient>
  </defs>
  <rect width="160" height="90" fill="url(#space-grad)"/>
  <!-- 罗盘外环与十字刻度 -->
  <circle cx="80" cy="45" r="36" fill="none" stroke="rgba(129, 140, 248, 0.25)" stroke-width="1.5" stroke-dasharray="2,3"/>
  <circle cx="80" cy="45" r="26" fill="none" stroke="url(#ring-grad)" stroke-width="2"/>
  <circle cx="80" cy="45" r="14" fill="rgba(129, 140, 248, 0.12)" stroke="rgba(56, 189, 248, 0.5)" stroke-width="1"/>
  <!-- 星点槽位 -->
  <circle cx="80" cy="19" r="3.5" fill="#38bdf8"/>
  <circle cx="106" cy="45" r="3" fill="#818cf8"/>
  <circle cx="80" cy="71" r="3" fill="#818cf8"/>
  <circle cx="54" cy="45" r="3" fill="#a855f7"/>
  <!-- 交叉天体轴线 -->
  <line x1="80" y1="5" x2="80" y2="85" stroke="rgba(99, 102, 241, 0.3)" stroke-width="0.8"/>
  <line x1="40" y1="45" x2="120" y2="45" stroke="rgba(99, 102, 241, 0.3)" stroke-width="0.8"/>
  <circle cx="80" cy="45" r="3" fill="#f1f5f9"/>
</svg>`;
