export type OvertimeStatus = "on_time" | "voluntary" | "forced";

export type PingLevel = 0 | 1 | 2;

export type UrgencyTag = "urgent" | "false_alarm";

export interface DailyRecord {
  /** Local date string in YYYY-MM-DD format */
  date: string;
  overtime: OvertimeStatus;
  pingLevel: PingLevel;
  urgency?: UrgencyTag;
}

export interface UserConfig {
  fixedOnTimeEnabled: boolean;
  /** ISO weekday numbers: 1 (Mon) .. 7 (Sun) */
  fixedOnTimeDays: number[];
  dismissedFixedDayBanner: boolean;
  /** Skip weekends and Mainland China statutory holidays (with makeup workdays) */
  skipRestDays: boolean;
  leaderboardEnabled: boolean;
  leaderboardNickname: string;
}

export interface UserPayload {
  version: 1;
  records: DailyRecord[];
  config: UserConfig;
}

export interface WrappedKeyBlob {
  salt: string;
  iv: string;
  ciphertext: string;
}

export interface CryptoMeta {
  version: 1;
  alg: "AES-GCM";
  kdf: "PBKDF2-SHA256";
  iterations: number;
  iv: string;
  wrapped_dek_pw: WrappedKeyBlob;
  wrapped_dek_rk: WrappedKeyBlob;
}

export interface AuthSession {
  accessToken: string;
  userId: string;
  username: string;
}

export interface LeaderboardEntry {
  nickname: string;
  tonight_probability: number;
  updated_at: string;
  is_self: boolean;
}

export const DEFAULT_USER_CONFIG: UserConfig = {
  fixedOnTimeEnabled: false,
  fixedOnTimeDays: [],
  dismissedFixedDayBanner: false,
  skipRestDays: true,
  leaderboardEnabled: false,
  leaderboardNickname: "",
};

export function createEmptyPayload(): UserPayload {
  return {
    version: 1,
    records: [],
    config: { ...DEFAULT_USER_CONFIG, fixedOnTimeDays: [] },
  };
}
