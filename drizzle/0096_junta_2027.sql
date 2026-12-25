CREATE TYPE "public"."quote_feedback" AS ENUM('REVIEWED', 'CHANGES');--> statement-breakpoint
CREATE TYPE "public"."quote_reviewer" AS ENUM('CAF', 'VP_FINANCE');--> statement-breakpoint
CREATE TYPE "public"."supplier_aspect" AS ENUM('DELIVERY', 'QUALITY', 'SERVICE', 'VALUE');--> statement-breakpoint
CREATE TYPE "public"."supplier_experience" AS ENUM('RECOMMEND', 'CAUTION', 'NEUTRAL');--> statement-breakpoint
CREATE TABLE "marketing_checkin" (
	"id" text PRIMARY KEY NOT NULL,
	"person_id" text NOT NULL,
	"term_id" text NOT NULL,
	"met_on" date NOT NULL,
	"agreement" text NOT NULL,
	"recorded_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "marketing_workshop" (
	"id" text PRIMARY KEY NOT NULL,
	"person_id" text NOT NULL,
	"year" integer NOT NULL,
	"workshop" integer NOT NULL,
	"attended_on" date NOT NULL,
	"recorded_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "marketing_workshop_number" CHECK ("marketing_workshop"."workshop" between 1 and 5),
	CONSTRAINT "marketing_workshop_year" CHECK (extract(year from "marketing_workshop"."attended_on") = "marketing_workshop"."year")
);
--> statement-breakpoint
CREATE TABLE "brand_commitment" (
	"id" text PRIMARY KEY NOT NULL,
	"term_id" text NOT NULL,
	"committee_id" text NOT NULL,
	"brand" text NOT NULL,
	"contract_id" text,
	"agreement_ref" text,
	"signed_on" date NOT NULL,
	"title" text NOT NULL,
	"channel" text NOT NULL,
	"free_rein" boolean NOT NULL,
	"requirements" text,
	"marketing_id" text NOT NULL,
	"liaison_id" text NOT NULL,
	"due_on" date NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"created_by_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brand_commitment_agreement" CHECK (num_nonnulls("brand_commitment"."contract_id", nullif(trim("brand_commitment"."agreement_ref"), '')) = 1),
	CONSTRAINT "brand_commitment_brief" CHECK ("brand_commitment"."free_rein" = (nullif(trim("brand_commitment"."requirements"), '') is null)),
	CONSTRAINT "brand_commitment_dates" CHECK ("brand_commitment"."signed_on" <= "brand_commitment"."due_on"),
	CONSTRAINT "brand_commitment_status" CHECK ("brand_commitment"."status" in ('PENDING', 'IN_PROGRESS', 'DELIVERED', 'CONFIRMED'))
);
--> statement-breakpoint
CREATE TABLE "brand_commitment_update" (
	"id" text PRIMARY KEY NOT NULL,
	"commitment_id" text NOT NULL,
	"revision" integer NOT NULL,
	"kind" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"evidence_url" text,
	"creative_id" text,
	"author_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brand_commitment_update_kind" CHECK ("brand_commitment_update"."kind" in ('NOTE', 'START', 'DELIVER', 'CONFIRM', 'REQUEST_CHANGES')),
	CONSTRAINT "brand_commitment_update_body" CHECK ("brand_commitment_update"."kind" not in ('NOTE','REQUEST_CHANGES') or length(trim("brand_commitment_update"."body")) > 0),
	CONSTRAINT "brand_commitment_update_evidence" CHECK (("brand_commitment_update"."kind" = 'DELIVER') = ("brand_commitment_update"."evidence_url" is not null or "brand_commitment_update"."creative_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "finance_companion" (
	"id" text PRIMARY KEY NOT NULL,
	"term_id" text NOT NULL,
	"committee_id" text NOT NULL,
	"person_id" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_quote" (
	"id" text PRIMARY KEY NOT NULL,
	"committee_id" text NOT NULL,
	"event_id" text NOT NULL,
	"event_title" text NOT NULL,
	"event_on" date NOT NULL,
	"line_id" text NOT NULL,
	"series_id" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"supplier" text NOT NULL,
	"concept" text NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"support_url" text NOT NULL,
	"submitted_by_id" text,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"superseded_at" timestamp with time zone,
	CONSTRAINT "finance_quote_positive" CHECK ("finance_quote"."amount" > 0 and "finance_quote"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "finance_quote_review" (
	"id" text PRIMARY KEY NOT NULL,
	"quote_id" text NOT NULL,
	"role" "quote_reviewer" NOT NULL,
	"feedback" "quote_feedback" NOT NULL,
	"note" text NOT NULL,
	"author_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_supplier_note" (
	"id" text PRIMARY KEY NOT NULL,
	"supplier" text NOT NULL,
	"supplier_key" text NOT NULL,
	"service" text NOT NULL,
	"occurred_on" date NOT NULL,
	"aspect" "supplier_aspect" NOT NULL,
	"experience" "supplier_experience" NOT NULL,
	"note" text NOT NULL,
	"role" "quote_reviewer" NOT NULL,
	"author_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gh_review_rubric" (
	"kind" text PRIMARY KEY NOT NULL,
	"revision" integer NOT NULL,
	"criteria" jsonb NOT NULL,
	CONSTRAINT "gh_review_rubric_kind" CHECK ("gh_review_rubric"."kind" in ('SANCTION', 'CANDIDACY')),
	CONSTRAINT "gh_review_rubric_revision" CHECK ("gh_review_rubric"."revision" > 0),
	CONSTRAINT "gh_review_rubric_size" CHECK (jsonb_array_length("gh_review_rubric"."criteria") between 1 and 12)
);
--> statement-breakpoint
ALTER TABLE "marketing_checkin" ADD CONSTRAINT "marketing_checkin_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketing_checkin" ADD CONSTRAINT "marketing_checkin_term_id_term_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."term"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketing_checkin" ADD CONSTRAINT "marketing_checkin_recorded_by_person_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."person"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketing_workshop" ADD CONSTRAINT "marketing_workshop_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketing_workshop" ADD CONSTRAINT "marketing_workshop_recorded_by_person_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."person"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_commitment" ADD CONSTRAINT "brand_commitment_term_id_term_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."term"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_commitment" ADD CONSTRAINT "brand_commitment_committee_id_committee_id_fk" FOREIGN KEY ("committee_id") REFERENCES "public"."committee"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_commitment" ADD CONSTRAINT "brand_commitment_contract_id_finance_contract_id_fk" FOREIGN KEY ("contract_id") REFERENCES "public"."finance_contract"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_commitment" ADD CONSTRAINT "brand_commitment_marketing_id_person_id_fk" FOREIGN KEY ("marketing_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_commitment" ADD CONSTRAINT "brand_commitment_liaison_id_person_id_fk" FOREIGN KEY ("liaison_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_commitment" ADD CONSTRAINT "brand_commitment_created_by_id_person_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_commitment_update" ADD CONSTRAINT "brand_commitment_update_commitment_id_brand_commitment_id_fk" FOREIGN KEY ("commitment_id") REFERENCES "public"."brand_commitment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_commitment_update" ADD CONSTRAINT "brand_commitment_update_creative_id_creative_approval_id_fk" FOREIGN KEY ("creative_id") REFERENCES "public"."creative_approval"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_commitment_update" ADD CONSTRAINT "brand_commitment_update_author_id_person_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_companion" ADD CONSTRAINT "finance_companion_term_id_term_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."term"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_companion" ADD CONSTRAINT "finance_companion_committee_id_committee_id_fk" FOREIGN KEY ("committee_id") REFERENCES "public"."committee"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_companion" ADD CONSTRAINT "finance_companion_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_quote" ADD CONSTRAINT "finance_quote_committee_id_committee_id_fk" FOREIGN KEY ("committee_id") REFERENCES "public"."committee"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_quote" ADD CONSTRAINT "finance_quote_event_id_event_approval_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event_approval"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_quote" ADD CONSTRAINT "finance_quote_line_id_budget_line_id_fk" FOREIGN KEY ("line_id") REFERENCES "public"."budget_line"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_quote" ADD CONSTRAINT "finance_quote_submitted_by_id_person_id_fk" FOREIGN KEY ("submitted_by_id") REFERENCES "public"."person"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_quote_review" ADD CONSTRAINT "finance_quote_review_quote_id_finance_quote_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."finance_quote"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_quote_review" ADD CONSTRAINT "finance_quote_review_author_id_person_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."person"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_supplier_note" ADD CONSTRAINT "finance_supplier_note_author_id_person_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."person"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "marketing_checkin_day_unique" ON "marketing_checkin" USING btree ("term_id","person_id","met_on");--> statement-breakpoint
CREATE UNIQUE INDEX "marketing_workshop_attendance_unique" ON "marketing_workshop" USING btree ("person_id","year","workshop");--> statement-breakpoint
CREATE INDEX "brand_commitment_committee_due_idx" ON "brand_commitment" USING btree ("term_id","committee_id","due_on");--> statement-breakpoint
CREATE UNIQUE INDEX "brand_commitment_update_history_idx" ON "brand_commitment_update" USING btree ("commitment_id","revision");--> statement-breakpoint
CREATE UNIQUE INDEX "finance_companion_committee_uq" ON "finance_companion" USING btree ("term_id","committee_id");--> statement-breakpoint
CREATE INDEX "finance_companion_actor_idx" ON "finance_companion" USING btree ("term_id","person_id");--> statement-breakpoint
CREATE UNIQUE INDEX "finance_quote_version_uq" ON "finance_quote" USING btree ("series_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "finance_quote_current_uq" ON "finance_quote" USING btree ("series_id") WHERE "finance_quote"."superseded_at" is null;--> statement-breakpoint
CREATE INDEX "finance_quote_scope_idx" ON "finance_quote" USING btree ("committee_id","event_id","line_id");--> statement-breakpoint
CREATE INDEX "finance_quote_line_idx" ON "finance_quote" USING btree ("line_id");--> statement-breakpoint
CREATE UNIQUE INDEX "finance_quote_review_role_uq" ON "finance_quote_review" USING btree ("quote_id","role");--> statement-breakpoint
CREATE UNIQUE INDEX "finance_quote_review_author_uq" ON "finance_quote_review" USING btree ("quote_id","author_id");--> statement-breakpoint
CREATE INDEX "finance_supplier_history_idx" ON "finance_supplier_note" USING btree ("supplier_key","occurred_on");