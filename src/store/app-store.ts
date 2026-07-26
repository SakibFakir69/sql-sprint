/**
 * Ephemeral app state (zustand): onboarding/skill flags mirrored from the
 * settings table, the in-flight judge outcome handed from Practice to the
 * Result screen, and mock-interview session state. Nothing here persists —
 * durable state lives in SQLite.
 */
import { create } from 'zustand';
import type { JudgeOutcome } from '@/lib/judge';
import type { Question } from '@/types/content';

export type SkillLevel = 'beginner' | 'some-experience' | 'interview-prep';

export interface LastRun {
  packId: string;
  question: Question;
  submittedSql: string;
  outcome: JudgeOutcome;
  hintLevelUsed: number;
  /** 'practice' returns to the same question; 'review'/'mock' advance a queue. */
  mode: 'practice' | 'review' | 'mock';
}

export interface MockSession {
  packId: string;
  questionIds: string[];
  currentIndex: number;
  correct: number;
  startedAt: number;
  timeLimitMs: number;
}

interface AppState {
  onboarded: boolean;
  skillLevel: SkillLevel | null;
  /** Dev-only local Pro grant until expo-iap lands (§9); step-7 replaces reads. */
  devPro: boolean;
  lastRun: LastRun | null;
  mock: MockSession | null;
  reviewQueue: { packId: string; questionId: string }[];
  setOnboarded: (skill: SkillLevel) => void;
  setDevPro: (v: boolean) => void;
  setLastRun: (run: LastRun | null) => void;
  startMock: (s: MockSession) => void;
  advanceMock: (correct: boolean) => void;
  endMock: () => void;
  setReviewQueue: (q: { packId: string; questionId: string }[]) => void;
  shiftReviewQueue: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  onboarded: true, // corrected from DB during boot before first paint
  skillLevel: null,
  devPro: false,
  lastRun: null,
  mock: null,
  reviewQueue: [],
  setOnboarded: (skillLevel) => set({ onboarded: true, skillLevel }),
  setDevPro: (devPro) => set({ devPro }),
  setLastRun: (lastRun) => set({ lastRun }),
  startMock: (mock) => set({ mock }),
  advanceMock: (correct) =>
    set((s) =>
      s.mock
        ? {
            mock: {
              ...s.mock,
              currentIndex: s.mock.currentIndex + 1,
              correct: s.mock.correct + (correct ? 1 : 0),
            },
          }
        : {}
    ),
  endMock: () => set({ mock: null }),
  setReviewQueue: (reviewQueue) => set({ reviewQueue }),
  shiftReviewQueue: () => set((s) => ({ reviewQueue: s.reviewQueue.slice(1) })),
}));
