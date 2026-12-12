// Farewell Bingo: a 3x3 card of things to do before leaving college. Each square is ticked with a
// photo (kept private: only the guest and the organisers see it). Filling the whole card wins; the
// diagonally, is a bingo; the first bingos are ranked on the night. All nine is a full card.
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, friendly, guestToken, type BingoCard, type BingoTask } from '../lib/api';
import { Notice, Spinner } from '../components/ui';

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export default function Bingo() {
  const registered = !!guestToken.get();
  const [card, setCard] = useState<BingoCard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyPos, setBusyPos] = useState<number | null>(null);
  const [open, setOpen] = useState<BingoTask | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const target = useRef<number | null>(null);

  useEffect(() => {
    if (!registered) return;
    api.bingoCard().then(setCard).catch((e) => setError(friendly(e)));
  }, [registered]);

  // a filled card glows gold, every square
  const winning = useMemo(() => new Set(card?.bingo_at ? card.tasks.map((t) => t.pos) : []), [card]);

  const pick = (pos: number) => {
    target.current = pos;
    file.current?.click();
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    const pos = target.current;
    if (!f || pos === null) return;
    setBusyPos(pos);
    setError(null);
    setOpen(null);
    try {
      const before = card?.bingo_at ?? null;
      const next = await api.bingoMark(pos, f);
      setCard(next);
      if (next.bingo_at && !before) setCelebrate(true);
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusyPos(null);
    }
  };

  const remove = async (pos: number) => {
    setOpen(null);
    setBusyPos(pos);
    try {
      setCard(await api.bingoUnmark(pos));
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusyPos(null);
    }
  };

  useEffect(() => {
    if (!celebrate) return;
    const t = window.setTimeout(() => setCelebrate(false), 4200);
    return () => clearTimeout(t);
  }, [celebrate]);

  return (
    <div className="grain relative min-h-dvh bg-midnight bg-[radial-gradient(ellipse_at_50%_0%,rgba(139,35,50,0.28),transparent_60%)] px-3 pb-16 pt-6 text-ivory sm:px-4">
      <main className="mx-auto w-full max-w-[680px]">
        <div className="flex items-center justify-between px-1">
          <Link to="/entrance" className="plate-ghost">← Back to the hall</Link>
          <span className="font-sans text-[10px] uppercase tracking-[0.3em] text-champagne/70">The Last Waltz</span>
        </div>

        <header className="mt-6 text-center">
          <p className="font-caps text-[11px] uppercase tracking-[0.36em] text-champagne/80">Before you leave</p>
          <h1 className="mt-3 font-caps text-[30px] font-semibold uppercase leading-none tracking-[0.12em] text-champagne sm:text-[40px]">Farewell Bingo</h1>
          <p className="mx-auto mt-3 max-w-[460px] font-serif text-[17px] leading-snug text-ivory/75">
            Do it, snap it, tick it. Fill all nine squares to win. The first to complete the card are crowned on the night.
          </p>
          {card && (
            <p className="mt-3 text-[12px] uppercase tracking-[0.24em] text-champagne/85">
              {card.done} of {card.tasks.length}
              {card.rank ? ` · card complete · #${card.rank}` : ` · ${card.tasks.length - card.done} to go`}
            </p>
          )}
        </header>

        {!registered && (
          <div className="paper mx-auto mt-8 max-w-[460px] px-6 py-6 text-center text-ink">
            <p className="font-serif text-[19px] leading-snug">Farewell Bingo is for guests on the list.</p>
            <Link to="/guest-list" className="plate mt-4">Register</Link>
          </div>
        )}
        {error && <div className="mt-6"><Notice tone="error">{error}</Notice></div>}
        {registered && !card && !error && <div className="flex justify-center py-16 text-champagne"><Spinner className="h-6 w-6" /></div>}

        {card && (
          <>
            <ol className="mx-auto mt-6 grid max-w-[520px] grid-cols-3 gap-2 sm:gap-3" aria-label="Your bingo card">
              {card.tasks.map((t) => {
                const gold = winning.has(t.pos);
                return (
                  <li key={t.pos} className="aspect-square">
                    <button
                      type="button"
                      onClick={() => (t.free ? undefined : t.done ? setOpen(t) : pick(t.pos))}
                      disabled={busyPos !== null || t.free}
                      className={`relative flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-[3px] p-2 text-center transition ${
                        t.free
                          ? 'bg-[linear-gradient(160deg,#5e1420,#2a1730)] text-champagne'
                          : t.done
                            ? 'bg-black text-ivory'
                            : 'paper text-ink hover:brightness-105'
                      } ${gold ? 'ring-2 ring-[#e2be7a] ring-offset-1 ring-offset-midnight' : ''}`}
                      aria-label={`${t.label}${t.done ? ', done' : ''}`}
                    >
                      {t.done && t.photo && <img src={t.photo} alt="" className="absolute inset-0 h-full w-full object-cover opacity-75" loading="lazy" />}
                      {t.done && !t.free && <span className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" aria-hidden />}
                      <span className={`relative line-clamp-4 font-serif leading-[1.15] ${t.free ? 'text-[12px] uppercase tracking-[0.08em] sm:text-[14px]' : 'text-[14px] sm:text-[17px]'}`}>
                        {t.free ? 'Free · ' : ''}
                        {t.label}
                      </span>
                      {t.done && !t.free && (
                        <span className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-[#e2be7a] text-[12px] font-bold text-[#2a1a10] sm:h-7 sm:w-7 sm:text-[14px]" aria-hidden>✓</span>
                      )}
                      {!t.done && !t.free && <span className="relative mt-2 text-[10px] uppercase tracking-[0.14em] text-burgundy/80 sm:text-[11px]" aria-hidden>+ photo</span>}
                      {busyPos === t.pos && (
                        <span className="absolute inset-0 grid place-items-center bg-black/60 text-champagne"><Spinner /></span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
            <input ref={file} type="file" accept="image/*" className="hidden" onChange={onFile} />

            <p className="mt-4 text-center text-[12px] leading-snug text-ivory/50">
              Your photos are private: only you and the organisers see them. Tap a ticked square to see, change or remove its photo.
            </p>

            <section className="mt-8 rounded-sm border border-champagne/25 bg-white/[0.03] px-4 py-4">
              <h2 className="font-caps text-[13px] uppercase tracking-[0.3em] text-champagne">First to fill the card</h2>
              {card.leaders.length === 0 ? (
                <p className="mt-2 font-serif text-[16px] italic text-ivory/60">Nobody has filled their card yet. It could be you.</p>
              ) : (
                <ol className="mt-2 space-y-1.5">
                  {card.leaders.map((l, i) => (
                    <li key={i} className="flex items-baseline justify-between gap-3 text-[15px]">
                      <span className="min-w-0 truncate">
                        <span className="mr-2 font-caps text-champagne">{i + 1}.</span>
                        {l.name}
                        {l.full && <span className="ml-2 text-[11px] uppercase tracking-[0.14em] text-champagne/80">full card</span>}
                      </span>
                      <span className="shrink-0 text-[12px] text-ivory/50">{when(l.at)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </>
        )}
      </main>

      {/* a ticked square: its photo, and change / remove */}
      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-50 grid place-items-center bg-black/75 px-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(null)}
          >
            <motion.div
              className="paper w-full max-w-[420px] overflow-hidden rounded-sm text-ink"
              initial={{ y: 20, scale: 0.97 }}
              animate={{ y: 0, scale: 1 }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-label={open.label}
            >
              {open.photo && <img src={open.photo} alt="" className="max-h-[60vh] w-full object-cover" />}
              <div className="px-5 py-4">
                <p className="font-serif text-[19px] leading-snug">{open.label}</p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button className="plate min-h-[44px] !px-5" onClick={() => pick(open.pos)}>Change photo</button>
                  <button className="text-[12px] uppercase tracking-[0.14em] text-burgundy underline underline-offset-4" onClick={() => remove(open.pos)}>Remove</button>
                  <button className="ml-auto text-[12px] uppercase tracking-[0.14em] text-ink/60" onClick={() => setOpen(null)}>Close</button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* the card is full: BINGO! */}
      <AnimatePresence>
        {celebrate && card && (
          <motion.div
            className="pointer-events-none fixed inset-0 z-40 grid place-items-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.6 } }}
          >
            <motion.div
              className="rounded-sm border border-[#e2be7a]/70 bg-midnight/90 px-8 py-6 text-center shadow-[0_0_60px_rgba(226,190,122,.35)]"
              initial={{ scale: 0.6 }}
              animate={{ scale: 1, transition: { type: 'spring', stiffness: 220, damping: 14 } }}
            >
              <p className="font-caps text-[44px] font-semibold tracking-[0.14em] text-[#f0d9a8]">BINGO!</p>
              <p className="mt-1 font-serif text-[17px] italic text-ivory/80">
                {card.rank ? `Card complete. You’re #${card.rank}.` : 'Card complete!'}
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
