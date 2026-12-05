import { useNavigate } from 'react-router-dom'
import { Button, Spin, Empty, Grid } from 'antd'
import { LineChartOutlined, TableOutlined } from '@ant-design/icons'
import { useCurrentVersion } from '../hooks/useCurrentVersion'
import { useWorkspace } from '../store/WorkspaceContext'
import SpectrumChart from '../components/SpectrumChart'
import PeakCompare from '../components/PeakCompare'
import CaseHero from '../components/CaseHero'

export default function PeaksPage() {
  const navigate = useNavigate()
  const screens = Grid.useBreakpoint()
  const { detail, loading, error, reload, version, rows } = useCurrentVersion()
  const ws = useWorkspace()
  const chartH = screens.xl ? 330 : screens.md ? 300 : 260

  if (loading) return <div className="page-loading"><Spin size="large" /></div>
  if (error || !detail) {
    return (
      <section className="panel-card empty-state-card">
        <Empty description={error ?? '未找到复核单'}>
          <Button type="primary" onClick={reload}>重新加载</Button>
        </Empty>
      </section>
    )
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className="page-title"><span className="title-icon"><TableOutlined /></span>峰表比对</h1>
          <p className="page-sub">
            两次采集的峰表按保留时间（RT 容差 0.15 min）贪心对齐、逐行比较；丰度偏差超过 15 个百分点的行标黄，
            选中行时上下谱图两侧峰位同步加亮，谱图与峰表共用同一份对齐行，不会错位。
          </p>
        </div>
        <div className="page-actions">
          <Button icon={<LineChartOutlined />} onClick={() => navigate('/spectrum')}>在谱图审阅中打开</Button>
        </div>
      </div>

      <CaseHero detail={detail} />

      {!version ? (
        <section className="panel-card empty-state-card">
          <Empty description={`当前级别（${ws.level}）暂无峰表，请先在谱图审阅页上传`}>
            <Button type="primary" onClick={() => navigate('/spectrum')}>去上传谱图</Button>
          </Empty>
        </section>
      ) : (
        <>
          <SpectrumChart
            version={version}
            rows={rows}
            selectedKey={ws.selectedRowKey}
            onSelectRow={ws.setSelectedRowKey}
            normalize={ws.normalize}
            onNormalizeChange={(v) => ws.toggleNormalize(v)}
            height={chartH}
          />
          <PeakCompare version={version} rows={rows} />
        </>
      )}
    </div>
  )
}
