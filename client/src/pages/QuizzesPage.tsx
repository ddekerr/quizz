import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { api } from '../api';
import { Link } from '../router';
import {
  MAX_CATEGORIES_PER_STAGE,
  QUESTIONS_PER_CATEGORY,
  stageMultiplier,
  stageSizes,
  type CategoryDto,
  type ImportResult,
  type QuizDto,
} from '../types';

const DEFAULT_TIMER_SECONDS = 30;

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : 'Сталася помилка';
}

function QuizEditor(props: {
  quiz: QuizDto | null;
  categories: CategoryDto[];
  onSaved: (quiz: QuizDto) => void;
  onDeleted: () => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(props.quiz?.title ?? '');
  const [timer, setTimer] = useState(String(props.quiz?.timerSeconds ?? DEFAULT_TIMER_SECONDS));
  const [ids, setIds] = useState<number[]>(props.quiz?.categoryIds ?? []);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const byId = useMemo(() => new Map(props.categories.map((c) => [c.id, c])), [props.categories]);
  const available = props.categories.filter((c) => !ids.includes(c.id));
  const sizes = stageSizes(ids.length);
  const hasIncomplete = ids.some((id) => (byId.get(id)?.questions.length ?? 0) !== QUESTIONS_PER_CATEGORY);

  function move(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    const next = [...ids];
    [next[index], next[target]] = [next[target], next[index]];
    setIds(next);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const timerSeconds = Number(timer);
    if (!title.trim()) return setError('Вкажіть назву квізу');
    if (!Number.isInteger(timerSeconds) || timerSeconds < 5 || timerSeconds > 600) {
      return setError('Час на питання: ціле число секунд від 5 до 600');
    }
    if (ids.length === 0) return setError('Додайте хоча б одну категорію');
    setBusy(true);
    try {
      const saved = await api.saveQuiz(props.quiz?.id ?? null, {
        title: title.trim(),
        timerSeconds,
        categoryIds: ids,
      });
      props.onSaved(saved);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!props.quiz) return;
    if (!window.confirm(`Видалити квіз «${props.quiz.title}»? Історія проведених ігор збережеться.`)) return;
    try {
      await api.deleteQuiz(props.quiz.id);
      props.onDeleted();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <form className="panel" onSubmit={submit}>
      <h2>{props.quiz ? 'Редагувати квіз' : 'Новий квіз'}</h2>
      <div className="row">
        <label className="field grow" style={{ flexBasis: '60%' }}>
          <span>Назва</span>
          <input type="text" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="field grow">
          <span>Час на питання, с</span>
          <input type="number" min={5} max={600} value={timer} onChange={(e) => setTimer(e.target.value)} />
        </label>
      </div>

      <h3>Категорії квізу ({ids.length})</h3>
      {ids.length === 0 ? (
        <p className="muted">Додайте категорії з бібліотеки нижче.</p>
      ) : (
        <>
          <ol>
            {ids.map((id, index) => {
              const category = byId.get(id);
              const count = category?.questions.length ?? 0;
              return (
                <li key={id} style={{ marginBottom: '0.4em' }}>
                  <span className="row" style={{ display: 'inline-flex' }}>
                    <strong>{category?.name ?? `#${id}`}</strong>
                    {count !== QUESTIONS_PER_CATEGORY && (
                      <span className="error small">
                        у категорії {count}/{QUESTIONS_PER_CATEGORY} питань
                      </span>
                    )}
                    <button type="button" className="btn btn-sm" disabled={index === 0} onClick={() => move(index, -1)}>
                      ↑
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={index === ids.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger-text"
                      onClick={() => setIds(ids.filter((x) => x !== id))}
                    >
                      Прибрати
                    </button>
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="muted small">
            {sizes.length > 1
              ? `Категорій більше ${MAX_CATEGORIES_PER_STAGE}, тож гра піде в ${sizes.length} етапи(ів): ${sizes.join(' + ')}. Наступний етап відкривається, коли закриті всі питання попередніх. Бали за етапами: ${sizes.map((_, i) => `×${stageMultiplier(i)}`).join(', ')}.`
              : 'Усі категорії поміщаються на одному екрані.'}
          </p>
        </>
      )}

      <h3>Додати з бібліотеки</h3>
      {available.length === 0 ? (
        <p className="muted">
          Немає доступних категорій. Створіть їх у <Link to="/library">бібліотеці</Link>.
        </p>
      ) : (
        <div className="row">
          {available.map((c) => {
            const complete = c.questions.length === QUESTIONS_PER_CATEGORY;
            return (
              <button
                type="button"
                key={c.id}
                className="chip"
                disabled={!complete}
                title={complete ? '' : `У категорії лише ${c.questions.length}/${QUESTIONS_PER_CATEGORY} питань`}
                style={complete ? undefined : { opacity: 0.5, cursor: 'not-allowed' }}
                onClick={() => setIds([...ids, c.id])}
              >
                + {c.name}
                {!complete && ` (${c.questions.length}/${QUESTIONS_PER_CATEGORY})`}
              </button>
            );
          })}
        </div>
      )}

      {error && <p className="error">{error}</p>}
      <div className="row spread" style={{ marginTop: '1em' }}>
        <div className="row">
          <button type="button" className="btn" onClick={props.onCancel}>
            Закрити
          </button>
          {props.quiz && (
            <button type="button" className="btn btn-danger-text" onClick={remove}>
              Видалити квіз
            </button>
          )}
        </div>
        <button className="btn btn-primary" disabled={busy || hasIncomplete}>
          Зберегти
        </button>
      </div>
    </form>
  );
}

export function QuizzesPage() {
  const [quizzes, setQuizzes] = useState<QuizDto[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);

  async function onImportFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setImportResult(null);
    setImporting(true);
    try {
      let data: unknown;
      try {
        data = JSON.parse(await file.text());
      } catch {
        throw new Error('Файл не є коректним JSON');
      }
      setImportResult(await api.importQuiz(data));
      await reload();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setImporting(false);
    }
  }

  const reload = useCallback(async () => {
    try {
      const [q, c] = await Promise.all([api.quizzes(), api.categories()]);
      setQuizzes(q);
      setCategories(c);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (loading) return <p className="muted">Завантаження…</p>;

  const editingQuiz = typeof editing === 'number' ? (quizzes.find((q) => q.id === editing) ?? null) : null;

  return (
    <div className="stack">
      <div className="row spread">
        <div>
          <h1>Квізи</h1>
          <p className="muted">Квіз — це набір категорій із бібліотеки та час на одне питання.</p>
        </div>
        <div className="row">
          <label className="btn">
            {importing ? 'Імпортую…' : '⬆ Імпорт квізу (JSON)'}
            <input type="file" accept=".json,application/json" hidden disabled={importing} onChange={onImportFile} />
          </label>
          <button className="btn btn-primary" onClick={() => setEditing('new')}>
            + Новий квіз
          </button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {importResult && (
        <section className="panel">
          <h2>Імпорт завершено</h2>
          <p>
            {importResult.quiz === 'created' && <>Створено квіз «{importResult.quizTitle}». </>}
            {importResult.quiz === 'exists' && <>Квіз «{importResult.quizTitle}» уже існує, його не змінено. </>}
            {importResult.quiz === 'none' && <>Квіз не створено: немає повних категорій. </>}
            Нових категорій: {importResult.categoriesCreated} з {importResult.categoriesTotal}, питань додано:{' '}
            {importResult.questionsCreated}.
          </p>
          {importResult.categoriesSkipped.length > 0 && (
            <p className="muted small">
              Категорії, що вже були й не змінювались: {importResult.categoriesSkipped.join(', ')}.
            </p>
          )}
          {importResult.needMedia > 0 && (
            <p className="error small">
              ⚠ {importResult.needMedia} питань чекають на картинку чи аудіо: додайте їх у{' '}
              <Link to="/library">бібліотеці</Link> (біля таких питань стоїть позначка).
            </p>
          )}
        </section>
      )}

      <div className="two-col">
        <section className="panel">
          <h2>Мої квізи</h2>
          {quizzes.length === 0 ? (
            <p className="muted">Квізів ще немає.</p>
          ) : (
            <ul className="list">
              {quizzes.map((q) => (
                <li key={q.id} className={editing === q.id ? 'selected' : ''} onClick={() => setEditing(q.id)}>
                  <span>
                    {q.title}
                    <div className="small" style={{ opacity: 0.8 }}>
                      {q.categoryIds.length} категорій · {q.timerSeconds} с
                      {q.missingMedia > 0 && <> · ⚠ без медіа: {q.missingMedia}</>}
                    </div>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {editing === null ? (
          <section className="panel">
            <p className="muted">Оберіть квіз зі списку або створіть новий.</p>
          </section>
        ) : (
          <QuizEditor
            key={editing === 'new' ? 'new' : editing}
            quiz={editingQuiz}
            categories={categories}
            onCancel={() => setEditing(null)}
            onDeleted={() => {
              setEditing(null);
              void reload();
            }}
            onSaved={(saved) => {
              setEditing(saved.id);
              void reload();
            }}
          />
        )}
      </div>
    </div>
  );
}
