import { useRef, useState } from 'react'
import { Modal, Form, Input, InputNumber, Radio, Button, App, Alert } from 'antd'
import { UploadOutlined, FileTextOutlined, CheckCircleFilled } from '@ant-design/icons'
import type { UploadFile } from 'antd'
import { api, emitCasesChanged, emitDataChanged, type SidePayload } from '../api/client'
import { parseSpectrumFile, type ParsedSpectrum } from '../utils/csv'
import { useUsers } from '../store/UsersContext'
import { useWorkspace } from '../store/WorkspaceContext'
import type { CaseDetail, Level } from '../types'

interface UploadVersionModalProps {
  open: boolean
  mode: 'create' | 'version'
  caseId?: string
  level?: Level
  onClose: () => void
  onCreated?: (detail: CaseDetail) => void
}

interface SlotState {
  file: File | null
  parsed: ParsedSpectrum | null
  error: string | null
  parsing: boolean
}

const emptySlot: SlotState = { file: null, parsed: null, error: null, parsing: false }

export default function UploadVersionModal({ open, mode, caseId, level: levelProp, onClose, onCreated }: UploadVersionModalProps) {
  const [form] = Form.useForm()
  const { message } = App.useApp()
  const { currentUser } = useUsers()
  const { level: wsLevel, selectCase, setLevel } = useWorkspace()
  const level: Level = levelProp ?? wsLevel
  const [submitting, setSubmitting] = useState(false)
  const [slotA, setSlotA] = useState<SlotState>(emptySlot)
  const [slotB, setSlotB] = useState<SlotState>(emptySlot)
  const [useMock, setUseMock] = useState(true)
  const inputARef = useRef<HTMLInputElement>(null)
  const inputBRef = useRef<HTMLInputElement>(null)

  const reset = () => {
    form.resetFields()
    setSlotA(emptySlot); setSlotB(emptySlot); setUseMock(true)
  }

  const pickFile = async (side: 'A' | 'B', file: File) => {
    const setter = side === 'A' ? setSlotA : setSlotB
    setter({ file, parsed: null, error: null, parsing: true })
    try {
      const parsed = await parseSpectrumFile(file)
      setter({ file, parsed, error: null, parsing: false })
      setUseMock(false)
      message.success(`已解析采集 ${side}：${parsed.kind === 'curve' ? `${parsed.rowCount} 个曲线点` : `${parsed.rowCount} 个峰`}`)
    } catch (e) {
      setter({ file, parsed: null, error: e instanceof Error ? e.message : '解析失败', parsing: false })
    }
  }

  const fileToPayload = (s: SlotState): SidePayload | null => {
    if (!s.parsed) return null
    if (s.parsed.kind === 'curve') return { points: s.parsed.points }
    return { peaks: s.parsed.peaks as unknown as Array<Record<string, unknown>> }
  }

  const handleOk = async () => {
    const meta = mode === 'create' ? await form.validateFields() : {}
    const payloadA = fileToPayload(slotA)
    const payloadB = fileToPayload(slotB)
    const hasFiles = !!(payloadA && payloadB)
    if (!hasFiles && !useMock) {
      message.error('请上传 A/B 两次采集的谱图文件，或勾选使用模拟谱图')
      return
    }
    if ((slotA.error || slotB.error) && !useMock) {
      message.error('存在解析失败的文件，请重新选择')
      return
    }
    setSubmitting(true)
    try {
      if (mode === 'create') {
        const detail = await api.createCase({
          code: meta.code || undefined,
          sampleName: meta.sampleName,
          analyte: meta.analyte,
          matrix: meta.matrix,
          instrument: meta.instrument,
          actorId: currentUser.id,
          level: meta.level ?? level,
          note: meta.note,
          mock: !hasFiles,
          A: hasFiles ? payloadA : null,
          B: hasFiles ? payloadB : null,
        })
        message.success(`复核单 ${detail.code} 已创建，${meta.level ?? level} 谱图 v1 已入库`)
        emitCasesChanged()
        selectCase(detail.id)
        setLevel(meta.level ?? level)
        onCreated?.(detail)
      } else if (caseId) {
        const detail = await api.newVersion(caseId, {
          level,
          note: form.getFieldValue('note') || undefined,
          actorId: currentUser.id,
          mock: !hasFiles,
          A: hasFiles ? payloadA : null,
          B: hasFiles ? payloadB : null,
        })
        message.success(`${level} 新版本已上传，峰表与谱图已更新`)
        emitDataChanged(caseId)
        onCreated?.(detail)
      }
      reset()
      onClose()
    } catch (e) {
      message.error(e instanceof Error ? e.message : '上传失败')
    } finally {
      setSubmitting(false)
    }
  }

  const renderSlot = (side: 'A' | 'B', slot: SlotState, inputRef: React.RefObject<HTMLInputElement>) => (
    <div
      className={`file-slot ${slot.file ? 'has-file' : ''}`}
      onClick={() => inputRef.current?.click()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter') inputRef.current?.click() }}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".csv,.txt,.tsv"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) pickFile(side, f)
          e.target.value = ''
        }}
      />
      {slot.file ? (
        <>
          <FileTextOutlined className="fs-icon" />
          <div className="fs-name">{slot.file.name}</div>
          {slot.parsing && <div className="fs-hint">正在解析…</div>}
          {slot.parsed && (
            <div className="fs-stats">
              <CheckCircleFilled /> {slot.parsed.kind === 'curve'
                ? `曲线 ${slot.parsed.rowCount} 点 · 自动检测峰位`
                : `峰表 ${slot.parsed.rowCount} 峰`}
              （点击重新选择）
            </div>
          )}
          {slot.error && <div className="fs-hint" style={{ color: 'var(--danger)' }}>{slot.error}</div>}
        </>
      ) : (
        <>
          <UploadOutlined className="fs-icon" />
          <div className="fs-name">上传采集 {side} 谱图文件</div>
          <div className="fs-hint">CSV/TXT：rt,intensity 曲线 或 rt,height,abundance 峰表</div>
        </>
      )}
    </div>
  )

  return (
    <Modal
      title={mode === 'create' ? '上传谱图 · 新建复核单' : `上传 ${level} 新版本`}
      open={open}
      onCancel={() => { reset(); onClose() }}
      onOk={handleOk}
      confirmLoading={submitting}
      okText={mode === 'create' ? '创建并入库' : '上传新版本'}
      cancelText="取消"
      width={640}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" initialValues={{ level }}>
        {mode === 'create' && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 14px' }}>
              <Form.Item name="code" label="复核单编号（留空自动生成）">
                <Input placeholder="MS-20261206-007" />
              </Form.Item>
              <Form.Item name="level" label="谱图级别" rules={[{ required: true }]}>
                <Radio.Group optionType="button" buttonStyle="solid"
                  options={[{ value: 'MS1', label: '一级 MS1' }, { value: 'MS2', label: '二级 MS2' }]} />
              </Form.Item>
              <Form.Item name="sampleName" label="样品名称" rules={[{ required: true, message: '请输入样品名称' }]}>
                <Input placeholder="如 尿液样本 U-207" />
              </Form.Item>
              <Form.Item name="analyte" label="目标物" rules={[{ required: true, message: '请输入目标物' }]}>
                <Input placeholder="如 苯丙胺" />
              </Form.Item>
              <Form.Item name="matrix" label="基质">
                <Input placeholder="如 人尿液" />
              </Form.Item>
              <Form.Item name="instrument" label="仪器">
                <Input placeholder="如 Thermo TSQ Quantis" />
              </Form.Item>
            </div>
            <Form.Item name="note" label="备注">
              <Input.TextArea rows={2} placeholder="采集条件、前处理说明等（可选）" />
            </Form.Item>
          </>
        )}
        {mode === 'version' && (
          <Alert
            type="info" showIcon style={{ marginBottom: 14 }}
            message={`将为当前复核单的 ${level} 追加一个新版本，旧版本与退回记录保留可查`}
          />
        )}

        <div className="modal-section-title">两次采集谱线（A / B）</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
          {renderSlot('A', slotA, inputARef)}
          {renderSlot('B', slotB, inputBRef)}
        </div>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: 'var(--text-2)', cursor: 'pointer' }}>
          <input type="checkbox" checked={useMock} onChange={(e) => setUseMock(e.target.checked)} />
          未上传文件时，使用内置模拟谱图（含可控的峰位与丰度差异，便于复核演示）
        </label>
        {mode === 'version' && (
          <Form.Item name="note" label="版本说明" style={{ marginTop: 14, marginBottom: 0 }}>
            <Input.TextArea rows={2} placeholder="如：按退回意见重新积分并对齐 RT 后重传" />
          </Form.Item>
        )}
        <div style={{ marginTop: 10, fontSize: 12, color: 'var(--text-3)' }}>
          数据经 Node 模拟接口写入 SQLite（server/data/msrw.sqlite），操作全程记录审计日志。
        </div>
      </Form>
    </Modal>
  )
}
