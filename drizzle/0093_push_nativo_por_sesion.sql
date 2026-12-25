ALTER TABLE "push_subscription" ALTER COLUMN "p256dh" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "push_subscription" ALTER COLUMN "auth" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "push_subscription" ADD COLUMN "native_platform" text;--> statement-breakpoint
ALTER TABLE "push_subscription" ADD COLUMN "native_token" text;--> statement-breakpoint
ALTER TABLE "push_subscription" ADD COLUMN "native_session_id" text;--> statement-breakpoint
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_native_session_id_session_id_fk" FOREIGN KEY ("native_session_id") REFERENCES "public"."session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "push_subscription_native_session_unique" ON "push_subscription" USING btree ("native_session_id");--> statement-breakpoint
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_transport" CHECK ((
      "push_subscription"."native_platform" is null and "push_subscription"."native_token" is null and "push_subscription"."native_session_id" is null and
      "push_subscription"."p256dh" is not null and "push_subscription"."auth" is not null
    ) or (
      "push_subscription"."native_platform" is not null and "push_subscription"."native_platform" in ('ios','android') and
      "push_subscription"."native_token" is not null and "push_subscription"."native_session_id" is not null and "push_subscription"."p256dh" is null and "push_subscription"."auth" is null
    ));