import { useEffect, useState } from 'react';
import { getToken } from './api';
import { Shell } from './components/Shell';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { usePath } from './router';

export default function App() {
  const path = usePath();
  const [authed, setAuthed] = useState(() => getToken() !== null);

  useEffect(() => {
    const onUnauthorized = () => setAuthed(false);
    window.addEventListener('quizz:unauthorized', onUnauthorized);
    return () => window.removeEventListener('quizz:unauthorized', onUnauthorized);
  }, []);

  if (!authed) return <LoginPage onLogin={() => setAuthed(true)} />;

  return (
    <Shell path={path}>
      <HomePage />
    </Shell>
  );
}
