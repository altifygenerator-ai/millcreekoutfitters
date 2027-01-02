-- Isolated sandbox review schema, NOT a production migration.
-- Apply only to a disposable database with explicit session opt-in.
do $$
begin
 if current_setting('mco.stripe_durable_fixture',true) is distinct from 'isolated-db-only'
 then raise exception 'isolated database required'; end if;
end $$;
create schema mco_stripe_review;
revoke all on schema mco_stripe_review from public;
create table mco_stripe_review.attempts(
 id uuid primary key,
 booking_id uuid not null unique,
 account_id text not null check(account_id='acct_fixture'),
 request_hash text not null check(request_hash ~ '^[0-9a-f]{64}$'),
 attempt jsonb not null,
 status text not null check(status in ('prepared','creating','open','manual_review')),
 session_id text unique check(session_id ~ '^cs_test_[A-Za-z0-9_]{1,150}$'),
 created_at timestamptz not null default clock_timestamp(),
 check ((status in ('prepared','creating') and session_id is null) or
        (status='open' and session_id is not null) or status='manual_review')
);
create table mco_stripe_review.receipts(
 account_id text not null check(account_id='acct_fixture'),
 event_id text not null check(event_id ~ '^evt_[A-Za-z0-9_]{1,150}$'),
 attempt_id uuid not null references mco_stripe_review.attempts(id),
 session_id text not null,
 event_type text not null,
 decision text not null,
 reason text,
 received_at timestamptz not null default clock_timestamp(),
 primary key(account_id,event_id)
);
create table mco_stripe_review.candidates(
 attempt_id uuid primary key references mco_stripe_review.attempts(id),
 account_id text not null check(account_id='acct_fixture'),
 intent_id text not null check(intent_id ~ '^pi_[A-Za-z0-9_]{1,150}$'),
 charge_id text not null check(charge_id ~ '^ch_[A-Za-z0-9_]{1,150}$'),
 booking_id uuid not null,
 amount_cents bigint not null check(amount_cents between 50 and 99999999),
 unique(account_id,intent_id),unique(account_id,charge_id)
);
alter table mco_stripe_review.attempts enable row level security;
alter table mco_stripe_review.receipts enable row level security;
alter table mco_stripe_review.candidates enable row level security;
revoke all on all tables in schema mco_stripe_review from public;
