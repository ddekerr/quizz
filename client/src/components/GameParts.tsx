import type { CSSProperties, ReactNode } from 'react';
import { DIFFICULTY_LABELS, type ActiveView, type GameView, type ParticipantView } from '../types';
import { formatTime, remainingMs } from '../useGame';
import { QuestionAudio } from './QuestionAudio';

const ROWS = 5;

/** Підпис етапу: «Етап 2/3 · бали ×2». Для гри з одним етапом повертає порожній рядок. */
export function stageLabel(game: GameView): string {
  if (game.stageCount <= 1) return '';
  const base = `Етап ${game.stageIndex + 1}/${game.stageCount}`;
  return game.stageMultiplier > 1 ? `${base} · бали ×${game.stageMultiplier}` : base;
}

// ---------- Дошка питань ----------

export function Board(props: { game: GameView; onOpen?: (questionId: number) => void }) {
  const { categories } = props.game;
  return (
    <div className="board" style={{ '--cols': categories.length } as CSSProperties}>
      {categories.map((c) => (
        <div key={`head-${c.id}`} className="board-head">
          {c.name}
        </div>
      ))}
      {Array.from({ length: ROWS }).flatMap((_, row) =>
        categories.map((c) => {
          const q = c.questions[row];
          if (!q) return <div key={`${c.id}-${row}`} />;
          return (
            <button
              key={q.id}
              className={`qcard${q.used ? ' used' : ''}`}
              disabled={q.used || !props.onOpen}
              title={DIFFICULTY_LABELS[q.difficulty]}
              onClick={() => props.onOpen?.(q.id)}
            >
              {q.used ? '' : q.points}
              <span className={`dot ${q.difficulty}`} />
            </button>
          );
        }),
      )}
    </div>
  );
}

// ---------- Відкрите питання ----------

const STATUS_LABEL: Record<ActiveView['status'], string> = {
  running: '',
  paused: 'Пауза',
  revealed: 'Час вийшов',
};

export function QuestionPanel(props: {
  active: ActiveView;
  now: number;
  /** true — екран ведучого: відповідь видно завжди, але з позначкою, що глядачам її ще не показано. */
  host?: boolean;
  /** true — екран проєктора: музика питання вмикається сама. */
  playAudio?: boolean;
  children?: ReactNode;
}) {
  const { active, host } = props;
  const left = remainingMs(active, props.now);
  const fraction = active.durationMs > 0 ? Math.min(1, left / active.durationMs) : 0;
  const low = active.status === 'running' && left <= 5000;
  const revealed = active.status === 'revealed';
  const timerClass = `timer${low ? ' low' : ''}${active.status === 'paused' ? ' paused' : ''}`;
  const hiddenFromAudience = Boolean(host) && !revealed;

  return (
    <div className="qpanel">
      <div className="qmeta">
        <span className="cat">{active.categoryName}</span>
        <span className="pts">{active.points}</span>
        <span className={`pill ${active.difficulty}`}>{DIFFICULTY_LABELS[active.difficulty]}</span>
      </div>

      <div className="qbody">
        {active.text && <div className="qtext">{active.text}</div>}
        {active.imagePath && <img className="qimage" src={active.imagePath} alt="" />}
        {active.audioPath && (
          <QuestionAudio key={active.questionId} src={active.audioPath} status={active.status} autoplay={Boolean(props.playAudio)} />
        )}
      </div>

      {!revealed && (
        <div className={timerClass}>
          <div className="timer-bar">
            <div className="timer-fill" style={{ width: `${fraction * 100}%` }} />
          </div>
          <div className="timer-digits">{formatTime(left)}</div>
          {active.status === 'paused' && <div className="timer-state">{STATUS_LABEL.paused}</div>}
        </div>
      )}

      {active.selectedName && !revealed && (
        <div className="answering">
          🎤 Відповідає: <strong>{active.selectedName}</strong>
        </div>
      )}

      {active.buzzes.length > 0 && !revealed && (
        <div className="buzz-list">
          {active.buzzes.map((b, i) => (
            <span key={b.participantId} className={`buzz-chip${i === 0 ? ' first' : ''}`}>
              {i === 0 ? '🥇' : `${i + 1}.`} {b.name}
              {i > 0 && <em> +{b.lagMs} мс</em>}
            </span>
          ))}
        </div>
      )}

      {active.answer && (
        <div className={`answer${hiddenFromAudience ? ' hidden-from-audience' : ''}`}>
          <div className="label">
            {hiddenFromAudience
              ? 'Правильна відповідь (глядачам ще не показано)'
              : active.resolved
                ? 'Правильна відповідь'
                : STATUS_LABEL.revealed + ' · правильна відповідь'}
          </div>
          {active.answer.text && <div className="value">{active.answer.text}</div>}
          {active.answer.imagePath && <img src={active.answer.imagePath} alt="" />}
        </div>
      )}

      {props.children}
    </div>
  );
}

// ---------- Рахунок ----------

export function ScoreBar(props: {
  game: GameView;
  /** Якщо задано, учасників можна обирати (лише на паузі й поки на питання не відповіли правильно). */
  onPick?: (participantId: number | null) => void;
  className?: string;
}) {
  const { game, onPick } = props;
  const active = game.active;
  const canPick = Boolean(onPick) && active !== null && active.status !== 'running' && !active.resolved;

  return (
    <div className={`scorebar${props.className ? ` ${props.className}` : ''}`}>
      {game.participants.map((p) => {
        const answered = active?.answeredIds.includes(p.id) ?? false;
        const selected = active?.selectedId === p.id;
        const pickable = canPick && !answered;
        const className = `score-item${selected ? ' selected' : ''}${answered ? ' answered' : ''}${pickable ? ' pickable' : ''}`;
        const body = <ScoreBody participant={p} showPhone={Boolean(onPick)} />;
        if (!onPick) {
          return (
            <div key={p.id} className={className}>
              {body}
            </div>
          );
        }
        return (
          <button
            key={p.id}
            className={className}
            disabled={!pickable}
            onClick={() => onPick(selected ? null : p.id)}
          >
            {body}
          </button>
        );
      })}
    </div>
  );
}

function ScoreBody({ participant, showPhone }: { participant: ParticipantView; showPhone: boolean }) {
  return (
    <>
      <div className="name">
        {showPhone && participant.phone ? '📱 ' : ''}
        {participant.name}
      </div>
      {participant.members && <div className="members">{participant.members}</div>}
      <div className={`score${participant.score < 0 ? ' negative' : ''}`}>{participant.score}</div>
    </>
  );
}

// ---------- Фінал ----------

export function FinalScreen(props: { game: GameView; children?: ReactNode }) {
  const sorted = [...props.game.participants].sort((a, b) => b.score - a.score);
  const places: number[] = [];
  sorted.forEach((p, i) => places.push(i > 0 && p.score === sorted[i - 1].score ? places[i - 1] : i + 1));
  const top = sorted[0]?.score;
  const winners = sorted.filter((p) => p.score === top);

  return (
    <div className="final">
      <h1>
        {winners.length === 0
          ? 'Гру завершено'
          : `🏆 ${winners.length > 1 ? 'Переможці' : 'Переможець'}: ${winners.map((w) => w.name).join(', ')}`}
      </h1>
      <div className="muted">{props.game.quizTitle}</div>
      <div className="rank">
        {sorted.map((p, i) => (
          <div key={p.id} className={`rank-row${places[i] === 1 ? ' first' : ''}`}>
            <span className="place">{places[i]}</span>
            <span>
              {p.name}
              {p.members && <span className="muted small"> ({p.members})</span>}
            </span>
            <span className={`score${p.score < 0 ? ' negative' : ''}`}>{p.score}</span>
          </div>
        ))}
      </div>
      {props.children}
    </div>
  );
}
