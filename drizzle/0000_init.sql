CREATE TABLE "applications" (
	"id" serial PRIMARY KEY NOT NULL,
	"ref_no" text NOT NULL,
	"service_slug" text NOT NULL,
	"citizen_id" integer,
	"applicant_name" text NOT NULL,
	"district" text NOT NULL,
	"tehsil" text NOT NULL,
	"form_data" jsonb NOT NULL,
	"status" text NOT NULL,
	"ai_score" real,
	"ai_summary" jsonb,
	"ai_note" text,
	"officer_note" text,
	"submitted_at" timestamp with time zone NOT NULL,
	"sla_due_at" timestamp with time zone NOT NULL,
	"decided_at" timestamp with time zone,
	"certificate_no" text,
	"is_seed" boolean DEFAULT false NOT NULL,
	CONSTRAINT "applications_ref_no_unique" UNIQUE("ref_no"),
	CONSTRAINT "applications_certificate_no_unique" UNIQUE("certificate_no")
);
--> statement-breakpoint
CREATE TABLE "citizens" (
	"id" serial PRIMARY KEY NOT NULL,
	"persona_key" text,
	"name" text NOT NULL,
	"name_hi" text NOT NULL,
	"father_name" text NOT NULL,
	"dob" date NOT NULL,
	"gender" text NOT NULL,
	"phone" text NOT NULL,
	"aadhaar_masked" text NOT NULL,
	"address" text NOT NULL,
	"village" text NOT NULL,
	"tehsil" text NOT NULL,
	"district" text NOT NULL,
	"category" text NOT NULL,
	"occupation" text NOT NULL,
	"marital_status" text DEFAULT 'married' NOT NULL,
	"annual_income" integer NOT NULL,
	"preferred_lang" text DEFAULT 'hi' NOT NULL,
	"digilocker" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "citizens_persona_key_unique" UNIQUE("persona_key")
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"application_id" integer,
	"citizen_id" integer,
	"doc_type" text NOT NULL,
	"detected_type" text,
	"image" text NOT NULL,
	"sha256" text NOT NULL,
	"quality" jsonb,
	"ocr_text" text,
	"ocr_blocks" jsonb,
	"ocr_engine" text,
	"extracted" jsonb,
	"checks" jsonb,
	"cached" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" serial PRIMARY KEY NOT NULL,
	"application_id" integer NOT NULL,
	"kind" text NOT NULL,
	"actor" text NOT NULL,
	"actor_name" text,
	"message" jsonb NOT NULL,
	"detail" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "grievances" (
	"id" serial PRIMARY KEY NOT NULL,
	"ref_no" text NOT NULL,
	"citizen_id" integer,
	"text" text NOT NULL,
	"district" text NOT NULL,
	"category" text NOT NULL,
	"department" text NOT NULL,
	"priority" text NOT NULL,
	"summary_en" text NOT NULL,
	"sentiment" text,
	"ai_reason" text,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	"is_seed" boolean DEFAULT false NOT NULL,
	CONSTRAINT "grievances_ref_no_unique" UNIQUE("ref_no")
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"citizen_id" integer NOT NULL,
	"application_id" integer,
	"title" jsonb NOT NULL,
	"body" jsonb NOT NULL,
	"read" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ocr_cache" (
	"sha256" text PRIMARY KEY NOT NULL,
	"result" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "officers" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"role" text NOT NULL,
	"district" text NOT NULL,
	"tehsil" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_citizen_id_citizens_id_fk" FOREIGN KEY ("citizen_id") REFERENCES "public"."citizens"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_citizen_id_citizens_id_fk" FOREIGN KEY ("citizen_id") REFERENCES "public"."citizens"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grievances" ADD CONSTRAINT "grievances_citizen_id_citizens_id_fk" FOREIGN KEY ("citizen_id") REFERENCES "public"."citizens"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_citizen_id_citizens_id_fk" FOREIGN KEY ("citizen_id") REFERENCES "public"."citizens"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "app_status_idx" ON "applications" USING btree ("status");--> statement-breakpoint
CREATE INDEX "app_citizen_idx" ON "applications" USING btree ("citizen_id");--> statement-breakpoint
CREATE INDEX "events_app_idx" ON "events" USING btree ("application_id");