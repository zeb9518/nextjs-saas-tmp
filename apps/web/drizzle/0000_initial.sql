CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE TABLE "totp_challenges" (
	"token" text PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"expires" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "totp_factors" (
	"user_id" integer PRIMARY KEY NOT NULL,
	"sealed" text NOT NULL,
	"last_counter" bigint NOT NULL,
	"recovery" jsonb NOT NULL,
	"failures" integer DEFAULT 0 NOT NULL,
	"locked_until" bigint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "totp_intros" (
	"user_id" integer PRIMARY KEY NOT NULL,
	"session" text,
	CONSTRAINT "totp_intros_session_unique" UNIQUE("session")
);
--> statement-breakpoint
CREATE TABLE "invites" (
	"team" integer NOT NULL,
	"user_id" integer NOT NULL,
	"role" integer NOT NULL,
	CONSTRAINT "invites_team_user_id_pk" PRIMARY KEY("team","user_id")
);
--> statement-breakpoint
CREATE TABLE "logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"team" integer NOT NULL,
	"actor" text NOT NULL,
	"event" text NOT NULL,
	"details" text NOT NULL,
	"at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "members" (
	"team" integer NOT NULL,
	"user_id" integer NOT NULL,
	"role" integer,
	"managed" integer DEFAULT 0 NOT NULL,
	"disabled" integer DEFAULT 0 NOT NULL,
	"display_name" text,
	CONSTRAINT "members_team_user_id_pk" PRIMARY KEY("team","user_id"),
	CONSTRAINT "members_flags" CHECK ("members"."managed" in (0,1) and "members"."disabled" in (0,1))
);
--> statement-breakpoint
CREATE TABLE "menus" (
	"team" integer NOT NULL,
	"key" text NOT NULL,
	"title" text NOT NULL,
	"section" text NOT NULL,
	"position" integer NOT NULL,
	"visible" integer NOT NULL,
	CONSTRAINT "menus_team_key_pk" PRIMARY KEY("team","key")
);
--> statement-breakpoint
CREATE TABLE "role_presets" (
	"role" integer PRIMARY KEY NOT NULL,
	"kind" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" serial PRIMARY KEY NOT NULL,
	"team" integer NOT NULL,
	"name" text NOT NULL,
	"permissions" jsonb NOT NULL,
	CONSTRAINT "roles_team_id_unique" UNIQUE("team","id"),
	CONSTRAINT "role_team_name" UNIQUE("team","name")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token" text PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"team" integer NOT NULL,
	"expires" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "totp_setup" (
	"session" text PRIMARY KEY NOT NULL,
	"sealed" text NOT NULL,
	"expires" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teams" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"owner" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "upgrades" (
	"name" text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"login" text NOT NULL,
	"name" text NOT NULL,
	"salt" text NOT NULL,
	"hash" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "totp_challenges" ADD CONSTRAINT "totp_challenges_user_id_totp_factors_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."totp_factors"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "totp_factors" ADD CONSTRAINT "totp_factors_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "totp_intros" ADD CONSTRAINT "totp_intros_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "totp_intros" ADD CONSTRAINT "totp_intros_session_sessions_token_fk" FOREIGN KEY ("session") REFERENCES "public"."sessions"("token") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_team_teams_id_fk" FOREIGN KEY ("team") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_team_role_roles_team_id_fk" FOREIGN KEY ("team","role") REFERENCES "public"."roles"("team","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "logs" ADD CONSTRAINT "logs_team_teams_id_fk" FOREIGN KEY ("team") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_team_teams_id_fk" FOREIGN KEY ("team") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_team_role_roles_team_id_fk" FOREIGN KEY ("team","role") REFERENCES "public"."roles"("team","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menus" ADD CONSTRAINT "menus_team_teams_id_fk" FOREIGN KEY ("team") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_presets" ADD CONSTRAINT "role_presets_role_roles_id_fk" FOREIGN KEY ("role") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_team_teams_id_fk" FOREIGN KEY ("team") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_team_user_id_members_team_user_id_fk" FOREIGN KEY ("team","user_id") REFERENCES "public"."members"("team","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "totp_setup" ADD CONSTRAINT "totp_setup_session_sessions_token_fk" FOREIGN KEY ("session") REFERENCES "public"."sessions"("token") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_owner_users_id_fk" FOREIGN KEY ("owner") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "challenge_user" ON "totp_challenges" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "challenge_expiry" ON "totp_challenges" USING btree ("expires");--> statement-breakpoint
CREATE INDEX "invites_by_user" ON "invites" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "team_log_order" ON "logs" USING btree ("team","id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "team_log_time" ON "logs" USING btree ("team","at");--> statement-breakpoint
CREATE INDEX "logs_search_trgm" ON "logs" USING gin (lower("actor" || ' ' || "event" || ' ' || "details") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "members_by_role" ON "members" USING btree ("team","role");--> statement-breakpoint
CREATE INDEX "members_by_user" ON "members" USING btree ("user_id","disabled","team");--> statement-breakpoint
CREATE INDEX "sessions_by_user" ON "sessions" USING btree ("user_id","team");--> statement-breakpoint
CREATE INDEX "sessions_expiry" ON "sessions" USING btree ("expires");--> statement-breakpoint
CREATE INDEX "setup_expiry" ON "totp_setup" USING btree ("expires");--> statement-breakpoint
CREATE UNIQUE INDEX "users_login_ci" ON "users" USING btree (lower("login"));