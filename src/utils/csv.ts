// 实验室 CSV/TXT 谱图文件解析: 支持曲线(rt,intensity)与峰表(rt,height,abundance,mz,assignment)
export interface ParsedSpectrum {
  kind: 'curve' | 'peaks'
  points: [number, number][]
  peaks: Array<{ rt: number; height: number; abundance: number; mz: number | null; assignment: string }>
  rowCount: number
}

const RT_KEYS = ['rt', 'retentiontime', 'retention_time', 'time', 'retention', '保留时间', '时间', 'rtmin']
const Y_KEYS = ['intensity', 'y', 'response', 'signal', 'abundance', 'relativeabundance', '丰度', '响应', '强度', '响应强度']
const HEIGHT_KEYS = ['height', 'peakheight', 'peak_height', '峰高', '高度']
const ABUND_KEYS = ['abundance', 'relabundance', 'relativeabundance', '丰度', '相对丰度', 'relative']
const MZ_KEYS = ['mz', 'mass', 'm/z', '质荷比']
const NAME_KEYS = ['assignment', 'name', 'peakname', 'compound', '归属', '注释', '名称', '化合物']

function normHeader(s: string) {
  return s.trim().toLowerCase().replace(/[\s()（）\[\]单位:：.%]/g, '')
}

function splitLine(line: string): string[] {
  if (line.includes('\t')) return line.split('\t')
  if (line.includes(';')) return line.split(';')
  if (line.includes(',')) return line.split(',')
  return line.split(/\s+/)
}

function matchKey(header: string[], keys: string[]): number {
  for (let i = 0; i < header.length; i++) {
    const h = normHeader(header[i])
    if (keys.some((k) => normHeader(k) === h || h.includes(normHeader(k)))) return i
  }
  return -1
}

export async function parseSpectrumFile(file: File): Promise<ParsedSpectrum> {
  const text = await file.text()
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0)
  if (lines.length < 2) throw new Error('文件内容为空或只有一行')

  const firstCells = splitLine(lines[0]).map((s) => s.trim())
  const firstNumeric = firstCells.every((c) => Number.isFinite(Number(c)))
  const hasHeader = !firstNumeric && /[a-zA-Z一-鿿]/.test(lines[0])

  let header: string[] = []
  let dataLines = lines
  if (hasHeader) {
    header = firstCells
    dataLines = lines.slice(1)
  }

  const idxRt = hasHeader ? matchKey(header, RT_KEYS) : 0
  const idxHeight = hasHeader ? matchKey(header, HEIGHT_KEYS) : 1
  const idxAbund = hasHeader ? matchKey(header, ABUND_KEYS) : hasHeader ? -1 : 2
  const idxMz = hasHeader ? matchKey(header, MZ_KEYS) : -1
  const idxName = hasHeader ? matchKey(header, NAME_KEYS) : -1
  const idxY = hasHeader ? matchKey(header, Y_KEYS) : 1

  const rows = dataLines.map((line) => splitLine(line).map((c) => c.trim().replace(/["']/g, '')))

  // 峰表判定: 有丰度/峰高表头且行数不多, 或存在 mz/归属列
  const looksLikePeaks = hasHeader && (idxAbund >= 0 || idxHeight >= 0 || idxMz >= 0 || idxName >= 0) && rows.length <= 60

  if (looksLikePeaks) {
    const peaks = rows.map((r, i) => {
      const rt = Number(r[idxRt >= 0 ? idxRt : 0])
      const height = idxHeight >= 0 ? Number(r[idxHeight]) : Number(r[1]) || 0
      let abundance = idxAbund >= 0 ? Number(r[idxAbund]) : NaN
      if (!Number.isFinite(abundance) || abundance === 0) {
        // 由峰高归一到相对丰度
        abundance = NaN
      }
      const mz = idxMz >= 0 ? Number(r[idxMz]) : NaN
      const assignment = idxName >= 0 ? r[idxName] : `检出峰 P${String(i + 1).padStart(2, '0')}`
      return {
        rt,
        height: Number.isFinite(height) ? height : 0,
        abundance: Number.isFinite(abundance) ? abundance : 0,
        mz: Number.isFinite(mz) ? mz : null,
        assignment: assignment || `检出峰 P${String(i + 1).padStart(2, '0')}`,
      }
    }).filter((p) => Number.isFinite(p.rt))
    // 丰度缺省时按峰高归一
    if (peaks.length && peaks.every((p) => !p.abundance)) {
      const sum = peaks.reduce((s, p) => s + (p.height || 1), 0)
      peaks.forEach((p) => { p.abundance = Math.round(((p.height || 1) / sum) * 1000) / 10 })
    }
    return { kind: 'peaks', points: [], peaks, rowCount: peaks.length }
  }

  // 曲线: rt + 响应
  const points: [number, number][] = rows
    .map((r) => [Number(r[idxRt >= 0 ? idxRt : 0]), Number(r[idxY >= 0 ? idxY : 1])] as [number, number])
    .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))
    .sort((a, b) => a[0] - b[0])
  if (!points.length) throw new Error('未能从文件中解析出谱线数据（需要 rt,intensity 两列）')
  return { kind: 'curve', points, peaks: [], rowCount: points.length }
}
