CREATE TABLE "edition_budget" (
	"id" text PRIMARY KEY NOT NULL,
	"edition_id" text NOT NULL,
	"requested_by_id" text NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" "board_approval_status" DEFAULT 'PENDING' NOT NULL,
	"note" text,
	"decided_at" timestamp with time zone,
	"decided_by_id" text,
	"authority" text,
	"lines" jsonb NOT NULL,
	"authorized_on" date,
	"recorded_by_id" text,
	CONSTRAINT "edition_budget_lines" CHECK (jsonb_typeof("edition_budget"."lines")='array' and jsonb_array_length("edition_budget"."lines") between 1 and 50)
);
--> statement-breakpoint
CREATE TABLE "edition_purchase" (
	"id" text PRIMARY KEY NOT NULL,
	"edition_id" text NOT NULL,
	"requested_by_id" text NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" "board_approval_status" DEFAULT 'PENDING' NOT NULL,
	"note" text,
	"decided_at" timestamp with time zone,
	"decided_by_id" text,
	"authority" text,
	"budget_id" text NOT NULL,
	"line" text NOT NULL,
	"title" text NOT NULL,
	"prerequest" text NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"paid_on" date,
	"paid_by_id" text,
	CONSTRAINT "edition_purchase_positive" CHECK ("edition_purchase"."amount" > 0),
	CONSTRAINT "edition_purchase_payment" CHECK (("edition_purchase"."paid_on" IS NULL) = ("edition_purchase"."paid_by_id" IS NULL) and ("edition_purchase"."paid_on" IS NULL or "edition_purchase"."status"='APPROVED'))
);
--> statement-breakpoint
ALTER TABLE "creative_approval" ALTER COLUMN "committee_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "finance_contract" ALTER COLUMN "committee_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "creative_approval" ADD COLUMN "edition_id" text;--> statement-breakpoint
ALTER TABLE "finance_contract" ADD COLUMN "edition_id" text;--> statement-breakpoint
ALTER TABLE "edition_budget" ADD CONSTRAINT "edition_budget_edition_id_event_edition_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."event_edition"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edition_budget" ADD CONSTRAINT "edition_budget_requested_by_id_person_id_fk" FOREIGN KEY ("requested_by_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edition_budget" ADD CONSTRAINT "edition_budget_decided_by_id_person_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edition_budget" ADD CONSTRAINT "edition_budget_recorded_by_id_person_id_fk" FOREIGN KEY ("recorded_by_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edition_purchase" ADD CONSTRAINT "edition_purchase_edition_id_event_edition_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."event_edition"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edition_purchase" ADD CONSTRAINT "edition_purchase_requested_by_id_person_id_fk" FOREIGN KEY ("requested_by_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edition_purchase" ADD CONSTRAINT "edition_purchase_decided_by_id_person_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edition_purchase" ADD CONSTRAINT "edition_purchase_budget_id_edition_budget_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."edition_budget"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edition_purchase" ADD CONSTRAINT "edition_purchase_paid_by_id_person_id_fk" FOREIGN KEY ("paid_by_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "edition_budget_current_uq" ON "edition_budget" USING btree ("edition_id") WHERE "edition_budget"."status" <> 'REJECTED';--> statement-breakpoint
CREATE INDEX "edition_purchase_budget_idx" ON "edition_purchase" USING btree ("budget_id","requested_at");--> statement-breakpoint
ALTER TABLE "creative_approval" ADD CONSTRAINT "creative_approval_edition_id_event_edition_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."event_edition"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_contract" ADD CONSTRAINT "finance_contract_edition_id_event_edition_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."event_edition"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "creative_approval_edition_idx" ON "creative_approval" USING btree ("edition_id","requested_at");--> statement-breakpoint
CREATE INDEX "finance_contract_edition_idx" ON "finance_contract" USING btree ("edition_id","requested_at");--> statement-breakpoint
ALTER TABLE "creative_approval" ADD CONSTRAINT "creative_approval_owner" CHECK (num_nonnulls("creative_approval"."committee_id","creative_approval"."edition_id") = 1);--> statement-breakpoint
ALTER TABLE "creative_approval" ADD CONSTRAINT "creative_approval_edition_channel" CHECK (
      "creative_approval"."edition_id" is null or (
        "creative_approval"."channel" is not null and length(trim("creative_approval"."channel")) >= 2
        and "creative_approval"."marketing_assignment_id" is null and "creative_approval"."marketing_director_id" is null and "creative_approval"."marketing_term_id" is null
      )
    );--> statement-breakpoint
ALTER TABLE "finance_contract" ADD CONSTRAINT "finance_contract_scope" CHECK (num_nonnulls("finance_contract"."committee_id", "finance_contract"."edition_id") = 1);