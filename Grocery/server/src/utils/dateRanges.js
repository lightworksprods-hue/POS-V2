function getTimeZoneParts(date, timeZone) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(date).reduce((parts, part) => {
      if (part.type !== 'literal') parts[part.type] = Number(part.value);
      return parts;
    }, {});
}

function getTimeZoneOffset(date, timeZone) {
  const parts = getTimeZoneParts(date, timeZone);
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - date.getTime();
}

function parseDateInput(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return null;
  const [year, month, day] = String(value).split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? { year, month, day } : null;
}

function getLocalMidnight(parts, timeZone) {
  const localMidnight = Date.UTC(parts.year, parts.month - 1, parts.day);
  return new Date(localMidnight - getTimeZoneOffset(new Date(localMidnight), timeZone));
}

function getDateRange(startDate, endDate, timeZone = 'UTC') {
  const startParts = parseDateInput(startDate || endDate);
  const endParts = parseDateInput(endDate || startDate);
  if (!startParts || !endParts) return null;
  const start = getLocalMidnight(startParts, timeZone);
  const nextDay = new Date(Date.UTC(endParts.year, endParts.month - 1, endParts.day + 1));
  const end = new Date(nextDay.getTime() - getTimeZoneOffset(nextDay, timeZone) - 1);
  return { start, end };
}

function getTodayRange(timeZone = 'UTC') {
  const parts = getTimeZoneParts(new Date(), timeZone);
  const date = `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
  return getDateRange(date, date, timeZone);
}

function getDateKey(date, timeZone = 'UTC') {
  const parts = getTimeZoneParts(date, timeZone);
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

module.exports = { getDateRange, getDateKey, getTimeZoneParts, getTodayRange };
