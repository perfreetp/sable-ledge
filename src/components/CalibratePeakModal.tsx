import { useEffect } from 'react'
import { Modal, Form, InputNumber, Input, App } from 'antd'
import { api, emitDataChanged } from '../api/client'
import { useUsers } from '../store/UsersContext'
import type { Peak } from '../types'

interface CalibratePeakModalProps {
  peak: Peak | null
  open: boolean
  onClose: () => void
}

interface FormValues {
  rt: number
  abundance: number
  height: number
  mz?: number | null
  assignment?: string
}

export default function CalibratePeakModal({ peak, open, onClose }: CalibratePeakModalProps) {
  const [form] = Form.useForm<FormValues>()
  const { message } = App.useApp()
  const { currentUser } = useUsers()

  useEffect(() => {
    if (open && peak) {
      form.setFieldsValue({
        rt: peak.rt,
        abundance: peak.abundance,
        height: peak.height,
        mz: peak.mz ?? undefined,
        assignment: peak.assignment ?? '',
      })
    }
  }, [open, peak, form])

  const handleOk = async () => {
    if (!peak) return
    const v = await form.validateFields()
    try {
      await api.updatePeak(peak.id, {
        rt: Number(v.rt),
        abundance: Number(v.abundance),
        height: Number(v.height),
        mz: v.mz != null && Number.isFinite(Number(v.mz)) ? Number(v.mz) : null,
        assignment: v.assignment?.trim() || peak.assignment || '',
      }, currentUser.id)
      message.success(`已校峰：${peak.level} ${peak.side} 侧第 ${peak.seq} 号峰，审计记录已更新`)
      emitDataChanged(peak.caseId)
      onClose()
    } catch (e) {
      message.error(e instanceof Error ? e.message : '校峰保存失败')
    }
  }

  return (
    <Modal
      title="校峰 · 峰位校准"
      open={open}
      onCancel={onClose}
      onOk={handleOk}
      okText="保存校准"
      cancelText="取消"
      destroyOnHidden
      width={520}
    >
      {peak && (
        <div style={{ marginBottom: 14, padding: '10px 12px', borderRadius: 10, background: 'var(--surface-2)', border: '1px solid var(--border)', fontSize: 12.5, color: 'var(--text-2)', display: 'flex', gap: 14, flexWrap: 'wrap' }}>
          <span className="level-chip" style={{ color: peak.level === 'MS1' ? 'var(--trace-a)' : 'var(--trace-b)', background: 'transparent', padding: 0 }}>{peak.level}</span>
          <span>采集 <b style={{ color: peak.side === 'A' ? 'var(--trace-a)' : 'var(--trace-b)' }}>{peak.side}</b> · 第 {peak.seq} 号峰</span>
          <span className="num">原 RT {peak.rt.toFixed(3)} min</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 220 }}>{peak.assignment}</span>
        </div>
      )}
      <Form form={form} layout="vertical" requiredMark={false}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 14px' }}>
          <Form.Item name="rt" label="保留时间 RT (min)" rules={[{ required: true, message: '请输入保留时间' }]}>
            <InputNumber min={0} max={20} step={0.001} style={{ width: '100%' }} precision={3} />
          </Form.Item>
          <Form.Item name="abundance" label="丰度（相对基峰 %）" rules={[{ required: true, message: '请输入丰度' }]}>
            <InputNumber min={0} max={100} step={0.1} style={{ width: '100%' }} precision={1} />
          </Form.Item>
          <Form.Item name="height" label="峰高（响应 a.u.）">
            <InputNumber min={0} step={100} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="mz" label="特征 m/z（可选）">
            <InputNumber min={0} step={0.01} style={{ width: '100%' }} precision={2} placeholder="如 194.08" />
          </Form.Item>
        </div>
        <Form.Item name="assignment" label="峰归属 / 离子注释">
          <Input placeholder="如 定量子离子 m/z 110" maxLength={60} />
        </Form.Item>
      </Form>
      <div style={{ fontSize: 12, color: 'var(--text-3)' }}>
        保存后会写入审计日志（操作人、时间、修改前后值），并立即同步两侧对齐与谱图峰位。
      </div>
    </Modal>
  )
}
