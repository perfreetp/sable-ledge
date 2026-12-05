import { useCallback, useEffect, useState } from 'react'
import {
  Card, InputNumber, Input, Button, App, Alert, Spin, Tag, Tooltip, Popconfirm,
} from 'antd'
import {
  BgColorsOutlined, ApiOutlined, CheckCircleFilled, CloseCircleFilled,
  ReloadOutlined, DatabaseOutlined, ThunderboltOutlined,
} from '@ant-design/icons'
import { usePrefs } from '../store/PrefsContext'
import { api, emitCasesChanged, emitDataChanged } from '../api/client'
import { BRANDS } from '../theme/palettes'
import type { HealthResp, SpectraResp, BrandKey, ThemeMode } from '../types'

function ThemePreview({ mode }: { mode: ThemeMode }) {
  const dark = mode === 'dark'
  return (
    <div className="theme-preview" style={{ background: dark ? '#0d1526' : '#f4f7fb' }}>
      <div className="tp-side" style={{ background: dark ? '#0a1120' : '#101c2e' }} />
      <div className="tp-main">
        <div className="tp-bar" style={{ width: '55%', background: dark ? '#2dd4bf' : '#0e8a8f' }} />
        <div className="tp-bar" style={{ width: '90%', background: dark ? '#263550' : '#e2e8f2' }} />
        <div className="tp-bar" style={{ width: '70%', background: dark ? '#263550' : '#e2e8f2' }} />
        <div style={{ display: 'flex', gap: 4, marginTop: 2 }}>
          <div className="tp-bar" style={{ width: 26, height: 14, borderRadius: 4, background: dark ? '#2dd4bf' : '#0e8a8f' }} />
          <div className="tp-bar" style={{ width: 26, height: 14, borderRadius: 4, background: dark ? '#223049' : '#dfe6f0' }} />
        </div>
      </div>
    </div>
  )
}

export default function SettingsPage() {
  const prefs = usePrefs()
  const { message } = App.useApp()
  const [testing, setTesting] = useState(false)
  const [health, setHealth] = useState<HealthResp | null>(null)
  const [testError, setTestError] = useState<string | null>(null)
  const [preview, setPreview] = useState<SpectraResp | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [resetting, setResetting] = useState(false)
  const [previewTick, setPreviewTick] = useState(0)

  const testConnection = useCallback(async () => {
    setTesting(true); setTestError(null); setHealth(null)
    try {
      const h = await api.health()
      setHealth(h)
      message.success('模拟服务连接正常')
    } catch (e) {
      setTestError(e instanceof Error ? e.message : '连接失败')
    } finally {
      setTesting(false)
    }
  }, [message])

  // 地址或条数变化立即重新加载预览(证明"立即生效")
  useEffect(() => {
    let alive = true
    setPreviewLoading(true); setPreviewError(null)
    api.spectra({ limit: prefs.pageSize })
      .then((r) => { if (alive) setPreview(r) })
      .catch((e: Error) => { if (alive) setPreviewError(e.message) })
      .finally(() => { if (alive) setPreviewLoading(false) })
    return () => { alive = false }
  }, [prefs.apiBase, prefs.pageSize, previewTick])

  const handleResetData = async () => {
    setResetting(true)
    try {
      const r = await api.reset()
      message.success(`演示数据已重置（${r.versions} 个谱图版本重新种子化）`)
      setPreviewTick((t) => t + 1)
      emitCasesChanged(); emitDataChanged()
    } catch (e) {
      message.error(e instanceof Error ? e.message : '重置失败')
    } finally {
      setResetting(false)
    }
  }

  const requestUrl = `${prefs.apiBase.replace(/\/+$/, '')}/spectra?limit=${prefs.pageSize}`

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className="page-title"><span className="title-icon"><BgColorsOutlined /></span>主题与端点配置</h1>
          <p className="page-sub">
            外观采用 CSS 变量统一管理：亮 / 暗两套模式叠加「质谱青 / 靛蓝」两个品牌色，切换即时生效、刷新后保持，
            首屏内联引导保证不闪白。端点地址与每次加载的谱图条数修改后立即作用于所有请求。
          </p>
        </div>
      </div>

      <div className="settings-grid">
        {/* 主题 */}
        <Card className="panel-card" style={{ marginBottom: 0 }} title={<span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><BgColorsOutlined />外观主题</span>}>
          <div className="modal-section-title">明暗模式</div>
          <div className="theme-option-grid" style={{ marginBottom: 18 }}>
            {(['light', 'dark'] as ThemeMode[]).map((m) => (
              <div
                key={m}
                className={`theme-option ${prefs.themeMode === m ? 'selected' : ''}`}
                onClick={() => prefs.setThemeMode(m)}
                role="button" tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter') prefs.setThemeMode(m) }}
              >
                <ThemePreview mode={m} />
                <div className="to-name">
                  {prefs.themeMode === m ? <CheckCircleFilled style={{ color: 'var(--brand)' }} /> : <span style={{ width: 16 }} />}
                  {m === 'light' ? '浅色模式' : '深色模式'}
                </div>
                <div className="to-desc">{m === 'light' ? '实验室日间审阅 · 高可读' : '夜间/低光环境 · 低眩光'}</div>
              </div>
            ))}
          </div>

          <div className="modal-section-title">品牌色</div>
          <div className="brand-option-grid">
            {(Object.values(BRANDS)).map((b) => (
              <div
                key={b.key}
                className={`brand-option ${prefs.brand === b.key ? 'selected' : ''}`}
                onClick={() => prefs.setBrand(b.key as BrandKey)}
                role="button" tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter') prefs.setBrand(b.key as BrandKey) }}
              >
                <span className="brand-swatch" style={{ background: b.swatch }}>
                  {prefs.brand === b.key ? <CheckCircleFilled /> : null}
                </span>
                <span>
                  <span className="bo-name">{b.name}</span>
                  <span className="bo-desc" style={{ display: 'block' }}>{b.desc}</span>
                </span>
              </div>
            ))}
          </div>

          <Alert
            style={{ marginTop: 16 }} type="success" showIcon
            message="主题偏好保存在 localStorage（msrw.prefs.v1），刷新与重新打开均保持；index.html 内联脚本在首帧前应用主题，切换不闪白。"
          />
        </Card>

        {/* 端点 */}
        <Card className="panel-card" style={{ marginBottom: 0 }} title={<span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><ApiOutlined />模拟服务端点</span>}>
          <div className="config-form">
            <div className="modal-section-title">模拟服务地址（API Base）</div>
            <Input
              size="large"
              prefix={<ApiOutlined style={{ color: 'var(--text-3)' }} />}
              value={prefs.apiBase}
              onChange={(e) => prefs.patch({ apiBase: e.target.value })}
              placeholder="http://127.0.0.1:3301/api"
              spellCheck={false}
            />
            <div style={{ fontSize: 12, color: 'var(--text-3)', margin: '6px 0 16px' }}>
              默认直连 Node 模拟接口；Vite 开发下也可填 <code>/api</code> 走代理。修改后所有页面立即使用新地址。
            </div>

            <div className="modal-section-title">每次加载的谱图条数</div>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <InputNumber
                size="large"
                min={2} max={50} step={1}
                value={prefs.pageSize}
                onChange={(v) => prefs.patch({ pageSize: Number(v) || 8 })}
                style={{ width: 150 }}
              />
              <span style={{ color: 'var(--text-3)', fontSize: 13 }}>条 / 次</span>
            </span>
            <div style={{ fontSize: 12, color: 'var(--text-3)', margin: '6px 0 16px' }}>
              作用于谱图采集记录列表 <code>GET /api/spectra?limit=N</code>，下方预览实时验证。
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Button type="primary" icon={<ThunderboltOutlined />} loading={testing} onClick={testConnection}>测试连接</Button>
              <Button icon={<ReloadOutlined />} onClick={() => { prefs.resetPrefs(); message.success('已恢复默认主题与端点配置') }}>恢复默认</Button>
            </div>

            {testing && <div style={{ marginTop: 14 }}><Spin /></div>}
            {health && (
              <Alert style={{ marginTop: 14 }} type="success" showIcon
                icon={<CheckCircleFilled />}
                message={`连接正常：${health.name}`}
                description={
                  <div style={{ fontSize: 12 }}>
                    <div>服务时间：{new Date(health.time).toLocaleString('zh-CN')}</div>
                    <div>SQLite：{health.db}</div>
                  </div>
                }
              />
            )}
            {testError && (
              <Alert style={{ marginTop: 14 }} type="error" showIcon icon={<CloseCircleFilled />}
                message="连接失败" description={testError} />
            )}
          </div>
        </Card>
      </div>

      {/* 立即生效预览 + 数据管理 */}
      <Card
        className="panel-card"
        style={{ marginTop: 16 }}
        title={<span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><DatabaseOutlined />端点生效预览 · 谱图记录加载</span>}
        extra={
          <Popconfirm
            title="重置演示数据？"
            description="将清空 SQLite 并重新写入 6 张复核单的种子数据（含退回/签字剧本）。"
            onConfirm={handleResetData}
            okText="重置" cancelText="取消"
          >
            <Button size="small" danger icon={<ReloadOutlined />} loading={resetting}>重置演示数据</Button>
          </Popconfirm>
        }
      >
        <div className="endpoint-url-line">{requestUrl}</div>
        {previewLoading ? (
          <div style={{ padding: '28px 0', textAlign: 'center' }}><Spin /></div>
        ) : previewError ? (
          <Alert style={{ marginTop: 12 }} type="error" showIcon message="预览加载失败" description={previewError} />
        ) : preview ? (
          <>
            <div style={{ margin: '10px 0 4px', fontSize: 13, color: 'var(--text-2)' }}>
              服务端共 <b className="num">{preview.total}</b> 条采集谱线记录，本次按 <b className="num" style={{ color: 'var(--brand)' }}>{prefs.pageSize}</b> 条加载，
              实际返回 <b className="num">{preview.items.length}</b> 条：
            </div>
            <div className="spectra-preview-list">
              {preview.items.map((s) => (
                <div className="spectra-preview-item" key={s.id}>
                  <Tag className={s.level === 'MS1' ? 'level-chip ms1' : 'level-chip ms2'} style={{ marginInlineEnd: 0 }}>{s.level}</Tag>
                  <span className="sp-code">{s.caseCode}</span>
                  <Tag style={{ marginInlineEnd: 0 }}>采集 {s.side}</Tag>
                  <span className="sp-name">{s.sampleName} · {s.analyte} · v{s.versionNo}</span>
                  <span className="num" style={{ color: 'var(--text-3)', fontSize: 11.5 }}>{s.pointCount} 点 · RT {s.rtMin.toFixed(1)}–{s.rtMax.toFixed(1)}</span>
                </div>
              ))}
            </div>
          </>
        ) : null}
      </Card>
    </div>
  )
}
