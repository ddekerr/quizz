import { useEffect, useState } from 'react';
import { api } from '../api';
import type { GameHistoryItem } from '../types';

function formatDate(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString('uk-UA', { dateStyle: 'medium', timeStyle: 'short' });
}

export function HistoryPage() {
  const [games, setGames] = useState<GameHistoryItem[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .games()
      .then(setGames)
      .catch((err) => setError(err instanceof Error ? err.message : 'Не вдалося завантажити історію'));
  }, []);

  if (error) return <p className="error">{error}</p>;
  if (!games) return <p className="muted">Завантаження…</p>;

  return (
    <div className="stack">
      <h1>Історія</h1>
      {games.length === 0 ? (
        <p className="muted">Проведених квізів ще немає.</p>
      ) : (
        <section className="panel">
          <table className="table">
            <thead>
              <tr>
                <th>Дата</th>
                <th>Квіз</th>
                <th>{games.some((g) => g.mode === 'teams') ? 'Учасники / команди' : 'Учасники'}</th>
              </tr>
            </thead>
            <tbody>
              {games.map((g) => (
                <tr key={g.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{formatDate(g.startedAt)}</td>
                  <td>
                    {g.quizTitle}
                    <div className="muted small">
                      {g.mode === 'teams' ? 'Команди' : 'Індивідуально'}
                      {g.status === 'active' && ' · триває'}
                    </div>
                  </td>
                  <td>
                    {g.participants.map((p, index) => (
                      <div key={`${p.name}-${index}`}>
                        {index === 0 && g.status === 'finished' && g.participants.length > 1 ? '🏆 ' : ''}
                        <strong>{p.name}</strong>
                        {p.members && <span className="muted small"> ({p.members})</span>}:{' '}
                        <span style={{ color: p.score < 0 ? 'var(--bad)' : undefined, fontWeight: 700 }}>
                          {p.score}
                        </span>
                      </div>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
