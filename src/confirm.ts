import { Alert, Platform } from 'react-native';

/** Asks before something that removes; on the web preview, the browser's own dialog. */
export function confirmRemove(title: string, message: string, action: string, go: () => void) {
  if (Platform.OS === 'web') return window.confirm(`${title}\n${message}`) ? go() : undefined;
  Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: action, style: 'destructive', onPress: go }]);
}

/**
 * Asks, one at a time, about each logged workout an import would replace: keep my logs, or replace
 * anyway. Resolves with the ids to keep, or null when the import is cancelled.
 */
export async function askKeepLogs(items: { id: string; date: string; name: string; type: 'strength' | 'cardio'; sets: number }[]): Promise<string[] | null> {
  const keep: string[] = [];
  for (const [i, x] of items.entries()) {
    const day = new Date(`${x.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
    const what = x.type === 'cardio' ? 'a logged cardio session' : x.sets ? `${x.sets} logged set${x.sets === 1 ? '' : 's'}` : 'a finished workout';
    const title = `${items.length > 1 ? `${i + 1} of ${items.length} · ` : ''}${x.name} has your logs`;
    const message = `${day} holds ${what}. The import would replace it with the file's version and your logs would be lost.\n\nKeep my logs: that day is left as it is and the file's entry for it is not imported.`;
    const answer = await new Promise<'keep' | 'replace' | 'cancel'>((done) => {
      if (Platform.OS === 'web') return done(window.confirm(`${title}\n${message}\n\nOK keeps your logs; Cancel replaces them.`) ? 'keep' : 'replace');
      Alert.alert(title, message, [
        { text: 'Keep my logs', style: 'cancel', onPress: () => done('keep') },
        { text: 'Replace anyway', style: 'destructive', onPress: () => done('replace') },
        { text: 'Cancel import', onPress: () => done('cancel') },
      ], { cancelable: false });
    });
    if (answer === 'cancel') return null;
    if (answer === 'keep') keep.push(x.id);
  }
  return keep;
}
