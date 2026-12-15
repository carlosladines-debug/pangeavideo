-- Pangea Video Studio — Supabase Schema (Auth + 3 Free Renders + Polar Pro Subscriptions)
-- Ejecuta este archivo completo en Supabase → SQL Editor → New Query → Run.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  plan text not null default 'free' check (plan in ('free', 'pro_monthly', 'pro_annual')),
  subscription_status text not null default 'inactive' check (subscription_status in ('inactive', 'active', 'canceled', 'past_due')),
  free_renders_remaining integer not null default 3 check (free_renders_remaining >= 0),
  total_renders integer not null default 0 check (total_renders >= 0),
  polar_customer_id text,
  polar_subscription_id text,
  current_period_end timestamptz,
  active_devices jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_email on public.profiles (lower(email));
create index if not exists idx_profiles_polar_sub on public.profiles (polar_subscription_id);

-- Row Level Security: users can read their own profile, but CANNOT alter plan or credits from client.
alter table public.profiles enable row level security;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id);

-- Automatic profile creation with 3 free full-featured renders on user signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, plan, subscription_status, free_renders_remaining)
  values (new.id, coalesce(new.email, ''), 'free', 'inactive', 3)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Atomic render credit check & decrement (prevents multi-tab race conditions)
create or replace function public.consume_render_credit(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles%rowtype;
  v_remaining integer;
begin
  select * into v_profile
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    return jsonb_build_object(
      'allowed', false,
      'is_pro', false,
      'remaining', 0,
      'reason', 'profile_not_found'
    );
  end if;

  if v_profile.subscription_status = 'active' then
    update public.profiles
    set total_renders = total_renders + 1,
        updated_at = now()
    where id = p_user_id;

    return jsonb_build_object(
      'allowed', true,
      'is_pro', true,
      'remaining', v_profile.free_renders_remaining,
      'total_renders', v_profile.total_renders + 1
    );
  end if;

  if v_profile.free_renders_remaining > 0 then
    v_remaining := v_profile.free_renders_remaining - 1;
    update public.profiles
    set free_renders_remaining = v_remaining,
        total_renders = total_renders + 1,
        updated_at = now()
    where id = p_user_id;

    return jsonb_build_object(
      'allowed', true,
      'is_pro', false,
      'remaining', v_remaining,
      'total_renders', v_profile.total_renders + 1
    );
  end if;

  return jsonb_build_object(
    'allowed', false,
    'is_pro', false,
    'remaining', 0,
    'total_renders', v_profile.total_renders,
    'reason', 'trial_exhausted'
  );
end;
$$;

-- Explicit least-privilege table, schema & function grants for PostgREST + Vercel service_role
grant usage on schema public to authenticated, service_role;
revoke all on table public.profiles from anon;
revoke all on table public.profiles from authenticated;
grant select on table public.profiles to authenticated;
grant all on table public.profiles to service_role;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Restrict RPC execution strictly to service_role (Vercel Serverless Functions)
revoke all on function public.consume_render_credit(uuid) from public;
revoke all on function public.consume_render_credit(uuid) from anon;
revoke all on function public.consume_render_credit(uuid) from authenticated;
grant execute on function public.consume_render_credit(uuid) to service_role;
