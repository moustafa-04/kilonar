import { LogSheet } from '@/core/today/log-sheet';
import { modules } from '@/modules';

/** /log for the choice of what to log, /log?item=health.weight straight to one form. */
export default function Log() {
  return <LogSheet modules={modules} />;
}
