-- Preços e horários do site anterior. As durações são uma suposição: ajuste no painel do Supabase.
insert into public.services (name, description, price, duration_minutes)
select * from (values
  ('Corte masculino', 'Corte moderno e personalizado.', 40, 30),
  ('Barba', 'Modelagem e acabamento.', 25, 30),
  ('Corte + Barba', 'O visual completo.', 55, 60)
) v where not exists (select 1 from public.services);

insert into public.professionals (name)
select 'Equipe Elite' where not exists (select 1 from public.professionals);

insert into public.working_hours (weekday, opening_time, closing_time)
select d, time '09:00', case when d = 6 then time '17:00' else time '19:00' end
from generate_series(1, 6) d where not exists (select 1 from public.working_hours);
