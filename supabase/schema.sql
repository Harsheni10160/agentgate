-- AgentGate schema (API-1, API-3). Run in Supabase SQL editor.

create table if not exists events (
  id             uuid primary key default gen_random_uuid(),
  project        text not null,
  session_id     text not null,
  "user"         text not null,
  tool           text not null check (tool in ('sql','shell','http','file')),
  input          text not null,
  target         text,
  decision       text not null check (decision in ('allow','ask','block')),
  rule           text not null,
  reason         text not null,
  risk           text not null check (risk in ('low','medium','high')),
  ai_explanation text,
  created_at     timestamptz not null default now()
);
create index if not exists events_project_created on events (project, created_at desc);

create table if not exists approvals (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references events(id) on delete cascade,
  status      text not null default 'pending' check (status in ('pending','approved','denied','expired')),
  decided_by  text,
  decided_at  timestamptz,
  created_at  timestamptz not null default now()
);

-- Live feed for the dashboard (API-2)
alter publication supabase_realtime add table events;
alter publication supabase_realtime add table approvals;

-- RLS on. Writes only via server (service role). Dashboard reads with anon key.
alter table events enable row level security;
alter table approvals enable row level security;
create policy "read events"    on events    for select using (true);
create policy "read approvals" on approvals for select using (true);
