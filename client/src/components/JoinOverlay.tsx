import type { GameView } from '../types';
import { QrCode } from './QrCode';

/** Повноекранний QR-код для приєднання гравців. Показується на проєкторі, поки ведучий не сховає його. */
export function JoinOverlay(props: { game: GameView }) {
  const { game } = props;
  const url = game.join.url;
  if (!game.join.open || !url) return null;
  const joined = game.participants.filter((p) => p.phone);

  return (
    <div className="join-overlay">
      <div className="join-card">
        <div className="join-qr">
          <QrCode text={url} size="min(62vmin, 520px)" label="QR-код для приєднання до гри" />
        </div>
        <div className="join-info">
          <h1>Приєднуйтесь до гри!</h1>
          <p className="join-steps">Скануйте QR-код камерою телефона, введіть ім’я чи назву команди й відповідайте на швидкість.</p>
          <div className="join-url">{url.replace(/^https?:\/\//, '')}</div>
          <div className="join-count">
            {joined.length === 0 ? 'Поки ніхто не приєднався' : `Приєдналися: ${joined.length}`}
          </div>
          <div className="join-names">
            {joined.map((p) => (
              <span key={p.id} className="chip">
                {p.name}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
