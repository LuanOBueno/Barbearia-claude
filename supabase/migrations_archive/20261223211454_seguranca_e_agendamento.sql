-- 1. Permissões mínimas (o RLS continua decidindo quais linhas cada um vê)
revoke all on public.profiles, public.services, public.professionals,
  public.working_hours, public.appointments from anon, authenticated;
grant select on public.services, public.professionals, public.working_hours to anon, authenticated;
grant insert, update, delete on public.services, public.professionals, public.working_hours to authenticated;
grant select, insert, update, delete on public.appointments to authenticated;
grant select on public.profiles to authenticated;

-- Objetos novos não nascem abertos para a API
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;

-- 2. is_admin sai da API. As políticas continuam apontando para a mesma função.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
alter function public.is_admin() set schema private;
revoke execute on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

-- 3. Integridade: sem dois atendimentos ao mesmo tempo, sem dados inválidos
create extension if not exists btree_gist with schema extensions;
alter table public.appointments
  add constraint appointments_sem_conflito exclude using gist (
    professional_id with =, tstzrange(starts_at, ends_at) with &&
  ) where (status <> 'cancelled'),
  add constraint appointments_nome_valido check (char_length(customer_name) between 2 and 80),
  add constraint appointments_telefone_valido check (customer_phone ~ '^[0-9]{10,11}$');

-- 4. Registro para limitar abuso (fora da API, apagado após 1 dia)
create table private.booking_log (
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index booking_log_created_at_idx on private.booking_log (created_at);
alter table private.booking_log enable row level security;
revoke all on private.booking_log from public, anon, authenticated;

-- 5. Horários livres. working_hours sem professional_id vale para todos.
create function public.get_available_slots(p_service uuid, p_professional uuid, p_date date)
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
    and p_date <= (now() at time zone 'America/Sao_Paulo')::date + 60
    and t at time zone 'America/Sao_Paulo' > now()
    and not exists (
      select 1 from public.appointments a
      where a.professional_id = p_professional and a.status <> 'cancelled'
        and tstzrange(a.starts_at, a.ends_at)
            && tstzrange(t at time zone 'America/Sao_Paulo', (t + s.dur) at time zone 'America/Sao_Paulo'))
  order by 1
$$;

-- 6. Único caminho para um visitante criar um agendamento
create function public.book_appointment(
  p_service uuid, p_professional uuid, p_starts_at timestamptz, p_name text, p_phone text)
returns uuid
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

  -- um agendamento por vez, para os limites não serem furados por chamadas simultâneas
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
      where customer_phone = v_phone and starts_at > now() and status in ('pending','confirmed')) >= 3 then
    raise exception 'Este telefone já tem 3 horários marcados.';
  end if;
  if not exists (
    select 1 from public.get_available_slots(p_service, p_professional,
      (p_starts_at at time zone 'America/Sao_Paulo')::date) as g(slot)
    where g.slot = p_starts_at) then
    raise exception 'Esse horário não está mais disponível.';
  end if;

  insert into public.appointments (customer_name, customer_phone, service_id, professional_id, starts_at, ends_at)
  select v_name, v_phone, id, p_professional, p_starts_at, p_starts_at + make_interval(mins => duration_minutes)
  from public.services where id = p_service
  returning id into v_id;
  insert into private.booking_log (ip_hash) values (v_ip);
  return v_id;
exception when exclusion_violation then
  raise exception 'Esse horário não está mais disponível.';
end $$;

revoke execute on function public.get_available_slots(uuid, uuid, date) from public;
revoke execute on function public.book_appointment(uuid, uuid, timestamptz, text, text) from public;
grant execute on function public.get_available_slots(uuid, uuid, date) to anon, authenticated;
grant execute on function public.book_appointment(uuid, uuid, timestamptz, text, text) to anon, authenticated;
