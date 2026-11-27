import { useEffect, useState } from 'react';
import { api } from '../api';
import { Link } from '../router';

export function HomePage() {
  const [urls, setUrls] = useState<string[]>([]);

  useEffect(() => {
    api
      .info()
      .then((info) => setUrls(info.urls))
      .catch(() => undefined);
  }, []);

  return (
    <div className="stack">
      <h1>Квізи</h1>
      <div className="tiles">
        <Link to="/play" className="tile primary">
          <h3>Почати гру</h3>
          <div className="muted">Обрати квіз, додати учасників і провести гру</div>
        </Link>
        <Link to="/quizzes" className="tile">
          <h3>Квізи</h3>
          <div className="muted">Зібрати квіз із категорій бібліотеки</div>
        </Link>
        <Link to="/library" className="tile">
          <h3>Бібліотека</h3>
          <div className="muted">Категорії та питання</div>
        </Link>
        <Link to="/history" className="tile">
          <h3>Історія</h3>
          <div className="muted">Проведені квізи та їхні результати</div>
        </Link>
      </div>

      <section className="panel">
        <h2>Проєктор і телефон</h2>
        <div className="row">
          <button
            className="btn btn-primary"
            onClick={() => window.open('/projector', 'quizz-projector')}
          >
            Відкрити екран проєктора
          </button>
          <Link to="/remote" className="btn">
            Пульт ведучого
          </Link>
        </div>
        <p className="muted small">
          Щоб керувати з телефону, підключіть його до тієї ж Wi-Fi мережі й відкрийте адресу пульта
          (потрібен пароль).
        </p>
        {urls.length > 0 ? (
          <ul>
            {urls.map((url) => (
              <li key={url}>
                Пульт: <code>{url}/remote</code> · проєктор: <code>{url}/projector</code>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small">Адресу в локальній мережі сервер не визначив.</p>
        )}
      </section>
    </div>
  );
}
