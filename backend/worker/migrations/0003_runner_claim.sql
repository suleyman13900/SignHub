ALTER TABLE jobs ADD COLUMN runner_claim TEXT;
CREATE INDEX IF NOT EXISTS jobs_runner_claim_idx ON jobs(runner_claim);
