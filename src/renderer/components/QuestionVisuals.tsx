// The visuals of a question to the user, wherever it appears (ADR 0382, Group Q point 1: «una domanda su qualcosa di
// visivo lo mostra ovunque appaia»): the images it names and its brief's images (AskImages.tsx: thumbnails, a click opens
// them large, a before/after pair gets «Prima / Dopo») and its brief's slides (SlideDeck.tsx, browsable). One pure set
// (lib/question-visuals.ts) so the closed row, «Dettagli» and the open card cannot disagree. Size 's' = the closed row of
// the Orchestrator's list (small, one line), 'l' = «Dettagli». Used by OrchAskCard.tsx (QuestionCard) and QuestionDetails.tsx.
import { useEffect, useState } from 'react';
import type { PendingRequest } from '@shared/contract';
import { loadItems, useApp } from '../store/store';
import { hasVisuals, questionVisuals } from '../lib/question-visuals';
import { AskImages } from './AskImages';
import { SlideDeck } from './SlideDeck';

export function QuestionVisuals({ req, size, testBase = 'question-visuals' }: { req: PendingRequest; size: 's' | 'm' | 'l'; testBase?: string }) {
  const items = useApp(s => s.items[req.chatId]);
  const closed = useApp(s => !!s.chats[req.chatId]?.closedAt);
  const [tried, setTried] = useState(false);
  useEffect(() => { if (items === undefined && !closed && !tried) void loadItems(req.chatId).finally(() => setTried(true)); }, [items, closed, req.chatId, tried]);
  const v = questionVisuals(req, items);
  if (!hasVisuals(v)) return null;
  return (
    <div className={`q-visuals q-visuals-${size}`} data-testid={testBase}>
      {v.images.length > 0 && <AskImages images={v.images} testBase={testBase} size={size} />}
      {v.slides.length > 0 && <SlideDeck slides={v.slides} testBase={testBase} size={size} />}
    </div>
  );
}
