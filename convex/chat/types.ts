import type { ChatUndo } from './undo';

export type ChatLink = {
  path: string;
  label: string;
};

/** Standard shape returned by mutating/navigation tools so the UI can render Undo buttons and route links uniformly. */
export type ChatToolOutcome = {
  summary: string;
  undo?: ChatUndo;
  link?: ChatLink;
  navigate?: boolean;
};

export type ChatToolEnv = {
  /** Midnight of today on the user's device, as an epoch timestamp in ms. */
  localMidnight: number;
  /** `Date.getTimezoneOffset()` from the user's device, in minutes. */
  timezoneOffset: number;
};

export const scopeDescription =
  'Only when the user names who it is for: "private" for "only for me" / "private"; "household" for "for the household" / "shared" / "for everyone". Omit otherwise to use the user default.';
