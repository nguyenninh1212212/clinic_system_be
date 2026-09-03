const timeShift = [
  {
    stdIn: 8,
    minuteIn: 30,
    stdOut: 17,
    minuteOut: 30,
  },
  {
    stdIn: 9,
    minuteIn: 0,
    stdOut: 18,
    minuteOut: 0,
  },
];

export const getTimeShift = (logTime: Date) => {
  const totalMinutes = logTime.getHours() * 60 + logTime.getMinutes();
  const shift = totalMinutes > 8 * 60 + 30 ? timeShift[1] : timeShift[0];
  const stdIn = new Date(logTime);
  const stdOut = new Date(logTime);

  stdIn.setHours(shift.stdIn, shift.minuteIn, 0, 0);
  stdOut.setHours(shift.stdOut, shift.minuteOut, 0, 0);

  return { stdIn, stdOut, shift };
};

export const getTimeShiftIn = (logTime: Date) => {
  const { stdIn, stdOut, shift } = getTimeShift(logTime);
  const lateMinutes = Math.max(0, Math.floor((logTime.getTime() - stdIn.getTime()) / 60000));
  return {
    lateMinutes,
    stdIn,
    stdOut,
    shift,
  };
};

export const getTimeShiftOut = (checkOut: Date, stdOut: Date) => {
  const earlyMinutes = Math.max(0, Math.floor((stdOut.getTime() - checkOut.getTime()) / 60000));
  return { earlyMinutes };
};

export const actualOTHours = (checkOut: Date, stdOut: Date) => {
  const diff = (checkOut.getTime() - stdOut.getTime()) / (1000 * 60 * 60);
  return Math.max(0, Number(diff.toFixed(2)));
};
