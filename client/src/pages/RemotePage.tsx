import { clearToken } from '../api';
import { FinalScreen, QuestionPanel, ScoreBar, stageLabel } from '../components/GameParts';
import { SoundToggle, ThemeToggle } from '../components/Toggles';
import { useGameSounds, useGameState, useHostActions, useJoinCandidates, useServerNow } from '../useGame';

function logout(): void {
  clearToken();
  window.dispatchEvent(new Event('quizz:unauthorized'));
}

/** Спрощений пульт для телефону: вибір питання, стоп/старт, вибір учасника, правильно/неправильно. */
export function RemotePage() {
  const { game, connected, offset } = useGameState('host');
  const { act, error } = useHostActions();
  const active = game?.active ?? null;
  const now = useServerNow(offset, active?.status === 'running');
  useGameSounds(game, now);
  const candidates = useJoinCandidates(game?.join.url ?? null);

  function toggleJoin() {
    if (!game) return;
    if (game.join.open) {
      void act('join-close');
      return;
    }
    const url = game.join.url ?? candidates[0];
    if (!url) {
      window.alert('Не вдалося визначити адресу для приєднання.');
      return;
    }
    void act('join-open', { url });
  }

  return (
    <div className="remote">
      <div className="game-top">
        <span className="title">{game ? game.quizTitle : 'Пульт'}</span>
        {game && game.stageCount > 1 && game.phase !== 'finished' && (
          <span className="pill">{stageLabel(game)}</span>
        )}
        <span className={`conn${connected ? ' on' : ''}`} />
        <span className="spacer" />
        {game && game.phase !== 'finished' && (
          <button className={`btn btn-sm${game.join.open ? ' btn-primary' : ''}`} onClick={toggleJoin}>
            📱 QR
          </button>
        )}
        <SoundToggle />
        <ThemeToggle />
        <button className="btn btn-sm btn-ghost" onClick={logout}>
          Вийти
        </button>
      </div>

      <div className="remote-body">
        {game === undefined && <p className="muted">{connected ? 'Завантаження…' : 'Підключення до сервера…'}</p>}
        {game === null && (
          <p className="muted">Гру ще не розпочато. Запустіть її з комп’ютера на сторінці «Гра».</p>
        )}

        {game && game.phase === 'board' && (
          <>
            {game.categories.map((c) => (
              <section key={c.id} className="remote-cat">
                <h3>{c.name}</h3>
                <div className="remote-grid">
                  {c.questions.map((q) => (
                    <button
                      key={q.id}
                      className="btn btn-primary"
                      disabled={q.used}
                      onClick={() => void act('open', { questionId: q.id })}
                    >
                      {q.used ? '·' : q.points}
                    </button>
                  ))}
                </div>
              </section>
            ))}
            <button
              className={`btn${game.allClosed ? ' btn-primary' : ''}`}
              onClick={() => {
                if (window.confirm('Завершити гру?')) void act('finish');
              }}
            >
              Завершити гру
            </button>
          </>
        )}

        {game && game.phase === 'question' && active && (
          <QuestionPanel active={active} now={now} host>
            <div className="big-actions">
              {active.status === 'running' && (
                <button className="btn btn-primary btn-lg full" onClick={() => void act('pause')}>
                  ⏸ Стоп
                </button>
              )}
              {active.status === 'paused' && (
                <button className="btn btn-primary btn-lg full" onClick={() => void act('resume')}>
                  ▶ Продовжити
                </button>
              )}
              {active.status !== 'running' && !active.resolved && (
                <>
                  <button
                    className="btn btn-good btn-lg"
                    disabled={active.selectedId === null}
                    onClick={() => void act('judge', { correct: true })}
                  >
                    ✓ Правильно
                  </button>
                  <button
                    className="btn btn-bad btn-lg"
                    disabled={active.selectedId === null}
                    onClick={() => void act('judge', { correct: false })}
                  >
                    ✗ Неправильно
                  </button>
                </>
              )}
              <button className="btn btn-lg full" onClick={() => void act('close')}>
                Закрити питання
              </button>
            </div>
            {active.status !== 'running' && !active.resolved && active.selectedId === null && (
              <div className="muted small" style={{ textAlign: 'center' }}>
                Оберіть учасника внизу.
              </div>
            )}
          </QuestionPanel>
        )}

        {game && game.phase === 'finished' && (
          <FinalScreen game={game}>
            <button className="btn btn-primary btn-lg" onClick={() => void act('dismiss')}>
              Нова гра
            </button>
          </FinalScreen>
        )}

        {error && <p className="error">{error}</p>}
      </div>

      {game && (
        <ScoreBar
          game={game}
          onPick={game.phase === 'question' ? (id) => void act('select', { participantId: id }) : undefined}
        />
      )}
    </div>
  );
}
