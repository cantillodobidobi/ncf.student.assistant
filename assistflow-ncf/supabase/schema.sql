-- AssistFlow NCF database schema
-- Run the entire file in Supabase SQL Editor using a project owner account.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'applicant' check (role in ('applicant','department','osa','sasp')),
  first_name text,
  last_name text,
  student_id text unique,
  contact_number text,
  course text,
  year_level text,
  department_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'submitted',
  personal_data jsonb not null default '{}'::jsonb,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.requisitions (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null,
  skills text not null,
  slots integer not null check (slots > 0),
  status text not null default 'submitted',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.placements (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references public.applications(id) on delete cascade,
  department_id uuid not null references public.profiles(id),
  assigned_by uuid not null references public.profiles(id),
  assigned_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

-- SECURITY DEFINER helper avoids recursive profile-table RLS checks.
create or replace function public.current_assistflow_role()
returns text language sql stable security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid()
$$;

-- New public signups are always applicants; staff accounts are provisioned by OSA.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, role, first_name, last_name, student_id, contact_number, course, year_level)
  values (
    new.id, 'applicant',
    new.raw_user_meta_data->>'first_name',
    new.raw_user_meta_data->>'last_name',
    new.raw_user_meta_data->>'student_id',
    new.raw_user_meta_data->>'contact_number',
    new.raw_user_meta_data->>'course',
    new.raw_user_meta_data->>'year_level'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.applications enable row level security;
alter table public.requisitions enable row level security;
alter table public.placements enable row level security;
alter table public.notifications enable row level security;

drop policy if exists "profile read self or staff" on public.profiles;
drop policy if exists "profile update self" on public.profiles;
drop policy if exists "osa manages profiles" on public.profiles;
create policy "profile read self or staff" on public.profiles for select to authenticated
using (id = auth.uid() or public.current_assistflow_role() in ('osa','sasp'));
create policy "profile update self" on public.profiles for update to authenticated
using (id = auth.uid()) with check (id = auth.uid());
create policy "osa manages profiles" on public.profiles for all to authenticated
using (public.current_assistflow_role()='osa')
with check (public.current_assistflow_role()='osa');

drop policy if exists "application read own or staff" on public.applications;
drop policy if exists "applicant submits own" on public.applications;
drop policy if exists "staff updates applications" on public.applications;
create policy "application read own or staff" on public.applications for select to authenticated
using (applicant_id=auth.uid() or public.current_assistflow_role() in ('osa','sasp'));
create policy "applicant submits own" on public.applications for insert to authenticated
with check (applicant_id=auth.uid() and public.current_assistflow_role()='applicant');
create policy "staff updates applications" on public.applications for update to authenticated
using (public.current_assistflow_role() in ('osa','sasp'))
with check (public.current_assistflow_role() in ('osa','sasp'));

drop policy if exists "requisition read by owner staff or applicant approved" on public.requisitions;
drop policy if exists "department submits own requisition" on public.requisitions;
drop policy if exists "staff updates requisitions" on public.requisitions;
create policy "requisition read by owner staff or applicant approved" on public.requisitions for select to authenticated
using (
 department_id=auth.uid()
 or public.current_assistflow_role() in ('osa','sasp')
 or (status='approved' and public.current_assistflow_role()='applicant')
);
create policy "department submits own requisition" on public.requisitions for insert to authenticated
with check (department_id=auth.uid() and public.current_assistflow_role()='department');
create policy "staff updates requisitions" on public.requisitions for update to authenticated
using (public.current_assistflow_role() in ('osa','sasp'))
with check (public.current_assistflow_role() in ('osa','sasp'));

drop policy if exists "placement visible to owner staff" on public.placements;
drop policy if exists "osa creates placements" on public.placements;
create policy "placement visible to owner staff" on public.placements for select to authenticated
using (
  public.current_assistflow_role() in ('osa','sasp','department')
  or exists(select 1 from public.applications a where a.id=application_id and a.applicant_id=auth.uid())
);
create policy "osa creates placements" on public.placements for insert to authenticated
with check (assigned_by=auth.uid() and public.current_assistflow_role()='osa');

drop policy if exists "notifications own" on public.notifications;
drop policy if exists "notifications update own" on public.notifications;
create policy "notifications own" on public.notifications for select to authenticated using (user_id=auth.uid());
create policy "notifications update own" on public.notifications for update to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());

grant usage on schema public to authenticated;
grant select on public.profiles to authenticated;
grant update (first_name,last_name,contact_number,course,year_level,department_name) on public.profiles to authenticated;
grant select, insert, update on public.applications to authenticated;
grant select, insert, update on public.requisitions to authenticated;
grant select, insert on public.placements to authenticated;
grant select, update on public.notifications to authenticated;

-- Important hardening note:
-- For strict production separation, replace broad staff update policies with separate
-- OSA/SASP policies and validate allowed status transitions in database functions.


-- Private document bucket. The object path must begin with the authenticated
-- applicant's UUID. Staff roles can read documents for review.
insert into storage.buckets (id, name, public)
values ('application-documents', 'application-documents', false)
on conflict (id) do nothing;

drop policy if exists "applicant uploads own application documents" on storage.objects;
create policy "applicant uploads own application documents"
on storage.objects for insert to authenticated
with check (
  bucket_id='application-documents'
  and (storage.foldername(name))[1]=auth.uid()::text
  and public.current_assistflow_role()='applicant'
);

drop policy if exists "applicant and staff read application documents" on storage.objects;
create policy "applicant and staff read application documents"
on storage.objects for select to authenticated
using (
  bucket_id='application-documents'
  and (
    (storage.foldername(name))[1]=auth.uid()::text
    or public.current_assistflow_role() in ('osa','sasp')
  )
);
