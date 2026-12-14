create extension if not exists btree_gist with schema extensions;

create type public.app_role as enum ('customer', 'therapist', 'admin');
create type public.booking_status as enum (
  'pending',
  'confirmed',
  'reschedule_pending',
  'rejected',
  'cancelled',
  'completed',
  'expired'
);
create type public.proposal_status as enum ('pending', 'accepted', 'rejected', 'withdrawn');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  phone text,
  preferred_language text not null default 'en',
  role public.app_role not null default 'customer',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_role text := new.raw_user_meta_data ->> 'role';
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    case
      when requested_role = 'therapist' then 'therapist'::public.app_role
      else 'customer'::public.app_role
    end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'::public.app_role
  );
$$;

create table public.services (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text not null default '',
  duration_minutes integer not null check (duration_minutes between 15 and 480),
  price numeric(10, 2) not null check (price >= 0),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  image_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger services_set_updated_at
before update on public.services
for each row execute function public.set_updated_at();

insert into public.services (name, description, duration_minutes, price, currency)
values
  ('Thai Massage', 'Assisted stretches and rhythmic pressure to support flexibility and relaxation.', 60, 68, 'USD'),
  ('Swedish Massage', 'A relaxing full-body massage using flowing, gentle-to-medium pressure.', 75, 82, 'USD'),
  ('Deep Tissue Massage', 'Focused, firm pressure for areas of persistent muscle tension.', 60, 74, 'USD'),
  ('Hot Stone Massage', 'A calming massage incorporating comfortably warmed stones.', 90, 112, 'USD'),
  ('Aromatherapy Massage', 'A relaxing massage with a choice of aromatic oils.', 60, 78, 'USD'),
  ('Foot Reflexology', 'Focused pressure techniques for the feet and lower legs.', 45, 54, 'USD'),
  ('Chinese Tui Na Massage', 'Traditional bodywork using rhythmic pressure and movement.', 60, 76, 'USD'),
  ('Head and Scalp Massage', 'A focused session for the scalp, head, and temples.', 30, 42, 'USD'),
  ('Neck and Shoulder Massage', 'Targeted massage for the neck, shoulders, and upper back.', 45, 58, 'USD'),
  ('Full Body Relaxation Massage', 'A restorative full-body treatment tailored to your comfort.', 90, 105, 'USD')
on conflict (name) do nothing;

create table public.therapist_availability (
  id uuid primary key default gen_random_uuid(),
  therapist_id uuid not null references public.profiles (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  unique (therapist_id, starts_at, ends_at)
);

create index therapist_availability_window_idx
on public.therapist_availability using gist (tstzrange(starts_at, ends_at, '[)'));

create table public.therapist_unavailability (
  id uuid primary key default gen_random_uuid(),
  therapist_id uuid not null references public.profiles (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  reason text,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles (id),
  therapist_id uuid not null references public.profiles (id),
  service_id uuid not null references public.services (id),
  service_name text not null,
  service_duration_minutes integer not null check (service_duration_minutes > 0),
  price_at_booking numeric(10, 2) not null check (price_at_booking >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  booking_period tstzrange generated always as (tstzrange(starts_at, ends_at, '[)')) stored,
  status public.booking_status not null default 'pending',
  hold_expires_at timestamptz,
  cancellation_reason text,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (status <> 'pending' or hold_expires_at is not null),
  check (status <> 'rejected' or rejection_reason is not null),
  constraint bookings_no_therapist_overlap
    exclude using gist (therapist_id with =, booking_period with &&)
    where (status in ('pending', 'confirmed', 'reschedule_pending'))
);

create index bookings_customer_start_idx on public.bookings (customer_id, starts_at desc);
create index bookings_therapist_start_idx on public.bookings (therapist_id, starts_at desc);
create index bookings_expiring_holds_idx on public.bookings (hold_expires_at)
where status = 'pending';

create trigger bookings_set_updated_at
before update on public.bookings
for each row execute function public.set_updated_at();

create table public.booking_history (
  id bigint generated always as identity primary key,
  booking_id uuid not null references public.bookings (id) on delete cascade,
  changed_by uuid references public.profiles (id) on delete set null,
  old_status public.booking_status,
  new_status public.booking_status not null,
  note text,
  created_at timestamptz not null default now()
);

create or replace function public.record_booking_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.booking_history (booking_id, changed_by, new_status)
    values (new.id, (select auth.uid()), new.status);
  elsif new.status is distinct from old.status then
    insert into public.booking_history (booking_id, changed_by, old_status, new_status)
    values (new.id, (select auth.uid()), old.status, new.status);
  end if;
  return new;
end;
$$;

create trigger bookings_record_status
after insert or update of status on public.bookings
for each row execute function public.record_booking_status_change();

create table public.reschedule_proposals (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  therapist_id uuid not null references public.profiles (id),
  proposed_starts_at timestamptz not null,
  proposed_ends_at timestamptz not null,
  reason text not null check (length(trim(reason)) > 0),
  booking_previous_status public.booking_status not null,
  status public.proposal_status not null default 'pending',
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  check (proposed_ends_at > proposed_starts_at)
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings (id) on delete cascade,
  customer_id uuid not null references public.profiles (id),
  therapist_id uuid not null references public.profiles (id),
  rating smallint not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id),
  customer_id uuid not null references public.profiles (id),
  amount numeric(10, 2) not null check (amount >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'refunded')),
  provider text,
  provider_payment_id text unique,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.therapist_expenses (
  id uuid primary key default gen_random_uuid(),
  therapist_id uuid not null references public.profiles (id) on delete cascade,
  amount numeric(10, 2) not null check (amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  description text not null,
  incurred_at date not null default current_date,
  created_at timestamptz not null default now()
);

create table public.therapist_payouts (
  id uuid primary key default gen_random_uuid(),
  therapist_id uuid not null references public.profiles (id) on delete cascade,
  amount numeric(10, 2) not null check (amount >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  period_start date not null,
  period_end date not null,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  check (period_end >= period_start)
);

create or replace function public.expire_booking_holds()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  expired_count integer;
begin
  update public.bookings
  set status = 'expired'
  where status = 'pending' and hold_expires_at <= now();
  get diagnostics expired_count = row_count;
  return expired_count;
end;
$$;

create or replace function public.create_booking(
  p_service_id uuid,
  p_starts_at timestamptz,
  p_therapist_id uuid default null
)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_id uuid := (select auth.uid());
  v_service public.services%rowtype;
  v_therapist_id uuid;
  v_booking public.bookings%rowtype;
  v_ends_at timestamptz;
  v_candidate record;
begin
  if v_customer_id is null then
    raise exception 'Sign in is required to create a booking.' using errcode = '28000';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = v_customer_id and role = 'customer'::public.app_role
  ) then
    raise exception 'Only customer accounts can create bookings.' using errcode = '42501';
  end if;

  select * into v_service from public.services
  where id = p_service_id and is_active;
  if not found then
    raise exception 'The selected service is unavailable.' using errcode = '22023';
  end if;
  if p_starts_at <= now() then
    raise exception 'Choose a future appointment time.' using errcode = '22023';
  end if;
  v_ends_at := p_starts_at + make_interval(mins => v_service.duration_minutes);

  update public.bookings
  set status = 'expired'
  where status = 'pending' and hold_expires_at <= now();

  for v_candidate in
    select p.id
    from public.profiles p
    where p.role = 'therapist'::public.app_role
      and (p_therapist_id is null or p.id = p_therapist_id)
      and exists (
        select 1 from public.therapist_availability a
        where a.therapist_id = p.id
          and a.starts_at <= p_starts_at
          and a.ends_at >= v_ends_at
      )
      and not exists (
        select 1 from public.therapist_unavailability u
        where u.therapist_id = p.id
          and tstzrange(u.starts_at, u.ends_at, '[)') && tstzrange(p_starts_at, v_ends_at, '[)')
      )
      and not exists (
        select 1 from public.bookings b
        where b.therapist_id = p.id
          and b.status in ('pending', 'confirmed', 'reschedule_pending')
          and b.booking_period && tstzrange(p_starts_at, v_ends_at, '[)')
      )
    order by p.id
  loop
    perform pg_advisory_xact_lock(hashtextextended(v_candidate.id::text, 0));
    if exists (
      select 1 from public.bookings b
      where b.therapist_id = v_candidate.id
        and b.status in ('pending', 'confirmed', 'reschedule_pending')
        and b.booking_period && tstzrange(p_starts_at, v_ends_at, '[)')
    ) then
      continue;
    end if;

    begin
      insert into public.bookings (
        customer_id, therapist_id, service_id, service_name,
        service_duration_minutes, price_at_booking, currency,
        starts_at, ends_at, status, hold_expires_at
      )
      values (
        v_customer_id, v_candidate.id, v_service.id, v_service.name,
        v_service.duration_minutes, v_service.price, v_service.currency,
        p_starts_at, v_ends_at, 'pending', now() + interval '10 minutes'
      )
      returning * into v_booking;
      return v_booking;
    exception when exclusion_violation then
      continue;
    end;
  end loop;

  raise exception 'No therapist is available for that appointment time.' using errcode = '23P01';
end;
$$;

create or replace function public.respond_to_booking(
  p_booking_id uuid,
  p_accept boolean,
  p_rejection_reason text default null
)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
begin
  select * into v_booking
  from public.bookings
  where id = p_booking_id and therapist_id = (select auth.uid())
  for update;
  if not found or v_booking.status <> 'pending' then
    raise exception 'Booking request is not available to respond to.' using errcode = '42501';
  end if;

  if p_accept then
    update public.bookings
    set status = 'confirmed', hold_expires_at = null, rejection_reason = null
    where id = p_booking_id returning * into v_booking;
  else
    if p_rejection_reason is null or length(trim(p_rejection_reason)) = 0 then
      raise exception 'A reason is required to reject a booking.' using errcode = '22023';
    end if;
    update public.bookings
    set status = 'rejected', hold_expires_at = null,
        rejection_reason = trim(p_rejection_reason)
    where id = p_booking_id returning * into v_booking;
  end if;
  return v_booking;
end;
$$;

create or replace function public.propose_reschedule(
  p_booking_id uuid,
  p_starts_at timestamptz,
  p_reason text
)
returns public.reschedule_proposals
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
  v_proposal public.reschedule_proposals%rowtype;
  v_ends_at timestamptz;
begin
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'A reason is required to propose a new time.' using errcode = '22023';
  end if;
  if p_starts_at <= now() then
    raise exception 'Choose a future appointment time.' using errcode = '22023';
  end if;

  select * into v_booking from public.bookings
  where id = p_booking_id and therapist_id = (select auth.uid())
  for update;
  if not found or v_booking.status not in ('pending', 'confirmed') then
    raise exception 'This booking cannot be rescheduled.' using errcode = '42501';
  end if;

  v_ends_at := p_starts_at + make_interval(mins => v_booking.service_duration_minutes);
  perform pg_advisory_xact_lock(hashtextextended(v_booking.therapist_id::text, 0));
  if not exists (
    select 1 from public.therapist_availability a
    where a.therapist_id = v_booking.therapist_id
      and a.starts_at <= p_starts_at and a.ends_at >= v_ends_at
  ) or exists (
    select 1 from public.therapist_unavailability u
    where u.therapist_id = v_booking.therapist_id
      and tstzrange(u.starts_at, u.ends_at, '[)') && tstzrange(p_starts_at, v_ends_at, '[)')
  ) or exists (
    select 1 from public.bookings b
    where b.therapist_id = v_booking.therapist_id and b.id <> v_booking.id
      and b.status in ('pending', 'confirmed', 'reschedule_pending')
      and b.booking_period && tstzrange(p_starts_at, v_ends_at, '[)')
  ) then
    raise exception 'The proposed time is not available.' using errcode = '23P01';
  end if;

  update public.bookings set status = 'reschedule_pending'
  where id = v_booking.id;

  insert into public.reschedule_proposals (
    booking_id, therapist_id, proposed_starts_at, proposed_ends_at,
    reason, booking_previous_status
  )
  values (
    v_booking.id, v_booking.therapist_id, p_starts_at, v_ends_at,
    trim(p_reason), v_booking.status
  )
  returning * into v_proposal;
  return v_proposal;
end;
$$;

create or replace function public.respond_to_reschedule(
  p_proposal_id uuid,
  p_accept boolean
)
returns public.reschedule_proposals
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_proposal public.reschedule_proposals%rowtype;
  v_booking public.bookings%rowtype;
begin
  select rp.* into v_proposal
  from public.reschedule_proposals rp
  join public.bookings b on b.id = rp.booking_id
  where rp.id = p_proposal_id and b.customer_id = (select auth.uid())
  for update of rp;
  if not found or v_proposal.status <> 'pending' then
    raise exception 'Reschedule proposal is not available to respond to.' using errcode = '42501';
  end if;

  select * into v_booking from public.bookings
  where id = v_proposal.booking_id for update;
  if p_accept then
    perform pg_advisory_xact_lock(hashtextextended(v_booking.therapist_id::text, 0));
    if not exists (
      select 1 from public.therapist_availability a
      where a.therapist_id = v_booking.therapist_id
        and a.starts_at <= v_proposal.proposed_starts_at
        and a.ends_at >= v_proposal.proposed_ends_at
    ) or exists (
      select 1 from public.therapist_unavailability u
      where u.therapist_id = v_booking.therapist_id
        and tstzrange(u.starts_at, u.ends_at, '[)') &&
            tstzrange(v_proposal.proposed_starts_at, v_proposal.proposed_ends_at, '[)')
    ) or exists (
      select 1 from public.bookings b
      where b.therapist_id = v_booking.therapist_id and b.id <> v_booking.id
        and b.status in ('pending', 'confirmed', 'reschedule_pending')
        and b.booking_period &&
            tstzrange(v_proposal.proposed_starts_at, v_proposal.proposed_ends_at, '[)')
    ) then
      raise exception 'The proposed time is no longer available.' using errcode = '23P01';
    end if;

    update public.bookings
    set starts_at = v_proposal.proposed_starts_at,
        ends_at = v_proposal.proposed_ends_at,
        status = 'confirmed',
        hold_expires_at = null
    where id = v_booking.id;
    update public.reschedule_proposals
    set status = 'accepted', responded_at = now()
    where id = v_proposal.id returning * into v_proposal;
  else
    update public.bookings set status = v_proposal.booking_previous_status
    where id = v_booking.id;
    update public.reschedule_proposals
    set status = 'rejected', responded_at = now()
    where id = v_proposal.id returning * into v_proposal;
  end if;
  return v_proposal;
end;
$$;

alter table public.profiles enable row level security;
alter table public.services enable row level security;
alter table public.therapist_availability enable row level security;
alter table public.therapist_unavailability enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_history enable row level security;
alter table public.reschedule_proposals enable row level security;
alter table public.reviews enable row level security;
alter table public.notifications enable row level security;
alter table public.payments enable row level security;
alter table public.therapist_expenses enable row level security;
alter table public.therapist_payouts enable row level security;

create policy "Profiles are visible to their owner and admins"
on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select public.is_admin()));
create policy "Users update only their own profile"
on public.profiles for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()) and role in ('customer', 'therapist'));
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (full_name, phone, preferred_language, avatar_url) on public.profiles to authenticated;

create policy "Active services are public"
on public.services for select to anon, authenticated using (is_active or (select public.is_admin()));
create policy "Admins manage services"
on public.services for all to authenticated
using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Therapists manage their own availability"
on public.therapist_availability for all to authenticated
using (therapist_id = (select auth.uid()) and exists (
  select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'therapist'
))
with check (therapist_id = (select auth.uid()) and exists (
  select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'therapist'
));
create policy "Availability is visible to signed-in users"
on public.therapist_availability for select to authenticated using (true);

create policy "Therapists manage their own time off"
on public.therapist_unavailability for all to authenticated
using (therapist_id = (select auth.uid()) and exists (
  select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'therapist'
))
with check (therapist_id = (select auth.uid()) and exists (
  select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'therapist'
));

create policy "Customers and assigned therapists can read bookings"
on public.bookings for select to authenticated
using (customer_id = (select auth.uid()) or therapist_id = (select auth.uid()) or (select public.is_admin()));
create policy "Therapists can respond to their bookings"
on public.bookings for update to authenticated
using (therapist_id = (select auth.uid()))
with check (therapist_id = (select auth.uid()));
revoke insert, update, delete on public.bookings from anon, authenticated;
grant execute on function public.create_booking(uuid, timestamptz, uuid) to authenticated;
grant execute on function public.respond_to_booking(uuid, boolean, text) to authenticated;

create policy "Booking participants can read history"
on public.booking_history for select to authenticated
using (exists (
  select 1 from public.bookings b
  where b.id = booking_id
    and (b.customer_id = (select auth.uid()) or b.therapist_id = (select auth.uid()) or (select public.is_admin()))
));

create policy "Booking participants can read reschedule proposals"
on public.reschedule_proposals for select to authenticated
using (exists (
  select 1 from public.bookings b
  where b.id = booking_id and (b.customer_id = (select auth.uid()) or b.therapist_id = (select auth.uid()))
));
create policy "Assigned therapist creates proposals"
on public.reschedule_proposals for insert to authenticated
with check (therapist_id = (select auth.uid()) and exists (
  select 1 from public.bookings b where b.id = booking_id
    and b.therapist_id = (select auth.uid()) and b.status in ('pending', 'confirmed')
));
revoke insert, update, delete on public.reschedule_proposals from anon, authenticated;
grant execute on function public.propose_reschedule(uuid, timestamptz, text) to authenticated;
grant execute on function public.respond_to_reschedule(uuid, boolean) to authenticated;

create policy "Anyone can read reviews"
on public.reviews for select to anon, authenticated using (true);
create policy "Customers review their completed bookings"
on public.reviews for insert to authenticated
with check (
  customer_id = (select auth.uid())
  and exists (
    select 1 from public.bookings b
    where b.id = booking_id and b.customer_id = (select auth.uid())
      and b.therapist_id = therapist_id and b.status = 'completed'
  )
);

create policy "Users read and update their own notifications"
on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy "Users mark their own notifications read"
on public.notifications for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke insert, update, delete on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy "Customers and admins read payment records"
on public.payments for select to authenticated
using (customer_id = (select auth.uid()) or (select public.is_admin()));

create policy "Therapists manage their own expenses"
on public.therapist_expenses for all to authenticated
using (therapist_id = (select auth.uid()) and exists (
  select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'therapist'
))
with check (therapist_id = (select auth.uid()) and exists (
  select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'therapist'
));
create policy "Therapists read only their own payouts"
on public.therapist_payouts for select to authenticated
using (therapist_id = (select auth.uid()) and exists (
  select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'therapist'
));

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, anon;
revoke all on function public.create_booking(uuid, timestamptz, uuid) from public, anon;
revoke all on function public.respond_to_booking(uuid, boolean, text) from public, anon;
revoke all on function public.propose_reschedule(uuid, timestamptz, text) from public, anon;
revoke all on function public.respond_to_reschedule(uuid, boolean) from public, anon;
revoke all on function public.expire_booking_holds() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.record_booking_status_change() from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;
