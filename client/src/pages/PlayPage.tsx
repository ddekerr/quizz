import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import { Board, FinalScreen, QuestionPanel, ScoreBar, stageLabel } from '../components/GameParts';
import { Shell } from '../components/Shell';
import { SoundToggle, ThemeToggle } from '../components/Toggles';
import { Link } from '../router';
import type { GameMode, GameView, NewParticipant, QuizDto, SavedParticipant } from '../types';
import { useGameSounds, useGameState, useHostActions, useJoinCandidates, useServerNow } from '../useGame';

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : 'Сталася помилка';
}

// ======================= Налаштування нової гри =======================

function Setup() {
  const [quizzes, setQuizzes] = useState<QuizDto[]>([]);
  const [saved, setSaved] = useState<SavedParticipant[]>([]);
  const [quizId, setQuizId] = useState<number | null>(null);
  const [mode, setMode] = useState<GameMode>('individual');
  const [list, setList] = useState<NewParticipant[]>([]);
  const [name, setName] = useState('');
  const [members, setMembers] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.quizzes(), api.participants()])
      .then(([q, p]) => {
        setQuizzes(q);
        setSaved(p);
        setQuizId(q[0]?.id ?? null);
      })
      .catch((err) => setError(messageOf(err)))
      .finally(() => setLoading(false));
  }, []);

  const kind = mode === 'teams' ? 'team' : 'player';
  const taken = new Set(list.map((p) => p.name.toLowerCase()));
  const suggestions = saved.filter((s) => s.kind === kind && !taken.has(s.name.toLowerCase()));

  function add(newName: string, newMembers = '') {
    const value = newName.trim();
    if (!value) return;
    if (taken.has(value.toLowerCase())) {
      setError(`«${value}» уже додано`);
      return;
    }
    setError('');
    setList([...list, { name: value, members: newMembers.trim() }]);
  }

  function submitParticipant(e: FormEvent) {
    e.preventDefault();
    add(name, members);
    setName('');
    setMembers('');
  }

  function changeMode(next: GameMode) {
    if (next === mode) return;
    if (list.length > 0 && !window.confirm('Список учасників буде очищено. Продовжити?')) return;
    setMode(next);
    setList([]);
  }

  async function forgetSaved(id: number) {
    try {
      await api.deleteParticipant(id);
      setSaved(saved.filter((s) => s.id !== id));
    } catch (err) {
      setError(messageOf(err));
    }
  }

  async function start() {
    if (quizId === null) return;
    setBusy(true);
    setError('');
    try {
      await api.startGame(quizId, mode, list);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  if (loading) return <p className="muted">Завантаження…</p>;

  return (
    <div className="stack">
      <h1>Нова гра</h1>

      {quizzes.length === 0 ? (
        <section className="panel">
          <p>
            Спершу створіть квіз: <Link to="/library">додайте категорії та питання</Link>, а потім{' '}
            <Link to="/quizzes">зберіть квіз</Link>.
          </p>
        </section>
      ) : (
        <>
          <section className="panel">
            <h2>Квіз</h2>
            <select value={quizId ?? ''} onChange={(e) => setQuizId(Number(e.target.value))}>
              {quizzes.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.title} · {q.categoryIds.length} кат. · {q.timerSeconds} с
                </option>
              ))}
            </select>
            {(quizzes.find((q) => q.id === quizId)?.missingMedia ?? 0) > 0 && (
              <p className="error small">
                ⚠ У цьому квізі {quizzes.find((q) => q.id === quizId)?.missingMedia} питань ще без картинки чи аудіо. Додайте їх у{' '}
                <Link to="/library">бібліотеці</Link>, інакше на екрані буде лише текст питання.
              </p>
            )}
          </section>

          <section className="panel">
            <div className="row spread">
              <h2>Учасники</h2>
              <div className="row">
                <button
                  className={`btn btn-sm${mode === 'individual' ? ' btn-primary' : ''}`}
                  onClick={() => changeMode('individual')}
                >
                  Гравці
                </button>
                <button
                  className={`btn btn-sm${mode === 'teams' ? ' btn-primary' : ''}`}
                  onClick={() => changeMode('teams')}
                >
                  Команди
                </button>
              </div>
            </div>

            <form className="row" onSubmit={submitParticipant}>
              <input
                className="grow"
                type="text"
                placeholder={mode === 'teams' ? 'Назва команди' : 'Ім’я гравця'}
                value={name}
                maxLength={40}
                onChange={(e) => setName(e.target.value)}
              />
              {mode === 'teams' && (
                <input
                  className="grow"
                  type="text"
                  placeholder="Склад (необов’язково)"
                  value={members}
                  maxLength={200}
                  onChange={(e) => setMembers(e.target.value)}
                />
              )}
              <button className="btn btn-primary" disabled={!name.trim()}>
                Додати
              </button>
            </form>

            {suggestions.length > 0 && (
              <div style={{ marginTop: '0.8em' }}>
                <div className="muted small">Збережені (клікніть, щоб додати):</div>
                <div className="row" style={{ marginTop: '0.3em' }}>
                  {suggestions.map((s) => (
                    <span key={s.id} className="chip" onClick={() => add(s.name)}>
                      + {s.name}
                      <button
                        className="btn btn-sm btn-ghost"
                        style={{ padding: '0 0.3em', border: 0 }}
                        title="Забути"
                        onClick={(e) => {
                          e.stopPropagation();
                          void forgetSaved(s.id);
                        }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <ul className="list" style={{ marginTop: '1em' }}>
              {list.map((p, index) => (
                <li key={p.name} style={{ cursor: 'default' }}>
                  <span>
                    <strong>{p.name}</strong>
                    {p.members && <span className="muted small"> ({p.members})</span>}
                  </span>
                  <button
                    className="btn btn-sm btn-ghost btn-danger-text"
                    onClick={() => setList(list.filter((_, i) => i !== index))}
                  >
                    Прибрати
                  </button>
                </li>
              ))}
              {list.length === 0 && (
                <p className="muted">
                  Можна нікого не додавати: гравці приєднаються самі за QR-кодом під час гри.
                </p>
              )}
            </ul>
          </section>

          {error && <p className="error">{error}</p>}
          <div>
            <button
              className="btn btn-primary btn-lg"
              disabled={busy || quizId === null}
              onClick={start}
            >
              Почати гру
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// ======================= Екран ведучого =======================

function HostGame(props: { game: GameView; connected: boolean; offset: number }) {
  const { game } = props;
  const { act, error } = useHostActions();
  const active = game.active;
  const now = useServerNow(props.offset, active?.status === 'running');
  useGameSounds(game, now);

  const finished = game.phase === 'finished';
  const candidates = useJoinCandidates(game.join.url);
  const phones = game.participants.filter((p) => p.phone).length;

  function toggleJoin() {
    if (game.join.open) {
      void act('join-close');
      return;
    }
    const url = game.join.url ?? candidates[0];
    if (!url) {
      window.alert('Не вдалося визначити адресу комп’ютера в локальній мережі. Відкрийте застосунок за його адресою в мережі (див. консоль сервера).');
      return;
    }
    void act('join-open', { url });
  }

  function finishGame() {
    const message = game.allClosed
      ? 'Завершити гру й показати фінальний екран?'
      : 'Не всі питання закрито. Завершити гру все одно?';
    if (window.confirm(message)) void act('finish');
  }

  return (
    <div className="game">
      <div className="game-top">
        <Link to="/" className="btn btn-sm btn-ghost">
          ← Меню
        </Link>
        <span className="title">{game.quizTitle}</span>
        {game.stageCount > 1 && !finished && <span className="pill">{stageLabel(game)}</span>}
        <span className={`conn${props.connected ? ' on' : ''}`} title={props.connected ? 'Підключено' : 'Немає зв’язку'} />
        <span className="spacer" />
        <button className="btn btn-sm" onClick={() => window.open('/projector', 'quizz-projector')}>
          📽 Екран проєктора
        </button>
        {!finished && (
          <button className={`btn btn-sm${game.join.open ? ' btn-primary' : ''}`} onClick={toggleJoin}>
            📱 {game.join.open ? 'Сховати QR' : 'QR для гравців'}
          </button>
        )}
        <SoundToggle />
        <ThemeToggle />
        {!finished && (
          <button className={`btn btn-sm${game.allClosed ? ' btn-primary' : ''}`} onClick={finishGame}>
            Завершити гру
          </button>
        )}
      </div>

      {game.join.open && !finished && (
        <div className="join-banner">
          <span>
            📱 QR показано на проєкторі · гравців з телефонами: <strong>{phones}</strong>
          </span>
          {candidates.length > 1 ? (
            <select
              value={game.join.url ?? ''}
              onChange={(e) => void act('join-open', { url: e.target.value })}
              title="Адреса, яку кодує QR"
            >
              {candidates.map((url) => (
                <option key={url} value={url}>
                  {url}
                </option>
              ))}
            </select>
          ) : (
            <code>{game.join.url}</code>
          )}
        </div>
      )}

      <div className="game-stage">
        {game.phase === 'board' && (
          <>
            <Board game={game} onOpen={(id) => void act('open', { questionId: id })} />
            {game.allClosed && (
              <div className="board-footer-msg muted">Усі питання закрито. Натисніть «Завершити гру».</div>
            )}
          </>
        )}

        {game.phase === 'question' && active && (
          <QuestionPanel active={active} now={now} host>
            <div className="controls">
              {active.status === 'running' && (
                <button className="btn btn-primary btn-lg" onClick={() => void act('pause')}>
                  ⏸ Стоп
                </button>
              )}
              {active.status === 'paused' && (
                <button className="btn btn-primary btn-lg" onClick={() => void act('resume')}>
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
                    ✓ Правильно (+{active.points})
                  </button>
                  <button
                    className="btn btn-bad btn-lg"
                    disabled={active.selectedId === null}
                    onClick={() => void act('judge', { correct: false })}
                  >
                    ✗ Неправильно (−{active.points})
                  </button>
                </>
              )}
              <button className="btn btn-lg" onClick={() => void act('close')}>
                Закрити питання
              </button>
            </div>
            {active.status !== 'running' && !active.resolved && active.selectedId === null && (
              <div className="muted small" style={{ textAlign: 'center' }}>
                Оберіть учасника внизу, щоб зарахувати відповідь.
              </div>
            )}
          </QuestionPanel>
        )}

        {finished && (
          <FinalScreen game={game}>
            <div className="row">
              <button className="btn btn-primary btn-lg" onClick={() => void act('dismiss')}>
                Нова гра
              </button>
              <Link to="/history" className="btn btn-lg">
                Історія
              </Link>
            </div>
          </FinalScreen>
        )}

        {error && <div className="error board-footer-msg">{error}</div>}
      </div>

      <ScoreBar
        game={game}
        onPick={game.phase === 'question' ? (id) => void act('select', { participantId: id }) : undefined}
      />
    </div>
  );
}

export function PlayPage() {
  const { game, connected, offset } = useGameState('host');

  if (game === undefined) {
    return (
      <Shell path="/play">
        <p className="muted">{connected ? 'Завантаження…' : 'Підключення до сервера…'}</p>
      </Shell>
    );
  }
  if (game === null) {
    return (
      <Shell path="/play">
        <Setup />
      </Shell>
    );
  }
  return <HostGame game={game} connected={connected} offset={offset} />;
}
