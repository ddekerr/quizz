import { useState, type FormEvent } from 'react';
import { api, setToken } from '../api';
import { ThemeToggle } from '../components/Toggles';

export function LoginPage(props: { onLogin: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { token } = await api.login(password);
      setToken(token);
      props.onLogin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося увійти');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="center-screen">
      <form className="panel login-box" onSubmit={submit}>
        <div className="row spread">
          <h1>Quizz</h1>
          <ThemeToggle />
        </div>
        <p className="muted">Введіть пароль ведучого.</p>
        <label className="field">
          <span>Пароль</span>
          <input
            type="password"
            value={password}
            autoFocus
            autoComplete="current-password"
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="btn btn-primary" style={{ width: '100%' }} disabled={busy || !password}>
          Увійти
        </button>
      </form>
    </div>
  );
}
