/*
 * Types for TypeScript's checker over the page's plain JavaScript (`npm run types`, tests/tsconfig.json). Nothing
 * here runs or ships: it says what the page's scripts share that the checker can't see on its own. Keep it in step
 * with MainActivity.java's @JavascriptInterface methods (the bridge) and js/main.js (the hooks).
 */

/** The Android shell's bridge (MainActivity.java). Absent in a browser: every use checks it, and some methods are
 *  missing in older shells. */
interface TallyBridge {
  appLanguage(): boolean;
  backupNow(id: number): void;
  backupStatus(): string;
  copyText(text: string): number;
  fontScale(): number;
  getColors(): string | null;
  getLocale(): string;
  getVersion(): string;
  haptic(kind: string, level: number): void;
  is24h(): boolean;
  keepState(seq: number, json: string): void;
  keptState(): string;
  keptStatus(seq: number): number;
  openSetting(kind: string): void;
  permsIntro(): boolean;
  lockState(): string;
  setLock(on: boolean): void;
  setLockAfter(sec: number): void;
  hideIn(sec: number): void;
  balancesShow(on: boolean): void;
  pickBackupFolder(): void;
  pickRestoreFile(): void;
  readAutoBackup(id: number): void;
  readBackupDay(id: number, day: string): void;
  ready(): void;
  recentGet(): string;
  recentSet(json: string): void;
  reminderHealth(): string;
  requestNotifications(): void;
  saveFile(name: string, mime: string, content: string): void;
  setBackup(json: string): void;
  setBackupData(json: string): void;
  setBars(color: string, dark: boolean): void;
  setReminders(json: string): void;
  setWidget(json: string): void;
  setWidgetIcon(key: string, png: string): void;
  takeActions(): string;
  widgetIcons(): string;
}

declare var Android: TallyBridge | undefined;

interface Window {
  Android?: TallyBridge;
  /** the texts of each language, filled by js/i18n/<code>.js */
  I18N: Record<string, any>;
  /** Material Symbols' paths, from js/icons.js */
  TALLY_ICONS: Record<string, any>;
  /** the shell's calls into the page, installed last by js/main.js */
  tallyBack?: () => void;
  tallyOpen?: (what: string) => void;
  tallyResume?: () => void;
  tallyPause?: () => void;
  tallyLock?: (o: { on: boolean; after: number; can: boolean }) => void;
  tallyTheme?: () => void;
  tallySaved?: (...a: any[]) => void;
  tallyFolder?: (...a: any[]) => void;
  tallyRestore?: (...a: any[]) => void;
  tallyBackedUp?: (...a: any[]) => void;
  tallyAutoBackup?: (...a: any[]) => void;
  tallyPerms?: (...a: any[]) => void;
}
