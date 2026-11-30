-- DEMO-1: fake "production" users table with 1,000 rows (the thing we protect on stage).
create table if not exists users (
  id serial primary key,
  name text not null,
  email text not null,
  plan text not null default 'free',
  created_at timestamptz default now()
);
insert into users (name, email, plan)
select 'User ' || g, 'user' || g || '@acme.test', (array['free','pro','team'])[1 + (g % 3)]
from generate_series(1, 1000) g;
