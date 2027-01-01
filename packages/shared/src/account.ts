import { z } from 'zod';
import type { TableSettingsView } from './index.ts';

/** Accounts, and what a signed-in player has: the HTTP side of the server. */

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PARTY_NAME_LENGTH = 40;

const password = z.string().max(200, 'Şifre çok uzun.');
const username = z.string().trim();

export const LoginSchema = z.object({ username: username.max(100), password });

/** A table's place in the web address, as in /games/numans-game. */
export const SlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Masa adresi en az 3 karakter olmalı.')
  .max(40, 'Masa adresi en çok 40 karakter olabilir.')
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Masa adresinde yalnız a-z harfleri, rakam ve aralarda tire olabilir.');

export const RegisterSchema = z.object({
  username: username
    .min(3, 'Kullanıcı adı en az 3 karakter olmalı.')
    .max(24, 'Kullanıcı adı en çok 24 karakter olabilir.')
    .regex(/^[\p{L}\p{N}._-]+$/u, 'Kullanıcı adında yalnız harf, rakam, nokta, tire ve alt çizgi olabilir.'),
  password: password.min(MIN_PASSWORD_LENGTH, `Şifre en az ${MIN_PASSWORD_LENGTH} karakter olmalı.`),
  /** The table the player was invited to, and its code where one is needed. */
  game: SlugSchema.optional(),
  code: z.string().max(100).optional(),
});

export const NewPartySchema = z.object({
  name: z.string().trim().min(1, 'Partiye bir ad ver.').max(MAX_PARTY_NAME_LENGTH, `Parti adı en çok ${MAX_PARTY_NAME_LENGTH} karakter olabilir.`),
});

/** Bringing a stored character to a party; `replaces` is the user's dead character there whose place it takes. */
export const BringCharacterSchema = z.object({ replaces: z.string().min(1).max(100).optional() });

/** Ending a membership. `character` answers for its characters at a table whose `leavers` setting asks. */
export const LeaveSchema = z.object({ character: z.enum(['goes', 'stays']).optional() });
export type CharacterOfLeaver = NonNullable<z.output<typeof LeaveSchema>['character']>;

export const JoinPartySchema = z.object({ game: SlugSchema, code: z.string().trim().max(100).optional() });

export const InviteSchema = z.object({
  slug: SlugSchema,
  signupCode: z
    .string()
    .trim()
    .min(4, 'Kayıt kodu en az 4 karakter olmalı.')
    .max(20, 'Kayıt kodu en çok 20 karakter olabilir.')
    .regex(/^[A-Za-z0-9]+$/, 'Kayıt kodunda yalnız a-z harfleri ve rakam olabilir.'),
});
export type Invite = z.output<typeof InviteSchema>;

export interface User {
  id: string;
  username: string;
}

/** The answer to registering and signing in. The token goes with every request after it. */
export interface Session {
  token: string;
  user: User;
}

export interface SignupInfo {
  /** Whether a player can register here without an invitation: on the host's own computer, or where tables are open. */
  open: boolean;
}

/** What everyone who knows a table's address may see. */
export interface TableDoor {
  slug: string;
  name: string;
  /** Whether everyone who has the link may sit down, without a signup code. */
  open: boolean;
}

export interface HeroSummary {
  name: string;
  className: string;
  level: number;
  /** One of several classes: "Fighter 5 / Wizard 3". */
  classLine?: string;
}

export interface PartySummary {
  id: string;
  name: string;
  /** Its address: /games/<slug>. */
  slug: string;
  /** What a friend needs to register for, or join, this table, unless tables are open. */
  signupCode: string;
  /** Whether the user founded the party and so may change its address, its code and its settings. */
  isFounder: boolean;
  /** Whether the user decides how the table plays: its Game Master where a player is one, and otherwise its founder. */
  mayRule: boolean;
  /** The username of the player who is the Game Master; null where the AI is. */
  gm: string | null;
  /** How the table plays: the settings in force, and those waiting for a fight to end. */
  settings: TableSettingsView;
  /** The founder comes first. */
  members: string[];
  /** For the founder alone: players they took out of the party, who cannot come back until they are let in again. */
  removed?: string[];
  characters: HeroSummary[];
  /** Title of the scenario being played. */
  adventure: string | null;
  inCombat: boolean;
  lastPlayedAt: string | null;
  /** The start of the GM's last narration. */
  lastStory: string | null;
  createdAt: string;
}

export interface CharacterSummary extends HeroSummary {
  id: string;
  dead: boolean;
  /** The party the character is in; null while it is free to join one. */
  party: { id: string; name: string } | null;
}

export interface AdventureSummary {
  id: string;
  title: string;
  partyName: string;
  heroes: HeroSummary[];
  startedAt: string;
  /** Null while it is being played. */
  endedAt: string | null;
}

export interface AccountHome {
  user: User;
  /** Where friends reach this server from outside; null while the host has not opened it. */
  publicUrl: string | null;
  /** Whether everyone who has a link of this host may play, without a signup code. */
  open: boolean;
  /** Where tables are open: those with a free seat that the user is not at. */
  openTables: Array<Omit<TableDoor, 'open'>>;
  /** Last played first. */
  parties: PartySummary[];
  characters: CharacterSummary[];
  /** Last started first. */
  adventures: AdventureSummary[];
}

export type AccountErrorCode =
  | 'invalid'
  | 'auth'
  | 'wrong-login'
  | 'username-taken'
  | 'wrong-code'
  | 'signup-closed'
  | 'slug-taken'
  | 'not-founder'
  | 'too-many-attempts'
  | 'no-party'
  | 'party-full'
  | 'party-busy'
  | 'no-character';

/* ------------------------------ the practice fight ------------------------------ */

/** The kinds of ground a practice fight can be on: those of the battle maps. */
export const PRACTICE_THEMES = ['grass', 'stone', 'wood', 'city', 'swamp', 'sand', 'snow', 'lava', 'sea', 'deep'] as const;
export const PRACTICE_LIGHTS = ['bright', 'dim', 'dark'] as const;

/** A fight without a Game Master, for trying the rules out. */
export const PracticeSetupSchema = z.object({
  /** One of the user's own characters, or a ready-made hero of `level`. */
  heroes: z
    .array(z.union([z.object({ character: z.string().min(1).max(100) }), z.object({ ready: z.string().min(1).max(100) })]))
    .min(1, 'En az bir kahraman seç.')
    .max(4, 'En çok 4 kahraman olabilir.'),
  level: z.number().int().min(1).max(20),
  monsters: z.array(z.object({ monster: z.string().min(1).max(100), count: z.number().int().min(1).max(20) })).min(1, 'En az bir düşman seç.').max(20),
  theme: z.enum(PRACTICE_THEMES),
  light: z.enum(PRACTICE_LIGHTS),
});
export type PracticeSetup = z.output<typeof PracticeSetupSchema>;

/** What a practice fight can be made of. */
export interface PracticeOptions {
  /** The user has a practice fight that is not over. */
  running: boolean;
  maxLevel: number;
  maxMonsters: number;
  /** Ready-made heroes of every class and subclass; the subclass counts from level 3 on. */
  heroes: Array<{ id: string; className: string; subclassName: string }>;
  /** The user's own characters. They take part as copies, rested. */
  characters: Array<{ id: string; name: string; className: string; level: number; /** Each class with its level, for one with several. */ classLine?: string; dead: boolean }>;
  monsters: Array<{ index: string; name: string; cr: number; xp: number }>;
  /** By level, from 1: the Experience Points one character of it adds to what a fight may be worth. */
  budgets: Array<{ low: number; moderate: number; high: number }>;
}
