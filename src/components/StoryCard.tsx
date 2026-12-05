// 校核剧本引导卡：把需求中的典型工作流做成可一键复现的步骤

import { Show } from 'solid-js';
import { ui, setUi } from '../store';
import { controller } from '../map/controller';
import { STORY_BREAKS } from '../core/suitability';

const STEPS = [
  { n: 1, title: '定位深槽段', desc: '主深槽：淤泥底质、流速约 0.15 m/s、水深逾 5 m' },
  { n: 2, title: '收紧适宜阈值', desc: '右拖色带断点，不适宜线由 28 提至 48 分' },
  { n: 3, title: '红框校核斑块', desc: '深槽两侧 SC-01 / SC-02 斑块受影响部分立即标红' },
  { n: 4, title: '翻回上游对比', desc: '上游 UP-01 浅台地斑块保持最适宜，据此调整布置' },
];

export default function StoryCard() {
  return (
    <Show when={ui.storyOpen}>
      <div class="story-card">
        <div class="story-head">
          <span class="story-badge">校核剧本</span>
          <span class="story-title">深槽段斑块阈值校核</span>
          <button class="icon-btn story-close" title="收起" onClick={() => setUi('storyOpen', false)}>
            ✕
          </button>
        </div>
        <ol class="story-steps">
          {STEPS.map((s) => (
            <li class={`story-step ${ui.storyStep >= s.n ? 'done' : ''} ${ui.storyStep === s.n ? 'current' : ''}`}>
              <span class="step-num">{ui.storyStep >= s.n ? '✓' : s.n}</span>
              <span class="step-body">
                <b>{s.title}</b>
                <small>{s.desc}</small>
              </span>
              {s.n === 1 && (
                <button class="btn btn-mini" onClick={() => { setUi('storyStep', 1); controller.focusPool(); }}>
                  定位
                </button>
              )}
              {s.n === 2 && (
                <button
                  class="btn btn-mini btn-warn"
                  onClick={() => {
                    setUi('storyStep', 2);
                    void controller.animateBreaks([...STORY_BREAKS]);
                  }}
                >
                  调阈值
                </button>
              )}
              {s.n === 4 && (
                <button
                  class="btn btn-mini"
                  onClick={() => {
                    setUi('storyStep', 3);
                    controller.focusUpstream();
                  }}
                >
                  对比
                </button>
              )}
            </li>
          ))}
        </ol>
        <div class="story-actions">
          <button class="btn btn-primary btn-sm" disabled={!ui.ready} onClick={() => void controller.playStory()}>
            ▶ 自动演练全流程
          </button>
          <button class="btn btn-ghost btn-sm" onClick={() => controller.resetThresholds()}>
            复位阈值与视角
          </button>
        </div>
      </div>
    </Show>
  );
}
