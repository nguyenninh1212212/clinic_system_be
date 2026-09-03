export const getUTCDateRange = (date: Date = new Date()) => {
  const startOfDayUTC = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0));

  const endOfDayUTC = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999));

  const isTodayUTC = (compareDate: Date) => {
    return (
      compareDate.getUTCFullYear() === date.getUTCFullYear() &&
      compareDate.getUTCMonth() === date.getUTCMonth() &&
      compareDate.getUTCDate() === date.getUTCDate()
    );
  };

  return {
    startOfDayUTC,
    endOfDayUTC,
    isTodayUTC,
  };
};
