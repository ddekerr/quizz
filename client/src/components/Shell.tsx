import type { ReactNode } from 'react';
import { clearToken } from '../api';
import { Link } from '../router';
import { ThemeToggle } from './Toggles';

const LINKS = [
  { to: '/', label: 'Головна' },
  { to: '/play', label: 'Гра' },
  { to: '/quizzes', label: 'Квізи' },
  { to: '/library', label: 'Бібліотека' },
  { to: '/history', label: 'Історія' },
];

function logout(): void {
  clearToken();
  window.dispatchEvent(new Event('quizz:unauthorized'));
}

export function Shell(props: { path: string; children: ReactNode }) {
  return (
    <>
      <nav className="shell-nav">
        <Link to="/" className="brand">
          Quizz
        </Link>
        {LINKS.map((l) => (
          <Link
            key={l.to}
            to={l.to}
            className={`nav-link${props.path === l.to ? ' active' : ''}`}
          >
            {l.label}
          </Link>
        ))}
        <span className="spacer" />
        <ThemeToggle />
        <button className="btn btn-sm btn-ghost" onClick={logout}>
          Вийти
        </button>
      </nav>
      <main className="page">{props.children}</main>
    </>
  );
}
