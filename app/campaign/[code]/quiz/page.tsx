"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { Unavailable } from "@/components/public/Unavailable";
import { AutoplayVideo } from "@/components/public/AutoplayVideo";

type Question = {
  id: string;
  order: number;
  text: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
};

type Answers = Record<string, "A" | "B" | "C" | "D">;

type Background = {
  mediaUrl: string | null;
  mediaType: "IMAGE" | "VIDEO" | null;
};

const OPTION_KEYS = ["A", "B", "C", "D"] as const;

export default function QuizPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [background, setBackground] = useState<Background | null>(null);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Answers>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const MAX_ATTEMPTS = 6;

    async function loadQuiz(attempt: number) {
      try {
        const res = await fetch(`/api/public/campaigns/${params.code}/quiz`, { cache: "no-store" });
        const data = await res.json();
        if (cancelled) return;

        if (!res.ok) {
          // Transient failures (network blips, a database connection still
          // warming up right after registration) are retried a couple of
          // times before we show the participant an error.
          if (attempt < MAX_ATTEMPTS) {
            setTimeout(() => loadQuiz(attempt + 1), Math.min(800 * attempt, 3000));
            return;
          }
          setErrorMsg(data.error || "Unable to load quiz.");
          setLoading(false);
          return;
        }

        if (data.submitted) {
          router.replace(`/campaign/${params.code}/result`);
          return;
        }

        // A live campaign can never legitimately have zero questions (Go Live
        // is blocked without them) — an empty result here means we caught a
        // transient read, not a real state, so retry before giving up.
        if ((!data.questions || data.questions.length === 0) && attempt < MAX_ATTEMPTS) {
          setTimeout(() => loadQuiz(attempt + 1), Math.min(800 * attempt, 3000));
          return;
        }

        setAttemptId(data.attemptId);
        setQuestions(data.questions || []);
        setBackground(data.background || null);
        setLoading(false);

        const saved = sessionStorage.getItem(`quiz_${data.attemptId}`);
        if (saved) {
          try {
            const parsed = JSON.parse(saved);
            setIndex(parsed.index || 0);
            setAnswers(parsed.answers || {});
          } catch {
            /* ignore */
          }
        }
      } catch {
        if (cancelled) return;
        if (attempt < MAX_ATTEMPTS) {
          setTimeout(() => loadQuiz(attempt + 1), 600 * attempt);
          return;
        }
        setErrorMsg("Unable to load quiz.");
        setLoading(false);
      }
    }

    loadQuiz(1);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.code]);

  useEffect(() => {
    if (attemptId) {
      sessionStorage.setItem(`quiz_${attemptId}`, JSON.stringify({ index, answers }));
    }
  }, [attemptId, index, answers]);

  const current = questions[index];
  const total = questions.length;
  const isLast = index === total - 1;
  const selected = current ? answers[current.id] : undefined;

  const answeredCount = useMemo(() => Object.keys(answers).length, [answers]);

  function selectOption(key: "A" | "B" | "C" | "D") {
    if (!current) return;
    setAnswers((prev) => ({ ...prev, [current.id]: key }));
  }

  async function handleSubmit() {
    if (!attemptId || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/public/campaigns/${params.code}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      if (res.ok) {
        sessionStorage.removeItem(`quiz_${attemptId}`);
        router.replace(`/campaign/${params.code}/result`);
      } else {
        const data = await res.json();
        setErrorMsg(data.error || "Could not submit your quiz.");
        setSubmitting(false);
      }
    } catch {
      setErrorMsg("Could not submit your quiz. Please check your connection.");
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#FBF8F4]">
        <Loader2 className="h-6 w-6 animate-spin text-ink-500/50" />
      </div>
    );
  }

  if (errorMsg && !questions.length) {
    return <Unavailable message={errorMsg} />;
  }

  if (!current) {
    return <Unavailable message="No quiz questions are available for this campaign." />;
  }

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-[#FBF8F4]">
      {/* Static landing screen media, reused as an ambient, dimmed backdrop so the
          campaign's branding stays visible throughout the quiz. */}
      {background?.mediaUrl && (
        <div className="absolute inset-0">
          {background.mediaType === "VIDEO" ? (
            <AutoplayVideo src={background.mediaUrl} className="h-full w-full object-cover" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={background.mediaUrl} alt="" aria-hidden className="h-full w-full object-cover" />
          )}
          <div className="absolute inset-0 bg-[#FBF8F4]/88 backdrop-blur-sm" />
        </div>
      )}

      <div className="relative z-10 flex min-h-dvh flex-col px-4 py-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6">
        <div className="mx-auto w-full max-w-xl flex-1">
          <div className="mb-6">
            <div className="flex items-center justify-between text-xs font-medium text-ink-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[#521B2D]" />
                Question {index + 1} of {total}
              </span>
              <span>{answeredCount}/{total} answered</span>
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-mist-200">
              <motion.div
                className="h-full rounded-full bg-[#521B2D]"
                animate={{ width: `${((index + 1) / total) * 100}%` }}
                transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              />
            </div>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={current.id}
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-xl2 border border-mist-200 bg-white p-5 shadow-soft sm:p-8"
            >
              <h2 className="font-display text-lg font-semibold leading-snug text-ink-900 sm:text-xl">
                {current.text}
              </h2>

              <div className="mt-6 space-y-3">
                {OPTION_KEYS.map((key, i) => {
                  const label = current[`option${key}` as "optionA"];
                  const isSelected = selected === key;
                  return (
                    <motion.button
                      key={key}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: i * 0.05, ease: [0.16, 1, 0.3, 1] }}
                      onClick={() => selectOption(key)}
                      className={`flex min-h-[56px] w-full items-center gap-3.5 rounded-lg border px-4 py-3.5 text-left text-base transition-colors duration-150 active:scale-[0.99] sm:text-sm ${
                        isSelected
                          ? "border-[#521B2D] bg-[#521B2D]/10 text-ink-900"
                          : "border-mist-200 bg-mist-50 text-ink-700 sm:hover:border-mist-300 sm:hover:bg-mist-100"
                      }`}
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors ${
                          isSelected ? "bg-[#521B2D] text-white" : "bg-mist-200 text-ink-500"
                        }`}
                      >
                        {isSelected ? <CheckCircle2 className="h-4 w-4" /> : key}
                      </span>
                      {label}
                    </motion.button>
                  );
                })}
              </div>
            </motion.div>
          </AnimatePresence>

          {errorMsg && <p className="mt-4 text-center text-xs text-danger">{errorMsg}</p>}
        </div>

        <div className="mx-auto mt-6 flex w-full max-w-xl items-center justify-between gap-3">
          <button
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            disabled={index === 0}
            className="flex min-h-[48px] items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-medium text-ink-500 transition-colors disabled:opacity-30 sm:hover:text-ink-900"
          >
            <ArrowLeft className="h-4 w-4" /> Previous
          </button>

          {isLast ? (
            <button
              onClick={handleSubmit}
              disabled={submitting}
              className="flex min-h-[48px] items-center gap-2 rounded-xl bg-[#521B2D] px-6 py-3 text-sm font-semibold text-white shadow-soft transition-all active:scale-[0.98] disabled:opacity-60 sm:hover:bg-[#3d1321]"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Submit Quiz
            </button>
          ) : (
            <button
              onClick={() => setIndex((i) => Math.min(total - 1, i + 1))}
              className="flex min-h-[48px] items-center gap-1.5 rounded-xl border border-mist-200 bg-white px-5 py-2.5 text-sm font-medium text-ink-900 transition-colors sm:hover:bg-mist-50"
            >
              Next <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
