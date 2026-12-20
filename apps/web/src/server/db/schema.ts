import { sql } from "drizzle-orm";
import {
  pgTable,
  integer,
  serial,
  text,
  bigint,
  jsonb,
  primaryKey,
  foreignKey,
  unique,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";

const millis = (name: string) => bigint(name, { mode: "number" }).notNull();
export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    login: text("login").notNull(),
    name: text("name").notNull(),
    salt: text("salt").notNull(),
    hash: text("hash").notNull(),
  },
  (t) => [uniqueIndex("users_login_ci").on(sql`lower(${t.login})`)],
);
export const teams = pgTable("teams", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  owner: integer("owner")
    .notNull()
    .references(() => users.id),
});
const teamId = () =>
  integer("team")
    .notNull()
    .references(() => teams.id);
const userId = () =>
  integer("user_id")
    .notNull()
    .references(() => users.id);
export const roles = pgTable(
  "roles",
  {
    id: serial("id").primaryKey(),
    team: teamId(),
    name: text("name").notNull(),
    permissions: jsonb("permissions").$type<string[]>().notNull(),
  },
  (t) => [unique().on(t.team, t.id), unique("role_team_name").on(t.team, t.name)],
);
export const members = pgTable(
  "members",
  {
    team: teamId(),
    user: userId(),
    role: integer("role"),
    managed: integer("managed").notNull().default(0),
    disabled: integer("disabled").notNull().default(0),
    displayName: text("display_name"),
  },
  (t) => [
    primaryKey({ columns: [t.team, t.user] }),
    foreignKey({ columns: [t.team, t.role], foreignColumns: [roles.team, roles.id] }),
    check("members_flags", sql`${t.managed} in (0,1) and ${t.disabled} in (0,1)`),
    index("members_by_role").on(t.team, t.role),
    index("members_by_user").on(t.user, t.disabled, t.team),
  ],
);
export const invites = pgTable(
  "invites",
  {
    team: teamId(),
    user: userId(),
    role: integer("role").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.team, t.user] }),
    index("invites_by_user").on(t.user),
    foreignKey({ columns: [t.team, t.role], foreignColumns: [roles.team, roles.id] }),
  ],
);
export const sessions = pgTable(
  "sessions",
  {
    token: text("token").primaryKey(),
    user: userId(),
    team: integer("team").notNull(),
    expires: millis("expires"),
  },
  (t) => [
    foreignKey({
      columns: [t.team, t.user],
      foreignColumns: [members.team, members.user],
    }).onDelete("cascade"),
    index("sessions_by_user").on(t.user, t.team),
    index("sessions_expiry").on(t.expires),
  ],
);
export const intros = pgTable("totp_intros", {
  user: integer("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  session: text("session")
    .unique()
    .references(() => sessions.token, { onDelete: "set null" }),
});
export const setups = pgTable(
  "totp_setup",
  {
    session: text("session")
      .primaryKey()
      .references(() => sessions.token, { onDelete: "cascade" }),
    sealed: text("sealed").notNull(),
    expires: millis("expires"),
  },
  (t) => [index("setup_expiry").on(t.expires)],
);
export const factors = pgTable("totp_factors", {
  user: integer("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  sealed: text("sealed").notNull(),
  lastCounter: millis("last_counter"),
  recovery: jsonb("recovery").$type<string[]>().notNull(),
  failures: integer("failures").notNull().default(0),
  lockedUntil: millis("locked_until").default(0),
});
export const challenges = pgTable(
  "totp_challenges",
  {
    token: text("token").primaryKey(),
    user: integer("user_id")
      .notNull()
      .references(() => factors.user, { onDelete: "cascade" }),
    expires: millis("expires"),
  },
  (t) => [index("challenge_user").on(t.user), index("challenge_expiry").on(t.expires)],
);
export const menus = pgTable(
  "menus",
  {
    team: teamId(),
    key: text("key").notNull(),
    title: text("title").notNull(),
    section: text("section").notNull(),
    position: integer("position").notNull(),
    visible: integer("visible").notNull(),
  },
  (t) => [primaryKey({ columns: [t.team, t.key] })],
);
export const logs = pgTable(
  "logs",
  {
    id: serial("id").primaryKey(),
    team: teamId(),
    actor: text("actor").notNull(),
    event: text("event").notNull(),
    details: text("details").notNull(),
    at: millis("at"),
  },
  (t) => [
    index("team_log_order").on(t.team, t.id.desc()),
    index("team_log_time").on(t.team, t.at),
    index("logs_search_trgm").using(
      "gin",
      sql`lower(${t.actor} || ' ' || ${t.event} || ' ' || ${t.details}) gin_trgm_ops`,
    ),
  ],
);
export const upgrades = pgTable("upgrades", { name: text("name").primaryKey() });
export const presets = pgTable("role_presets", {
  role: integer("role")
    .primaryKey()
    .references(() => roles.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
});
