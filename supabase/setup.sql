-- Run this once in Supabase Dashboard > SQL Editor.

create table if not exists public.app_state (
  id text primary key check (id = 'primary'),
  data jsonb not null,
  version bigint not null default 1,
  updated_at timestamptz not null default now()
);

alter table public.app_state enable row level security;
revoke all on public.app_state from anon, authenticated;
grant select, insert, update on public.app_state to service_role;

create or replace function public.save_app_state(p_data jsonb, p_expected_version bigint)
returns table(version bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  saved_version bigint;
begin
  if p_expected_version = 0 then
    insert into public.app_state (id, data, version, updated_at)
    values ('primary', p_data, 1, now())
    on conflict (id) do nothing
    returning app_state.version into saved_version;

    if found then
      return query select saved_version;
      return;
    end if;
  end if;

  update public.app_state as state
  set data = p_data,
      version = state.version + 1,
      updated_at = now()
  where state.id = 'primary'
    and state.version = p_expected_version
  returning state.version into saved_version;

  if found then
    return query select saved_version;
  end if;
end;
$$;

revoke all on function public.save_app_state(jsonb, bigint) from public, anon, authenticated;
grant execute on function public.save_app_state(jsonb, bigint) to service_role;

-- Public read access is needed for receipt images displayed in the app.
insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', true)
on conflict (id) do update set public = excluded.public;
