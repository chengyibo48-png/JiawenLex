create table public.mock_papers (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 200),
  kind text not null check (kind in ('academic', 'speaking')),
  parts jsonb not null check (jsonb_typeof(parts) = 'array'),
  enabled boolean not null default false
);

create table public.mock_runs (
  id uuid primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  paper_id uuid not null references public.mock_papers(id),
  state jsonb not null,
  paper_snapshot jsonb not null,
  version int not null default 1 check (version > 0),
  status text not null check (status in ('active', 'completed', 'interrupted')),
  purged_at timestamptz,
  updated_at timestamptz not null default now()
);
create unique index mock_runs_one_active_per_owner on public.mock_runs(owner_id) where status = 'active';
create index mock_runs_owner_history on public.mock_runs(owner_id, updated_at desc);
alter table public.mock_papers enable row level security;
alter table public.mock_runs enable row level security;
revoke all on public.mock_papers, public.mock_runs from public, anon, authenticated;
grant select, insert, update, delete on public.mock_papers, public.mock_runs to service_role;

create table public.mock_recordings (
  run_id uuid not null references public.mock_runs(id) on delete cascade,
  stage smallint not null check (stage in (0, 2, 3)),
  storage_path text not null unique,
  primary key (run_id, stage)
);
alter table public.mock_recordings enable row level security;
revoke all on public.mock_recordings from public, anon, authenticated;
grant select, insert, delete on public.mock_recordings to service_role;

create function public.check_mock_recording() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if not exists (
    select 1 from public.mock_runs r where r.id = new.run_id and r.status = 'completed'
      and r.state->>'kind' = 'speaking' and r.purged_at is null
      and split_part(new.storage_path, '/', 1) = r.owner_id::text
    for update
  ) then raise exception 'Recording does not belong to an available speaking mock'; end if;
  return new;
end;
$$;
revoke all on function public.check_mock_recording() from public, anon, authenticated;
create trigger check_mock_recording before insert on public.mock_recordings
  for each row execute function public.check_mock_recording();

create function public.purge_mock_run(run_id uuid) returns void
language plpgsql set search_path = public, pg_temp as $$
begin
  update public.mock_runs set
    status = case when status = 'active' then 'interrupted' else status end,
    state = (state - 'lastMutationId') || jsonb_build_object('answers', '{}'::jsonb, 'flags', '[]'::jsonb,
      'version', version + 1, 'status', case when status = 'active' then 'interrupted' else status end),
    version = version + 1,
    paper_snapshot = jsonb_set(paper_snapshot, '{stages}', '[]'::jsonb),
    purged_at = now()
  where id = run_id and purged_at is null;
  delete from public.mock_recordings where mock_recordings.run_id = purge_mock_run.run_id;
end;
$$;
revoke all on function public.purge_mock_run(uuid) from public, anon, authenticated;
grant execute on function public.purge_mock_run(uuid) to service_role;
