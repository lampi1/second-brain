// A slide deck inside a question (ADR 0382, Group Q point 3: «le slide si vedono come immagini, sfogliabili dentro la
// domanda»): the brief's slides (one exported image per page) shown one at a time, large, with ‹ › and «3 / 12»;
// ← → move too when the deck has the focus, and a click opens the page in ImageZoom (all pages, ← → there as well).
// Each page is read like any question image (AskImages.tsx loadLocalImage: allowed folders, magic bytes, size), only
// when it is shown. Used by DecisionCard.tsx (BriefEvidence) and QuestionVisuals.tsx.
import { useCallback, useEffect, useState } from 'react';
import type { AskImageResult } from '@shared/contract';
import { loadLocalImage } from './AskImages';
import { ImageZoom } from './ImageZoom';
import { stepSlide } from '../lib/question-visuals';
import { t } from '../i18n';

function useSlide(path: string | undefined): AskImageResult | null {
  const [res, setRes] = useState<{ path: string; r: AskImageResult } | null>(null);
  useEffect(() => {
    if (!path) return;
    let live = true;
    void loadLocalImage(path).then(r => { if (live) setRes({ path, r }); });
    return () => { live = false; };
  }, [path]);
  return res && res.path === path ? res.r : null;
}

export function SlideDeck({ slides, testBase, size = 'l' }: { slides: readonly string[]; testBase: string; size?: 's' | 'm' | 'l' }) {
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState<{ src: string; caption: string }[] | null>(null);
  const count = slides.length;
  const at = Math.min(index, Math.max(0, count - 1));
  const r = useSlide(slides[at]);
  const go = useCallback((step: number) => setIndex(i => stepSlide(i, step, count)), [count]);
  const close = useCallback(() => setZoom(null), []);
  if (!count) return null;
  const caption = t('chat.slides.caption', { n: at + 1, total: count });
  const open = async () => {
    const all = await Promise.all(slides.map(loadLocalImage));
    setZoom(all.map((x, i) => ({ src: x.kind === 'image' ? x.dataUrl : '', caption: t('chat.slides.caption', { n: i + 1, total: count }) })).filter(x => x.src));
  };
  return (
    <div className={`slide-deck slide-deck-${size}`} data-testid={`${testBase}-slides`} tabIndex={0} aria-label={t('chat.slides.label', { total: count })}
      onKeyDown={e => { if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); go(1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); go(-1); } }}>
      <div className="slide-deck-stage">
        {r?.kind === 'image'
          ? <button type="button" className="slide-deck-open" onClick={() => void open()} aria-label={t('chat.images.openButtonLabel', { caption })} data-tip={t('chat.images.openTip')} data-testid={`${testBase}-slide`}>
              <img src={r.dataUrl} alt={caption} draggable={false} />
            </button>
          : r ? <p className="slide-deck-bad" data-testid={`${testBase}-slide-bad`}>{t('chat.images.notShown', { caption, reason: r.reason })}</p>
            : <span className="ask-img-wait slide-deck-wait" aria-hidden="true" />}
      </div>
      {count > 1 && (
        <div className="slide-deck-nav">
          <button type="button" className="slide-deck-btn" onClick={() => go(-1)} disabled={at === 0} aria-label={t('chat.slides.prev')} data-testid={`${testBase}-slide-prev`}>‹</button>
          <span className="slide-deck-n" data-testid={`${testBase}-slide-n`}>{at + 1} / {count}</span>
          <button type="button" className="slide-deck-btn" onClick={() => go(1)} disabled={at === count - 1} aria-label={t('chat.slides.next')} data-testid={`${testBase}-slide-next`}>›</button>
        </div>
      )}
      {zoom && zoom.length > 0 && <ImageZoom images={zoom} index={Math.min(at, zoom.length - 1)} onMove={setIndex} onClose={close} testBase={`${testBase}-slides`} />}
    </div>
  );
}
