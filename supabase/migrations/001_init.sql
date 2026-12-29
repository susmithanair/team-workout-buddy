create extension if not exists pgcrypto;

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 60),
  invite_code text not null unique default upper(replace(gen_random_uuid()::text, '-', '')),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  settings jsonb not null default '{"daysPerWeek":3,"durationMinutes":45,"focus":"full_body"}'::jsonb
);

create table if not exists public.team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  display_name text not null check (char_length(trim(display_name)) between 1 and 40),
  role text not null default 'member' check (role in ('admin', 'coach', 'member')),
  level text not null default 'intermediate' check (level in ('beginner', 'intermediate', 'scaled')),
  equipment text not null default 'bodyweight' check (equipment in ('bodyweight', 'dumbbells', 'full_gym')),
  excluded_joints text[] not null default '{}',
  unique (team_id, user_id),
  unique (team_id, id)
);

create table if not exists public.buddy_groups (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  focus text check (focus in ('full_body', 'upper_lower', 'push_pull_legs', 'circuit')),
  duration_minutes integer check (duration_minutes in (20, 30, 45, 60)),
  days_per_week integer check (days_per_week between 2 and 6),
  weekday_focus jsonb not null default '{}'::jsonb,
  excluded_exercise_ids text[] not null default '{}',
  unique (team_id, id)
);

create table if not exists public.buddy_group_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  group_id uuid not null references public.buddy_groups(id) on delete cascade,
  member_id uuid not null references public.team_members(id) on delete cascade,
  primary key (group_id, member_id),
  foreign key (team_id, group_id) references public.buddy_groups(team_id, id) on delete cascade,
  foreign key (team_id, member_id) references public.team_members(team_id, id) on delete cascade
);

create table if not exists public.workout_assignments (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  group_id uuid not null,
  assigned_date text not null check (assigned_date = 'weekStart' or assigned_date ~ '^\d{4}-\d{2}-\d{2}$'),
  source text not null check (source in ('generated', 'library')),
  workout_title text not null check (char_length(trim(workout_title)) between 1 and 100),
  exercise_ids text[] not null default '{}',
  note text not null default '' check (char_length(note) <= 500),
  updated_at timestamptz not null default now(),
  unique (team_id, group_id, assigned_date),
  foreign key (team_id, group_id) references public.buddy_groups(team_id, id) on delete cascade
);

create table if not exists public.user_exercise_preferences (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise_id text not null,
  status text not null check (status in ('favorite', 'neutral', 'avoid')),
  primary key (team_id, user_id, exercise_id)
);

create table if not exists public.check_ins (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  logged_date date not null,
  completed boolean not null,
  rpe integer not null check (rpe between 1 and 10),
  soreness integer not null check (soreness between 1 and 5),
  note text not null default '' check (char_length(note) <= 500),
  updated_at timestamptz not null default now(),
  unique (team_id, user_id, logged_date)
);

create table if not exists public.custom_exercises (
  team_id uuid not null references public.teams(id) on delete cascade,
  id text not null,
  exercise jsonb not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  primary key (team_id, id)
);

create table if not exists public.day_overrides (
  team_id uuid not null references public.teams(id) on delete cascade,
  day date not null,
  variation integer not null check (variation >= 0),
  primary key (team_id, day)
);

create or replace function public.is_team_member(target_team uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.team_members tm
    where tm.team_id = target_team
      and tm.user_id = auth.uid()
  );
$$;

create or replace function public.has_team_role(target_team uuid, allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.team_members tm
    where tm.team_id = target_team
      and tm.user_id = auth.uid()
      and tm.role = any(allowed_roles)
  );
$$;

create or replace function public.create_cloud_team(
  p_name text,
  p_display_name text,
  p_settings jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  team_row public.teams;
begin
  if auth.uid() is null then
    raise exception 'Sign in before creating a cloud team.';
  end if;
  if char_length(trim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception 'Team name must contain 1 to 60 characters.';
  end if;

  insert into public.teams (name, created_by, settings)
  values (trim(p_name), auth.uid(), coalesce(p_settings, '{}'::jsonb))
  returning * into team_row;

  insert into public.team_members (team_id, user_id, display_name, role)
  values (team_row.id, auth.uid(), coalesce(nullif(trim(p_display_name), ''), 'Team admin'), 'admin');

  return jsonb_build_object('id', team_row.id, 'invite_code', team_row.invite_code);
end;
$$;

create or replace function public.join_team_by_invite(p_invite_code text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  found_team public.teams;
begin
  if auth.uid() is null then
    raise exception 'Sign in before joining a cloud team.';
  end if;

  select * into found_team
  from public.teams
  where invite_code = upper(trim(coalesce(p_invite_code, '')));
  if not found then
    raise exception 'That invite code was not found.';
  end if;

  insert into public.team_members (team_id, user_id, display_name, role)
  values (
    found_team.id,
    auth.uid(),
    coalesce(
      nullif(trim(p_display_name), ''),
      nullif(split_part(coalesce(auth.jwt() ->> 'email', 'Teammate'), '@', 1), ''),
      'Teammate'
    ),
    'member'
  )
  on conflict (team_id, user_id) do nothing;

  return found_team.id;
end;
$$;

revoke all on function public.create_cloud_team(text, text, jsonb) from public;
revoke all on function public.join_team_by_invite(text, text) from public;
revoke all on function public.is_team_member(uuid) from public;
revoke all on function public.has_team_role(uuid, text[]) from public;
grant execute on function public.create_cloud_team(text, text, jsonb) to authenticated;
grant execute on function public.join_team_by_invite(text, text) to authenticated;
grant execute on function public.is_team_member(uuid) to authenticated;
grant execute on function public.has_team_role(uuid, text[]) to authenticated;
grant select, insert, update, delete on
  public.teams,
  public.team_members,
  public.buddy_groups,
  public.buddy_group_members,
  public.workout_assignments,
  public.user_exercise_preferences,
  public.check_ins,
  public.custom_exercises,
  public.day_overrides
to authenticated;

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.buddy_groups enable row level security;
alter table public.buddy_group_members enable row level security;
alter table public.workout_assignments enable row level security;
alter table public.user_exercise_preferences enable row level security;
alter table public.check_ins enable row level security;
alter table public.custom_exercises enable row level security;
alter table public.day_overrides enable row level security;

drop policy if exists "team members read teams" on public.teams;
create policy "team members read teams" on public.teams
  for select using (public.is_team_member(id));
drop policy if exists "creator inserts teams" on public.teams;
create policy "creator inserts teams" on public.teams
  for insert with check (created_by = auth.uid());
drop policy if exists "coaches update teams" on public.teams;
create policy "coaches update teams" on public.teams
  for update using (public.has_team_role(id, array['admin', 'coach']))
  with check (public.has_team_role(id, array['admin', 'coach']));
drop policy if exists "admins delete teams" on public.teams;
create policy "admins delete teams" on public.teams
  for delete using (public.has_team_role(id, array['admin']));

drop policy if exists "team members read roster" on public.team_members;
create policy "team members read roster" on public.team_members
  for select using (public.is_team_member(team_id));
drop policy if exists "coaches manage roster" on public.team_members;
create policy "coaches manage roster" on public.team_members
  for all using (public.has_team_role(team_id, array['admin', 'coach']))
  with check (public.has_team_role(team_id, array['admin', 'coach']));

drop policy if exists "team members read buddy groups" on public.buddy_groups;
create policy "team members read buddy groups" on public.buddy_groups
  for select using (public.is_team_member(team_id));
drop policy if exists "coaches manage buddy groups" on public.buddy_groups;
create policy "coaches manage buddy groups" on public.buddy_groups
  for all using (public.has_team_role(team_id, array['admin', 'coach']))
  with check (public.has_team_role(team_id, array['admin', 'coach']));

drop policy if exists "team members read buddy group memberships" on public.buddy_group_members;
create policy "team members read buddy group memberships" on public.buddy_group_members
  for select using (
    exists (
      select 1 from public.buddy_groups bg
      where bg.id = group_id and public.is_team_member(bg.team_id)
    )
  );
drop policy if exists "coaches manage buddy group memberships" on public.buddy_group_members;
create policy "coaches manage buddy group memberships" on public.buddy_group_members
  for all using (
    exists (
      select 1 from public.buddy_groups bg
      where bg.id = group_id and public.has_team_role(bg.team_id, array['admin', 'coach'])
    )
  )
  with check (
    exists (
      select 1 from public.buddy_groups bg
      where bg.id = group_id and public.has_team_role(bg.team_id, array['admin', 'coach'])
    )
  );

drop policy if exists "team members read workout assignments" on public.workout_assignments;
create policy "team members read workout assignments" on public.workout_assignments
  for select using (public.is_team_member(team_id));
drop policy if exists "coaches manage workout assignments" on public.workout_assignments;
create policy "coaches manage workout assignments" on public.workout_assignments
  for all using (public.has_team_role(team_id, array['admin', 'coach']))
  with check (public.has_team_role(team_id, array['admin', 'coach']));

drop policy if exists "team members read exercise preferences" on public.user_exercise_preferences;
create policy "team members read exercise preferences" on public.user_exercise_preferences
  for select using (public.is_team_member(team_id));
drop policy if exists "users manage own exercise preferences" on public.user_exercise_preferences;
create policy "users manage own exercise preferences" on public.user_exercise_preferences
  for all using (user_id = auth.uid() and public.is_team_member(team_id))
  with check (user_id = auth.uid() and public.is_team_member(team_id));

drop policy if exists "team members read check ins" on public.check_ins;
create policy "team members read check ins" on public.check_ins
  for select using (public.is_team_member(team_id));
drop policy if exists "users manage own check ins" on public.check_ins;
create policy "users manage own check ins" on public.check_ins
  for all using (user_id = auth.uid() and public.is_team_member(team_id))
  with check (user_id = auth.uid() and public.is_team_member(team_id));

drop policy if exists "team members read custom exercises" on public.custom_exercises;
create policy "team members read custom exercises" on public.custom_exercises
  for select using (public.is_team_member(team_id));
drop policy if exists "coaches manage custom exercises" on public.custom_exercises;
create policy "coaches manage custom exercises" on public.custom_exercises
  for all using (public.has_team_role(team_id, array['admin', 'coach']))
  with check (public.has_team_role(team_id, array['admin', 'coach']));

drop policy if exists "team members read day overrides" on public.day_overrides;
create policy "team members read day overrides" on public.day_overrides
  for select using (public.is_team_member(team_id));
drop policy if exists "coaches manage day overrides" on public.day_overrides;
create policy "coaches manage day overrides" on public.day_overrides
  for all using (public.has_team_role(team_id, array['admin', 'coach']))
  with check (public.has_team_role(team_id, array['admin', 'coach']));
