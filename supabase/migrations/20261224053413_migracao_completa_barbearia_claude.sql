-- Baseline completo para o projeto Barbearia-claude.
-- Preserva a estrutura e as regras do projeto de origem; não copia contas Auth.
create extension if not exists btree_gist with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to anon, authenticated;

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role text not null default 'admin' check (role = 'admin')
);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 60),
  description text,
  price numeric not null check (price >= 0),
  duration_minutes integer not null check (duration_minutes > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.professionals (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 60),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.working_hours (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid references public.professionals(id),
  weekday integer not null check (weekday between 0 and 6),
  opening_time time not null,
  closing_time time not null,
  active boolean not null default true,
  check (closing_time > opening_time)
);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  customer_phone text not null,
  service_id uuid not null references public.services(id),
  professional_id uuid not null references public.professionals(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'pending'
    check (status in ('pending','confirmed','cancelled','completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  constraint appointments_nome_valido check (char_length(customer_name) between 2 and 80),
  constraint appointments_telefone_valido check (customer_phone ~ '^[0-9]{10,11}$'),
  constraint appointments_sem_conflito exclude using gist (
    professional_id with =, tstzrange(starts_at, ends_at) with &&
  ) where (status <> 'cancelled')
);

create table public.closed_dates (
  day date primary key,
  reason text check (char_length(reason) <= 80),
  created_at timestamptz not null default now()
);

create index appointments_service_id_idx on public.appointments(service_id);
create index appointments_professional_id_idx on public.appointments(professional_id);
create index appointments_starts_at_idx on public.appointments(starts_at);
create index working_hours_professional_id_idx on public.working_hours(professional_id);

create table private.booking_log (
  ip_hash text not null,
  created_at timestamptz not null default now(),
  id bigint generated always as identity primary key
);
create index booking_log_created_at_idx on private.booking_log(created_at);
alter table private.booking_log enable row level security;
revoke all on private.booking_log from public, anon, authenticated;

alter table public.profiles enable row level security;
alter table public.services enable row level security;
alter table public.professionals enable row level security;
alter table public.working_hours enable row level security;
alter table public.appointments enable row level security;
alter table public.closed_dates enable row level security;

create function private.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where user_id = (select auth.uid()) and role = 'admin'
  );
$$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;


create policy "Usuario ve o proprio perfil" on public.profiles
  for select to authenticated using (user_id = (select auth.uid()));

create policy "Visitante le ativos" on public.services
  for select to anon using (active);
create policy "Logado le ativos ou admin le tudo" on public.services
  for select to authenticated using (active or (select private.is_admin()));
create policy "Admin insere" on public.services
  for insert to authenticated with check ((select private.is_admin()));
create policy "Admin altera" on public.services
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Admin apaga" on public.services
  for delete to authenticated using ((select private.is_admin()));

create policy "Visitante le ativos" on public.professionals
  for select to anon using (active);
create policy "Logado le ativos ou admin le tudo" on public.professionals
  for select to authenticated using (active or (select private.is_admin()));
create policy "Admin insere" on public.professionals
  for insert to authenticated with check ((select private.is_admin()));
create policy "Admin altera" on public.professionals
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Admin apaga" on public.professionals
  for delete to authenticated using ((select private.is_admin()));

create policy "Visitante le ativos" on public.working_hours
  for select to anon using (active);
create policy "Logado le ativos ou admin le tudo" on public.working_hours
  for select to authenticated using (active or (select private.is_admin()));
create policy "Admin insere" on public.working_hours
  for insert to authenticated with check ((select private.is_admin()));
create policy "Admin altera" on public.working_hours
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Admin apaga" on public.working_hours
  for delete to authenticated using ((select private.is_admin()));

create policy "Admins manage appointments" on public.appointments
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy "Todos veem dias fechados" on public.closed_dates
  for select to anon, authenticated using (true);
create policy "Admin insere" on public.closed_dates
  for insert to authenticated with check ((select private.is_admin()));
create policy "Admin altera" on public.closed_dates
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Admin apaga" on public.closed_dates
  for delete to authenticated using ((select private.is_admin()));

revoke all on public.profiles, public.services, public.professionals,
  public.working_hours, public.appointments, public.closed_dates from anon, authenticated;
grant select on public.services, public.professionals, public.working_hours, public.closed_dates to anon, authenticated;
grant insert, update, delete on public.services, public.professionals, public.working_hours, public.closed_dates to authenticated;
grant select, insert, update, delete on public.appointments to authenticated;
grant select on public.profiles to authenticated;

alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;

create function private.get_available_slots(p_service uuid, p_professional uuid, p_date date)
returns setof timestamptz
language sql stable security definer set search_path = ''
as $$
  with s as (
    select make_interval(mins => duration_minutes) as dur
    from public.services where id = p_service and active
  ), h as (
    select w.opening_time, w.closing_time
    from public.working_hours w
    where w.active
      and w.weekday = extract(dow from p_date)::int
      and (w.professional_id = p_professional
        or (w.professional_id is null and not exists (
          select 1 from public.working_hours x where x.professional_id = p_professional
        )))
  )
  select distinct t at time zone 'America/Sao_Paulo'
  from s, h,
    lateral generate_series(p_date + h.opening_time, p_date + h.closing_time - s.dur, interval '30 minutes') as t
  where exists (select 1 from public.professionals where id = p_professional and active)
    and not exists (select 1 from public.closed_dates c where c.day = p_date)
    and p_date <= (now() at time zone 'America/Sao_Paulo')::date + 60
    and t at time zone 'America/Sao_Paulo' > now()
    and not exists (
      select 1 from public.appointments a
      where a.professional_id = p_professional and a.status <> 'cancelled'
        and tstzrange(a.starts_at, a.ends_at)
          && tstzrange(t at time zone 'America/Sao_Paulo', (t + s.dur) at time zone 'America/Sao_Paulo')
    )
  order by 1
$$;

create function private.book_appointment(
  p_service uuid, p_professional uuid, p_starts_at timestamptz, p_name text, p_phone text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := trim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]]', '', 'g'));
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_headers json := nullif(current_setting('request.headers', true), '')::json;
  v_ip text;
  v_id uuid;
begin
  if length(v_phone) in (12, 13) and left(v_phone, 2) = '55' then v_phone := substr(v_phone, 3); end if;
  if char_length(v_name) not between 2 and 80 then raise exception 'Informe seu nome.'; end if;
  if length(v_phone) not between 10 and 11 then raise exception 'Informe um telefone com DDD.'; end if;

  perform pg_advisory_xact_lock(hashtext('book_appointment'));
  v_ip := md5(coalesce(v_headers ->> 'cf-connecting-ip',
    split_part(v_headers ->> 'x-forwarded-for', ',', 1), 'sem-ip'));
  delete from private.booking_log where created_at < now() - interval '1 day';
  if (select count(*) from private.booking_log
      where ip_hash = v_ip and created_at > now() - interval '1 hour') >= 5
     or (select count(*) from private.booking_log where created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Muitos pedidos em pouco tempo. Tente mais tarde ou chame no WhatsApp.';
  end if;
  if (select count(*) from public.appointments
      where customer_phone = v_phone and starts_at > now()
        and status in ('pending','confirmed')) >= 3 then
    raise exception 'Este telefone já tem 3 horários marcados.';
  end if;
  if not exists (
    select 1 from public.get_available_slots(p_service, p_professional,
      (p_starts_at at time zone 'America/Sao_Paulo')::date) as g(slot)
    where g.slot = p_starts_at
  ) then
    raise exception 'Esse horário não está mais disponível.';
  end if;

  insert into public.appointments
    (customer_name, customer_phone, service_id, professional_id, starts_at, ends_at)
  select v_name, v_phone, id, p_professional, p_starts_at,
    p_starts_at + make_interval(mins => duration_minutes)
  from public.services where id = p_service
  returning id into v_id;
  insert into private.booking_log (ip_hash) values (v_ip);
  return v_id;
exception when exclusion_violation then
  raise exception 'Esse horário não está mais disponível.';
end
$$;
revoke all on function private.get_available_slots(uuid, uuid, date) from public;
revoke all on function private.book_appointment(uuid, uuid, timestamptz, text, text) from public;
grant execute on function private.get_available_slots(uuid, uuid, date) to anon, authenticated;
grant execute on function private.book_appointment(uuid, uuid, timestamptz, text, text) to anon, authenticated;

create function private.tocar_updated_at()
returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at := now(); return new; end $$;
revoke all on function private.tocar_updated_at() from public;
create trigger appointments_updated_at before update on public.appointments
  for each row execute function private.tocar_updated_at();

create function public.get_available_slots(p_service uuid, p_professional uuid, p_date date)
returns setof timestamptz language sql stable security invoker set search_path = ''
as $$ select * from private.get_available_slots(p_service, p_professional, p_date) $$;
create function public.book_appointment(
  p_service uuid, p_professional uuid, p_starts_at timestamptz, p_name text, p_phone text
) returns uuid language sql volatile security invoker set search_path = ''
as $$ select private.book_appointment(p_service, p_professional, p_starts_at, p_name, p_phone) $$;
revoke all on function public.get_available_slots(uuid, uuid, date) from public;
revoke all on function public.book_appointment(uuid, uuid, timestamptz, text, text) from public;
grant execute on function public.get_available_slots(uuid, uuid, date) to anon, authenticated;
grant execute on function public.book_appointment(uuid, uuid, timestamptz, text, text) to anon, authenticated;

-- Copia dos cadastros existentes; appointments e booking_log estavam vazias.
insert into public.services (id, name, description, price, duration_minutes, active, created_at) values
('58df331c-fbdf-445f-9d75-474d332152db','Corte masculino','Corte moderno e personalizado.',40,30,true,'2026-12-23T21:15:03.821255+00:00'),
('ad3ffc72-a5fb-42e4-8dde-eabc88b70893','Barba','Modelagem e acabamento.',25,30,true,'2026-12-23T21:15:03.821255+00:00'),
('9e7ddc22-b9ea-442d-9633-a7eb8c87bfa7','Corte + Barba','O visual completo.',55,60,true,'2026-12-23T21:15:03.821255+00:00');

insert into public.professionals (id, name, active, created_at) values
('956ca2eb-4232-43a3-9342-71270dcfce7c','Equipe Elite',true,'2026-12-23T21:15:03.821255+00:00');

insert into public.working_hours (id, professional_id, weekday, opening_time, closing_time, active) values
('0c0bd2d0-87ea-4460-8bd7-325eabdb6573',null,1,'09:00','19:00',true),
('f1528223-073a-4764-b912-47b631a6333a',null,2,'09:00','19:00',true),
('a30942a8-fb12-44cf-b3a9-a914b7321656',null,3,'09:00','19:00',true),
('82c967f9-fe72-49d7-97f1-b206f2f8bcd4',null,4,'09:00','19:00',true),
('92e3d835-5b51-4976-b273-fb28c9200538',null,5,'09:00','19:00',true),
('91690241-a82d-4c36-af1f-e8ccd74c645b',null,6,'09:00','17:00',true);

insert into public.closed_dates (day, reason, created_at) values
('2026-12-25','Natal','2026-12-24T05:00:42.386543+00:00'),
('2027-01-01','Ano-novo','2026-12-24T05:00:42.386543+00:00');

notify pgrst, 'reload schema';
