import { Board, FinalScreen, QuestionPanel, ScoreBar, stageLabel } from '../components/GameParts';
import { JoinOverlay } from '../components/JoinOverlay';
import { SoundToggle, ThemeToggle } from '../components/Toggles';
import { useGameSounds, useGameState, useServerNow } from '../useGame';

function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.().catch(() => undefined);
}

/** Екран для проєктора: лише перегляд, без керування. Відповідь з’являється, коли її відкрито. */
export function ProjectorPage() {
  const { game, connected, offset } = useGameState('projector');
  const active = game?.active ?? null;
  const now = useServerNow(offset, active?.status === 'running');
  useGameSounds(game, now);

  return (
    <div className="game projector">
      <div className="projector-tools">
        <span className={`conn${connected ? ' on' : ''}`} title={connected ? 'Підключено' : 'Немає зв’язку'} />
        <SoundToggle />
        <ThemeToggle />
        <button className="btn btn-sm" onClick={toggleFullscreen}>
          ⛶ На весь екран
        </button>
      </div>

      <div className="game-stage">
        {game === undefined && <div className="idle">{connected ? 'Завантаження…' : 'Підключення до сервера…'}</div>}
        {game === null && <div className="idle">Очікуємо початку гри…</div>}

        {game && game.phase === 'board' && (
          <>
            {game.stageCount > 1 && <div className="stage-strip">{stageLabel(game)}</div>}
            <Board game={game} />
          </>
        )}
        {game && game.phase === 'question' && active && <QuestionPanel active={active} now={now} playAudio />}
        {game && game.phase === 'finished' && <FinalScreen game={game} />}
      </div>

      {game && <ScoreBar game={game} className="projector-scores" />}
      {game && <JoinOverlay game={game} />}
    </div>
  );
}
