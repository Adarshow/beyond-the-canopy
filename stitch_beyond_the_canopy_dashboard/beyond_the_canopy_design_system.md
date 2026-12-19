---
name: "Beyond the Canopy"
description: "A dark-forest scientific analytics design system for AI-powered biodiversity discovery and ecological intelligence."
---

## Overview

Beyond the Canopy is a scientific biodiversity intelligence platform built for field ecologists, bioacoustics researchers, and conservation data teams. The interface balances deep charcoal and forest-green surfaces with muted emerald and restrained lime accents to keep long analytical sessions calm, legible, and free of visual noise.

The design style is **Technical Scientific Modernism**: structured 12-column grids, crisp 1px low-contrast borders, tabular monospace telemetry, and restrained semantic color coding where every hue carries ecological or analytical meaning.

## Colors

The palette preserves the brand's deep charcoal ground (`#101713`), forest green (`#173B2B`), and muted emerald (`#43B581`), paired with soft off-white typography (`#EBF3EB`) and subtle lime highlights (`#A3E635`) reserved strictly for high-priority metrics and novelty signals.

- **Deep Charcoal & Surface Tiers:** `#101713` anchors the canvas, stepping outward to `#141D18` (low) and `#18231D` (card containers) for clear hierarchy without heavy shadows.
- **Forest Green & Muted Emerald:** `#173B2B` provides rich botanical depth for active navigation and featured containers, while `#43B581` drives primary actions, active states, and confirmed species telemetry.
- **Lime Highlight & Status Roles:** `#A3E635` is used sparingly for key metric callouts and novelty markers; amber (`#EE9800`) and coral-red (`#FF5451`) indicate investigation priority and conflicting model predictions.

```yaml
colors:
  deep-charcoal: "#101713"
  forest-green: "#173B2B"
  muted-emerald: "#43B581"
  surface: "#101713"
  surface-container-low: "#141D18"
  surface-container: "#18231D"
  surface-container-high: "#1E2C24"
  surface-forest: "#173B2B"
  on-surface: "#EBF3EB"
  on-surface-variant: "#A1AEA4"
  outline: "#28332C"
  outline-variant: "#1E2A23"
  primary: "#43B581"
  on-primary: "#061E13"
  primary-container: "#173B2B"
  on-primary-container: "#89F8BF"
  secondary: "#2A4E3D"
  on-secondary: "#D2FAE2"
  lime-highlight: "#A3E635"
  on-lime-highlight: "#121F00"
  warning: "#EE9800"
  on-warning: "#2A1700"
  error: "#FF5451"
  on-error: "#410004"
```

## Typography

Typography pairs **Schibsted Grotesk** for structured scientific headings with **Commissioner** for high-legibility UI copy and **Spline Sans Mono** for confidence scores, coordinates, specimen IDs, and timestamps. All numerical metrics use `tabular-nums`.

```yaml
typography:
  display-lg:
    fontFamily: "Schibsted Grotesk"
    fontSize: 34px
    fontWeight: 600
    lineHeight: 40px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Schibsted Grotesk"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Schibsted Grotesk"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Schibsted Grotesk"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.15px
  headline-sm:
    fontFamily: "Schibsted Grotesk"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Commissioner"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Commissioner"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Commissioner"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Commissioner"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Commissioner"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.15px
  label-sm:
    fontFamily: "Commissioner"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.2px
  mono-md:
    fontFamily: "Spline Sans Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Spline Sans Mono"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 14px
    letterSpacing: 0px
```

## Layout & Spacing

The dashboard uses a **Fixed Sidebar + Fluid 12-Column Grid** layout for desktop (`1280px+`) with a collapsible 256px left navigation rail and a scrollable main workspace. On tablet and mobile viewports, the sidebar collapses into a slide-over drawer and multi-column grids stack cleanly to 2 or 1 column. All spacing follows a strict 4px/8px grid.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 32px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy is achieved through **Tonal Layers and Low-Contrast Hairline Outlines** (`outline: #28332C`). Cards sit on `surface-container` (`#18231D`) against the `surface` (`#101713`) ground without heavy drop shadows or frosted glassmorphism. Interactive hover states step one tonal tier upward to `surface-container-high` (`#1E2C24`).

## Shapes

Corners are crisp and restrained to match scientific instrumentation: 8px default radius for buttons and inputs, 12px for analytical cards and image frames, and pill (`9999px`) reserved for status indicators and confidence badges.

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Motion is immediate and purposeful. Hover and focus transitions resolve in 120ms, while sidebar collapse and panel state changes ease smoothly in 200ms without decorative looping animations.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

Copy is **precise, scientific, and understated**. Use sentence case for headings, labels, and navigation items; use title case only for proper taxonomic names and dataset titles (e.g., *Western Ghats Biodiversity Dataset*, *Malabar Giant Squirrel*). Never overclaim: distinguish **Potential Novel Observation** from confirmed new species discoveries. All statistics and confidence figures in demonstration mode are clearly labeled as illustrative.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
