/**
 * Harvest dates are stored as calendar dates. Orders remain open through the
 * end of the harvest date and close once that day has completely passed.
 */
export const isHarvestDatePassed = (date: Date | string): boolean => {
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return true;

  const endOfDay = new Date(parsed);
  endOfDay.setUTCHours(23, 59, 59, 999);
  return Date.now() > endOfDay.getTime();
};

export const isFutureDate = (date: Date | string): boolean => {
  const parsed = new Date(date);
  return !Number.isNaN(parsed.getTime()) && parsed.getTime() > Date.now();
};

export const formatDate = (date: Date | string): string => {
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
};
