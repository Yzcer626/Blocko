---
name: frontend-design
description: Guidance for distinctive, intentional visual design when building new UI or reshaping an existing one. Helps with aesthetic direction, typography, and making choices that don't read as templated defaults.
license: MIT
---

# Frontend Design (Official Community Standard)

> Source: `anthropics/skills/skills/frontend-design` & `awesome-agent-skills`

Approach this as the design lead at a top-tier design studio known for giving every product a distinct visual identity that is never mistaken for generic AI templates or cliché cookie-cutter dashboards.

---

## 1. Ground Designs in the Subject Matter

Before writing CSS or markup, identify the primary job, core user persona, and physical/digital context of the product.
- **Avoid "AI Slop" / Generic Tells**:
  1. Default purple-on-white or neon cyan gradients on pitch-black cards.
  2. Warm cream background (`#F4F1EA`) with terracotta/warm-clay accent.
  3. Indiscriminate glassmorphism/blurs on every single container.
  4. Numbered markers (`01`, `02`, `03`) on items that are not actually an ordered sequence.
  5. Scattered motion: fade-and-slide-up on every card and hover transitions everywhere.

---

## 2. Minimalist & High-End Aesthetic Guidelines

### Typography & Spacing
- **Font Selection**: Avoid generic browser defaults. Use distinctive, high-grade fonts (e.g., `Geist Sans`, `Inter`, `Plus Jakarta Sans`, `Outfit`).
- **Scale & Hierarchy**: Set intentional font sizes and line heights (less than 80 characters per line for body copy).
- **Whitespace as Structure**: Use generous whitespace (16px / 24px / 32px) and layout rhythm rather than heavy divider lines or nested borders.

### Color & Contrast
- **Neutrals First**: Build on slate/zinc/neutral palettes with rich contrast ratios:
  - Dark mode: deeply considered darks (`#0b0f17`, `#111827`, `#1e293b`), not flat `#000000`.
  - Light mode: crisp off-whites (`#f8fafc`, `#f1f5f9`), avoiding high-glare raw white fields.
- **Restrained Accents**: Pick **one** primary accent hue (e.g. electric indigo, clean cyan, or emerald green) and use it exclusively for focal actions and critical indicators.

### Structure & Micro-Interactions
- **Borders & Elevation**: Subtle 1px borders with low-opacity alpha (`rgba(255, 255, 255, 0.08)` or `rgba(0, 0, 0, 0.06)`), combined with soft, multi-layer diffuse box-shadows.
- **Purposeful Motion**: Animate only in response to explicit user interaction (e.g., drawer slides, modal expansions, active state toggles) with tight timing curves (150ms–200ms `cubic-bezier(0.16, 1, 0.3, 1)`).
