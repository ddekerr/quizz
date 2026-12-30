import { useEffect, useRef, useState } from 'react';
import type { QuestionStatus } from '../types';

/**
 * Аудіо питання. На проєкторі (autoplay) грає, поки таймер іде, ставиться на паузу разом із таймером
 * і повторюється по колу. На екрані ведучого — звичайний програвач, сам не вмикається.
 */
export function QuestionAudio(props: { src: string; status: QuestionStatus; autoplay: boolean }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [blocked, setBlocked] = useState(false);
  const { src, status, autoplay } = props;

  useEffect(() => {
    const el = ref.current;
    if (!el || !autoplay) return;
    if (status === 'running') {
      el.play().then(
        () => setBlocked(false),
        () => setBlocked(true),
      );
    } else {
      el.pause();
    }
  }, [src, status, autoplay]);

  // Браузер дозволяє автозвук лише після першого кліку по сторінці: ловимо будь-який клік.
  useEffect(() => {
    if (!autoplay || !blocked) return;
    const unlock = () => {
      if (status === 'running') void ref.current?.play().then(() => setBlocked(false), () => undefined);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [autoplay, blocked, status]);

  if (!autoplay) {
    return (
      <div className="qaudio host">
        <span className="qaudio-label">🎵 Аудіо питання (на проєкторі грає саме)</span>
        <audio ref={ref} src={src} controls preload="auto" loop />
      </div>
    );
  }
  return (
    <div className={`qaudio${status === 'running' ? ' playing' : ''}`}>
      <audio ref={ref} src={src} preload="auto" loop />
      <span className="qaudio-icon">🎵</span>
      {blocked && (
        <button className="btn btn-primary" onClick={() => void ref.current?.play().then(() => setBlocked(false))}>
          🔊 Клікніть, щоб увімкнути звук
        </button>
      )}
    </div>
  );
}
