import { db } from './db.js';

const LABELS = {
  agitation: '躁动观察', pain: '疼痛评估', nausea: '恶心呕吐', shiver: '寒战记录',
  hypoxemia: '低氧血症', hypertension: '血压监测', urinary: '排尿情况',
};

/** 生成模拟随访照片 SVG(无外部图片资源,自带占位色块语义) */
function photoSvg(photo) {
  const h = photo.hue ?? 200;
  const h2 = (h + 40) % 360;
  const w = 480;
  const hgt = 320;
  const d = new Date(photo.taken_at);
  const time = `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  // 确定性"伪随机"图形,让每张照片看起来不同
  const seed = photo.id.split('').reduce((s, c) => s + c.charCodeAt(0), 0);
  const blobs = Array.from({ length: 5 }, (_, i) => {
    const cx = 60 + ((seed * (i + 3) * 37) % (w - 120));
    const cy = 50 + ((seed * (i + 7) * 53) % (hgt - 120));
    const r = 30 + ((seed * (i + 1) * 17) % 70);
    const op = 0.12 + (i % 3) * 0.05;
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="hsl(${h2},55%,72%)" opacity="${op}"/>`;
  }).join('');
  const bars = Array.from({ length: 7 }, (_, i) => {
    const bh = 40 + ((seed * (i + 5) * 29) % 140);
    return `<rect x="${40 + i * 58}" y="${hgt - 48 - bh}" width="30" height="${bh}" rx="6" fill="hsl(${h},45%,${55 + i * 3}%)" opacity="0.35"/>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${hgt}" viewBox="0 0 ${w} ${hgt}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="hsl(${h},48%,88%)"/>
      <stop offset="1" stop-color="hsl(${h2},42%,76%)"/>
    </linearGradient>
  </defs>
  <rect width="${w}" height="${hgt}" fill="url(#g)"/>
  ${blobs}${bars}
  <rect x="0" y="${hgt - 56}" width="${w}" height="56" fill="rgba(15,23,42,0.62)"/>
  <text x="20" y="${hgt - 32}" fill="#fff" font-size="18" font-family="sans-serif">${photo.label}</text>
  <text x="20" y="${hgt - 12}" fill="rgba(255,255,255,0.75)" font-size="13" font-family="sans-serif">${time} · ${photo.patient_id} · 模拟影像</text>
  <circle cx="${w - 30}" cy="28" r="10" fill="hsl(${h},70%,45%)"/>
  <text x="${w - 44}" y="33" text-anchor="end" fill="#fff" font-size="12" font-family="sans-serif">PACU</text>
</svg>`;
}

export function handlePhoto(req, res, id) {
  const photo = db.prepare('SELECT * FROM photos WHERE id = ?').get(id);
  if (!photo) {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ code: 404, message: '照片不存在' }));
  }
  const svg = photoSvg(photo);
  res.writeHead(200, {
    'Content-Type': 'image/svg+xml; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
  });
  res.end(svg);
}

export { LABELS };
