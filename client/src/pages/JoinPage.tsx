import { useEffect, useState, type FormEvent } from 'react';
import { api, getPlayerToken, setPlayerToken } from '../api';
import { ThemeToggle } from '../components/Toggles';
import type { PlayerQuestionView, PlayerView } from '../types';
import { usePlayerState } from '../usePlayer';

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : 'Не вдалося приєднатися';
}

// ======================= Форма приєднання =======================

function JoinForm(props: { onJoined: (token: string) => void; initialError?: string }) {
  const [name, setName] = useState('');
  const [error, setError] = useState(props.initialError ?? '');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { token } = await api.join({ name: name.trim() });
      setPlayerToken(token);
      props.onJoined(token);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <div className="player">
      <div className="player-top">
        <span className="title">Квіз</span>
        <span className="spacer" />
        <ThemeToggle />
      </div>
      <form className="panel player-card" onSubmit={submit}>
        <h1>Приєднатися до гри</h1>
        <label className="field">
          <span>Ваше ім’я або назва команди</span>
          <input
            type="text"
            value={name}
            maxLength={40}
            autoFocus
            autoComplete="nickname"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="btn btn-primary btn-lg" style={{ width: '100%' }} disabled={busy || !name.trim()}>
          Приєднатися
        </button>
      </form>
    </div>
  );
}

// ======================= Екран гравця =======================

function QuestionState(props: { q: PlayerQuestionView; buzz: () => void }) {
  const { q } = props;
  const mine = q.myBuzz;

  useEffect(() => {
    if (mine?.first) navigator.vibrate?.(60);
  }, [mine?.first]);

  const header = (
    <div className="player-meta">
      {q.categoryName} · <strong>{q.points}</strong>
    </div>
  );

  if (q.canBuzz) {
    return (
      <>
        {header}
        <button
          className="buzz-button"
          onPointerDown={(e) => {
            e.preventDefault();
            props.buzz();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              props.buzz();
            }
          }}
        >
          ВІДПОВІСТИ!
        </button>
        <div className="muted small">Натисніть, щоб відповісти першим</div>
      </>
    );
  }

  if (mine?.first) {
    return (
      <>
        {header}
        <div className="player-result first">
          <div className="big">🥇 Ви перші!</div>
          <div>Відповідайте ведучому</div>
        </div>
      </>
    );
  }

  if (mine) {
    return (
      <>
        {header}
        <div className="player-result late">
          <div className="lag">+{mine.lagMs} мс</div>
          <div>
            Ви відстали{q.firstName ? ` від «${q.firstName}»` : ''}
          </div>
        </div>
        {q.answeringName && (
          <div className="player-line">
            Відповідає: <strong>{q.answeringName}</strong>
          </div>
        )}
      </>
    );
  }

  if (q.alreadyAnswered) {
    return (
      <>
        {header}
        <div className="player-result">Ви вже відповідали на це питання</div>
      </>
    );
  }

  if (q.status === 'revealed' || q.resolved) {
    return (
      <>
        {header}
        <div className="player-result">Питання завершено</div>
      </>
    );
  }

  return (
    <>
      {header}
      {q.answeringName ? (
        <div className="player-result">
          Відповідає: <strong>{q.answeringName}</strong>
        </div>
      ) : (
        <div className="player-result">Пауза</div>
      )}
    </>
  );
}

function Standings(props: { view: PlayerView }) {
  const { view } = props;
  return (
    <div className="rank" style={{ width: '100%' }}>
      {view.standings.map((s, i) => (
        <div key={`${s.name}-${i}`} className={`rank-row${s.name === view.me.name ? ' first' : ''}`}>
          <span className="place">{i + 1}</span>
          <span>{s.name}</span>
          <span className={`score${s.score < 0 ? ' negative' : ''}`}>{s.score}</span>
        </div>
      ))}
    </div>
  );
}

function PlayerScreen(props: { token: string; onInvalid: () => void }) {
  const { view, connected, notice, buzz } = usePlayerState(props.token, props.onInvalid);

  return (
    <div className="player">
      <div className="player-top">
        <span className={`conn${connected ? ' on' : ''}`} title={connected ? 'Підключено' : 'Немає зв’язку'} />
        <span className="title">{view ? view.me.name : 'Підключення…'}</span>
        <span className="spacer" />
        {view && (
          <span className={`player-score${view.me.score < 0 ? ' negative' : ''}`}>{view.me.score}</span>
        )}
        <ThemeToggle />
      </div>

      <div className="player-body">
        {view === undefined && <div className="player-result">{connected ? 'Завантаження…' : 'Підключення до сервера…'}</div>}
        {view === null && <div className="player-result">Гру завершено. Дякуємо за участь!</div>}

        {view && view.phase === 'board' && (
          <div className="player-result">
            Очікуйте питання
            <div className="muted small" style={{ marginTop: '0.5em' }}>
              Ви на {view.me.rank}-му місці
            </div>
          </div>
        )}

        {view && view.phase === 'question' && view.question && (
          <QuestionState q={view.question} buzz={buzz} />
        )}

        {view && view.phase === 'finished' && (
          <>
            <h2>Гру завершено</h2>
            <div className="muted">Ваше місце: {view.me.rank}</div>
            <Standings view={view} />
          </>
        )}
      </div>

      {notice && <div className="player-notice">{notice}</div>}
    </div>
  );
}

// ======================= Сторінка =======================

export function JoinPage() {
  const [token, setToken] = useState<string | null>(() => getPlayerToken());
  const [expired, setExpired] = useState(false);

  if (token) {
    return (
      <PlayerScreen
        token={token}
        onInvalid={() => {
          setToken(null);
          setExpired(true);
        }}
      />
    );
  }
  return (
    <JoinForm
      key={expired ? 'expired' : 'new'}
      initialError={expired ? 'Попередній сеанс завершено. Приєднайтеся знову, якщо гра триває.' : undefined}
      onJoined={(t) => {
        setExpired(false);
        setToken(t);
      }}
    />
  );
}
