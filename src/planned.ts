// The planned exercise a sheet was opened for (Edit sets, Swap): one in a workout, or one in a program's day.
import { useLocalSearchParams } from 'expo-router';

import type { Prescription } from './domain/types';
import { useStore } from './store';

export function usePlanned() {
  const { session, index, program, day } = useLocalSearchParams<{ session?: string; index: string; program?: string; day?: string }>();
  const s = useStore();
  const i = Number(index);
  const days = s.programs.find((x) => x.id === program)?.days;
  return {
    sessionId: session,
    planned: (session ? s.sessions.find((x) => x.id === session)?.plan : days?.find((d) => d.id === day)?.exercises)?.[i],
    /** Changes it where it is planned; null removes it. */
    patch: (x: Partial<Prescription> | null) => (session ? s.patchPlan(session, i, x) : s.updatePrescription(program!, day!, i, x)),
  };
}
