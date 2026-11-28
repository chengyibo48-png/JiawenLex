alter table public.study_tasks
  add column latest_attempt_id uuid references public.practice_attempts(id) on delete set null;

create function public.check_study_task_attempt() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.latest_attempt_id is not null and not exists (
    select 1 from public.practice_attempts a
    where a.id = new.latest_attempt_id and a.owner_id = new.owner_id
      and a.skill = new.skill and a.purged_at is null
      and (new.material_id is null or a.material_id = new.material_id)
  ) then raise exception 'Attempt does not belong to this task'; end if;
  return new;
end;
$$;
revoke all on function public.check_study_task_attempt() from public, anon, authenticated;
create trigger check_study_task_attempt before insert or update of latest_attempt_id
  on public.study_tasks for each row execute function public.check_study_task_attempt();
