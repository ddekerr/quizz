import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import { AudioField } from '../components/AudioField';
import { ImageField } from '../components/ImageField';
import {
  QUESTION_TYPES,
  QUESTION_TYPE_LABELS,
  QUESTIONS_PER_CATEGORY,
  type CategoryDto,
  type QuestionType,
  type QuestionDto,
  type QuestionInput,
} from '../types';

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : 'Сталася помилка';
}

function QuestionEditor(props: {
  categoryId: number;
  question: QuestionDto | null;
  suggestedPoints: number;
  onSaved: () => void;
  onClose: () => void;
}) {
  const q = props.question;
  const [text, setText] = useState(q?.text ?? '');
  const [imagePath, setImagePath] = useState<string | null>(q?.imagePath ?? null);
  const [audioPath, setAudioPath] = useState<string | null>(q?.audioPath ?? null);
  const [note, setNote] = useState(q?.note ?? '');
  const [answerText, setAnswerText] = useState(q?.answerText ?? '');
  const [answerImagePath, setAnswerImagePath] = useState<string | null>(q?.answerImagePath ?? null);
  const [type, setType] = useState<QuestionType>(q?.type ?? 'text');
  const [points, setPoints] = useState(String(q?.points ?? props.suggestedPoints));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const pointsNumber = Number(points);
    if (!Number.isInteger(pointsNumber) || pointsNumber < 1) {
      setError('Бали мають бути цілим додатним числом');
      return;
    }
    const input: QuestionInput = {
      type,
      text: text.trim(),
      imagePath: type === 'image' ? imagePath : null,
      audioPath: type === 'audio' ? audioPath : null,
      note: note.trim(),
      answerText: answerText.trim(),
      answerImagePath,
      points: pointsNumber,
    };
    setBusy(true);
    try {
      if (q) await api.updateQuestion(q.id, input);
      else await api.createQuestion(props.categoryId, input);
      props.onSaved();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={props.onClose}>
      <form className="panel modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>{q ? 'Редагувати питання' : 'Нове питання'}</h2>

        <label className="field">
          <span>Тип питання</span>
          <select value={type} onChange={(e) => setType(e.target.value as QuestionType)}>
            {QUESTION_TYPES.map((t) => (
              <option key={t} value={t}>
                {QUESTION_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{type === 'text' ? 'Питання (текст)' : 'Підпис до питання (необов’язково)'}</span>
          <textarea value={text} onChange={(e) => setText(e.target.value)} autoFocus />
        </label>
        {type === 'image' && <ImageField label="Картинка питання" value={imagePath} onChange={setImagePath} />}
        {type === 'audio' && (
          <AudioField label="Аудіо питання (грає на проєкторі)" value={audioPath} onChange={setAudioPath} />
        )}
        <label className="field">
          <span>Нотатка для ведучого (гравці не бачать)</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
        </label>

        <label className="field">
          <span>Правильна відповідь (текст)</span>
          <textarea value={answerText} onChange={(e) => setAnswerText(e.target.value)} />
        </label>
        <ImageField
          label="Картинка до відповіді (необов’язково)"
          value={answerImagePath}
          onChange={setAnswerImagePath}
        />

        <div className="row">
          <label className="field grow">
            <span>Бали</span>
            <input type="number" min={1} step={1} value={points} onChange={(e) => setPoints(e.target.value)} />
          </label>
        </div>

        {error && <p className="error">{error}</p>}
        <div className="row spread">
          <button type="button" className="btn" onClick={props.onClose}>
            Скасувати
          </button>
          <button className="btn btn-primary" disabled={busy}>
            Зберегти
          </button>
        </div>
      </form>
    </div>
  );
}

export function LibraryPage() {
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [newName, setNewName] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<{ question: QuestionDto | null } | null>(null);

  const reload = useCallback(async () => {
    try {
      const list = await api.categories();
      setCategories(list);
      setSelectedId((current) => (current !== null && list.some((c) => c.id === current) ? current : (list[0]?.id ?? null)));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const selected = categories.find((c) => c.id === selectedId) ?? null;

  useEffect(() => {
    setName(selected?.name ?? '');
  }, [selected?.id, selected?.name]);

  async function run(action: () => Promise<unknown>) {
    setError('');
    try {
      await action();
      await reload();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  async function addCategory(e: FormEvent) {
    e.preventDefault();
    const value = newName.trim();
    if (!value) return;
    setError('');
    try {
      const created = await api.createCategory(value);
      setNewName('');
      await reload();
      setSelectedId(created.id);
    } catch (err) {
      setError(messageOf(err));
    }
  }

  if (loading) return <p className="muted">Завантаження…</p>;

  return (
    <div className="stack">
      <div>
        <h1>Бібліотека</h1>
        <p className="muted">
          Створіть категорії й додайте в кожну рівно {QUESTIONS_PER_CATEGORY} питань. Потім із них збираються квізи.
        </p>
      </div>
      {error && <p className="error">{error}</p>}

      <div className="two-col">
        <section className="panel">
          <h2>Категорії</h2>
          <form className="row" onSubmit={addCategory} style={{ marginBottom: '0.8em' }}>
            <input
              className="grow"
              type="text"
              placeholder="Нова категорія"
              value={newName}
              maxLength={80}
              onChange={(e) => setNewName(e.target.value)}
            />
            <button className="btn btn-primary" disabled={!newName.trim()}>
              +
            </button>
          </form>
          {categories.length === 0 ? (
            <p className="muted">Категорій ще немає.</p>
          ) : (
            <ul className="list">
              {categories.map((c) => (
                <li
                  key={c.id}
                  className={c.id === selectedId ? 'selected' : ''}
                  onClick={() => setSelectedId(c.id)}
                >
                  <span>{c.name}</span>
                  <span className="small">
                    {c.questions.length}/{QUESTIONS_PER_CATEGORY}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel">
          {!selected ? (
            <p className="muted">Оберіть або створіть категорію.</p>
          ) : (
            <>
              <div className="row" style={{ marginBottom: '1em' }}>
                <input
                  className="grow"
                  type="text"
                  value={name}
                  maxLength={80}
                  onChange={(e) => setName(e.target.value)}
                />
                <button
                  className="btn"
                  disabled={!name.trim() || name.trim() === selected.name}
                  onClick={() => run(() => api.renameCategory(selected.id, name.trim()))}
                >
                  Перейменувати
                </button>
                <button
                  className="btn btn-danger-text"
                  onClick={() => {
                    if (window.confirm(`Видалити категорію «${selected.name}» разом із питаннями?`)) {
                      void run(() => api.deleteCategory(selected.id));
                    }
                  }}
                >
                  Видалити
                </button>
              </div>

              <div>
                {selected.questions.map((q) => (
                  <div className="q-slot" key={q.id}>
                    <div>
                      <div className="q-points">{q.points}</div>
                      <span className="pill">{QUESTION_TYPE_LABELS[q.type]}</span>
                    </div>
                    <div>
                      <div>
                        {q.text || <span className="muted">(без підпису)</span>}
                        {q.imagePath && ' 🖼'}
                        {q.audioPath && ' 🎵'}
                        {q.type === 'image' && !q.imagePath && (
                          <span className="pill missing"> ⚠ додайте картинку</span>
                        )}
                        {q.type === 'audio' && !q.audioPath && (
                          <span className="pill missing"> ⚠ додайте аудіо</span>
                        )}
                      </div>
                      {q.note && <div className="muted small">📝 {q.note}</div>}
                      <div className="muted small">
                        Відповідь: {q.answerText || '(лише картинка)'}
                        {q.answerImagePath && ' 🖼'}
                      </div>
                    </div>
                    <div className="row">
                      <button className="btn btn-sm" onClick={() => setEditing({ question: q })}>
                        Редагувати
                      </button>
                      <button
                        className="btn btn-sm btn-danger-text"
                        onClick={() => {
                          if (window.confirm('Видалити це питання?')) void run(() => api.deleteQuestion(q.id));
                        }}
                      >
                        Видалити
                      </button>
                    </div>
                  </div>
                ))}
                {selected.questions.length < QUESTIONS_PER_CATEGORY && (
                  <div style={{ marginTop: '0.8em' }}>
                    <button className="btn btn-primary" onClick={() => setEditing({ question: null })}>
                      + Додати питання ({selected.questions.length}/{QUESTIONS_PER_CATEGORY})
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      {editing && selected && (
        <QuestionEditor
          categoryId={selected.id}
          question={editing.question}
          suggestedPoints={(selected.questions.length + 1) * 100}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void reload();
          }}
        />
      )}
    </div>
  );
}
