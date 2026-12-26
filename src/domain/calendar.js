const MILLISECONDS_PER_DAY = 86_400_000;
const SUNDAY_INDEX = 0;
const SATURDAY_INDEX = 6;
const ISO_DATE_LENGTH = 10;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const dayFromIso = (iso) => {
  if (typeof iso !== 'string' || !ISO_DATE_PATTERN.test(iso)) {
    throw new RangeError(`Invalid date "${iso}"`);
  }
  const day = Math.round(Date.parse(`${iso}T00:00:00Z`) / MILLISECONDS_PER_DAY);
  if (!Number.isFinite(day) || isoFromDay(day) !== iso) {
    throw new RangeError(`Invalid date "${iso}"`);
  }
  return day;
};

export const isIsoDate = (value) => {
  try {
    dayFromIso(value);
    return true;
  } catch {
    return false;
  }
};

export const isoFromDay = (day) =>
  new Date(day * MILLISECONDS_PER_DAY).toISOString().slice(0, ISO_DATE_LENGTH);

export const dateFromDay = (day) => new Date(day * MILLISECONDS_PER_DAY);

export const weekdayOf = (day) => dateFromDay(day).getUTCDay();

export const isWeekend = (day) => {
  const weekday = weekdayOf(day);
  return weekday === SATURDAY_INDEX || weekday === SUNDAY_INDEX;
};

export const todayDay = (now = new Date()) =>
  Math.round(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / MILLISECONDS_PER_DAY,
  );

const createWorkCalendar = (isWorkday) =>
  Object.freeze({
    isWorkday,
    snapForward(day) {
      let cursor = day;
      while (!isWorkday(cursor)) cursor += 1;
      return cursor;
    },
    advance(start, workdays) {
      let cursor = start;
      let remaining = workdays;
      while (remaining > 0) {
        if (isWorkday(cursor)) remaining -= 1;
        cursor += 1;
      }
      return cursor;
    },
    retreat(end, workdays) {
      let cursor = end;
      let remaining = workdays;
      while (remaining > 0) {
        cursor -= 1;
        if (isWorkday(cursor)) remaining -= 1;
      }
      return cursor;
    },
    workdaysBetween(from, to) {
      const direction = Math.sign(to - from);
      const low = Math.min(from, to);
      const high = Math.max(from, to);
      let count = 0;
      for (let cursor = low; cursor < high; cursor += 1) {
        if (isWorkday(cursor)) count += 1;
      }
      return direction * count;
    },
    lastWorkdayBefore(end) {
      let cursor = end - 1;
      while (!isWorkday(cursor)) cursor -= 1;
      return cursor;
    },
  });

export const weekdayCalendar = createWorkCalendar((day) => !isWeekend(day));

export const everyDayCalendar = createWorkCalendar(() => true);

export const calendarFor = (skipWeekends) =>
  skipWeekends ? weekdayCalendar : everyDayCalendar;
