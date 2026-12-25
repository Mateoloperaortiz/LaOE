CREATE TYPE "public"."sport_match_status" AS ENUM('scheduled', 'live', 'final');--> statement-breakpoint
CREATE TYPE "public"."sport_score_mode" AS ENUM('points', 'sets');--> statement-breakpoint
CREATE TABLE "sport_surface_device" (
	"id" text PRIMARY KEY NOT NULL,
	"match_id" text NOT NULL,
	"session_id" text NOT NULL,
	"person_id" text NOT NULL,
	"kind" text NOT NULL,
	"token" text NOT NULL,
	"registration_key" text,
	"delivered_version" integer DEFAULT -1 NOT NULL,
	"pushed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "sport_match_board" (
	"match_id" text PRIMARY KEY NOT NULL,
	"reporter_id" text,
	"status" "sport_match_status" DEFAULT 'scheduled' NOT NULL,
	"score" jsonb,
	"version" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "sport_board_score_visible" CHECK (("sport_match_board"."status" = 'scheduled') = ("sport_match_board"."score" is null))
);
--> statement-breakpoint
CREATE TABLE "sport_match_follower" (
	"match_id" text NOT NULL,
	"person_id" text NOT NULL,
	CONSTRAINT "sport_match_follower_match_id_person_id_pk" PRIMARY KEY("match_id","person_id")
);
--> statement-breakpoint
ALTER TABLE "occasion" ADD COLUMN "sport" text;--> statement-breakpoint
ALTER TABLE "occasion" ADD COLUMN "opponent" text;--> statement-breakpoint
ALTER TABLE "occasion" ADD COLUMN "score_mode" "sport_score_mode" DEFAULT 'points' NOT NULL;--> statement-breakpoint
ALTER TABLE "sport_surface_device" ADD CONSTRAINT "sport_surface_device_match_id_occasion_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."occasion"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sport_surface_device" ADD CONSTRAINT "sport_surface_device_session_id_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sport_surface_device" ADD CONSTRAINT "sport_surface_device_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sport_surface_device" ADD CONSTRAINT "sport_surface_device_match_id_person_id_sport_match_follower_match_id_person_id_fk" FOREIGN KEY ("match_id","person_id") REFERENCES "public"."sport_match_follower"("match_id","person_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sport_match_board" ADD CONSTRAINT "sport_match_board_match_id_occasion_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."occasion"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sport_match_board" ADD CONSTRAINT "sport_match_board_reporter_id_person_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."person"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sport_match_follower" ADD CONSTRAINT "sport_match_follower_match_id_occasion_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."occasion"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sport_match_follower" ADD CONSTRAINT "sport_match_follower_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sport_surface_session_match_unique" ON "sport_surface_device" USING btree ("session_id","match_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sport_surface_token_match_unique" ON "sport_surface_device" USING btree ("token","match_id");--> statement-breakpoint
CREATE INDEX "sport_surface_match_idx" ON "sport_surface_device" USING btree ("match_id");--> statement-breakpoint
CREATE VIEW "public"."sport_surface_validity" AS (select "sport_surface_device"."id", "session"."expires_at" from "sport_surface_device" inner join "session" on ("session"."id" = "sport_surface_device"."session_id" and "session"."person_id" = "sport_surface_device"."person_id") inner join "person" on "person"."id" = "session"."person_id" where ("person"."sessions_revoked_at" is null or "session"."created_at" > "person"."sessions_revoked_at"));