import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { monthOf, today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatSigned } from '@/core/i18n/format';
import { Button } from '@/core/ui/button';
import { backChevron, Icon } from '@/core/ui/icon';
import { radius, spacing, ThemeTint, type Tint, touchTarget, useTheme } from '@/core/ui/theme';

import { applySetup, applyTraining, finishSetup, setupSettings } from './apply';
import {
  type BodyProblem,
  type DayProblem,
  EMPTY_DRAFT,
  type GoalProblem,
  keepGoal,
  kgText,
  readBody,
  readDay,
  readGoal,
  type SetupDraft,
} from './draft';
import { SetupBar, type SetupPlate } from './setup-bar';
import { setupText } from './strings';
import { AboutStep } from './steps/about-step';
import { DayStep } from './steps/day-step';
import { GoalStep } from './steps/goal-step';
import { PlanStep } from './steps/plan-step';
import { TrackingStep } from './steps/tracking-step';
import { WelcomeStep } from './steps/welcome-step';

const t = setupText;

/** The welcome, the four questions of the bar, and the plan they make. */
const STEPS = ['welcome', 'about', 'goal', 'day', 'tracking', 'plan'] as const;
type StepId = (typeof STEPS)[number];
const FIRST_QUESTION = STEPS.indexOf('about');
const PLAN = STEPS.indexOf('plan');

/** Each question in the color of its plate. */
const TINTS: Record<StepId, Tint> = { welcome: 'home', about: 'body', goal: 'food', day: 'gym', tracking: 'home', plan: 'food' };

/** The first-run setup: a few answers, and the first calorie target from them. */
export function SetupScreen() {
  const { data } = useDbQuery([], (db) => setupSettings.load(db));
  return data ? <Setup initial={data.draft} /> : null;
}

function Setup({ initial }: { initial: { answers: SetupDraft; step: number } | null }) {
  const db = useDb();
  const date = today();
  const { year } = monthOf(date);
  const [draft, setDraft] = useState<SetupDraft>({ ...EMPTY_DRAFT, ...initial?.answers });
  const [step, setStep] = useState(Math.min(PLAN, initial?.step ?? 0));
  const [problem, setProblem] = useState<BodyProblem | GoalProblem | DayProblem | null>(null);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);

  const id = STEPS[step] ?? 'welcome';
  const body = readBody(draft, year);
  const goal = typeof body === 'object' ? readGoal(draft, body, year) : null;
  const day = readDay(draft);

  const set = (patch: Partial<SetupDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setProblem(null);
  };
  const go = useCallback(
    (to: number, answers: SetupDraft) => {
      setProblem(null);
      setDraft(answers);
      setStep(to);
      void setupSettings.save(db, 'draft', { answers, step: to });
    },
    [db],
  );
  const back = () => go(step - 1, draft);

  // The phone's back button goes one question back, and out of the app only from the first page.
  useEffect(() => {
    if (step === 0) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      go(step - 1, draft);
      return true;
    });
    return () => subscription.remove();
  }, [step, draft, go]);

  const next = async () => {
    if (id === 'about') return typeof body === 'object' ? go(step + 1, keepGoal(draft, body, year)) : setProblem(body);
    if (id === 'goal' && typeof goal === 'string') return setProblem(goal);
    if (id === 'day') {
      if (typeof day === 'string') return setProblem(day);
      await applyTraining(db, day);
    }
    if (id === 'tracking' || id === 'plan') {
      if (typeof body !== 'object' || goal === null || typeof goal !== 'object' || typeof day !== 'object') return go(FIRST_QUESTION, draft);
      setBusy(true);
      try {
        if (id === 'plan') return await finishSetup(db);
        await applySetup(db, { body, goal, day }, date);
      } finally {
        setBusy(false);
      }
    }
    go(step + 1, draft);
  };

  const passed = (question: number) => step > FIRST_QUESTION + question;
  const plates: SetupPlate[] = [
    { label: t.plates.about, icon: 'human-male-height', color: 'weight', value: passed(0) && typeof body === 'object' ? kgText(body.weightKg) : null },
    {
      label: t.plates.goal,
      icon: 'flag-checkered',
      color: 'energy',
      value: passed(1) && goal !== null && typeof goal === 'object' && typeof body === 'object' ? goalValue(goal.weightKg, body.weightKg) : null,
    },
    { label: t.plates.day, icon: 'dumbbell', color: 'training', value: passed(2) && typeof day === 'object' ? (day.trainingDays > 0 ? `${day.trainingDays}×` : '') : null },
    { label: t.plates.tracking, icon: connected ? 'heart-pulse' : 'check-bold', color: 'text', value: passed(3) ? '' : null },
  ];

  return (
    <ThemeTint value={TINTS[id]}>
      <Frame
        page={id}
        footer={
          id === 'welcome' ? null : (
            <>
              <BackButton onPress={back} />
              <View style={styles.flex}>
                <Button label={id === 'plan' ? t.plan.start : t.next} disabled={busy} onPress={() => void next()} />
              </View>
            </>
          )
        }>
        {id === 'welcome' ? null : (
          // The same bar from question to question, so only the new plate slides on; the full one is loaded anew.
          <SetupBar
            key={id === 'plan' ? 'full' : 'loading'}
            plates={plates}
            size={id === 'plan' ? 'large' : 'small'}
            current={id === 'plan' ? null : step - FIRST_QUESTION}
            onOpen={(question) => go(FIRST_QUESTION + question, draft)}
          />
        )}
        {id === 'welcome' ? <WelcomeStep plates={plates} onStart={() => go(FIRST_QUESTION, draft)} /> : null}
        {id === 'about' ? <AboutStep draft={draft} set={set} problem={problem as BodyProblem | null} /> : null}
        {id === 'goal' && typeof body === 'object' ? (
          <GoalStep draft={draft} set={set} problem={problem as GoalProblem | null} body={body} date={date} />
        ) : null}
        {id === 'day' ? <DayStep draft={draft} set={set} problem={problem as DayProblem | null} /> : null}
        {id === 'tracking' ? <TrackingStep trains={(draft.trainingDays ?? 0) > 0} onConnected={setConnected} /> : null}
        {id === 'plan' ? <PlanStep date={date} /> : null}
      </Frame>
    </ThemeTint>
  );
}

/** "−10": how far the goal is; "=" for staying. */
function goalValue(goalKg: number | null, weightKg: number): string {
  if (goalKg === null) return '=';
  const gap = goalKg - weightKg;
  return formatSigned(gap, Number.isInteger(gap) || Math.abs(gap) >= 10 ? 0 : 1);
}

function Frame({ page, footer, children }: { page: StepId; footer: ReactNode; children: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollViewInstance>(null);
  // Each page from its top.
  useEffect(() => scroll.current?.scrollTo({ y: 0, animated: false }), [page]);
  return (
    <KeyboardAvoidingView behavior="padding" style={[styles.flex, { backgroundColor: colors.background }]}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.lg, paddingBottom: footer ? spacing.lg : insets.bottom + spacing.lg }]}>
        {children}
      </ScrollView>
      {footer ? <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>{footer}</View> : null}
    </KeyboardAvoidingView>
  );
}

function BackButton({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t.back}
      onPress={onPress}
      style={({ pressed }) => [styles.back, { backgroundColor: colors.surface }, pressed && { opacity: 0.7 }]}>
      <Icon name={backChevron} size={26} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: spacing.lg, gap: spacing.lg },
  footer: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  back: { width: touchTarget + 8, height: touchTarget, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});
