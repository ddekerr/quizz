import { useState, type ChangeEvent } from 'react';
import { api } from '../api';

/** Поле завантаження картинки: показує мініатюру, дозволяє замінити або прибрати. */
export function ImageField(props: {
  label: string;
  value: string | null;
  onChange: (path: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      props.onChange(await api.upload(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося завантажити картинку');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="field">
      <span style={{ display: 'block', fontSize: '0.875rem', color: 'var(--muted)', fontWeight: 600, marginBottom: '0.25em' }}>
        {props.label}
      </span>
      <div className="upload-row">
        {props.value && <img className="thumb" src={props.value} alt="" />}
        <label className="btn btn-sm">
          {busy ? 'Завантажую…' : props.value ? 'Замінити' : 'Додати картинку'}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            hidden
            disabled={busy}
            onChange={onFile}
          />
        </label>
        {props.value && (
          <button type="button" className="btn btn-sm btn-ghost btn-danger-text" onClick={() => props.onChange(null)}>
            Прибрати
          </button>
        )}
      </div>
      {error && <p className="error small">{error}</p>}
    </div>
  );
}
