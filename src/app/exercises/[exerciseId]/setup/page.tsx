'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { getExerciseDefinition, isValidExerciseId } from '@/utils/exercises/exerciseRegistry';
import { toArabicNumbers } from '@/utils/arabicNumbers';
import RangePicker, { type RangePickerValue } from '@/components/exercises/RangePicker';
import { unitToPageRange, MODE_LABELS, MODE_MAX, type RangeMode } from '@/utils/exercises/rangeToPages';
import { loadHizbQuarters, unitToGlobalBounds, type HizbQuarter } from '@/utils/quranBounds';
import { PracticeShell } from '@/components/AppShell';
import { useQuranUnits } from '@/hooks/exercises/useQuranUnits';
import { loadSetup, saveSetup } from '@/utils/exercises/exerciseMemory';
import { getSelfAssess, hasSelfAssessPref, setSelfAssess } from '@/utils/exercises/prefs';
import { loadSharedRange, saveSharedRange } from '@/utils/exercises/sharedRange';
import { DEFAULT_QUIZ_SETTINGS, recitationQuizRange } from '@/lib/recitation/quiz';
import { refreshRecitationNative } from '@/lib/recitation/appSync';
import { formatTime, parseTime } from '@/lib/recitation/schedule';
import { loadProgram, saveProgram } from '@/lib/recitation/store';
import type { VersePositionType } from '@/types/exercises';
import Link from 'next/link';

const POSITION_OPTIONS: { value: VersePositionType; label: string }[] = [
  { value: 'first', label: 'Premier' },
  { value: 'middle', label: 'Milieu' },
  { value: 'last', label: 'Dernier' },
];

const IDENTIFY_OPTIONS: { value: VersePositionType; label: string }[] = [
  ...POSITION_OPTIONS,
  { value: 'random', label: 'Aléatoire' },
];

// À découvrir ensuite : positions de page + le verset précédant celui écouté.
const REVEAL_OPTIONS: { value: VersePositionType; label: string }[] = [
  { value: 'previous', label: 'Précédent' },
  ...POSITION_OPTIONS,
];

const DURATION_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: 'Complet' },
  { value: 3, label: '3 s' },
  { value: 6, label: '6 s' },
  { value: 9, label: '9 s' },
  { value: 12, label: '12 s' },
];

const FRACTION_OPTIONS: { value: number; label: string }[] = [
  { value: 1, label: '1/6' },
  { value: 2, label: '2/6' },
  { value: 3, label: '3/6' },
  { value: 4, label: '4/6' },
  { value: 5, label: '5/6' },
  { value: 6, label: 'Tout' },
];

// Temps autorisé (mode « taper l'écran ») avant la révélation automatique.
const TIMEOUT_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: 'Sans limite' },
  { value: 10, label: '10 s' },
  { value: 20, label: '20 s' },
  { value: 30, label: '30 s' },
];

// Vitesse de la récitation du verset dévoilé.
const RATE_OPTIONS: { value: number; label: string }[] = [
  { value: 0.75, label: '×0,75' },
  { value: 1, label: '×1' },
  { value: 1.25, label: '×1,25' },
  { value: 1.5, label: '×1,5' },
  { value: 2, label: '×2' },
];

// Avance automatique après un temps sans action.
const AUTO_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: 'Non' },
  { value: 3, label: '3 s' },
  { value: 6, label: '6 s' },
  { value: 9, label: '9 s' },
  { value: 12, label: '12 s' },
  { value: 15, label: '15 s' },
];

function OptionGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[10px] font-bold uppercase tracking-widest text-[var(--ds-gold)] mb-1.5">
        {label}
      </div>
      {children}
    </div>
  );
}

function SingleSelect({
  options,
  value,
  onChange,
}: {
  options: { value: VersePositionType; label: string }[];
  value: VersePositionType;
  onChange: (v: VersePositionType) => void;
}) {
  return (
    <div className="flex gap-1.5 flex-wrap">
      {options.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={`flex-1 min-w-[68px] py-2 px-2 rounded-lg text-sm font-bold border-2 transition-all ${
              active
                ? 'bg-[var(--ds-green)] text-[var(--ds-bg)] border-[var(--ds-green)] shadow-md'
                : 'bg-white text-[var(--ds-sage)] border-[var(--ds-gold)]/30 hover:border-[var(--ds-gold)]'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function NumberSelect({
  options,
  value,
  onChange,
}: {
  options: { value: number; label: string }[];
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex gap-1.5 flex-wrap">
      {options.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={`flex-1 min-w-[52px] py-2 px-2 rounded-lg text-sm font-bold border-2 transition-all ${
              active
                ? 'bg-[var(--ds-green)] text-[var(--ds-bg)] border-[var(--ds-green)] shadow-md'
                : 'bg-white text-[var(--ds-sage)] border-[var(--ds-gold)]/30 hover:border-[var(--ds-gold)]'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function MultiSelect({
  options,
  selected,
  onToggle,
}: {
  options: { value: VersePositionType; label: string }[];
  selected: VersePositionType[];
  onToggle: (v: VersePositionType) => void;
}) {
  return (
    <div className="flex gap-1.5 flex-wrap">
      {options.map((o) => {
        const active = selected.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onToggle(o.value)}
            className={`flex-1 min-w-[68px] py-2 px-2 rounded-lg text-sm font-bold border-2 transition-all ${
              active
                ? 'bg-[var(--ds-sage)] text-white border-[var(--ds-sage)] shadow-md'
                : 'bg-white text-[var(--ds-sage)] border-[var(--ds-gold)]/30 hover:border-[var(--ds-gold)]'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export default function SetupPage() {
  return (
    <PracticeShell>
      <SetupPageInner />
    </PracticeShell>
  );
}

function SetupPageInner() {
  const router = useRouter();
  const params = useParams();
  const exerciseId = params.exerciseId as string;

  const { data: units } = useQuranUnits();
  // Quarts de hizb (bornes exactes au verset pour hizb/juz)
  const [quarters, setQuarters] = useState<HizbQuarter[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadHizbQuarters().then((q) => {
      if (!cancelled) setQuarters(q);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const isAudioQuiz = exerciseId === 'audio-quiz';
  const isSequential = exerciseId === 'sequential';
  const isPageNumber = exerciseId === 'page-number';
  const isVerseStart = exerciseId === 'verse-start';
  const isRecitation = exerciseId === 'recitation';
  const isGuess = exerciseId === 'guess';

  // Aucune valeur pré-saisie au premier rendu (évite aussi un décalage d'hydratation SSR).
  const [range, setRange] = useState<RangePickerValue>({ mode: 'page', start: null, end: null });
  // Rappel quotidien du quiz audio (notification à heure fixe, Program.quiz).
  const [dailyQuizEnabled, setDailyQuizEnabled] = useState(true);
  const [dailyQuizHour, setDailyQuizHour] = useState(15 * 60);
  // Lecture : destination unique (aller à telle page / sourate / hizb / juz),
  // sans blocage de plage — on peut ensuite feuilleter tout le Mushaf.
  const [gotoMode, setGotoMode] = useState<RangeMode>('page');
  const [gotoValue, setGotoValue] = useState<number | null>(null);
  // Choix spécifiques (avec des défauts sensés ; la mémoire les remplace au montage si présents).
  const [identifyPosition, setIdentifyPosition] = useState<VersePositionType>('random');
  const [revealAfter, setRevealAfter] = useState<VersePositionType[]>([]);
  const [audioSeconds, setAudioSeconds] = useState<number>(0);
  const [revealFraction, setRevealFraction] = useState<number>(6);
  const [answerMode, setAnswerMode] = useState<'tap' | 'recite'>('tap');
  const [revealTimeout, setRevealTimeout] = useState<number>(0);
  const [showPositions, setShowPositions] = useState<VersePositionType[]>(
    isPageNumber ? ['first', 'middle', 'last'] : isVerseStart ? [] : ['first']
  );
  // Auto-évaluation « Trouvé/Raté » : globale, réactivable (désactivée par défaut).
  const [selfAssessOn, setSelfAssessOn] = useState(false);
  // Début de verset : afficher aussi 1er/milieu/dernier verset à la révélation.
  const [revealContext, setRevealContext] = useState(false);
  // Réciter le verset dévoilé (premier / milieu / dernier…) en plus de l'afficher.
  const [reciteReveal, setReciteReveal] = useState(false);
  const [recitRate, setRecitRate] = useState<number>(1);
  const [recitSeconds, setRecitSeconds] = useState<number>(0);
  const [autoAdvance, setAutoAdvance] = useState<number>(0);
  const [direction, setDirection] = useState<'forward' | 'backward'>('forward');
  // Devine : deviner le verset masqué, ou deviner la page.
  const [guessMode, setGuessMode] = useState<'verse' | 'page'>('verse');
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [error, setError] = useState<string | null>(null);

  const isHifz = exerciseId === 'hifz';
  const isLecture = exerciseId === 'lecture';
  // Séquentiel : la plage de pages définit déjà le parcours → pas de nombre de questions.
  const noQuestions = isHifz || isLecture || isSequential;
  // Exercices où l'on dévoile des versets à réciter de mémoire → option « réciter aussi ».
  const canReciteReveal = isAudioQuiz || isSequential || isPageNumber || isGuess;
  // Avance automatique (révélation suivante sans taper) : exercices sans écoute.
  const canAutoAdvance = isSequential || isPageNumber;

  // Restauration des derniers réglages pour cet exercice (proposés par défaut).
  // Lecture localStorage après montage → 1er rendu vide (pas de décalage d'hydratation).
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    // Plage GLOBALE partagée entre exercices : elle prime (donnée une fois,
    // appliquée partout). Sinon, on retombe sur les derniers réglages de l'exo.
    const shared = loadSharedRange();
    const saved = loadSetup(exerciseId);
    // QUIZ AUDIO : la plage est TOUJOURS pré-remplie depuis la récitation
    // quotidienne — de la première page du périmètre à la page atteinte dans
    // la sourate en cours. Modifiable avant de lancer, mais jamais périmée :
    // avancer d'une page dans Al-Ma'idah élargit le prochain quiz d'office.
    const recitRange = exerciseId === 'audio-quiz' ? recitationQuizRange() : null;
    if (recitRange) {
      setRange({ mode: 'page', start: recitRange.startPage, end: recitRange.endPage });
    } else if (shared && (shared.start != null || shared.end != null)) {
      setRange({ mode: shared.mode, start: shared.start, end: shared.end });
    } else if (saved && (saved.mode != null || saved.start != null || saved.end != null)) {
      setRange({
        mode: saved.mode ?? 'page',
        start: saved.start ?? null,
        end: saved.end ?? null,
      });
    } else if (saved?.singlePage != null) {
      // Rétro-compat : ancien Hifz enregistré en page unique → proposer la même page en plage.
      setRange({ mode: 'page', start: saved.singlePage, end: saved.singlePage });
    }
    // Quiz audio : l'auto-évaluation Trouvé/Raté est activée d'office tant que
    // l'utilisateur n'a pas exprimé de préférence — elle alimente la réserve
    // de fautes du quiz quotidien.
    setSelfAssessOn(
      exerciseId === 'audio-quiz' && !hasSelfAssessPref() ? true : getSelfAssess()
    );
    if (exerciseId === 'audio-quiz') {
      const program = loadProgram();
      const q = program?.quiz ?? DEFAULT_QUIZ_SETTINGS;
      setDailyQuizEnabled(q.enabled);
      setDailyQuizHour(q.hourMin);
    }
    // Lecture : dernière destination choisie (mode + valeur).
    if (saved?.mode) setGotoMode(saved.mode as RangeMode);
    if (saved?.start != null) setGotoValue(saved.start);
    if (!saved) return;
    if (saved.identifyPosition) setIdentifyPosition(saved.identifyPosition);
    if (saved.revealAfter) setRevealAfter(saved.revealAfter);
    if (saved.audioSeconds != null) setAudioSeconds(saved.audioSeconds);
    if (saved.revealFraction != null) setRevealFraction(saved.revealFraction);
    if (saved.answerMode) setAnswerMode(saved.answerMode);
    if (saved.revealTimeout != null) setRevealTimeout(saved.revealTimeout);
    if (saved.showPositions) setShowPositions(saved.showPositions);
    if (saved.revealContext != null) setRevealContext(!!saved.revealContext);
    if (saved.reciteReveal != null) setReciteReveal(!!saved.reciteReveal);
    if (saved.recitRate) setRecitRate(saved.recitRate);
    if (saved.recitSeconds != null) setRecitSeconds(saved.recitSeconds);
    if (saved.autoAdvance != null) setAutoAdvance(saved.autoAdvance);
    if (saved.direction) setDirection(saved.direction);
    if (saved.questionCount) setQuestionCount(saved.questionCount);
    if (saved.guessMode) setGuessMode(saved.guessMode);
  }, [exerciseId]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const { startPage, endPage } = useMemo(
    () => unitToPageRange(range.mode, range.start, range.end, units),
    [range, units]
  );

  // Lecture : la destination (mode + valeur unique) résolue en page de départ.
  const gotoStartPage = useMemo(
    () => unitToPageRange(gotoMode, gotoValue, gotoValue, units).startPage,
    [gotoMode, gotoValue, units]
  );

  if (!isValidExerciseId(exerciseId)) {
    return (
      <div className="h-full overflow-y-auto flex items-center justify-center p-4" style={{ fontFamily: 'var(--ds-font)' }}>
        <div className="text-center">
          <p className="text-red-600 mb-4">Exercice non trouvé</p>
          <Link href="/revision" className="ds-btn-ghost inline-block px-4 py-2 text-sm">
            Retour à la révision
          </Link>
        </div>
      </div>
    );
  }

  const exercise = getExerciseDefinition(exerciseId);
  if (!exercise) {
    return null;
  }

  const toggleReveal = (p: VersePositionType) =>
    setRevealAfter((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  const toggleShow = (p: VersePositionType) =>
    setShowPositions((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Lecture : on va à une destination (page/sourate/hizb/juz) et on feuillette
    // ensuite TOUT le Mushaf (pas de plage bloquante).
    if (isLecture) {
      if (gotoValue == null) {
        setError('Choisissez une destination (page, sourate, hizb ou juz)');
        return;
      }
      if (gotoStartPage == null) {
        setError('Destination invalide');
        return;
      }
      saveSetup('lecture', { mode: gotoMode, start: gotoValue, end: gotoValue });
      router.push(`/exercises/lecture/practice?start=${gotoStartPage}`);
      return;
    }

    if (range.start == null || range.end == null) {
      setError('Veuillez saisir un début et une fin');
      return;
    }
    if (startPage == null || endPage == null) {
      setError('Plage invalide');
      return;
    }
    const lo = Math.min(startPage, endPage);
    const hi = Math.max(startPage, endPage);
    if (lo < 1 || hi > 604) {
      setError('La plage doit être entre 1 et 604');
      return;
    }

    // Mémorise la plage comme plage GLOBALE (appliquée aux autres exercices).
    saveSharedRange({ mode: range.mode, start: range.start, end: range.end });

    if ((isSequential || isPageNumber) && showPositions.length === 0) {
      setError('Choisissez au moins un verset à afficher');
      return;
    }

    const query = new URLSearchParams({ start: String(lo), end: String(hi) });

    // Bornes EXACTES au verset (hizb/juz/sourate) : les pages de bord
    // contiennent des versets hors plage, l'exercice doit les exclure.
    const bounds = unitToGlobalBounds(range.mode, range.start, range.end, quarters);
    if (bounds) {
      query.set('vs', String(bounds.startGlobal));
      query.set('ve', String(bounds.endGlobal));
    }

    // Nombre de questions (tous les exercices sauf Hifz, qui est une lecture libre)
    const count = Math.max(1, Math.min(200, Math.round(questionCount) || 1));
    if (!noQuestions) query.set('n', String(count));
    const base = {
      mode: range.mode,
      start: range.start,
      end: range.end,
      ...(noQuestions ? {} : { questionCount: count }),
      ...(canReciteReveal ? { reciteReveal, recitRate, recitSeconds } : {}),
      ...(canAutoAdvance ? { autoAdvance } : {}),
    };
    if (canReciteReveal && reciteReveal) {
      query.set('rec', '1');
      if (recitRate !== 1) query.set('spd', String(recitRate));
      if (recitSeconds > 0) query.set('rdur', String(recitSeconds));
    }
    if (canAutoAdvance && autoAdvance > 0) query.set('auto', String(autoAdvance));

    if (isAudioQuiz) {
      query.set('identify', identifyPosition);
      if (revealAfter.length > 0) query.set('reveal', revealAfter.join(','));
      if (audioSeconds > 0) query.set('dur', String(audioSeconds));
      if (revealFraction >= 1 && revealFraction < 6) query.set('frac', String(revealFraction));
      if (answerMode === 'recite') query.set('ans', 'recite');
      // Temps autorisé : uniquement en mode « taper l'écran » (la récitation gère
      // sa propre temporisation via la fin de l'enregistrement).
      if (answerMode === 'tap' && revealTimeout > 0) query.set('to', String(revealTimeout));
      saveSetup(exerciseId, {
        ...base,
        identifyPosition,
        revealAfter,
        audioSeconds,
        revealFraction,
        answerMode,
        revealTimeout,
      });
      // Synchronise le rappel quotidien : nombre de questions du jour, heure,
      // activation — la notification de demain reflète ce lancement.
      const program = loadProgram();
      if (program) {
        const allowed = [5, 10, 15, 20] as const;
        const count = allowed.reduce((best, c) =>
          Math.abs(c - questionCount) < Math.abs(best - questionCount) ? c : best
        , allowed[0]);
        saveProgram({
          ...program,
          quiz: { enabled: dailyQuizEnabled, hourMin: dailyQuizHour, questionCount: count },
          updatedAt: new Date().toISOString(),
        });
        refreshRecitationNative(new Date());
      }
    } else if (isSequential) {
      query.set('show', showPositions.join(','));
      query.set('dir', direction);
      saveSetup(exerciseId, { ...base, showPositions, direction });
    } else if (isPageNumber) {
      query.set('show', showPositions.join(','));
      saveSetup(exerciseId, { ...base, showPositions });
    } else if (isGuess) {
      query.set('gm', guessMode);
      saveSetup(exerciseId, { ...base, guessMode });
    } else if (isVerseStart) {
      // Positions choisies (premier/milieu/dernier) ; vide = n'importe quel verset.
      if (showPositions.length > 0) query.set('show', showPositions.join(','));
      if (revealContext) query.set('ctx', '1');
      saveSetup(exerciseId, { ...base, showPositions, revealContext });
    } else {
      saveSetup(exerciseId, base);
    }

    router.push(`/exercises/${exerciseId}/practice?${query.toString()}`);
  };

  const hasPageRange = startPage != null && endPage != null;
  const pageCount = hasPageRange ? Math.abs(endPage! - startPage!) + 1 : 0;

  return (
    <div className="h-full overflow-y-auto p-4 pb-12" dir="ltr" style={{ fontFamily: 'var(--ds-font)' }}>
      <div className="max-w-5xl mx-auto">
        <button
          type="button"
          onClick={() => router.push('/revision')}
          className="ds-btn-ghost inline-flex items-center gap-1.5 px-4 py-2 text-sm mb-4"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="m15 18-6-6 6-6" />
          </svg>
          Révision
        </button>

        <div className="ds-card p-5">
          <h1 className="text-xl font-extrabold text-[var(--ds-green)] mb-1">{exercise.name}</h1>
          <p
            className="text-[var(--ds-sage)] font-semibold text-sm mb-3"
            dir="rtl"
            style={{ fontFamily: "'Amiri', 'Scheherazade New', serif" }}
          >
            {exercise.nameArabic}
          </p>
          <p className="text-gray-500 text-sm mb-5">{exercise.description}</p>

          <form onSubmit={handleSubmit} className="space-y-4 md:space-y-0 md:grid md:grid-cols-2 md:gap-x-8 md:gap-y-4 md:items-start">
            {isLecture ? (
              <>
                {/* Lecture : aller à une destination, puis feuilletage libre. */}
                <OptionGroup label="Aller à">
                  <div className="flex gap-1.5 flex-wrap">
                    {(['page', 'surah', 'hizb', 'juz'] as RangeMode[]).map((m) => {
                      const active = gotoMode === m;
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            setGotoMode(m);
                            setGotoValue(null);
                          }}
                          className={`flex-1 min-w-[68px] py-2 px-2 rounded-lg text-sm font-bold border-2 transition-all ${
                            active
                              ? 'bg-[var(--ds-green)] text-[var(--ds-bg)] border-[var(--ds-green)] shadow-md'
                              : 'bg-white text-[var(--ds-sage)] border-[var(--ds-gold)]/30 hover:border-[var(--ds-gold)]'
                          }`}
                        >
                          {MODE_LABELS[m]}
                        </button>
                      );
                    })}
                  </div>
                </OptionGroup>

                {gotoMode === 'surah' ? (
                  <select
                    value={gotoValue ?? ''}
                    onChange={(e) => setGotoValue(Number(e.target.value) || null)}
                    className="w-full px-3 py-2.5 rounded-lg border-2 border-[var(--ds-gold)]/30 focus:border-[var(--ds-gold)] outline-none font-semibold text-[var(--ds-green)] bg-white"
                  >
                    <option value="">— Choisir une sourate —</option>
                    {(units?.chapters ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.id}. {c.name_simple}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="number"
                    min={1}
                    max={MODE_MAX[gotoMode]}
                    value={gotoValue ?? ''}
                    onChange={(e) => setGotoValue(Number(e.target.value) || null)}
                    placeholder={`${MODE_LABELS[gotoMode]} (1–${MODE_MAX[gotoMode]})`}
                    className="w-full text-center px-3 py-2.5 rounded-lg border-2 border-[var(--ds-gold)]/30 focus:border-[var(--ds-gold)] outline-none font-bold text-[var(--ds-green)]"
                  />
                )}

                <div className="bg-[var(--ds-bg)] border border-[var(--ds-gold)]/30 rounded-xl p-3 text-center">
                  <div className="text-[10px] uppercase tracking-widest text-[var(--ds-gold)] font-bold">
                    Page de départ
                  </div>
                  <div className="text-lg font-bold text-[var(--ds-green)] mt-1">
                    {gotoStartPage != null ? toArabicNumbers(gotoStartPage) : '—'}
                  </div>
                  <div className="text-xs text-[var(--ds-sage)] mt-0.5">
                    Ensuite : feuilletage libre sur tout le Mushaf
                  </div>
                </div>
              </>
            ) : (
              <>
                <RangePicker value={range} onChange={setRange} chapters={units?.chapters ?? []} />

                {/* Récap de la plage en pages */}
                <div className="bg-[var(--ds-bg)] border border-[var(--ds-gold)]/30 rounded-xl p-3 text-center">
                  <div className="text-[10px] uppercase tracking-widest text-[var(--ds-gold)] font-bold">
                    Plage de pages
                  </div>
                  <div className="text-lg font-bold text-[var(--ds-green)] mt-1">
                    {hasPageRange
                      ? `${Math.min(startPage!, endPage!)} → ${Math.max(startPage!, endPage!)}`
                      : '—'}
                  </div>
                  <div className="text-xs text-[var(--ds-sage)] mt-0.5">
                    {hasPageRange
                      ? `${toArabicNumbers(pageCount)} page${pageCount > 1 ? 's' : ''}`
                      : 'Saisissez un début et une fin'}
                  </div>
                </div>
              </>
            )}

            {/* Choix spécifiques : Quiz audio */}
            {isAudioQuiz && (
              <>
                <OptionGroup label="Verset à identifier (audio)">
                  <SingleSelect
                    options={IDENTIFY_OPTIONS}
                    value={identifyPosition}
                    onChange={setIdentifyPosition}
                  />
                </OptionGroup>
                <OptionGroup label="Durée de l'extrait audio (question)">
                  <NumberSelect options={DURATION_OPTIONS} value={audioSeconds} onChange={setAudioSeconds} />
                  <p className="text-[11px] text-gray-400 mt-1">La récitation de la question s&apos;arrête après cette durée.</p>
                </OptionGroup>
                <OptionGroup label="À découvrir ensuite (sans audio)">
                  <MultiSelect options={REVEAL_OPTIONS} selected={revealAfter} onToggle={toggleReveal} />
                  <p className="text-[11px] text-gray-400 mt-1">
                    Optionnel — « Précédent » = le verset juste avant celui écouté.
                  </p>
                </OptionGroup>
                <OptionGroup label="Partie du verset révélée en réponse">
                  <NumberSelect options={FRACTION_OPTIONS} value={revealFraction} onChange={setRevealFraction} />
                  <p className="text-[11px] text-gray-400 mt-1">
                    Ex : 2/6 = seul le premier tiers du verset est montré.
                  </p>
                </OptionGroup>
                <OptionGroup label="Réponse aux questions">
                  <div className="flex gap-1.5">
                    {([
                      { value: 'tap', label: 'Taper l’écran' },
                      { value: 'recite', label: '🎙 Réciter au micro' },
                    ] as const).map((o) => {
                      const active = answerMode === o.value;
                      return (
                        <button
                          key={o.value}
                          type="button"
                          onClick={() => setAnswerMode(o.value)}
                          className={`flex-1 py-2 px-2 rounded-lg text-sm font-bold border-2 transition-all ${
                            active
                              ? 'bg-[var(--ds-green)] text-[var(--ds-bg)] border-[var(--ds-green)] shadow-md'
                              : 'bg-white text-[var(--ds-sage)] border-[var(--ds-gold)]/30 hover:border-[var(--ds-gold)]'
                          }`}
                        >
                          {o.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-gray-400 mt-1">
                    Au micro : vous récitez, la fin de l&apos;enregistrement révèle le verset et vous pouvez vous réécouter.
                  </p>
                </OptionGroup>
                {answerMode === 'tap' && (
                  <OptionGroup label="Temps autorisé (puis révélation)">
                    <NumberSelect options={TIMEOUT_OPTIONS} value={revealTimeout} onChange={setRevealTimeout} />
                    <p className="text-[11px] text-gray-400 mt-1">
                      Un compte à rebours démarre à chaque question ; à la fin, le verset se révèle
                      automatiquement (vous pouvez révéler avant en tapant).
                    </p>
                  </OptionGroup>
                )}
              </>
            )}

            {/* Choix spécifiques : Numéro de page */}
            {isPageNumber && (
              <OptionGroup label="Versets à dévoiler">
                <MultiSelect options={POSITION_OPTIONS} selected={showPositions} onToggle={toggleShow} />
                <p className="text-[11px] text-gray-400 mt-1">
                  Après avoir retrouvé la page, on dévoile au tap les versets choisis
                  (premier, milieu et/ou dernier).
                </p>
              </OptionGroup>
            )}

            {/* Choix spécifiques : Séquentiel */}
            {isSequential && (
              <>
                <OptionGroup label="Versets à afficher">
                  <MultiSelect options={POSITION_OPTIONS} selected={showPositions} onToggle={toggleShow} />
                </OptionGroup>
                <OptionGroup label="Sens">
                  <div className="flex gap-1.5">
                    {([
                      { value: 'forward', label: 'Avancer →' },
                      { value: 'backward', label: '← Reculer' },
                    ] as const).map((o) => {
                      const active = direction === o.value;
                      return (
                        <button
                          key={o.value}
                          type="button"
                          onClick={() => setDirection(o.value)}
                          className={`flex-1 py-2 px-2 rounded-lg text-sm font-bold border-2 transition-all ${
                            active
                              ? 'bg-[var(--ds-green)] text-[var(--ds-bg)] border-[var(--ds-green)] shadow-md'
                              : 'bg-white text-[var(--ds-sage)] border-[var(--ds-gold)]/30 hover:border-[var(--ds-gold)]'
                          }`}
                        >
                          {o.label}
                        </button>
                      );
                    })}
                  </div>
                </OptionGroup>
              </>
            )}

            {/* Choix spécifiques : Début verset — sur quel verset être interrogé */}
            {isGuess && (
              <OptionGroup label="Qu'est-ce que je devine ?">
                <div className="flex gap-1.5">
                  {([
                    { value: 'verse', label: 'Quel verset ?' },
                    { value: 'page', label: 'Quelle page ?' },
                  ] as const).map((o) => {
                    const active = guessMode === o.value;
                    return (
                      <button
                        key={o.value}
                        type="button"
                        onClick={() => setGuessMode(o.value)}
                        className={`flex-1 py-2 px-2 rounded-lg text-sm font-bold border-2 transition-all ${
                          active
                            ? 'bg-[var(--ds-green)] text-[var(--ds-bg)] border-[var(--ds-green)] shadow-md'
                            : 'bg-white text-[var(--ds-sage)] border-[var(--ds-gold)]/30 hover:border-[var(--ds-gold)]'
                        }`}
                      >
                        {o.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-gray-400 mt-1">
                  {guessMode === 'verse'
                    ? 'La page s’affiche avec UN verset masqué : retrouve-le, puis tape pour le révéler.'
                    : 'Tout le texte est masqué : seuls les séparateurs de versets restent (celui du milieu en rouge) et le numéro de page est caché.'}
                </p>
              </OptionGroup>
            )}

            {isVerseStart && (
              <>
                <OptionGroup label="Verset interrogé">
                  <MultiSelect options={POSITION_OPTIONS} selected={showPositions} onToggle={toggleShow} />
                  <p className="text-[11px] text-gray-400 mt-1">
                    Choisis d&apos;être interrogé sur le premier verset de la page, celui du milieu
                    et/ou le dernier. Laisse vide = n&apos;importe quel verset de la page.
                  </p>
                </OptionGroup>
                <label className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border-2 border-[var(--ds-gold)]/30 bg-[var(--ds-bg)] cursor-pointer">
                  <span className="text-sm font-semibold text-[var(--ds-green)]">
                    Afficher le contexte à la révélation
                    <span className="block text-[11px] font-normal text-gray-400">
                      Montre aussi le 1er, le milieu et le dernier verset de la page
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={revealContext}
                    onChange={(e) => setRevealContext(e.target.checked)}
                    className="w-5 h-5 accent-[var(--ds-green)] flex-none"
                  />
                </label>
              </>
            )}

            {/* Récitation Husary du verset dévoilé, en plus de l'affichage */}
            {canReciteReveal && (
              <label className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border-2 border-[var(--ds-gold)]/30 bg-[var(--ds-bg)] cursor-pointer">
                <span className="text-sm font-semibold text-[var(--ds-green)]">
                  Réciter le verset dévoilé
                  <span className="block text-[11px] font-normal text-gray-400">
                    Le verset demandé (début, milieu, fin…) est récité par Husary quand il s&apos;affiche
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={reciteReveal}
                  onChange={(e) => setReciteReveal(e.target.checked)}
                  className="w-5 h-5 accent-[var(--ds-green)] flex-none"
                />
              </label>
            )}
            {canReciteReveal && reciteReveal && (
              <>
                <OptionGroup label="Vitesse de la récitation">
                  <NumberSelect options={RATE_OPTIONS} value={recitRate} onChange={setRecitRate} />
                </OptionGroup>
                <OptionGroup label="Durée de la récitation">
                  <NumberSelect options={DURATION_OPTIONS} value={recitSeconds} onChange={setRecitSeconds} />
                  <p className="text-[11px] text-gray-400 mt-1">La récitation s&apos;arrête après cette durée.</p>
                </OptionGroup>
              </>
            )}
            {canAutoAdvance && (
              <OptionGroup label="Passer tout seul après">
                <NumberSelect options={AUTO_OPTIONS} value={autoAdvance} onChange={setAutoAdvance} />
                <p className="text-[11px] text-gray-400 mt-1">
                  Sans action de ta part, la réponse suivante apparaît après ce délai (taper ou Espace pour aller plus vite).
                </p>
              </OptionGroup>
            )}

            {/* Auto-évaluation « Trouvé/Raté » — désactivée par défaut, réactivable */}
            {(isAudioQuiz || isSequential || isPageNumber || isVerseStart || isRecitation || isGuess) && (
              <label className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border-2 border-[var(--ds-gold)]/30 bg-[var(--ds-bg)] cursor-pointer">
                <span className="text-sm font-semibold text-[var(--ds-green)]">
                  Me demander si j&apos;ai bien répondu
                  <span className="block text-[11px] font-normal text-gray-400">
                    Trouvé / Raté après chaque question (mémorise tes fautes)
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={selfAssessOn}
                  onChange={(e) => {
                    setSelfAssessOn(e.target.checked);
                    setSelfAssess(e.target.checked);
                  }}
                  className="w-5 h-5 accent-[var(--ds-green)] flex-none"
                />
              </label>
            )}

            {/* Rappel quotidien du quiz audio : notification à heure fixe,
                plage toujours pré-remplie depuis la récitation quotidienne. */}
            {isAudioQuiz && (
              <div className="px-3 py-2.5 rounded-xl border-2 border-[var(--ds-gold)]/30 bg-[var(--ds-bg)]">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-sm font-semibold text-[var(--ds-green)]">
                    Quiz quotidien à {formatTime(dailyQuizHour)}
                    <span className="block text-[11px] font-normal text-gray-400">
                      Notification chaque jour — la plage suit votre récitation
                      (périmètre + sourate en cours).
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={dailyQuizEnabled}
                    onChange={(e) => setDailyQuizEnabled(e.target.checked)}
                    className="w-5 h-5 accent-[var(--ds-green)] flex-none"
                  />
                </label>
                {dailyQuizEnabled && (
                  <label className="flex items-center gap-2 mt-2.5 pt-2.5 border-t border-[var(--ds-gold)]/20 text-sm">
                    <span className="text-gray-500 font-semibold">Heure du rappel :</span>
                    <input
                      type="time"
                      value={`${String(Math.floor(dailyQuizHour / 60)).padStart(2, '0')}:${String(dailyQuizHour % 60).padStart(2, '0')}`}
                      onChange={(e) => {
                        const v = parseTime(e.target.value);
                        if (v != null) setDailyQuizHour(v);
                      }}
                      className="rounded-lg border-2 border-[var(--ds-gold)]/30 px-3 py-1.5 bg-white"
                    />
                  </label>
                )}
              </div>
            )}

            {/* Nombre de questions (tous les exercices sauf Hifz) */}
            {!noQuestions && (
              <OptionGroup label="Nombre de questions">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setQuestionCount((c) => Math.max(1, c - 5))}
                    className="w-10 h-10 rounded-lg border-2 border-[var(--ds-gold)]/30 text-[var(--ds-green)] font-bold hover:border-[var(--ds-gold)]"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={questionCount}
                    onChange={(e) => setQuestionCount(Number(e.target.value))}
                    className="flex-1 text-center px-3 py-2 rounded-lg border-2 border-[var(--ds-gold)]/30 focus:border-[var(--ds-gold)] outline-none font-bold text-[var(--ds-green)]"
                  />
                  <button
                    type="button"
                    onClick={() => setQuestionCount((c) => Math.min(200, c + 5))}
                    className="w-10 h-10 rounded-lg border-2 border-[var(--ds-gold)]/30 text-[var(--ds-green)] font-bold hover:border-[var(--ds-gold)]"
                  >
                    +
                  </button>
                </div>
              </OptionGroup>
            )}

            {error && <p className="text-red-600 text-sm text-center md:col-span-2">{error}</p>}

            <button
              type="submit"
              className="w-full py-3 md:col-span-2 bg-gradient-to-r from-[var(--ds-green)] to-[var(--ds-sage)] hover:from-[var(--ds-sage)] hover:to-[var(--ds-green)] text-white font-bold rounded-xl transition-all text-base shadow-lg active:scale-[0.98]"
            >
              Commencer
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
