-- One future weekly-hours plan. On its start date it replaces the current
-- weekly hours. Already booked lessons are not moved.
--
-- Run once in Supabase → SQL Editor.

create table if not exists public.weekly_availability_plan (
  id boolean primary key default true check (id),
  effective_on date not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.weekly_availability_plan_cells (
  day_of_week smallint not null,
  start_minutes smallint not null,
  primary key (day_of_week, start_minutes),
  constraint weekly_availability_plan_cells_day_check check (day_of_week between 0 and 6),
  constraint weekly_availability_plan_cells_minutes_check check (start_minutes >= 0 and start_minutes < 1440)
);

alter table public.weekly_availability_plan enable row level security;
alter table public.weekly_availability_plan_cells enable row level security;

grant select, insert, update, delete on public.weekly_availability_plan to authenticated;
grant select, insert, update, delete on public.weekly_availability_plan_cells to authenticated;

drop policy if exists "Admin manages future weekly plan" on public.weekly_availability_plan;
create policy "Admin manages future weekly plan"
  on public.weekly_availability_plan
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admin manages future weekly cells" on public.weekly_availability_plan_cells;
create policy "Admin manages future weekly cells"
  on public.weekly_availability_plan_cells
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create or replace function public.apply_due_weekly_availability_plan()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_on date;
begin
  select effective_on into v_on
  from public.weekly_availability_plan
  where id;

  if v_on is null then
    return false;
  end if;

  if v_on > (timezone('America/Los_Angeles', now()))::date then
    return false;
  end if;

  delete from public.weekly_availability;

  insert into public.weekly_availability (day_of_week, start_minutes)
  select day_of_week, start_minutes
  from public.weekly_availability_plan_cells;

  delete from public.weekly_availability_plan_cells;
  delete from public.weekly_availability_plan where id;

  return true;
end;
$$;

grant execute on function public.apply_due_weekly_availability_plan() to authenticated;

create or replace function public.maintain_all_rolling_weekly()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_series_id uuid;
  v_results jsonb := '[]'::jsonb;
  v_one jsonb;
  v_count integer := 0;
begin
  perform public.apply_due_weekly_availability_plan();

  for v_series_id in
    select id
    from public.weekly_series
    where active = true
      and rolling = true
  loop
    v_one := public.maintain_one_rolling_series(v_series_id);
    v_results := v_results || jsonb_build_array(v_one);
    v_count := v_count + 1;
  end loop;

  return jsonb_build_object(
    'series_count', v_count,
    'ran_at', now(),
    'results', v_results
  );
end;
$$;

notify pgrst, 'reload schema';
