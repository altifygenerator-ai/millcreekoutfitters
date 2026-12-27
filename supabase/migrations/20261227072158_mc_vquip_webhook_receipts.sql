-- vQuip inbound diagnostics. No booking, waiver, driver, insurance or release state changes.
create table public.mc_vquip_webhook_config (
  singleton boolean primary key default true check(singleton),
  secret_sha256 text not null check(secret_sha256 ~ '^[0-9a-f]{64}$'),
  enabled boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.mc_vquip_webhook_config enable row level security;
revoke all on public.mc_vquip_webhook_config from public, anon, authenticated, service_role;
grant select on public.mc_vquip_webhook_config to service_role;
create table public.mc_vquip_event_receipts (
  payload_sha256 text primary key check(payload_sha256 ~ '^[0-9a-f]{64}$'),
  received_at timestamptz not null default now(),
  event_type text not null check(event_type in ('precheckin.documents.completed','launch.completed','end-rental.completed','manifest.manifest-product.product.assigned','manifest.manifest-product.product.unassigned','end-rental.employee-tip.created','end-rental.employee-tip.updated','unknown')),
  body_bytes integer not null check(body_bytes between 1 and 262144),
  envelope_shape jsonb not null default '{}'::jsonb,
  is_synthetic boolean not null default false
);
alter table public.mc_vquip_event_receipts enable row level security;
revoke all on public.mc_vquip_event_receipts from public, anon, authenticated, service_role;
grant select, insert on public.mc_vquip_event_receipts to service_role;
comment on table public.mc_vquip_event_receipts is 'Authenticated diagnostic receipts only; raw incoming payloads and guest documents are never persisted. Not evidence of insurance coverage or rental release.';
