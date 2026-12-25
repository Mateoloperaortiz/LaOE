CREATE TYPE "public"."space_booking_release" AS ENUM('WITHDRAWN', 'CANCELLED', 'REVOKED');--> statement-breakpoint
ALTER TABLE "space_booking" ADD COLUMN "release" "space_booking_release";--> statement-breakpoint
ALTER TABLE "space_booking" ADD COLUMN "released_by_id" text;--> statement-breakpoint
ALTER TABLE "space_booking" ADD COLUMN "released_as" text;--> statement-breakpoint
ALTER TABLE "space_booking" ADD COLUMN "released_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "space_booking" ADD COLUMN "release_note" text;--> statement-breakpoint
ALTER TABLE "space_booking" ADD CONSTRAINT "space_booking_released_by_id_person_id_fk" FOREIGN KEY ("released_by_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space_booking" ADD CONSTRAINT "space_booking_release_complete" CHECK (("space_booking"."release" is null) = ("space_booking"."released_at" is null) and ("space_booking"."release" is null) = ("space_booking"."released_by_id" is null));