-- The future-hours tables exist, but the signed-in admin was not allowed to read them.
-- Run once in Supabase → SQL Editor.

grant select, insert, update, delete on public.weekly_availability_plan to authenticated;
grant select, insert, update, delete on public.weekly_availability_plan_cells to authenticated;

notify pgrst, 'reload schema';
