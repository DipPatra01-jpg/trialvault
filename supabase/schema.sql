create table if not exists public.trials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  category text default 'Subscription',
  amount numeric default 0,
  billing_cycle text default 'monthly',
  payment_method text,
  start_date date default current_date,
  expiry_date date,
  expiry_time text default '23:59',
  source text default 'manual',
  cancel_notes text,
  receipt_url text,
  status text default 'active',
  created_at timestamptz default now()
);

create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  trial_id uuid not null references public.trials(id) on delete cascade,
  days_before int not null,
  remind_on date not null,
  status text default 'pending',
  sent_at timestamptz
);

create table if not exists public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null default current_date,
  count int not null default 0,
  primary key (user_id, usage_date)
);

alter table public.trials enable row level security;
alter table public.reminders enable row level security;
alter table public.ai_usage enable row level security;

create policy "Users manage own trials"
  on public.trials for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users manage own reminders"
  on public.reminders for all
  to authenticated
  using (
    exists (
      select 1 from public.trials t
      where t.id = reminders.trial_id and t.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.trials t
      where t.id = reminders.trial_id and t.user_id = auth.uid()
    )
  );

create policy "Users read own ai usage"
  on public.ai_usage for select
  to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on table public.trials, public.reminders to authenticated;
grant select on table public.ai_usage to authenticated;
grant all on table public.trials, public.reminders, public.ai_usage to service_role;
