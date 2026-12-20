import { useEffect, useState, type ReactNode } from 'react';
import { getToken } from './api';
import { Shell } from './components/Shell';
import { HistoryPage } from './pages/HistoryPage';
import { HomePage } from './pages/HomePage';
import { JoinPage } from './pages/JoinPage';
import { LibraryPage } from './pages/LibraryPage';
import { LoginPage } from './pages/LoginPage';
import { PlayPage } from './pages/PlayPage';
import { ProjectorPage } from './pages/ProjectorPage';
import { QuizzesPage } from './pages/QuizzesPage';
import { RemotePage } from './pages/RemotePage';
import { usePath } from './router';

export default function App() {
  const path = usePath();
  const [authed, setAuthed] = useState(() => getToken() !== null);

  useEffect(() => {
    const onUnauthorized = () => setAuthed(false);
    window.addEventListener('quizz:unauthorized', onUnauthorized);
    return () => window.removeEventListener('quizz:unauthorized', onUnauthorized);
  }, []);

  // Проєктор лише показує гру, тому пароль не потрібен.
  if (path === '/projector') return <ProjectorPage />;
  // Сторінка гравця з телефона: власні токени, пароль ведучого не потрібен.
  if (path === '/join') return <JoinPage />;

  if (!authed) return <LoginPage onLogin={() => setAuthed(true)} />;

  // Сторінки, що займають весь екран (самі малюють Shell, коли він потрібен).
  if (path === '/remote') return <RemotePage />;
  if (path === '/play') return <PlayPage />;

  let page: ReactNode;
  switch (path) {
    case '/quizzes':
      page = <QuizzesPage />;
      break;
    case '/library':
      page = <LibraryPage />;
      break;
    case '/history':
      page = <HistoryPage />;
      break;
    default:
      page = <HomePage />;
  }
  return <Shell path={path}>{page}</Shell>;
}
