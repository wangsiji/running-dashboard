/** Compare recorded local calendar dates without converting them to a timezone. */
export function validDay(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + 'T00:00:00Z');
  return (
    Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === day
  );
}

export function dateRangeError(
  from: string,
  to: string
): 'invalid' | 'reversed' | null {
  if ((from && !validDay(from)) || (to && !validDay(to))) return 'invalid';
  return from && to && from > to ? 'reversed' : null;
}

export function inDateRange(day: string, from: string, to: string) {
  return (
    !dateRangeError(from, to) &&
    validDay(day) &&
    (!from || day >= from) &&
    (!to || day <= to)
  );
}
