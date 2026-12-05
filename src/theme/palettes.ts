import type { ThemeMode, BrandKey } from '../types'

/**
 * 主题令牌的 JS 镜像:
 * - 自定义组件颜色全部走 src/styles/theme.css 中的 CSS 变量(由 [data-theme][data-brand] 切换)
 * - AntD ConfigProvider 的 token 与 SVG 图表颜色从这里取, 保证同一套设计变量
 */

export interface BrandDef {
  key: BrandKey
  name: string
  desc: string
  swatch: string
  antd: Record<ThemeMode, { primary: string; primaryHover: string; primaryActive: string; link: string }>
}

export const BRANDS: Record<BrandKey, BrandDef> = {
  teal: {
    key: 'teal',
    name: '质谱青',
    desc: '实验室仪器 · 冷静专业',
    swatch: '#0e8a8f',
    antd: {
      light: { primary: '#0e8a8f', primaryHover: '#0c767b', primaryActive: '#0a6367', link: '#0e8a8f' },
      dark: { primary: '#2dd4bf', primaryHover: '#5eead4', primaryActive: '#14b8a6', link: '#5eead4' },
    },
  },
  indigo: {
    key: 'indigo',
    name: '靛蓝',
    desc: '数据平台 · 沉稳可信',
    swatch: '#5b5bd6',
    antd: {
      light: { primary: '#5b5bd6', primaryHover: '#4a49c7', primaryActive: '#3f3db0', link: '#5b5bd6' },
      dark: { primary: '#8b8bff', primaryHover: '#a5a5ff', primaryActive: '#6f6ff0', link: '#a5a5ff' },
    },
  },
}

export interface ChartColors {
  traceA: string
  traceB: string
  traceASoft: string
  traceBSoft: string
  grid: string
  axis: string
  tick: string
  crosshair: string
  selectedRing: string
  tooltipBg: string
  tooltipBorder: string
  tooltipText: string
}

export const CHART_COLORS: Record<ThemeMode, ChartColors> = {
  light: {
    traceA: '#2563eb',
    traceB: '#ea580c',
    traceASoft: 'rgba(37,99,235,0.10)',
    traceBSoft: 'rgba(234,88,12,0.10)',
    grid: '#e6ebf3',
    axis: '#9aa7ba',
    tick: '#6b7890',
    crosshair: 'rgba(22,32,46,0.35)',
    selectedRing: '#0e8a8f',
    tooltipBg: 'rgba(255,255,255,0.97)',
    tooltipBorder: '#dce3ee',
    tooltipText: '#16202e',
  },
  dark: {
    traceA: '#60a5fa',
    traceB: '#fb923c',
    traceASoft: 'rgba(96,165,250,0.14)',
    traceBSoft: 'rgba(251,146,60,0.14)',
    grid: '#223049',
    axis: '#55647d',
    tick: '#93a1b8',
    crosshair: 'rgba(226,232,240,0.4)',
    selectedRing: '#2dd4bf',
    tooltipBg: 'rgba(22,32,47,0.97)',
    tooltipBorder: '#33415c',
    tooltipText: '#e6ecf5',
  },
}

export const THEME_LABEL: Record<ThemeMode, string> = { light: '浅色模式', dark: '深色模式' }
