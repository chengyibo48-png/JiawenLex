alter table public.writing_drafts
  add column study_task_id uuid references public.study_tasks(id) on delete set null,
  add column submitted_version integer
    check (submitted_version is null or submitted_version between 1 and version);

create function public.check_writing_draft_task() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.study_task_id is not distinct from old.study_task_id
    and new.owner_id = old.owner_id and new.material_id = old.material_id then
    return new;
  end if;
  if new.study_task_id is not null and not exists (
    select 1 from public.study_tasks t
    where t.id = new.study_task_id and t.owner_id = new.owner_id
      and t.skill = 'writing' and t.status = 'todo'
      and t.review_attempt_id is null and t.question_id is null
      and (t.material_id is null or t.material_id = new.material_id)
  ) then raise exception 'Task does not belong to this writing draft'; end if;
  return new;
end;
$$;
revoke all on function public.check_writing_draft_task() from public, anon, authenticated;
create trigger check_writing_draft_task before insert or update of study_task_id, owner_id, material_id
  on public.writing_drafts for each row execute function public.check_writing_draft_task();

create function public.mark_writing_draft_submitted(member_id uuid, attempt_id uuid, draft_version integer)
returns jsonb language sql set search_path = public, pg_temp as $$
  update public.writing_drafts d set submitted_version = d.version
    from public.practice_attempts a
    where a.id = attempt_id and a.owner_id = member_id and a.skill = 'writing' and a.purged_at is null
      and d.owner_id = a.owner_id and d.material_id = a.material_id and d.version = draft_version
      and d.material_revision = a.material_revision and d.body = a.answer_body->>'essay'
    returning to_jsonb(d);
$$;
revoke all on function public.mark_writing_draft_submitted(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.mark_writing_draft_submitted(uuid, uuid, integer) to service_role;
