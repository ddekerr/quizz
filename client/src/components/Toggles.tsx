import { setSoundEnabled, useSoundEnabled } from '../sound';
import { toggleTheme, useTheme } from '../theme';

export function ThemeToggle() {
  const theme = useTheme();
  return (
    <button className="btn btn-sm btn-ghost" onClick={toggleTheme} title="Змінити тему">
      {theme === 'dark' ? '☀️ Світла' : '🌙 Темна'}
    </button>
  );
}

export function SoundToggle() {
  const enabled = useSoundEnabled();
  return (
    <button
      className="btn btn-sm btn-ghost"
      onClick={() => setSoundEnabled(!enabled)}
      title="Звукові ефекти"
    >
      {enabled ? '🔊 Звук' : '🔇 Звук'}
    </button>
  );
}
