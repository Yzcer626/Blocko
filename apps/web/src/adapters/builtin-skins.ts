import type { DlcSkinItem } from '@blocko/ui';

export const BUILTIN_SKINS: DlcSkinItem[] = [
  {
    id: 'default-light',
    bundle_id: 'com.blocko.skin.default-light',
    name: '经典明亮 (默认)',
    author: 'Blocko Design Lab',
    description: '标准笛卡尔网格流式排布，清爽明快的原生默认日历风格',
    thumbnail: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90"><rect width="160" height="90" fill="%23f8fafc"/><rect x="10" y="10" width="140" height="15" rx="3" fill="%232563eb"/><rect x="10" y="32" width="40" height="48" rx="4" fill="%23ffffff" stroke="%23cbd5e1"/><rect x="56" y="32" width="40" height="48" rx="4" fill="%23ffffff" stroke="%23cbd5e1"/><rect x="102" y="32" width="48" height="48" rx="4" fill="%23eff6ff" stroke="%233b82f6"/></svg>',
    isDownloaded: true,
    version: '4.6.0',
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
      '--timeline-border': '#e2e8f0'
    },
    manifest: {
      id: 'default-light',
      bundle_id: 'com.blocko.skin.default-light',
      name: '经典明亮 (默认)',
      version: '4.6.0',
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
            interactive_preview: { trigger: 'hover_and_focus', anchor_mode: 'slice_relative', teleport: false }
          }
        }
      }
    }
  },
  {
    id: 'cyber-dark',
    bundle_id: 'com.blocko.skin.cyber-dark',
    name: '赛博霓虹 (暗夜)',
    author: 'Blocko Cyberpunk Studio',
    description: '深邃暗夜基调，霓虹流光与高对比度几何切片',
    thumbnail: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90"><rect width="160" height="90" fill="%23090d16"/><rect x="10" y="10" width="140" height="15" rx="3" fill="%2306b6d4"/><rect x="10" y="32" width="40" height="48" rx="4" fill="%230f172a" stroke="%23334155"/><rect x="56" y="32" width="40" height="48" rx="4" fill="%230f172a" stroke="%2306b6d4"/><rect x="102" y="32" width="48" height="48" rx="4" fill="%231e293b" stroke="%23ec4899"/></svg>',
    isDownloaded: true,
    version: '4.6.0',
    tokens: {
      '--bg': '#090d16',
      '--card-bg': '#0f172a',
      '--card-border': 'rgba(255, 255, 255, 0.1)',
      '--card-shadow': '0 8px 32px rgba(0, 0, 0, 0.4)',
      '--text-main': '#f1f5f9',
      '--text-sub': '#94a3b8',
      '--text-muted': '#64748b',
      '--primary': '#06b6d4',
      '--primary-hover': '#0891b2',
      '--accent': '#ec4899',
      '--today-bg': 'rgba(6, 182, 212, 0.15)',
      '--today-border': '#06b6d4',
      '--cell-bg': '#0b1329',
      '--cell-hover': '#16203a',
      '--timeline-border': '#1e293b'
    },
    manifest: {
      id: 'cyber-dark',
      bundle_id: 'com.blocko.skin.cyber-dark',
      name: '赛博霓虹 (暗夜)',
      version: '4.6.0',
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
            interactive_preview: { trigger: 'hover_and_focus', anchor_mode: 'slice_relative', teleport: true }
          }
        }
      }
    }
  },
  {
    id: 'morandi-nature',
    bundle_id: 'com.blocko.skin.morandi-nature',
    name: '莫兰迪 · 舒缓自然',
    author: 'Nordic Palette Lab',
    description: '低饱和度大地与鼠尾草绿，温柔护眼舒缓日常视效',
    thumbnail: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90"><rect width="160" height="90" fill="%23f4f1ea"/><rect x="10" y="10" width="140" height="15" rx="3" fill="%23607274"/><rect x="10" y="32" width="40" height="48" rx="4" fill="%23ffffff" stroke="%23ded0b6"/><rect x="56" y="32" width="40" height="48" rx="4" fill="%23ffffff" stroke="%23ded0b6"/><rect x="102" y="32" width="48" height="48" rx="4" fill="%23eae7b1" stroke="%23607274"/></svg>',
    isDownloaded: true,
    version: '4.6.0',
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
      '--timeline-border': '#e2ded5'
    },
    manifest: {
      id: 'morandi-nature',
      bundle_id: 'com.blocko.skin.morandi-nature',
      name: '莫兰迪 · 舒缓自然',
      version: '4.6.0',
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
            interactive_preview: { trigger: 'hover_and_focus', anchor_mode: 'slot_center', teleport: false }
          }
        }
      }
    }
  },
  {
    id: 'parchment-scrapbook',
    bundle_id: 'com.blocko.skin.parchment-scrapbook',
    name: '复古手账 · 撕纸便签',
    author: 'Vintage Paper Studio',
    description: '遵循方案 B：撕纸便签异形裁剪与多态原位膨胀预览',
    thumbnail: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90"><rect width="160" height="90" fill="%23fdfbf7"/><rect x="10" y="10" width="140" height="15" rx="3" fill="%23b45309"/><rect x="10" y="32" width="40" height="48" rx="4" fill="%23fef3c7" stroke="%23f59e0b"/><rect x="56" y="32" width="40" height="48" rx="4" fill="%23ffffff" stroke="%23e2e8f0"/><rect x="102" y="32" width="48" height="48" rx="4" fill="%23fef3c7" stroke="%23b45309"/></svg>',
    isDownloaded: false,
    version: '4.6.0',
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
      '--timeline-border': '#ece5d4'
    },
    manifest: {
      id: 'parchment-scrapbook',
      bundle_id: 'com.blocko.skin.parchment-scrapbook',
      name: '复古手账 · 撕纸便签',
      version: '4.6.0',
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
            interactive_preview: { trigger: 'hover_and_focus', anchor_mode: 'slice_relative', teleport: true }
          }
        }
      }
    }
  }
];
