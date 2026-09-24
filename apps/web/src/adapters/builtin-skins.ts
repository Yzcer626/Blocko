import type { DlcSkinItem } from '@blocko/ui';

function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

export const BUILTIN_SKINS: DlcSkinItem[] = [
  {
    id: 'default-light',
    bundle_id: 'com.blocko.skin.default-light',
    name: '经典明亮 (默认)',
    author: 'Blocko Design Lab',
    description: '清爽明朗的默认极简日历，平滑右侧弹性停靠展开与极简设计',
    thumbnail: svgToDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90">
        <rect width="160" height="90" fill="#f8fafc"/>
        <rect x="10" y="10" width="140" height="15" rx="3" fill="#2563eb"/>
        <rect x="10" y="32" width="40" height="48" rx="4" fill="#ffffff" stroke="#cbd5e1"/>
        <rect x="56" y="32" width="40" height="48" rx="4" fill="#ffffff" stroke="#cbd5e1"/>
        <rect x="102" y="32" width="48" height="48" rx="4" fill="#eff6ff" stroke="#3b82f6"/>
      </svg>
    `),
    isDownloaded: true,
    version: '4.7.0',
    tokens: {
      '--bg': '#f8fafc',
      '--card-bg': '#ffffff',
      '--card-border': 'rgba(15, 23, 42, 0.08)',
      '--card-shadow': '0 4px 20px -2px rgba(15, 23, 42, 0.05)',
      '--text-main': '#0f172a',
      '--text-sub': '#64748b',
      '--text-muted': '#94a3b8',
      '--primary': '#2563eb',
      '--primary-hover': '#1d4ed8',
      '--accent': '#4f46e5',
      '--today-bg': '#eff6ff',
      '--today-border': '#3b82f6',
      '--cell-bg': '#ffffff',
      '--cell-hover': '#f8fafc',
      '--timeline-border': '#e2e8f0',
      '--slice-bg': '#eff6ff',
      '--switcher-bg': '#e2e8f0',
      '--weekend-color': '#d97706',
      '--solar-term-color': '#0284c7',
      '--badge-rest-bg': '#dcfce7',
      '--badge-rest-text': '#15803d',
      '--badge-work-bg': '#fee2e2',
      '--badge-work-text': '#b91c1c',
      '--cat-work-bg': 'rgba(37, 99, 235, 0.12)',
      '--cat-work-border': '#2563eb',
      '--cat-life-bg': 'rgba(16, 185, 129, 0.12)',
      '--cat-life-border': '#10b981',
      '--cat-dev-bg': 'rgba(139, 92, 246, 0.12)',
      '--cat-dev-border': '#8b5cf6',
      '--cat-health-bg': 'rgba(245, 158, 11, 0.12)',
      '--cat-health-border': '#f59e0b'
    },
    manifest: {
      id: 'default-light',
      bundle_id: 'com.blocko.skin.default-light',
      name: '经典明亮 (默认)',
      version: '4.7.0',
      author: 'Blocko Design Lab',
      minAppVersion: '1.0.0',
      tokens: {},
      navigation: {
        default_view: 'month',
        supported_views: ['day', 'week', 'month', 'year']
      },
      views: {
        month: {
          topology: { type: 'linear_grid' },
          viewport: { pannable: false, pan_bounds: 'unlimited', zoomable: false },
          preview: {
            layout_archetype: 'linear_flow',
            interactive_preview: { trigger: 'click', anchor_mode: 'viewport_dock', teleport: true, animation: 'default-dock-slide-in' },
            day_preview: { trigger: 'click', anchor_mode: 'viewport_dock', teleport: true, animation: 'default-dock-slide-in' },
            event_preview: { trigger: 'click', anchor_mode: 'viewport_dock', teleport: true, animation: 'default-dock-slide-in' }
          }
        },
        year: {
          topology: { type: 'linear_grid' },
          viewport: { pannable: false, pan_bounds: 'unlimited', zoomable: false },
          preview: {
            layout_archetype: 'linear_flow',
            interactive_preview: { trigger: 'click', anchor_mode: 'viewport_dock', teleport: true, animation: 'default-dock-slide-in' },
            month_preview: { trigger: 'click', anchor_mode: 'viewport_dock', teleport: true, animation: 'default-dock-slide-in' }
          }
        }
      },
      css_override: `
        @keyframes default-dock-slide-in {
          0% {
            opacity: 0;
            transform: translateX(32px) scale(0.98);
          }
          100% {
            opacity: 1;
            transform: translateX(0) scale(1);
          }
        }

        .blocko-global-preview-host[data-preview-active="true"] .part-slot-preview,
        .blocko-global-preview-host[data-preview-active="true"] .part-month-preview {
          animation: default-dock-slide-in 0.28s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }

        .blocko-global-preview-host .blocko-card {
          border: 1px solid rgba(15, 23, 42, 0.08);
          box-shadow: 0 4px 20px -2px rgba(15, 23, 42, 0.05);
          border-radius: 12px;
        }
        .blocko-global-preview-host .card-header h3 {
          color: #0f172a;
          font-weight: 600;
        }
        .blocko-global-preview-host .part-agenda-item {
          border: 1px solid #e2e8f0;
          transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .blocko-global-preview-host .part-agenda-item:hover {
          border-color: #2563eb;
          transform: translateY(-1px);
          box-shadow: 0 4px 12px rgba(37, 99, 235, 0.08);
        }
      `
    }
  },
  {
    id: 'cyber-dark',
    bundle_id: 'com.blocko.skin.cyber-dark',
    name: '赛博霓虹 (暗夜)',
    author: 'Blocko Cyberpunk Studio',
    description: '深邃暗夜基调，霓虹青粉边缘发光脉冲与赛博数码弹入',
    thumbnail: svgToDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90">
        <rect width="160" height="90" fill="#090d16"/>
        <rect x="10" y="10" width="140" height="15" rx="3" fill="#06b6d4"/>
        <rect x="10" y="32" width="40" height="48" rx="4" fill="#0f172a" stroke="#334155"/>
        <rect x="56" y="32" width="40" height="48" rx="4" fill="#0f172a" stroke="#06b6d4"/>
        <rect x="102" y="32" width="48" height="48" rx="4" fill="#1e293b" stroke="#ec4899"/>
      </svg>
    `),
    isDownloaded: true,
    version: '4.7.0',
    tokens: {
      '--bg': '#090d16',
      '--card-bg': '#0f172a',
      '--card-border': 'rgba(255, 255, 255, 0.12)',
      '--card-shadow': '0 8px 32px rgba(0, 0, 0, 0.5)',
      '--text-main': '#f8fafc',
      '--text-sub': '#94a3b8',
      '--text-muted': '#788ca4',
      '--primary': '#06b6d4',
      '--primary-hover': '#22d3ee',
      '--accent': '#ec4899',
      '--today-bg': 'rgba(6, 182, 212, 0.15)',
      '--today-border': '#06b6d4',
      '--cell-bg': '#0b1329',
      '--cell-hover': '#16203a',
      '--timeline-border': '#1e293b',
      '--slice-bg': 'rgba(6, 182, 212, 0.18)',
      '--switcher-bg': 'rgba(255, 255, 255, 0.08)',
      '--weekend-color': '#fbbf24',
      '--solar-term-color': '#38bdf8',
      '--badge-rest-bg': 'rgba(34, 197, 94, 0.2)',
      '--badge-rest-text': '#4ade80',
      '--badge-work-bg': 'rgba(239, 68, 68, 0.2)',
      '--badge-work-text': '#f87171',
      '--cat-work-bg': 'rgba(6, 182, 212, 0.2)',
      '--cat-work-border': '#06b6d4',
      '--cat-life-bg': 'rgba(16, 185, 129, 0.2)',
      '--cat-life-border': '#10b981',
      '--cat-dev-bg': 'rgba(236, 72, 153, 0.2)',
      '--cat-dev-border': '#ec4899',
      '--cat-health-bg': 'rgba(245, 158, 11, 0.2)',
      '--cat-health-border': '#f59e0b'
    },
    manifest: {
      id: 'cyber-dark',
      bundle_id: 'com.blocko.skin.cyber-dark',
      name: '赛博霓虹 (暗夜)',
      version: '4.7.0',
      author: 'Blocko Cyberpunk Studio',
      minAppVersion: '1.0.0',
      tokens: {},
      navigation: {
        default_view: 'month',
        supported_views: ['day', 'week', 'month', 'year']
      },
      views: {
        month: {
          topology: { type: 'linear_grid' },
          viewport: { pannable: true, pan_bounds: 'unlimited', zoomable: true },
          preview: {
            layout_archetype: 'freeform_canvas',
            interactive_preview: { trigger: 'click', anchor_mode: 'viewport_dock', teleport: true, animation: 'cyber-dock-glow-slide' },
            day_preview: { trigger: 'click', anchor_mode: 'viewport_dock', teleport: true, animation: 'cyber-dock-glow-slide' },
            event_preview: { trigger: 'click', anchor_mode: 'viewport_dock', teleport: true, animation: 'cyber-dock-glow-slide' }
          }
        },
        year: {
          topology: { type: 'linear_grid' },
          viewport: { pannable: true, pan_bounds: 'unlimited', zoomable: true },
          preview: {
            layout_archetype: 'freeform_canvas',
            interactive_preview: { trigger: 'click', anchor_mode: 'viewport_dock', teleport: true, animation: 'cyber-dock-glow-slide' },
            month_preview: { trigger: 'click', anchor_mode: 'viewport_dock', teleport: true, animation: 'cyber-dock-glow-slide' }
          }
        }
      },
      css_override: `
        @keyframes cyber-dock-glow-slide {
          0% {
            opacity: 0;
            transform: translateX(36px) skewX(-2deg);
            filter: drop-shadow(0 0 18px rgba(6, 182, 212, 0.85));
          }
          70% {
            transform: translateX(-4px) skewX(0.5deg);
          }
          100% {
            opacity: 1;
            transform: translateX(0) skewX(0);
            filter: drop-shadow(0 0 6px rgba(6, 182, 212, 0.25));
          }
        }

        .blocko-global-preview-host[data-preview-active="true"] .part-slot-preview,
        .blocko-global-preview-host[data-preview-active="true"] .part-month-preview {
          animation: cyber-dock-glow-slide 0.32s cubic-bezier(0.2, 0.9, 0.3, 1) forwards;
        }

        .blocko-global-preview-host .blocko-card {
          background: rgba(15, 23, 42, 0.88);
          backdrop-filter: blur(16px);
          border: 1px solid rgba(6, 182, 212, 0.35);
          box-shadow: 0 0 24px rgba(6, 182, 212, 0.15), inset 0 0 16px rgba(6, 182, 212, 0.05);
          border-radius: 12px;
        }
        .blocko-global-preview-host .card-header h3 {
          color: #22d3ee;
          text-shadow: 0 0 8px rgba(34, 211, 238, 0.5);
          letter-spacing: 0.5px;
        }
        .blocko-global-preview-host .part-day-date,
        .blocko-global-preview-host .part-month-title {
          color: #06b6d4;
          text-shadow: 0 0 10px rgba(6, 182, 212, 0.4);
        }
        .blocko-global-preview-host .part-day-lunar-group {
          background: rgba(11, 19, 41, 0.9);
          border: 1px solid rgba(236, 72, 153, 0.3);
          box-shadow: inset 0 0 8px rgba(236, 72, 153, 0.1);
        }
        .blocko-global-preview-host .part-month-stats {
          background: rgba(11, 19, 41, 0.9);
          border: 1px solid rgba(6, 182, 212, 0.3);
        }
        .blocko-global-preview-host .part-agenda-item,
        .blocko-global-preview-host .part-month-agenda-item {
          background: rgba(11, 19, 41, 0.7);
          border: 1px solid rgba(255, 255, 255, 0.1);
          transition: all 0.2s ease;
        }
        .blocko-global-preview-host .part-agenda-item:hover,
        .blocko-global-preview-host .part-month-agenda-item:hover {
          border-color: #ec4899;
          box-shadow: 0 0 14px rgba(236, 72, 153, 0.4);
          transform: translateX(-2px);
        }
      `
    }
  },
  {
    id: 'morandi-nature',
    bundle_id: 'com.blocko.skin.morandi-nature',
    name: '莫兰迪 · 舒缓自然',
    author: 'Nordic Palette Lab',
    description: '低饱和度大地与鼠尾草绿，轻柔垂直微浮展开与有机圆角美学',
    thumbnail: svgToDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90">
        <rect width="160" height="90" fill="#f4f1ea"/>
        <rect x="10" y="10" width="140" height="15" rx="3" fill="#607274"/>
        <rect x="10" y="32" width="40" height="48" rx="4" fill="#ffffff" stroke="#ded0b6"/>
        <rect x="56" y="32" width="40" height="48" rx="4" fill="#ffffff" stroke="#ded0b6"/>
        <rect x="102" y="32" width="48" height="48" rx="4" fill="#eae7b1" stroke="#607274"/>
      </svg>
    `),
    isDownloaded: true,
    version: '4.7.0',
    tokens: {
      '--bg': '#f4f1ea',
      '--card-bg': '#faf8f5',
      '--card-border': '#ded0b6',
      '--card-shadow': '0 4px 16px rgba(96, 114, 116, 0.08)',
      '--text-main': '#2c3333',
      '--text-sub': '#607274',
      '--text-muted': '#939b9b',
      '--primary': '#607274',
      '--primary-hover': '#4f5d5e',
      '--accent': '#b2a59b',
      '--today-bg': '#ede8dc',
      '--today-border': '#607274',
      '--cell-bg': '#ffffff',
      '--cell-hover': '#f9f8f4',
      '--timeline-border': '#e2ded5',
      '--slice-bg': '#ece7dd',
      '--switcher-bg': '#ded8cd',
      '--weekend-color': '#c2410c',
      '--solar-term-color': '#0f766e',
      '--badge-rest-bg': '#e2ece9',
      '--badge-rest-text': '#2d6a4f',
      '--badge-work-bg': '#f5e6e8',
      '--badge-work-text': '#9d0208',
      '--cat-work-bg': 'rgba(96, 114, 116, 0.15)',
      '--cat-work-border': '#607274',
      '--cat-life-bg': 'rgba(101, 143, 110, 0.15)',
      '--cat-life-border': '#4d7c57',
      '--cat-dev-bg': 'rgba(123, 104, 154, 0.15)',
      '--cat-dev-border': '#7b689a',
      '--cat-health-bg': 'rgba(197, 144, 78, 0.15)',
      '--cat-health-border': '#b87d3b'
    },
    manifest: {
      id: 'morandi-nature',
      bundle_id: 'com.blocko.skin.morandi-nature',
      name: '莫兰迪 · 舒缓自然',
      version: '4.7.0',
      author: 'Nordic Palette Lab',
      minAppVersion: '1.0.0',
      tokens: {},
      navigation: {
        default_view: 'month',
        supported_views: ['day', 'week', 'month', 'year']
      },
      views: {
        month: {
          topology: { type: 'linear_grid' },
          viewport: { pannable: false, pan_bounds: 'unlimited', zoomable: false },
          preview: {
            layout_archetype: 'linear_flow',
            interactive_preview: { trigger: 'click', anchor_mode: 'viewport_dock', teleport: true, animation: 'morandi-dock-gentle-slide' },
            day_preview: { trigger: 'click', anchor_mode: 'viewport_dock', teleport: true, animation: 'morandi-dock-gentle-slide' },
            event_preview: { trigger: 'click', anchor_mode: 'viewport_dock', teleport: true, animation: 'morandi-dock-gentle-slide' }
          }
        },
        year: {
          topology: { type: 'linear_grid' },
          viewport: { pannable: false, pan_bounds: 'unlimited', zoomable: false },
          preview: {
            layout_archetype: 'linear_flow',
            interactive_preview: { trigger: 'click', anchor_mode: 'viewport_dock', teleport: true, animation: 'morandi-dock-gentle-slide' },
            month_preview: { trigger: 'click', anchor_mode: 'viewport_dock', teleport: true, animation: 'morandi-dock-gentle-slide' }
          }
        }
      },
      css_override: `
        @keyframes morandi-dock-gentle-slide {
          0% {
            opacity: 0;
            transform: translateY(24px) scale(0.97);
          }
          100% {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }

        .blocko-global-preview-host[data-preview-active="true"] .part-slot-preview,
        .blocko-global-preview-host[data-preview-active="true"] .part-month-preview {
          animation: morandi-dock-gentle-slide 0.36s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }

        .blocko-global-preview-host .blocko-card {
          background: #faf8f5;
          border: 1.5px solid #ded0b6;
          border-radius: 16px;
          box-shadow: 0 6px 20px rgba(96, 114, 116, 0.08);
        }
        .blocko-global-preview-host .card-header h3 {
          color: #2c3333;
          font-weight: 600;
        }
        .blocko-global-preview-host .part-day-date,
        .blocko-global-preview-host .part-month-title {
          color: #607274;
        }
        .blocko-global-preview-host .part-day-lunar-group {
          background: #ece7dd;
          border: 1px solid #ded0b6;
          border-radius: 12px;
          color: #607274;
        }
        .blocko-global-preview-host .part-agenda-item,
        .blocko-global-preview-host .part-month-agenda-item {
          background: #ffffff;
          border: 1px solid #e2ded5;
          border-radius: 12px;
          transition: all 0.25s ease;
        }
        .blocko-global-preview-host .part-agenda-item:hover,
        .blocko-global-preview-host .part-month-agenda-item:hover {
          border-color: #607274;
          background: #f9f8f4;
          transform: translateY(-2px);
        }
      `
    }
  },
  {
    id: 'parchment-scrapbook',
    bundle_id: 'com.blocko.skin.parchment-scrapbook',
    name: '复古手账 · 撕纸便签',
    author: 'Vintage Paper Studio',
    description: '复古手账便签风格，微倾斜纸张展开动效、虚线缝合边与暖琥珀印章质感',
    thumbnail: svgToDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90">
        <rect width="160" height="90" fill="#fdfbf7"/>
        <rect x="10" y="10" width="140" height="15" rx="3" fill="#b45309"/>
        <rect x="10" y="32" width="40" height="48" rx="4" fill="#fef3c7" stroke="#f59e0b"/>
        <rect x="56" y="32" width="40" height="48" rx="4" fill="#ffffff" stroke="#e2e8f0"/>
        <rect x="102" y="32" width="48" height="48" rx="4" fill="#fef3c7" stroke="#b45309"/>
      </svg>
    `),
    isDownloaded: false,
    version: '4.7.0',
    tokens: {
      '--bg': '#fbf8f1',
      '--card-bg': '#fffdf9',
      '--card-border': '#e7dfcb',
      '--card-shadow': '0 6px 18px rgba(180, 83, 9, 0.06)',
      '--text-main': '#292524',
      '--text-sub': '#78716c',
      '--text-muted': '#a8a29e',
      '--primary': '#b45309',
      '--primary-hover': '#92400e',
      '--accent': '#d97706',
      '--today-bg': '#fef3c7',
      '--today-border': '#b45309',
      '--cell-bg': '#ffffff',
      '--cell-hover': '#fdfaf2',
      '--timeline-border': '#ece5d4',
      '--slice-bg': '#fef3c7',
      '--switcher-bg': '#e7dfcb',
      '--weekend-color': '#b45309',
      '--solar-term-color': '#92400e',
      '--badge-rest-bg': '#ecfccb',
      '--badge-rest-text': '#3f6212',
      '--badge-work-bg': '#fee2e2',
      '--badge-work-text': '#991b1b',
      '--cat-work-bg': 'rgba(180, 83, 9, 0.15)',
      '--cat-work-border': '#b45309',
      '--cat-life-bg': 'rgba(101, 163, 13, 0.15)',
      '--cat-life-border': '#65a30d',
      '--cat-dev-bg': 'rgba(147, 51, 234, 0.15)',
      '--cat-dev-border': '#9333ea',
      '--cat-health-bg': 'rgba(217, 119, 6, 0.15)',
      '--cat-health-border': '#d97706'
    },
    manifest: {
      id: 'parchment-scrapbook',
      bundle_id: 'com.blocko.skin.parchment-scrapbook',
      name: '复古手账 · 撕纸便签',
      version: '4.7.0',
      author: 'Vintage Paper Studio',
      minAppVersion: '1.0.0',
      tokens: {},
      navigation: {
        default_view: 'month',
        supported_views: ['day', 'week', 'month', 'year']
      },
      views: {
        month: {
          topology: { type: 'free_board' },
          viewport: { pannable: true, pan_bounds: 'unlimited', zoomable: true },
          preview: {
            layout_archetype: 'stack_overlap',
            interactive_preview: { trigger: 'click', anchor_mode: 'viewport_dock', teleport: true, animation: 'parchment-dock-unfold' },
            day_preview: { trigger: 'click', anchor_mode: 'viewport_dock', teleport: true, animation: 'parchment-dock-unfold' },
            event_preview: { trigger: 'click', anchor_mode: 'viewport_dock', teleport: true, animation: 'parchment-dock-unfold' }
          }
        },
        year: {
          topology: { type: 'free_board' },
          viewport: { pannable: true, pan_bounds: 'unlimited', zoomable: true },
          preview: {
            layout_archetype: 'stack_overlap',
            interactive_preview: { trigger: 'click', anchor_mode: 'viewport_dock', teleport: true, animation: 'parchment-dock-unfold' },
            month_preview: { trigger: 'click', anchor_mode: 'viewport_dock', teleport: true, animation: 'parchment-dock-unfold' }
          }
        }
      },
      css_override: `
        @keyframes parchment-dock-unfold {
          0% {
            opacity: 0;
            transform: translateX(28px) rotate(2.5deg) scale(0.95);
          }
          70% {
            transform: translateX(-3px) rotate(-0.5deg) scale(1.01);
          }
          100% {
            opacity: 1;
            transform: translateX(0) rotate(0deg) scale(1);
          }
        }

        .blocko-global-preview-host[data-preview-active="true"] .part-slot-preview,
        .blocko-global-preview-host[data-preview-active="true"] .part-month-preview {
          animation: parchment-dock-unfold 0.38s cubic-bezier(0.34, 1.4, 0.64, 1) forwards;
          transform-origin: top right;
        }

        .blocko-global-preview-host .blocko-card {
          background: #fffdf9;
          border: 2px dashed #d6caa9;
          border-radius: 6px;
          box-shadow: 0 8px 24px rgba(180, 83, 9, 0.08);
          position: relative;
        }
        .blocko-global-preview-host .card-header {
          border-bottom: 2px dashed #e7dfcb;
          padding-bottom: 8px;
        }
        .blocko-global-preview-host .card-header h3 {
          color: #b45309;
          font-family: serif, "Noto Serif SC", sans-serif;
          font-weight: 700;
          letter-spacing: 1px;
        }
        .blocko-global-preview-host .part-day-date,
        .blocko-global-preview-host .part-month-title {
          color: #78350f;
          font-family: serif, "Noto Serif SC", sans-serif;
        }
        .blocko-global-preview-host .part-day-lunar-group {
          background: #fbf6ec;
          border: 1px solid #e7dfcb;
          border-radius: 4px;
          color: #78716c;
        }
        .blocko-global-preview-host .part-agenda-item,
        .blocko-global-preview-host .part-month-agenda-item {
          background: #fefce8;
          border: 1px solid #fef08a;
          border-radius: 4px;
          box-shadow: 0 2px 6px rgba(180, 83, 9, 0.05);
          transition: all 0.2s ease;
        }
        .blocko-global-preview-host .part-agenda-item:hover,
        .blocko-global-preview-host .part-month-agenda-item:hover {
          border-color: #b45309;
          transform: translateY(-2px) rotate(-0.5deg);
          box-shadow: 0 4px 10px rgba(180, 83, 9, 0.12);
        }
      `
    }
  }
];
