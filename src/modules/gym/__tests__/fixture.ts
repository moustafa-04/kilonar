import type { Db } from '@/core/db/types';

import { saveWorkout } from '../repo/workouts-repo';

/** A small export in Hevy's exact format (header, quoting, dates), with made-up numbers. */
export const HEADER =
  '"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"';

export const ROWS = [
  '"ثلاثاء","20 Oct 2026, 18:30","20 Oct 2026, 19:45","","Lat Pulldown (Cable)",,"",0,"normal",79,10,,,',
  '"ثلاثاء","20 Oct 2026, 18:30","20 Oct 2026, 19:45","","Lat Pulldown (Cable)",,"",1,"normal",79,8,,,',
  '"ثلاثاء","20 Oct 2026, 18:30","20 Oct 2026, 19:45","","Bicep Curl (Cable)",,"",0,"normal",56,12,,,',
  '"جمعة","23 Oct 2026, 18:40","23 Oct 2026, 20:10","Felt ""strong""","Bicep Curl (Cable)",,"note, with comma",0,"normal",84,10,,,',
  '"جمعة","23 Oct 2026, 18:40","23 Oct 2026, 20:10","Felt ""strong""","Face Pull",,"",0,"normal",,18,,,',
  '"Evening workout 🏋️","8 Sep 2025, 19:05","8 Sep 2025, 19:30","","Bench Press (Barbell)",,"",0,"warmup",40,10,,,',
  '"Evening workout 🏋️","8 Sep 2025, 19:05","8 Sep 2025, 19:30","","Bench Press (Barbell)",,"",1,"normal",60,8,,,',
];

export const CSV = [HEADER, ...ROWS].join('\n') + '\n';

export type Lift = [weightKg: number | null, reps: number];

/** A finished workout, stored as the app's own log stores it. */
export async function logWorkout(db: Db, start: string, title: string, exercises: Record<string, readonly Lift[]>, minutes = 60): Promise<void> {
  const [date = '', time = ''] = start.split('T');
  const [h = 0, m = 0] = time.split(':').map(Number);
  const end = h * 60 + m + minutes;
  const sets = Object.entries(exercises).flatMap(([exercise, lifts], exerciseOrder) =>
    lifts.map(([weightKg, reps], setIndex) => ({ exercise, exerciseOrder, setIndex, setType: 'normal', weightKg, reps, durationS: null, notes: null })),
  );
  const endTime = `${date}T${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
  await saveWorkout(db, { startTime: start, endTime, title, note: null, sets }, null, new Date('2026-12-20T09:00:00Z'));
}
