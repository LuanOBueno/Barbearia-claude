-- 1. Dias fechados (feriados, folgas). Todos leem, só o admin altera.
create table public.closed_dates (
  day date primary key,
  reason text check (char_length(reason) <= 80),
  created_at timestamptz not null default now()
);
alter table public.closed_dates enable row level security;
revoke all on public.closed_dates from anon, authenticated;
grant select on public.closed_dates to anon, authenticated;
grant insert, update, delete on public.closed_dates to authenticated;
create policy "Todos veem dias fechados" on public.closed_dates for select to anon, authenticated using (true);
insert into public.closed_dates (day, reason) values ('2026-12-25', 'Natal'), ('2027-01-01', 'Ano-novo');

-- 2. Uma única política de leitura por tabela; escrita separada só para o admin
drop policy "Admins manage services" on public.services;
drop policy "Public can view active services" on public.services;
drop policy "Admins manage professionals" on public.professionals;
drop policy "Public can view active professionals" on public.professionals;
drop policy "Admins manage working hours" on public.working_hours;
drop policy "Public can view working hours" on public.working_hours;
drop policy "Admins manage profiles" on public.profiles;
drop policy "Users can view own profile" on public.profiles;

create policy "Usuario ve o proprio perfil" on public.profiles for select to authenticated
  using (user_id = (select auth.uid()));

do $$
declare t text;
begin
  foreach t in array array['services', 'professionals', 'working_hours'] loop
    execute format('create policy "Visitante le ativos" on public.%I for select to anon using (active)', t);
    execute format('create policy "Logado le ativos ou admin le tudo" on public.%I for select to authenticated using (active or (select private.is_admin()))', t);
  end loop;
  foreach t in array array['services', 'professionals', 'working_hours', 'closed_dates'] loop
    execute format('create policy "Admin insere" on public.%I for insert to authenticated with check ((select private.is_admin()))', t);
    execute format('create policy "Admin altera" on public.%I for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))', t);
    execute format('create policy "Admin apaga" on public.%I for delete to authenticated using ((select private.is_admin()))', t);
  end loop;
end $$;

-- 3. Índices das chaves estrangeiras e chave primária do registro
create index appointments_service_id_idx on public.appointments (service_id);
create index appointments_starts_at_idx on public.appointments (starts_at);
create index working_hours_professional_id_idx on public.working_hours (professional_id);
alter table private.booking_log add column id bigint generated always as identity primary key;

-- 4. Validação dos cadastros e data da última alteração
alter table public.services add constraint services_nome_valido check (char_length(trim(name)) between 2 and 60);
alter table public.professionals add constraint professionals_nome_valido check (char_length(trim(name)) between 2 and 60);
alter table public.appointments add column updated_at timestamptz not null default now();
create function private.tocar_updated_at() returns trigger
language plpgsql set search_path = '' as $$ begin new.updated_at := now(); return new; end $$;
revoke execute on function private.tocar_updated_at() from public;
create trigger appointments_updated_at before update on public.appointments
  for each row execute function private.tocar_updated_at();

-- 5. Funções privilegiadas fora do esquema da API; na API ficam só atalhos sem privilégio
alter function public.get_available_slots(uuid, uuid, date) set schema private;
alter function public.book_appointment(uuid, uuid, timestamptz, text, text) set schema private;
grant usage on schema private to anon;

create or replace function private.get_available_slots(p_service uuid, p_professional uuid, p_date date)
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
              select 1 from public.working_hours x where x.professional_id = p_professional)))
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
            && tstzrange(t at time zone 'America/Sao_Paulo', (t + s.dur) at time zone 'America/Sao_Paulo'))
  order by 1
$$;

create function public.get_available_slots(p_service uuid, p_professional uuid, p_date date)
returns setof timestamptz language sql stable security invoker set search_path = ''
as $$ select * from private.get_available_slots(p_service, p_professional, p_date) $$;
create function public.book_appointment(
  p_service uuid, p_professional uuid, p_starts_at timestamptz, p_name text, p_phone text)
returns uuid language sql volatile security invoker set search_path = ''
as $$ select private.book_appointment(p_service, p_professional, p_starts_at, p_name, p_phone) $$;

revoke execute on function public.get_available_slots(uuid, uuid, date) from public;
revoke execute on function public.book_appointment(uuid, uuid, timestamptz, text, text) from public;
grant execute on function public.get_available_slots(uuid, uuid, date) to anon, authenticated;
grant execute on function public.book_appointment(uuid, uuid, timestamptz, text, text) to anon, authenticated;
notify pgrst, 'reload schema';
