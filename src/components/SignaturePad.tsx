import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Button } from 'antd'
import { ClearOutlined } from '@ant-design/icons'

export interface SignaturePadHandle {
  clear: () => void
  toDataURL: () => string | null
  isEmpty: () => boolean
}

/** 手写签字板: Pointer 事件绘制, 输出 PNG dataURL */
const SignaturePad = forwardRef<SignaturePadHandle, { height?: number }>(({ height = 180 }, ref) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const hasInk = useRef(false)
  const [ink, setInk] = useState(false)

  const setupCanvas = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ratio = window.devicePixelRatio || 1
    const rect = canvas.getBoundingClientRect()
    canvas.width = rect.width * ratio
    canvas.height = rect.height * ratio
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.scale(ratio, ratio)
    ctx.lineWidth = 2.4
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = 'var(--text)'
    // 用实际计算色(深色主题下签字仍用深色墨? 签字背景为白)
    ctx.strokeStyle = '#1f2a44'
  }

  useEffect(() => {
    setupCanvas()
    const onResize = () => setupCanvas()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const start = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault()
    canvasRef.current?.setPointerCapture(e.pointerId)
    drawing.current = true
    const ctx = canvasRef.current?.getContext('2d')
    const { x, y } = pos(e)
    if (ctx) { ctx.beginPath(); ctx.moveTo(x, y) }
  }
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const { x, y } = pos(e)
    ctx.lineTo(x, y)
    ctx.stroke()
    if (!hasInk.current) { hasInk.current = true; setInk(true) }
  }
  const end = () => { drawing.current = false }

  const clearCanvas = () => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height)
    hasInk.current = false
    setInk(false)
  }

  useImperativeHandle(ref, () => ({
    clear: clearCanvas,
    isEmpty: () => !hasInk.current,
    toDataURL: () => {
      const canvas = canvasRef.current
      if (!canvas || !hasInk.current) return null
      return canvas.toDataURL('image/png')
    },
  }))

  return (
    <div>
      <canvas
        ref={canvasRef}
        className="signature-pad-canvas"
        style={{ height }}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerLeave={end}
      />
      <div className="signature-pad-toolbar">
        <span style={{ fontSize: 12, color: 'var(--text-3)' }}>
          {ink ? '已采集笔迹，可清除重签' : '请在上方区域手写签名'}
        </span>
        <Button size="small" icon={<ClearOutlined />} onClick={clearCanvas}>
          清除重签
        </Button>
      </div>
    </div>
  )
})

SignaturePad.displayName = 'SignaturePad'
export default SignaturePad
