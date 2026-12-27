export type FormValues = Record<string, string | undefined>;

export function changedFields(saved: FormValues, current: FormValues): FormValues {
  return Object.fromEntries(
    Object.entries(current).filter(([name, value]) => value !== saved[name]),
  );
}
